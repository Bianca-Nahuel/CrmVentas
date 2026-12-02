// AiBudgetGuard real (tarea 008): créditos mensuales por empresa en modo platform y tope diario de la
// plataforma. Cada operación es su propia transacción de ventas_app con la empresa activa y un lock por
// empresa (pg_advisory_xact_lock): con corridas en paralelo, el consumo nunca supera el saldo más una sola
// corrida (la que se pasa de su estimación).
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ENV } from '../../config/config.module.js';
import type { Env } from '../../config/env.js';
import { APP_DB, type AppDatabase } from '../../db/database.module.js';
import { withTenantTransaction, type AppTx } from '../../db/tenant-context.js';
import type { AiBudgetGuard, ReserveResult } from '../llm/budget-guard.js';
import {
  creditsFor,
  currentPeriod,
  loadBilling,
  lockTenantBudget,
  periodTotals,
  recordAlerts,
} from './ledger.js';

@Injectable()
export class CreditBudgetGuard implements AiBudgetGuard {
  private readonly logger = new Logger('AiBudget');
  /** Día UTC del último log del tope global (uno por día y por proceso, no uno por mensaje). */
  private capLoggedDay: string | null = null;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(APP_DB) private readonly database: AppDatabase,
  ) {}

  async reserve(tenantId: string, estimateUsd: string): Promise<ReserveResult> {
    return withTenantTransaction(this.database.db, { tenantId }, async (tx) => {
      await lockTenantBudget(tx, tenantId);
      // Sin fila: platform con 0 créditos. Nunca "ilimitado por defecto".
      const billing = await loadBilling(tx);
      if (!billing) {
        this.logger.warn({ msg: 'ai-billing: empresa sin configuración de facturación', tenantId });
        return { ok: false, reason: 'no_credits' };
      }
      // Modo byok (tarea 009): no consume créditos ni bloquea todavía. Settle y release no encuentran la
      // reserva en el libro y no hacen nada.
      if (billing.billingMode === 'byok') return { ok: true, reservationId: randomUUID() };

      if (await this.platformCapReached(tx)) return { ok: false, reason: 'platform_cap' };

      // Por si el trabajo horario todavía no dio el grant de este mes (idempotente).
      await tx.execute(sql`SELECT ai_billing_grant_current(${tenantId}::uuid)`);
      const period = await currentPeriod(tx);
      const totals = await periodTotals(tx, period);
      const needed = await tx.execute<{ needed: string; enough: boolean }>(sql`
        SELECT n.needed::text AS needed, (${totals.balance}::numeric >= n.needed) AS enough
        FROM (SELECT ${creditsFor(estimateUsd, billing.markup)} AS needed) n
      `);
      const { needed: credits, enough } = needed.rows[0]!;
      if (billing.hardLimit && !enough) {
        await this.alert(tx, tenantId, period, billing.alertThresholdPct, true);
        return { ok: false, reason: 'no_credits' };
      }
      const inserted = await tx.execute<{ reservation_id: string }>(sql`
        INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, reservation_id, created_by)
        VALUES (${tenantId}::uuid, ${period}::date, 'reserve', -${credits}::numeric, uuidv7(), 'system')
        RETURNING reservation_id
      `);
      return { ok: true, reservationId: inserted.rows[0]!.reservation_id };
    });
  }

  async settle(tenantId: string, reservationId: string, actualUsd: string, aiRunId: string): Promise<void> {
    await withTenantTransaction(this.database.db, { tenantId }, async (tx) => {
      await lockTenantBudget(tx, tenantId);
      const reservation = await this.findReservation(tx, reservationId);
      if (!reservation) return; // byok, o una reserva de otra empresa (la RLS no la deja ver).
      // Si el costo real supera la reserva se registra igual: el saldo puede quedar negativo y la próxima
      // reserve rechaza. Idempotente por ai_credit_ledger_settle_unique.
      await tx.execute(sql`
        INSERT INTO ai_credit_ledger
          (tenant_id, period, kind, credits, usd_cost, reservation_id, ai_run_id, created_by)
        VALUES (${tenantId}::uuid, ${reservation.period}::date, 'settle',
                -${creditsFor(actualUsd, reservation.markup)}, ${actualUsd}::numeric,
                ${reservationId}::uuid, ${aiRunId}::uuid, 'system')
        ON CONFLICT (reservation_id) WHERE kind = 'settle' DO NOTHING
      `);
      await this.alert(tx, tenantId, reservation.period, reservation.alertThresholdPct, false);
    });
  }

  async release(tenantId: string, reservationId: string): Promise<void> {
    await withTenantTransaction(this.database.db, { tenantId }, async (tx) => {
      await lockTenantBudget(tx, tenantId);
      const reservation = await this.findReservation(tx, reservationId);
      if (!reservation || reservation.closed) return;
      await tx.execute(sql`
        INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, reservation_id, created_by)
        VALUES (${tenantId}::uuid, ${reservation.period}::date, 'release', 0, ${reservationId}::uuid, 'system')
        ON CONFLICT (reservation_id) WHERE kind = 'release' DO NOTHING
      `);
    });
  }

  /** Tope diario de toda la plataforma (UTC). Sin AI_PLATFORM_DAILY_USD_CAP, la IA en modo platform no corre. */
  private async platformCapReached(tx: AppTx): Promise<boolean> {
    const cap = this.env.AI_PLATFORM_DAILY_USD_CAP;
    let reached = true;
    if (cap !== undefined) {
      const result = await tx.execute<{ reached: boolean }>(
        sql`SELECT coalesce(ai_platform_spend_today() >= ${String(cap)}::numeric, true) AS reached`,
      );
      reached = result.rows[0]!.reached;
    }
    if (reached) {
      const day = new Date().toISOString().slice(0, 10);
      if (this.capLoggedDay !== day) {
        this.capLoggedDay = day;
        this.logger.error({
          msg: 'ai-billing: tope diario de la plataforma alcanzado, IA cortada hasta mañana (UTC)',
          configured: cap !== undefined,
        });
      }
    }
    return reached;
  }

  private async findReservation(tx: AppTx, reservationId: string) {
    const result = await tx.execute<{
      period: string;
      markup: string;
      alert_threshold_pct: number;
      closed: boolean;
    }>(sql`
      SELECT to_char(r.period, 'YYYY-MM-DD') AS period, b.markup::text, b.alert_threshold_pct,
             EXISTS (
               SELECT 1 FROM ai_credit_ledger c
               WHERE c.reservation_id = r.reservation_id AND c.kind IN ('settle', 'release')
             ) AS closed
      FROM ai_credit_ledger r
      JOIN tenant_ai_billing b ON b.tenant_id = r.tenant_id
      WHERE r.kind = 'reserve' AND r.reservation_id = ${reservationId}::uuid
    `);
    const row = result.rows[0];
    return row
      ? {
          period: row.period,
          markup: row.markup,
          alertThresholdPct: row.alert_threshold_pct,
          closed: row.closed,
        }
      : null;
  }

  private async alert(tx: AppTx, tenantId: string, period: string, threshold: number, exhausted: boolean) {
    const alerts = await recordAlerts(tx, period, threshold, { exhausted });
    for (const alert of alerts) {
      // Sin datos personales: empresa, período y porcentaje.
      this.logger.warn({ msg: 'ai-billing: aviso de consumo', tenantId, period, ...alert });
    }
  }
}
