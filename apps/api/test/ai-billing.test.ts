// Tarea 008: créditos mensuales y control de gasto de la IA. Los números de los describe son los puntos de
// la "Verificación" de docs/tareas/en-curso/008-creditos-y-control-de-gasto.md.
import { Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { adjustCredits, BillingAdminError, setBilling } from '../scripts/lib/billing-admin.js';
import { AiUsageService } from '../src/ai/billing/ai-usage.service.js';
import { BillingHourlyWorker } from '../src/ai/billing/billing-hourly.worker.js';
import { CreditBudgetGuard } from '../src/ai/billing/credit-budget-guard.js';
import { CatalogRefreshWorker } from '../src/catalog/catalog-refresh.worker.js';
import { CatalogService } from '../src/catalog/catalog.service.js';
import { TenantConfigService } from '../src/ai/config/tenant-config.service.js';
import type { LlmRequest, LlmResult } from '../src/ai/llm/llm-client.js';
import { AiReplyService } from '../src/ai/reply/ai-reply.service.js';
import type { Env } from '../src/config/env.js';
import { APP_DB, type AppDatabase } from '../src/db/database.module.js';
import { withTenantTransaction, type AppTx } from '../src/db/tenant-context.js';
import { BOSS, QUEUES } from '../src/jobs/jobs.module.js';
import { OutboundService } from '../src/messaging/outbound/outbound.service.js';
import type { PresenceService } from '../src/messaging/outbound/presence.service.js';
import {
  addMessage,
  agentOutput,
  FakeLlm,
  FakeLlmFactory,
  FakePresence,
  testConfig,
  testConfigInput,
} from './ai-helpers.js';
import {
  asApp,
  createTenant,
  createUser,
  errorCodeIn,
  startTestContext,
  type TestContext,
} from './helpers.js';
import { createChannelTenant, createChat, uid } from './outbound-helpers.js';

let ctx: TestContext;
let db: AppDatabase;

// Todo lo que se loguea, para el punto 13 (sin datos personales).
const logged: string[] = [];

beforeAll(async () => {
  for (const level of ['log', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
      logged.push(JSON.stringify(args));
    });
  }
  ctx = await startTestContext();
  const boss = ctx.app.get<PgBoss>(BOSS);
  await boss.offWork(QUEUES.aiReply);
  await boss.offWork(QUEUES.whatsappOutbound);
  db = ctx.app.get<AppDatabase>(APP_DB);
});

afterAll(async () => {
  await ctx?.close();
  vi.restoreAllMocks();
});

const guardWith = (env: Partial<Env> = {}) =>
  new CreditBudgetGuard({ ...ctx.env, AI_PLATFORM_DAILY_USD_CAP: 1000, ...env }, db);

async function tenant(label: string): Promise<string> {
  const owner = (await createUser(ctx, `bill-${label}`)).id;
  return createTenant(ctx, `bill-${label}-${uid().slice(0, 6)}`, owner);
}

/** Empresa en modo platform con margen ×1 (1 crédito = USD 0,001) para que las cuentas sean simples. */
async function platformTenant(label: string, monthlyCredits: string, extra: { alert?: number } = {}) {
  const id = await tenant(label);
  await setBilling(ctx.ownerPool, {
    tenantId: id,
    mode: 'platform',
    monthlyCredits,
    markup: '1',
    alertThresholdPct: extra.alert,
    by: 'test',
  });
  return id;
}

async function ledger(tenantId: string) {
  const { rows } = await ctx.ownerPool.query<{
    kind: string;
    credits: string;
    usd_cost: string | null;
    reservation_id: string | null;
    ai_run_id: string | null;
    note: string | null;
  }>(
    `SELECT kind, credits::text, usd_cost::text, reservation_id, ai_run_id, note
     FROM ai_credit_ledger WHERE tenant_id = $1 ORDER BY created_at, id`,
    [tenantId],
  );
  return rows;
}

/** Mes en curso de la empresa (Buenos Aires en los tests), como lo pide el reporte. */
async function monthOf(tx: AppTx): Promise<string> {
  const { rows } = await tx.execute<{ m: string }>(
    sql`SELECT to_char(now() AT TIME ZONE t.timezone, 'YYYY-MM') AS m FROM tenants t WHERE t.id = app_tenant_id()`,
  );
  return rows[0]!.m;
}

