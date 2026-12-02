// Reporte de consumo de la IA por empresa y mes (tarea 008). Recibe la transacción de quien lo llama (con
// la empresa activa). Dos vistas:
// - report(): la de la plataforma (npm run ai:usage), con el costo real en USD y el margen;
// - forTenant(): la del owner en el panel (GET /api/usage, tarea 028), solo con créditos.
import { BadRequestException, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { AppTx } from '../../db/tenant-context.js';
import { CREDIT_USD, creditsFor, loadBilling, periodTotals, type BillingRow } from './ledger.js';
import { USAGE_MONTHS, type TenantUsage } from './usage.contracts.js';

export interface UsageBreakdownRow {
  /** agent (ai_runs), playground, review (analista de calidad) o digest (resumen semanal). */
  source: 'agent' | 'playground' | 'review' | 'digest';
  /** Las revisiones no guardan el proveedor. */
  provider: string | null;
  model: string | null;
  billingMode: string | null;
  costSource: string | null;
  runs: number;
  costUsd: string;
}

export interface UsageReport {
  month: string;
  billing: BillingRow | null;
  credits: {
    granted: string;
    adjusted: string;
    used: string;
    reserved: string;
    balance: string;
  };
  /** Costo real que pagamos (settle del libro, solo modo platform). */
  costUsd: string;
  /** Lo que cobramos en créditos, pasado a USD, y la diferencia con el costo. */
  chargedUsd: string;
  marginUsd: string;
  byModel: UsageBreakdownRow[];
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Corridas del mes (en la zona horaria de la empresa) de todos los orígenes que cuestan: el agente, el
 * playground, las revisiones del analista y los resúmenes semanales. CTE `runs` filtrada por el período.
 */
function monthRuns(period: string) {
  return sql`
    bounds AS (
      SELECT (${period}::date::timestamp AT TIME ZONE t.timezone) AS from_at,
             ((${period}::date + interval '1 month')::timestamp AT TIME ZONE t.timezone) AS to_at
      FROM tenants t WHERE t.id = app_tenant_id()
    ),
    -- El rango va dentro de cada rama, así cada tabla usa su índice por fecha.
    runs AS (
      SELECT 'agent' AS source, provider, model, billing_mode, cost_source, cost_usd FROM ai_runs, bounds b
      WHERE created_at >= b.from_at AND created_at < b.to_at AND model IS NOT NULL
      UNION ALL
      SELECT 'playground', provider, model, billing_mode, cost_source, cost_usd FROM ai_playground_runs, bounds b
      WHERE created_at >= b.from_at AND created_at < b.to_at AND model IS NOT NULL
      UNION ALL
      SELECT 'review', NULL, model, NULL, NULL, cost_usd FROM conversation_reviews, bounds b
      WHERE created_at >= b.from_at AND created_at < b.to_at
      UNION ALL
      SELECT 'digest', NULL, model, NULL, NULL, cost_usd FROM review_digests, bounds b
      WHERE created_at >= b.from_at AND created_at < b.to_at
    )`;
}

/** Mes YYYY-MM corrido `delta` meses. */
function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const index = year * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

@Injectable()
export class AiUsageService {
  /** month: YYYY-MM, en la zona horaria de la empresa. */
  async report(tx: AppTx, month: string): Promise<UsageReport> {
    if (!MONTH.test(month)) throw new Error('El mes tiene que ser YYYY-MM');
    const period = `${month}-01`;
    const billing = await loadBilling(tx);
    const totals = await periodTotals(tx, period);
    const money = await tx.execute<{ charged_usd: string; margin_usd: string }>(sql`
      SELECT round(${totals.used}::numeric * ${CREDIT_USD}::numeric, 8)::text AS charged_usd,
             round(${totals.used}::numeric * ${CREDIT_USD}::numeric - ${totals.usdCost}::numeric, 8)::text AS margin_usd
    `);
    // Corridas del mes, con o sin costo.
    const rows = await tx.execute<{
      source: UsageBreakdownRow['source'];
      provider: string | null;
      model: string | null;
      billing_mode: string | null;
      cost_source: string | null;
      runs: number;
      cost_usd: string;
    }>(sql`
      WITH ${monthRuns(period)}
      SELECT r.source, r.provider, r.model, r.billing_mode, r.cost_source,
             count(*)::int AS runs, coalesce(sum(r.cost_usd), 0)::text AS cost_usd
      FROM runs r
      GROUP BY r.source, r.provider, r.model, r.billing_mode, r.cost_source
      ORDER BY sum(r.cost_usd) DESC NULLS LAST, r.source, r.model
    `);
    return {
      month,
      billing,
      credits: {
        granted: totals.granted,
        adjusted: totals.adjusted,
        used: totals.used,
        reserved: totals.reserved,
        balance: totals.balance,
      },
      costUsd: totals.usdCost,
      chargedUsd: money.rows[0]!.charged_usd,
      marginUsd: money.rows[0]!.margin_usd,
      byModel: rows.rows.map((row) => ({
        source: row.source,
        provider: row.provider,
        model: row.model,
        billingMode: row.billing_mode,
        costSource: row.cost_source,
        runs: row.runs,
        costUsd: row.cost_usd,
      })),
    };
  }

  /**
   * Lo que ve el owner en Consumo: solo créditos (nunca USD, margen ni multiplicador). month por defecto: el
   * actual de la empresa; solo los últimos USAGE_MONTHS (si no, 400).
   */
  async forTenant(tx: AppTx, month?: string): Promise<TenantUsage> {
    const now = await tx.execute<{ month: string }>(sql`
      SELECT to_char(now() AT TIME ZONE t.timezone, 'YYYY-MM') AS month FROM tenants t WHERE t.id = app_tenant_id()
    `);
    const currentMonth = now.rows[0]!.month;
    const months = Array.from({ length: USAGE_MONTHS }, (_, i) => shiftMonth(currentMonth, -i));
    const selected = month ?? currentMonth;
    if (!months.includes(selected)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', issues: [{ path: 'month' }] });
    }
    const period = `${selected}-01`;
    const billing = await loadBilling(tx);
    const totals = await periodTotals(tx, period);
    const pct = await tx.execute<{ used_pct: string | null; assigned: string }>(sql`
      SELECT CASE WHEN a.assigned > 0 THEN round(${totals.used}::numeric * 100 / a.assigned, 1)::text END AS used_pct,
             a.assigned::text AS assigned
      FROM (SELECT ${totals.granted}::numeric + ${totals.adjusted}::numeric AS assigned) a
    `);
    const alerts = await tx.execute<{ level: 'warning' | 'exhausted'; created_at: string }>(sql`
      SELECT level, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at
      FROM ai_billing_alerts
      WHERE tenant_id = app_tenant_id() AND period = ${period}::date
      ORDER BY created_at
    `);
    // Créditos de cada grupo con el margen actual (el total que vale es el del libro).
    const markup = billing?.markup ?? null;
    const rows = await tx.execute<{
      source: TenantUsage['bySource'][number]['source'];
      model: string;
      runs: number;
      credits: string | null;
    }>(sql`
      WITH ${monthRuns(period)}
      SELECT r.source, r.model, count(*)::int AS runs,
             CASE WHEN ${markup}::numeric IS NULL THEN NULL
                  ELSE ${creditsFor(sql`coalesce(sum(r.cost_usd), 0)`, sql`${markup}::numeric`)}::text END AS credits
      FROM runs r
      GROUP BY r.source, r.model
      ORDER BY sum(r.cost_usd) DESC NULLS LAST, r.source, r.model
    `);
    return {
      month: selected,
      currentMonth,
      months,
      configured: billing !== null,
      mode: billing?.billingMode ?? null,
      hardLimit: billing?.hardLimit ?? null,
      monthlyCredits: billing?.monthlyCredits ?? null,
      alertThresholdPct: billing?.alertThresholdPct ?? null,
      credits: {
        granted: totals.granted,
        adjusted: totals.adjusted,
        assigned: pct.rows[0]!.assigned,
        used: totals.used,
        reserved: totals.reserved,
        balance: totals.balance,
      },
      usedPct: pct.rows[0]!.used_pct === null ? null : Number(pct.rows[0]!.used_pct),
      alerts: alerts.rows.map((row) => ({ level: row.level, createdAt: row.created_at })),
      bySource: rows.rows.map((row) => ({
        source: row.source,
        model: row.model,
        runs: row.runs,
        credits: row.credits,
      })),
    };
  }
}
