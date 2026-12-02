// Administración de los créditos de la IA (tarea 008): lo que la app NO puede hacer (configurar la
// facturación de una empresa, ajustar créditos). Corre con una conexión de ventas_owner
// (DATABASE_URL_MIGRATIONS), que la API nunca tiene. Lo usan npm run admin:billing / admin:credits y los
// tests. Los valores se validan acá y otra vez en los CHECK de la tabla.
import type pg from 'pg';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CREDITS = /^-?\d{1,10}(\.\d{1,4})?$/;

export class BillingAdminError extends Error {}

export interface SetBillingInput {
  tenantId: string;
  mode: 'platform' | 'byok';
  monthlyCredits: string;
  markup?: string;
  alertThresholdPct?: number;
  hardLimit?: boolean;
  /** Quién hace el cambio (texto libre: no hay usuario de la app). */
  by: string;
}

export interface SetBillingResult {
  created: boolean;
  /** Diferencia de plan cargada como adjust en el mes en curso (si ya tenía el grant del mes). */
  adjusted: string | null;
}

async function inTransaction<T>(pool: pg.Pool, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Mismo lock que el AiBudgetGuard: un cambio de plan no se cruza con una reserva de la empresa. */
async function lockTenant(client: pg.PoolClient, tenantId: string) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`ai-billing:${tenantId}`]);
}

async function currentPeriod(client: pg.PoolClient, tenantId: string): Promise<string> {
  const result = await client.query<{ period: string }>(
    `SELECT to_char(date_trunc('month', now() AT TIME ZONE timezone), 'YYYY-MM-DD') AS period
     FROM tenants WHERE id = $1`,
    [tenantId],
  );
  const period = result.rows[0]?.period;
  if (!period) throw new BillingAdminError('No existe la empresa.');
  return period;
}

function checkBy(by: string) {
  if (by.trim().length === 0 || by.length > 120)
    throw new BillingAdminError('--by: entre 1 y 120 caracteres.');
}

export async function setBilling(pool: pg.Pool, input: SetBillingInput): Promise<SetBillingResult> {
  if (!UUID.test(input.tenantId)) throw new BillingAdminError('--tenant tiene que ser un uuid.');
  if (input.mode !== 'platform') {
    // Sin la tarea 009 no hay clave propia: el modelo se pagaría con la clave de la plataforma sin
    // descontar créditos.
    throw new BillingAdminError('El modo byok llega con la tarea 009 (claves propias).');
  }
  if (!CREDITS.test(input.monthlyCredits) || input.monthlyCredits.startsWith('-')) {
    throw new BillingAdminError('--credits: un número >= 0 con hasta 4 decimales.');
  }
  checkBy(input.by);
  return inTransaction(pool, async (client) => {
    await lockTenant(client, input.tenantId);
    const period = await currentPeriod(client, input.tenantId);
    const previous = await client.query<{ billing_mode: string; monthly_credits: string }>(
      'SELECT billing_mode, monthly_credits::text FROM tenant_ai_billing WHERE tenant_id = $1 FOR UPDATE',
      [input.tenantId],
    );
    await client.query(
      `INSERT INTO tenant_ai_billing
         (tenant_id, billing_mode, monthly_credits, markup, alert_threshold_pct, hard_limit, updated_by)
       VALUES ($1, $2, $3, coalesce($4::numeric, 1.5), coalesce($5::smallint, 80), coalesce($6::boolean, true), $7)
       ON CONFLICT (tenant_id) DO UPDATE SET
         billing_mode = EXCLUDED.billing_mode,
         monthly_credits = EXCLUDED.monthly_credits,
         markup = coalesce($4::numeric, tenant_ai_billing.markup),
         alert_threshold_pct = coalesce($5::smallint, tenant_ai_billing.alert_threshold_pct),
         hard_limit = coalesce($6::boolean, tenant_ai_billing.hard_limit),
         updated_by = EXCLUDED.updated_by`,
      [
        input.tenantId,
        input.mode,
        input.monthlyCredits,
        input.markup ?? null,
        input.alertThresholdPct ?? null,
        input.hardLimit ?? null,
        input.by,
      ],
    );
    const old = previous.rows[0];
    if (!old || old.billing_mode !== 'platform') return { created: !old, adjusted: null };
    // Cambio de plan a mitad de mes: si el grant del mes ya se dio con el valor viejo, la diferencia va
    // como adjust con nota. Si todavía no se dio, el grant sale con el valor nuevo.
    const adjust = await client.query<{ credits: string }>(
      `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, created_by, note)
       SELECT $1, $2::date, 'adjust', $3::numeric - $4::numeric, $5,
              'cambio de plan: ' || $4::numeric::text || ' → ' || $3::numeric::text
       WHERE $3::numeric <> $4::numeric AND EXISTS (
         SELECT 1 FROM ai_credit_ledger WHERE tenant_id = $1 AND period = $2::date AND kind = 'grant'
       )
       RETURNING credits::text`,
      [input.tenantId, period, input.monthlyCredits, old.monthly_credits, input.by],
    );
    return { created: false, adjusted: adjust.rows[0]?.credits ?? null };
  });
}

export async function adjustCredits(
  pool: pg.Pool,
  input: { tenantId: string; credits: string; note: string; by: string },
): Promise<{ period: string }> {
  if (!UUID.test(input.tenantId)) throw new BillingAdminError('--tenant tiene que ser un uuid.');
  if (!CREDITS.test(input.credits) || Number(input.credits) === 0) {
    throw new BillingAdminError(
      '--adjust: un número distinto de 0 con hasta 4 decimales (negativo para descontar).',
    );
  }
  const note = input.note.trim();
  if (note.length === 0 || note.length > 200)
    throw new BillingAdminError('--note: entre 1 y 200 caracteres.');
  checkBy(input.by);
  return inTransaction(pool, async (client) => {
    await lockTenant(client, input.tenantId);
    const period = await currentPeriod(client, input.tenantId);
    const billing = await client.query('SELECT 1 FROM tenant_ai_billing WHERE tenant_id = $1', [
      input.tenantId,
    ]);
    if (billing.rowCount === 0) {
      throw new BillingAdminError(
        'La empresa no tiene configuración de facturación: primero npm run admin:billing.',
      );
    }
    await client.query(
      `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, created_by, note)
       VALUES ($1, $2::date, 'adjust', $3::numeric, $4, $5)`,
      [input.tenantId, period, input.credits, input.by, note],
    );
    return { period };
  });
}