async function balance(tenantId: string): Promise<string> {
  const report = await withTenantTransaction(db.db, { tenantId }, async (tx) =>
    new AiUsageService().report(tx, await monthOf(tx)),
  );
  return report.credits.balance;
}

const RUN_ID = '00000000-0000-7000-8000-000000000001';

describe('1 y 2. reservas en paralelo', () => {
  it('1. saldo de 100 y estimación de 60: de dos reservas en paralelo pasa una sola', async () => {
    const id = await platformTenant('par2', '100');
    const guard = guardWith();
    const results = await Promise.all([guard.reserve(id, '0.06'), guard.reserve(id, '0.06')]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'no_credits' }]);
    expect(await balance(id)).toBe('40.0000');
  });

  it('2. 20 corridas en paralelo (worker ai-reply con el LlmClient falso) con saldo para 5 → como máximo 5 llaman al modelo', async () => {
    // Cada llamada cuesta USD 1 (más que cualquier estimación). Con `gated`, las llamadas esperan en una
    // barrera hasta que las 20 corridas reservaron (y llamaron) o terminaron rechazadas: ningún settle pasa
    // antes de que se decidan todas las reservas, así que el resultado no depende del orden.
    let gated = false;
    let entered = 0;
    let finished = 0;
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const check = () => {
      if (entered + finished === 20) open();
    };
    class CostlyLlm extends FakeLlm {
      override async complete<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
        if (gated) {
          entered++;
          check();
          await gate;
        }
        return { ...(await super.complete(request)), costUsd: '1' };
      }
    }
    const fake = new CostlyLlm();
    const configs = new TenantConfigService();
    const service = new AiReplyService(
      { ...ctx.env, AI_ENABLED: true },
      db,
      new FakeLlmFactory(fake),
      guardWith(),
      configs,
      ctx.app.get(OutboundService),
      new FakePresence() as unknown as PresenceService,
      ctx.app.get(CatalogService),
      ctx.app.get(CatalogRefreshWorker),
    );
    const channel = await createChannelTenant(ctx, uid().slice(0, 8));
    await withTenantTransaction(db.db, { tenantId: channel.tenantId }, (tx) =>
      configs.insertVersion(tx, testConfigInput([channel.channelId])),
    );
    const config = testConfig([channel.channelId]);
    fake.respond = () => agentOutput(config);
    await setBilling(ctx.ownerPool, {
      tenantId: channel.tenantId,
      mode: 'platform',
      monthlyCredits: '100000',
      markup: '1',
      by: 'test',
    });

    // Una corrida para medir la estimación (los 20 chats son iguales).
    const first = await createChat(ctx, channel);
    await service.process({
      tenantId: channel.tenantId,
      conversationId: first.conversationId,
      messageId: await addMessage(ctx, first),
    });
    const reserve = (await ledger(channel.tenantId)).find((row) => row.kind === 'reserve')!;
    const estimate = -Number(reserve.credits);
    expect(estimate).toBeGreaterThan(0);
    // Saldo = 5,5 estimaciones.
    const target = estimate * 5.5;
    const current = Number(await balance(channel.tenantId));
    await adjustCredits(ctx.ownerPool, {
      tenantId: channel.tenantId,
      credits: (target - current).toFixed(4),
      note: 'test: saldo para 5',
      by: 'test',
    });

    const chats = await Promise.all(Array.from({ length: 20 }, () => createChat(ctx, channel)));
    const messages = await Promise.all(chats.map((chat) => addMessage(ctx, chat)));
    fake.requests = [];
    gated = true;
    const outcomes = await Promise.all(
      chats.map((chat, i) =>
        service
          .process({
            tenantId: chat.tenantId,
            conversationId: chat.conversationId,
            messageId: messages[i]!,
          })
          .finally(() => {
            // Mientras la barrera está cerrada, solo terminan las rechazadas.
            finished++;
            check();
          }),
      ),
    );
    expect(fake.requests.length).toBe(5);
    expect(outcomes.filter((o) => o.decision === 'skipped:no_credits')).toHaveLength(15);
    // El saldo quedó negativo (cada llamada costó más que lo reservado) y la siguiente reserva rechaza.
    expect(Number(await balance(channel.tenantId))).toBeLessThan(0);
    expect(await guardWith().reserve(channel.tenantId, '0.000001')).toEqual({
      ok: false,
      reason: 'no_credits',
    });
  });
});

