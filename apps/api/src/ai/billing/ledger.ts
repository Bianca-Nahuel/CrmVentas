// Consultas del libro de créditos (tarea 008). Todas corren dentro de una transacción de ventas_app con la
// empresa activa (RLS): el período y los montos se calculan en SQL, con numeric, nunca con float.
import { sql, type SQL } from 'drizzle-orm';
import type { AppTx } from '../../db/tenant-context.js';

/** Valor de 1 crédito: USD 0,001 de costo del modelo (antes del margen). */
export const CREDIT_USD = '0.001';
/** Pasado este tiempo sin settle ni release, el trabajo horario libera la reserva. */
export const ORPHAN_RESERVATION_MINUTES = 15;

export interface BillingRow {
  billingMode: 'platform' | 'byok';
  monthlyCredits: string;
  markup: string;
  alertThresholdPct: number;
  hardLimit: boolean;
}

export interface PeriodTotals {
  granted: string;
  adjusted: string;
  used: string;
  reserved: string;
  balance: string;
  usdCost: string;
}

/** Lock por empresa hasta el fin de la transacción: serializa reserve/settle/release de una empresa. */
export async function lockTenantBudget(tx: AppTx, tenantId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`ai-billing:${tenantId}`}, 0))`);
}

export async function loadBilling(tx: AppTx): Promise<BillingRow | null> {
  const result = await tx.execute<{
    billing_mode: 'platform' | 'byok';
    monthly_credits: string;
    markup: string;
    alert_threshold_pct: number;
    hard_limit: boolean;
  }>(sql`
    SELECT billing_mode, monthly_credits::text, markup::text, alert_threshold_pct, hard_limit
    FROM tenant_ai_billing WHERE tenant_id = app_tenant_id()
  `);
  const row = result.rows[0];
  if (!row) return null;
  return {
    billingMode: row.billing_mode,
    monthlyCredits: row.monthly_credits,
    markup: row.markup,
    alertThresholdPct: row.alert_threshold_pct,
    hardLimit: row.hard_limit,
  };
}

/** Primer día del mes actual en la zona horaria de la empresa (YYYY-MM-DD). */
export async function currentPeriod(tx: AppTx): Promise<string> {
  const result = await tx.execute<{ period: string }>(sql`
    SELECT to_char(date_trunc('month', now() AT TIME ZONE t.timezone), 'YYYY-MM-DD') AS period
    FROM tenants t WHERE t.id = app_tenant_id()
  `);
  const period = result.rows[0]?.period;
  if (!period) throw new Error('No se encontró la empresa activa');
  return period;
}

/** Créditos que cuesta un monto en USD con el margen de la empresa (4 decimales, como la columna). Acepta valores o expresiones SQL. */
export function creditsFor(usd: string | SQL, markup: string | SQL) {
  return sql`round(${usd}::numeric / ${CREDIT_USD}::numeric * ${markup}::numeric, 4)`;
}

/**
 * Totales de un período. Una reserva cuenta solo mientras no tenga settle ni release; el saldo es
 * asignado + ajustes − usado − reservado.
 */
export async function periodTotals(tx: AppTx, period: string): Promise<PeriodTotals> {
  const result = await tx.execute<{
    granted: string;
    adjusted: string;
    used: string;
    reserved: string;
    balance: string;
    usd_cost: string;
  }>(sql`
    SELECT granted::text, adjusted::text, used::text, reserved::text,
           (granted + adjusted - used - reserved)::text AS balance, usd_cost::text
    FROM (
      SELECT
        coalesce(sum(l.credits) FILTER (WHERE l.kind = 'grant'), 0) AS granted,
        coalesce(sum(l.credits) FILTER (WHERE l.kind = 'adjust'), 0) AS adjusted,
        coalesce(-sum(l.credits) FILTER (WHERE l.kind = 'settle'), 0) AS used,
        coalesce(-sum(l.credits) FILTER (
          WHERE l.kind = 'reserve' AND NOT EXISTS (
            SELECT 1 FROM ai_credit_ledger c
            WHERE c.reservation_id = l.reservation_id AND c.kind IN ('settle', 'release')
          )
        ), 0) AS reserved,
        coalesce(sum(l.usd_cost) FILTER (WHERE l.kind = 'settle'), 0) AS usd_cost
      FROM ai_credit_ledger l
      WHERE l.tenant_id = app_tenant_id() AND l.period = ${period}::date
    ) totals
  `);
  const row = result.rows[0]!;
  return {
    granted: row.granted,
    adjusted: row.adjusted,
    used: row.used,
    reserved: row.reserved,
    balance: row.balance,
    usdCost: row.usd_cost,
  };
}

/**
 * Avisos del período: warning al cruzar alertThresholdPct y exhausted al 100 % (o al rechazar una reserva
 * por falta de créditos, con `exhausted: true`). Una vez por período por el UNIQUE. Devuelve los nuevos.
 */
export async function recordAlerts(
  tx: AppTx,
  period: string,
  alertThresholdPct: number,
  options: { exhausted?: boolean } = {},
): Promise<{ level: 'warning' | 'exhausted'; usedPct: string }[]> {
  const totals = await periodTotals(tx, period);
  const result = await tx.execute<{ level: 'warning' | 'exhausted'; used_pct: string }>(sql`
    WITH pct AS (
      SELECT CASE WHEN a.assigned > 0 THEN least(${totals.used}::numeric * 100 / a.assigned, 99999)
                  ELSE 100 END AS used_pct
      FROM (SELECT ${totals.granted}::numeric + ${totals.adjusted}::numeric AS assigned) a
    ),
    levels AS (
      SELECT 'warning' AS level FROM pct WHERE pct.used_pct >= ${alertThresholdPct}
      UNION ALL
      SELECT 'exhausted' FROM pct WHERE pct.used_pct >= 100 OR ${options.exhausted ?? false}
    )
    INSERT INTO ai_billing_alerts (tenant_id, period, level, used_pct)
      SELECT app_tenant_id(), ${period}::date, levels.level, round(least(pct.used_pct, 99999), 2)
      FROM levels, pct
    ON CONFLICT (tenant_id, period, level) DO NOTHING
    RETURNING level, used_pct::text
  `);
  return result.rows.map((row) => ({ level: row.level, usedPct: row.used_pct }));
}

/** Libera las reservas de la empresa sin settle ni release más viejas que ORPHAN_RESERVATION_MINUTES. */
export async function releaseOrphans(
  tx: AppTx,
  olderThanMinutes = ORPHAN_RESERVATION_MINUTES,
): Promise<number> {
  const result = await tx.execute(sql`
    INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, reservation_id, created_by)
      SELECT r.tenant_id, r.period, 'release', 0, r.reservation_id, 'system:orphans'
      FROM ai_credit_ledger r
      WHERE r.tenant_id = app_tenant_id()
        AND r.kind = 'reserve'
        AND r.created_at < now() - make_interval(mins => ${olderThanMinutes})
        AND NOT EXISTS (
          SELECT 1 FROM ai_credit_ledger c
          WHERE c.reservation_id = r.reservation_id AND c.kind IN ('settle', 'release')
        )
    ON CONFLICT (reservation_id) WHERE kind = 'release' DO NOTHING
  `);
  return result.rowCount ?? 0;
}
