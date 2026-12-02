// Reporte de consumo de la IA por empresa y mes (tarea 008). Recibe la transacción de quien lo llama (con
// la empresa activa): lo usan npm run ai:usage y, más adelante, el panel dentro de la transacción del
// request. Sirve para los dos modos: en platform, los créditos del libro; en los dos, el costo real o
// estimado de cada corrida (cost_source) por proveedor y modelo.
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { AppTx } from '../../db/tenant-context.js';
import { CREDIT_USD, loadBilling, periodTotals, type BillingRow } from './ledger.js';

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
    // Corridas del mes (en la zona horaria de la empresa), con o sin costo.
    const rows = await tx.execute<{
      source: UsageBreakdownRow['source'];
      provider: string | null;
      model: string | null;
      billing_mode: string | null;
      cost_source: string | null;
      runs: number;
      cost_usd: string;
    }>(sql`
      WITH bounds AS (
        SELECT (${period}::date::timestamp AT TIME ZONE t.timezone) AS from_at,
               ((${period}::date + interval '1 month')::timestamp AT TIME ZONE t.timezone) AS to_at
        FROM tenants t WHERE t.id = app_tenant_id()
      ),
      runs AS (
        SELECT 'agent' AS source, provider, model, billing_mode, cost_source, cost_usd, created_at FROM ai_runs
        UNION ALL
        SELECT 'playground', provider, model, billing_mode, cost_source, cost_usd, created_at FROM ai_playground_runs
        UNION ALL
        SELECT 'review', NULL, model, NULL, NULL, cost_usd, created_at FROM conversation_reviews
        UNION ALL
        SELECT 'digest', NULL, model, NULL, NULL, cost_usd, created_at FROM review_digests
      )
      SELECT r.source, r.provider, r.model, r.billing_mode, r.cost_source,
             count(*)::int AS runs, coalesce(sum(r.cost_usd), 0)::text AS cost_usd
      FROM runs r, bounds b
      WHERE r.created_at >= b.from_at AND r.created_at < b.to_at AND r.model IS NOT NULL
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
}