describe('3. settle', () => {
  it('con costo menor que lo reservado, el saldo refleja el real; con costo mayor queda negativo y la siguiente reserva rechaza', async () => {
    const id = await platformTenant('settle', '100');
    const guard = guardWith();
    const first = await guard.reserve(id, '0.06');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await guard.settle(id, first.reservationId, '0.02', RUN_ID);
    expect(await balance(id)).toBe('80.0000');
    // Idempotente: el mismo settle dos veces descuenta una.
    await guard.settle(id, first.reservationId, '0.02', RUN_ID);
    expect(await balance(id)).toBe('80.0000');

    const second = await guard.reserve(id, '0.05');
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    await guard.settle(id, second.reservationId, '0.09', RUN_ID);
    expect(await balance(id)).toBe('-10.0000');
    expect(await guard.reserve(id, '0.001')).toEqual({ ok: false, reason: 'no_credits' });

    const rows = await ledger(id);
    expect(rows.filter((row) => row.kind === 'settle')).toEqual([
      expect.objectContaining({ credits: '-20.0000', usd_cost: '0.02000000', ai_run_id: RUN_ID }),
      expect.objectContaining({ credits: '-90.0000', usd_cost: '0.09000000' }),
    ]);
  });

  it('el margen se cobra en créditos: USD 0,01 con ×1,5 son 15 créditos', async () => {
    const id = await tenant('markup');
    await setBilling(ctx.ownerPool, { tenantId: id, mode: 'platform', monthlyCredits: '100', by: 'test' });
    const guard = guardWith();
    const r = await guard.reserve(id, '0.01');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(await balance(id)).toBe('85.0000');
    await guard.settle(id, r.reservationId, '0.01', RUN_ID);
    expect(await balance(id)).toBe('85.0000');
  });

  it('release devuelve la reserva', async () => {
    const id = await platformTenant('release', '100');
    const guard = guardWith();
    const r = await guard.reserve(id, '0.03');
    if (!r.ok) throw new Error('reserva rechazada');
    await guard.release(id, r.reservationId);
    await guard.release(id, r.reservationId);
    expect(await balance(id)).toBe('100.0000');
    expect((await ledger(id)).filter((row) => row.kind === 'release')).toHaveLength(1);
  });
});

describe('4. reservas huérfanas', () => {
  it('el trabajo horario libera una reserva vieja sin cerrar; un settle tardío se registra igual', async () => {
    const id = await platformTenant('orphan', '100');
    const guard = guardWith();
    const r = await guard.reserve(id, '0.04');
    if (!r.ok) throw new Error('reserva rechazada');
    const worker = ctx.app.get(BillingHourlyWorker);
    // Todavía es reciente: no se libera.
    expect((await worker.runTenant(id)).released).toBe(0);
    await ctx.ownerPool.query(
      `UPDATE ai_credit_ledger SET created_at = now() - interval '20 minutes' WHERE reservation_id = $1`,
      [r.reservationId],
    );
    expect((await worker.runTenant(id)).released).toBe(1);
    expect(await balance(id)).toBe('100.0000');
    expect((await worker.runTenant(id)).released).toBe(0);
    // El proceso volvió y cerró la llamada: el costo real no se pierde.
    await guard.settle(id, r.reservationId, '0.01', RUN_ID);
    expect(await balance(id)).toBe('90.0000');
  });
});

describe('5 y 6. sin créditos', () => {
  it.each([
    { reason: 'no_credits', credits: '0', cap: 1000 },
    // Criterio de aceptación 3: el tope global sigue el mismo camino que la falta de créditos.
    { reason: 'platform_cap', credits: '100000', cap: undefined },
  ] as const)(
    '5. $reason → skipped:$reason, sin llamada al modelo y la conversación derivada',
    async ({ reason, credits, cap }) => {
      const fake = new FakeLlm();
      const configs = new TenantConfigService();
      const service = new AiReplyService(
        { ...ctx.env, AI_ENABLED: true },
        db,
        new FakeLlmFactory(fake),
        guardWith({ AI_PLATFORM_DAILY_USD_CAP: cap }),
        configs,
        ctx.app.get(OutboundService),
        new FakePresence() as unknown as PresenceService,
        ctx.app.get(CatalogService),
        ctx.app.get(CatalogRefreshWorker),
      );
      const channel = await createChannelTenant(ctx, uid().slice(0, 8));
      await withTenantTransaction(db.db, { tenantId: channel.tenantId }, (tx) =>
        configs.insertVersion(tx, testConfigInput([channel.channelId])),
      );
      await setBilling(ctx.ownerPool, {
        tenantId: channel.tenantId,
        mode: 'platform',
        monthlyCredits: credits,
        by: 'test',
      });
      const chat = await createChat(ctx, channel);
      const outcome = await service.process({
        tenantId: chat.tenantId,
        conversationId: chat.conversationId,
        messageId: await addMessage(ctx, chat),
      });
      expect(outcome.decision).toBe(`skipped:${reason}`);
      expect(fake.requests).toHaveLength(0);
      const { rows } = await ctx.ownerPool.query(
        'SELECT handed_off_at, handoff_reason FROM conversations WHERE id = $1',
        [chat.conversationId],
      );
      expect(rows[0].handed_off_at).not.toBeNull();
      expect(rows[0].handoff_reason).toBe(reason);
      const runs = await ctx.ownerPool.query('SELECT decision FROM ai_runs WHERE conversation_id = $1', [
        chat.conversationId,
      ]);
      expect(runs.rows).toEqual([{ decision: `skipped:${reason}` }]);
      // El texto fijo de derivación queda en cola (una vez).
      const outbox = await ctx.ownerPool.query(
        'SELECT sender_type FROM outbound_messages WHERE conversation_id = $1',
        [chat.conversationId],
      );
      expect(outbox.rows).toEqual([{ sender_type: 'ai' }]);
    },
  );

  it('6. empresa sin fila de facturación → la reserva se rechaza y no se escribe nada en el libro', async () => {
    const id = await tenant('nobilling');
    expect(await guardWith().reserve(id, '0.000001')).toEqual({ ok: false, reason: 'no_credits' });
    expect(await ledger(id)).toEqual([]);
  });

  it('con límite blando (hard_limit = false) deja seguir pasado el 100 %', async () => {
    const id = await tenant('soft');
    await setBilling(ctx.ownerPool, {
      tenantId: id,
      mode: 'platform',
      monthlyCredits: '10',
      markup: '1',
      hardLimit: false,
      by: 'test',
    });
    const r = await guardWith().reserve(id, '0.05');
    expect(r.ok).toBe(true);
  });
});

describe('7. avisos del 80 % y del 100 %', () => {
  it('una sola vez por período', async () => {
    const id = await platformTenant('alerts', '100', { alert: 80 });
    const guard = guardWith();
    const spend = async (usd: string) => {
      const r = await guard.reserve(id, '0.001');
      if (!r.ok) return r;
      await guard.settle(id, r.reservationId, usd, RUN_ID);
      return r;
    };
    const alerts = async () =>
      (
        await ctx.ownerPool.query(
          'SELECT level, used_pct::text FROM ai_billing_alerts WHERE tenant_id = $1 ORDER BY created_at',
          [id],
        )
      ).rows;

    const alertLogsBefore = logged.filter((line) => line.includes('aviso de consumo')).length;
    await spend('0.05');
    expect(await alerts()).toEqual([]);
    await spend('0.031'); // 81 %
    expect(await alerts()).toEqual([{ level: 'warning', used_pct: '81.00' }]);
    await spend('0.005'); // 86 %: no repite
    expect(await alerts()).toHaveLength(1);
    await spend('0.02'); // 106 %
    expect(await alerts()).toEqual([
      { level: 'warning', used_pct: '81.00' },
      { level: 'exhausted', used_pct: '106.00' },
    ]);
    // Sin saldo: la reserva rechaza y no hay un aviso nuevo.
    expect(await spend('0.001')).toEqual({ ok: false, reason: 'no_credits' });
    expect(await alerts()).toHaveLength(2);
    expect(logged.filter((line) => line.includes('aviso de consumo')).length - alertLogsBefore).toBe(2);
  });

  it('una reserva rechazada por falta de créditos deja el aviso de agotado', async () => {
    const id = await platformTenant('alerts-reject', '1');
    expect((await guardWith().reserve(id, '0.01')).ok).toBe(false);
    const { rows } = await ctx.ownerPool.query('SELECT level FROM ai_billing_alerts WHERE tenant_id = $1', [
      id,
    ]);
    expect(rows).toEqual([{ level: 'exhausted' }]);
  });
});

describe('8. tope global de la plataforma', () => {
  it('superado → ninguna empresa platform reserva; al día siguiente vuelve', async () => {
    const a = await platformTenant('cap-a', '100000');
    const b = await platformTenant('cap-b', '100000');
    const { rows } = await ctx.ownerPool.query<{ spent: string }>(
      'SELECT ai_platform_spend_today()::text AS spent',
    );
    const cap = Number(rows[0]!.spent) + 0.5;
    const guard = guardWith({ AI_PLATFORM_DAILY_USD_CAP: cap });
    const capLogsBefore = logged.filter((line) => line.includes('tope diario')).length;
    expect((await guard.reserve(b, '0.001')).ok).toBe(true);

    // La empresa A gasta USD 1 hoy: se pasa del tope para todas.
    const r = await guard.reserve(a, '0.001');
    if (!r.ok) throw new Error('reserva rechazada');
    await guard.settle(a, r.reservationId, '1', RUN_ID);
    expect(await guard.reserve(a, '0.001')).toEqual({ ok: false, reason: 'platform_cap' });
    expect(await guard.reserve(b, '0.001')).toEqual({ ok: false, reason: 'platform_cap' });
    // Un solo log por día y por guard, aunque rechace dos veces.
    expect(logged.filter((line) => line.includes('tope diario')).length - capLogsBefore).toBe(1);

    // "Al día siguiente": el gasto queda en el día UTC anterior.
    await ctx.ownerPool.query(
      `UPDATE ai_credit_ledger SET created_at = now() - interval '1 day' WHERE tenant_id = $1 AND kind = 'settle'`,
      [a],
    );
    expect((await guard.reserve(b, '0.001')).ok).toBe(true);
  });

  it('sin AI_PLATFORM_DAILY_USD_CAP la IA en modo platform no corre', async () => {
    const id = await platformTenant('nocap', '100');
    expect(await guardWith({ AI_PLATFORM_DAILY_USD_CAP: undefined }).reserve(id, '0.001')).toEqual({
      ok: false,
      reason: 'platform_cap',
    });
  });
});

describe('9 y 10. permisos y aislamiento', () => {
  it('9. como ventas_app: grant y adjust fallan, no puede tocar la configuración ni modificar el libro', async () => {
    const a = await platformTenant('perm-a', '100');
    const guard = guardWith();
    const r = await guard.reserve(a, '0.001');
    if (!r.ok) throw new Error('reserva rechazada');
    await asApp(ctx, { tenantId: a }, async (client) => {
      // 42501: violación de RLS / permiso denegado.
      expect(
        await errorCodeIn(
          client,
          `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits) VALUES ($1, date_trunc('month', now())::date, 'grant', 1000)`,
          [a],
        ),
      ).toBe('42501');
      expect(
        await errorCodeIn(
          client,
          `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, note) VALUES ($1, date_trunc('month', now())::date, 'adjust', 1000, 'x')`,
          [a],
        ),
      ).toBe('42501');
      // Un settle sin reserva existente tampoco.
      expect(
        await errorCodeIn(
          client,
          `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, usd_cost, reservation_id)
           VALUES ($1, date_trunc('month', now())::date, 'settle', 0, 0, gen_random_uuid())`,
          [a],
        ),
      ).toBe('42501');
      // Un "settle" positivo para subir el saldo: lo frena el CHECK.
      expect(
        await errorCodeIn(
          client,
          `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, usd_cost, reservation_id)
           SELECT tenant_id, period, 'settle', 5000, 0, reservation_id FROM ai_credit_ledger WHERE reservation_id = $1`,
          [r.reservationId],
        ),
      ).toBe('23514');
      expect(await errorCodeIn(client, 'UPDATE tenant_ai_billing SET monthly_credits = 999999')).toBe(
        '42501',
      );
      expect(
        await errorCodeIn(client, `INSERT INTO tenant_ai_billing (tenant_id, updated_by) VALUES ($1, 'yo')`, [
          a,
        ]),
      ).toBe('42501');
      expect(await errorCodeIn(client, 'UPDATE ai_credit_ledger SET credits = 0')).toBe('42501');
      expect(await errorCodeIn(client, 'DELETE FROM ai_credit_ledger')).toBe('42501');
      expect(await errorCodeIn(client, 'DELETE FROM ai_billing_alerts')).toBe('42501');
    });
  });

  it('10. la empresa A no ve el libro, la configuración ni el saldo de la B, ni le da el grant', async () => {
    const a = await platformTenant('iso-a', '100');
    const b = await platformTenant('iso-b', '200');
    const guard = guardWith();
    const rb = await guard.reserve(b, '0.01');
    if (!rb.ok) throw new Error('reserva rechazada');

    await asApp(ctx, { tenantId: a }, async (client) => {
      expect((await client.query('SELECT * FROM ai_credit_ledger WHERE tenant_id = $1', [b])).rows).toEqual(
        [],
      );
      expect((await client.query('SELECT * FROM tenant_ai_billing WHERE tenant_id = $1', [b])).rows).toEqual(
        [],
      );
      expect((await client.query('SELECT ai_billing_grant_current($1) AS g', [b])).rows).toEqual([
        { g: false },
      ]);
      // Una fila con la empresa B desde el contexto de A: la RLS la rechaza.
      expect(
        await errorCodeIn(
          client,
          `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, reservation_id)
           VALUES ($1, date_trunc('month', now())::date, 'reserve', -1, gen_random_uuid())`,
          [b],
        ),
      ).toBe('42501');
    });
    // Sin empresa activa no se ve nada.
    await asApp(ctx, {}, async (client) => {
      expect((await client.query('SELECT count(*)::int AS n FROM ai_credit_ledger')).rows).toEqual([
        { n: 0 },
      ]);
      expect((await client.query('SELECT count(*)::int AS n FROM tenant_ai_billing')).rows).toEqual([
        { n: 0 },
      ]);
    });
    // Un settle de la reserva de B "desde" A no hace nada.
    await guard.settle(a, rb.reservationId, '0.01', RUN_ID);
    await guard.release(a, rb.reservationId);
    expect(await balance(b)).toBe('190.0000');
    expect(await balance(a)).toBe('100.0000');
  });
});

describe('11. asignación mensual', () => {
  it('corrida dos veces → un solo grant; en modo platform y por monthly_credits', async () => {
    const id = await tenant('grant');
    await setBilling(ctx.ownerPool, { tenantId: id, mode: 'platform', monthlyCredits: '1234', by: 'test' });
    const worker = ctx.app.get(BillingHourlyWorker);
    expect((await worker.runTenant(id)).granted).toBe(true);
    expect((await worker.runTenant(id)).granted).toBe(false);
    const grants = (await ledger(id)).filter((row) => row.kind === 'grant');
    expect(grants).toEqual([expect.objectContaining({ credits: '1234.0000' })]);
  });

  it('cambio de plan a mitad de mes: la diferencia va como adjust con nota', async () => {
    const id = await platformTenant('plan', '1000');
    await ctx.app.get(BillingHourlyWorker).runTenant(id);
    const changed = await setBilling(ctx.ownerPool, {
      tenantId: id,
      mode: 'platform',
      monthlyCredits: '1500',
      by: 'test',
    });
    expect(changed).toEqual({ created: false, adjusted: '500.0000' });
    expect(await balance(id)).toBe('1500.0000');
    const adjust = (await ledger(id)).find((row) => row.kind === 'adjust');
    expect(adjust?.note).toMatch(/^cambio de plan: 1000(\.0000)? → 1500$/);
    // Sin grant todavía: no hay ajuste (el grant sale con el valor nuevo).
    const other = await platformTenant('plan-new', '1000');
    expect(
      await setBilling(ctx.ownerPool, {
        tenantId: other,
        mode: 'platform',
        monthlyCredits: '2000',
        by: 'test',
      }),
    ).toEqual({
      created: false,
      adjusted: null,
    });
  });

  it('los scripts de administración validan', async () => {
    const id = await platformTenant('admin-val', '10');
    await expect(
      setBilling(ctx.ownerPool, { tenantId: id, mode: 'byok', monthlyCredits: '0', by: 'test' }),
    ).rejects.toBeInstanceOf(BillingAdminError);
    await expect(
      adjustCredits(ctx.ownerPool, { tenantId: id, credits: '0', note: 'x', by: 'test' }),
    ).rejects.toBeInstanceOf(BillingAdminError);
    await expect(
      adjustCredits(ctx.ownerPool, { tenantId: id, credits: '10', note: ' ', by: 'test' }),
    ).rejects.toBeInstanceOf(BillingAdminError);
    await adjustCredits(ctx.ownerPool, { tenantId: id, credits: '-5', note: 'devolución', by: 'test' });
    expect(await balance(id)).toBe('5.0000');
  });
});

describe('12. reporte de consumo', () => {
  it('totales de créditos, costo real, cobrado, margen y corridas por proveedor y modelo', async () => {
    const id = await tenant('usage');
    await setBilling(ctx.ownerPool, { tenantId: id, mode: 'platform', monthlyCredits: '1000', by: 'test' });
    const guard = guardWith();
    for (const usd of ['0.1', '0.2']) {
      const r = await guard.reserve(id, '0.01');
      if (!r.ok) throw new Error('reserva rechazada');
      await guard.settle(id, r.reservationId, usd, RUN_ID);
    }
    const open = await guard.reserve(id, '0.01'); // queda reservada
    expect(open.ok).toBe(true);
    await adjustCredits(ctx.ownerPool, { tenantId: id, credits: '100', note: 'compra extra', by: 'test' });
    // Corridas del playground (no necesitan conversación): dos de un modelo y una estimada de otro.
    await ctx.ownerPool.query(
      `INSERT INTO ai_playground_runs (tenant_id, prompt_version, provider, model, billing_mode, cost_usd, cost_source, decision)
       VALUES ($1, 'v2', 'openrouter', 'm/uno', 'platform', 0.1, 'provider', 'replied'),
              ($1, 'v2', 'openrouter', 'm/uno', 'platform', 0.2, 'provider', 'replied'),
              ($1, 'v2', 'anthropic', 'm/dos', 'byok', 0.05, 'estimated', 'replied')`,
      [id],
    );
    const report = await withTenantTransaction(db.db, { tenantId: id }, async (tx) =>
      new AiUsageService().report(tx, await monthOf(tx)),
    );
    // 0,3 USD × 1,5 = 450 créditos usados; reservado 15; saldo 1000 + 100 − 450 − 15.
    expect(report.credits).toEqual({
      granted: '1000.0000',
      adjusted: '100.0000',
      used: '450.0000',
      reserved: '15.0000',
      balance: '635.0000',
    });
    expect(report.costUsd).toBe('0.30000000');
    expect(report.chargedUsd).toBe('0.45000000');
    expect(report.marginUsd).toBe('0.15000000');
    expect(report.byModel).toEqual([
      {
        source: 'playground',
        provider: 'openrouter',
        model: 'm/uno',
        billingMode: 'platform',
        costSource: 'provider',
        runs: 2,
        costUsd: '0.30000000',
      },
      {
        source: 'playground',
        provider: 'anthropic',
        model: 'm/dos',
        billingMode: 'byok',
        costSource: 'estimated',
        runs: 1,
        costUsd: '0.05000000',
      },
    ]);
  });
});

const ALLOWED_LOG_KEYS = [
  'msg',
  'tenantId',
  'period',
  'level',
  'usedPct',
  'configured',
  'tenants',
  'granted',
  'released',
  'code',
];

describe('13. logs', () => {
  it('sin datos personales: solo empresa, período, porcentajes y códigos', () => {
    const billingLines = logged.filter((line) => line.includes('ai-billing'));
    expect(billingLines.length).toBeGreaterThan(0);
    for (const line of billingLines) {
      expect(line).not.toMatch(/\+?549\d{6,}/);
      expect(line).not.toMatch(/@example\.test/);
      const [entry] = JSON.parse(line) as [Record<string, unknown>];
      for (const key of Object.keys(entry)) expect(ALLOWED_LOG_KEYS).toContain(key);
    }
  });
});
