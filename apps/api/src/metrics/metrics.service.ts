// Métricas comerciales (tarea 029). Todo sale de conversation_metrics (que el viewer puede leer, 0023/0024) y
// de metrics_top_products() (0032): nunca de conversations, messages ni ai_runs directo, que tienen datos de
// los clientes. Cohorte: los leads abiertos en el período (hora local de la empresa), con su estado de hoy.
import { Injectable } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import { localTime } from '../ai/reply/business-hours.js';
import type { AppTx } from '../db/tenant-context.js';
import { mondayOf, resolveWeeks } from '../performance/performance.service.js';
import { CLOSE_OUTCOMES, type SalesFunnel, type SalesMetrics, type SalesQuery } from './metrics.contracts.js';

const DEFAULT_WEEKS = 8;
const TOP_PRODUCTS = 10;

type FunnelRow = {
  grp: string;
  leads: number;
  qualified: number;
  hot: number;
  handed_off: number;
  sold: number;
};

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : null);

function funnel(row: Omit<FunnelRow, 'grp'> | undefined): SalesFunnel {
  const leads = row?.leads ?? 0;
  const qualified = row?.qualified ?? 0;
  const hot = row?.hot ?? 0;
  const handedOff = row?.handed_off ?? 0;
  const sold = row?.sold ?? 0;
  return {
    leads,
    qualified,
    hot,
    handedOff,
    sold,
    qualifiedPct: pct(qualified, leads),
    hotPct: pct(hot, leads),
    handedOffPct: pct(handedOff, leads),
    conversionPct: pct(sold, leads),
  };
}

@Injectable()
export class MetricsService {
  async sales(tx: AppTx, query: SalesQuery): Promise<SalesMetrics> {
    const tz = await tx.execute<{ timezone: string }>(
      sql`SELECT timezone FROM tenants WHERE id = app_tenant_id()`,
    );
    const timezone = tz.rows[0]!.timezone;
    const today = localTime(new Date(), timezone).date;
    const count = Number(query.weeks ?? DEFAULT_WEEKS);
    const to = mondayOf(today);
    const from = new Date(Date.parse(`${to}T00:00:00Z`) - (count - 1) * 7 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const weeks = resolveWeeks({ from, to }, today);

    const start = sql`((${weeks[0]}::date)::timestamp AT TIME ZONE ${timezone})`;
    const end = sql`(((${weeks.at(-1)}::date) + 7)::timestamp AT TIME ZONE ${timezone})`;
    const channelFilter = query.channelId ? sql`cm.channel_id = ${query.channelId}` : sql`true`;
    // Cohorte del período (todas las bandejas); los leads son los de ventas.
    const cohort = sql`cm.opened_at >= ${start} AND cm.opened_at < ${end} AND ${channelFilter}`;

    const channels = await tx.execute<{ id: string; name: string; phone_number: string | null }>(
      sql`SELECT id, name, phone_number FROM channels ORDER BY name, id`,
    );

    const funnelRows = (group: SQL) =>
      tx.execute<FunnelRow>(sql`
        SELECT ${group} AS grp,
          count(*)::int AS leads,
          count(*) FILTER (WHERE cm.lead_tier_peak IN ('warm', 'hot'))::int AS qualified,
          count(*) FILTER (WHERE cm.lead_tier_peak = 'hot')::int AS hot,
          count(*) FILTER (WHERE cm.handed_off_at IS NOT NULL)::int AS handed_off,
          count(*) FILTER (WHERE cm.close_outcome = 'sold')::int AS sold
        FROM conversation_metrics cm
        WHERE ${cohort} AND cm.inbox = 'sales'
        GROUP BY 1
      `);
    const totals = await funnelRows(sql`'all'`);
    const byWeek = await funnelRows(
      sql`to_char(date_trunc('week', cm.opened_at AT TIME ZONE ${timezone}), 'YYYY-MM-DD')`,
    );
    const byChannel = await funnelRows(sql`cm.channel_id::text`);

    const other = await tx.execute<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM conversation_metrics cm WHERE ${cohort} AND cm.inbox = 'other'
    `);
    const outcomes = await tx.execute<{ outcome: string | null; n: number }>(sql`
      SELECT cm.close_outcome AS outcome, count(*)::int AS n
      FROM conversation_metrics cm
      WHERE ${cohort} AND cm.inbox = 'sales'
      GROUP BY 1
    `);
    const reasons = await tx.execute<{ reason: string; n: number }>(sql`
      SELECT cm.handoff_reason AS reason, count(*)::int AS n
      FROM conversation_metrics cm
      WHERE ${cohort} AND cm.inbox = 'sales' AND cm.handoff_reason IS NOT NULL
      GROUP BY 1
      ORDER BY 2 DESC, 1
    `);
    const products = await tx.execute<{ sku: string; name: string | null; conversations: number }>(sql`
      SELECT p.sku, cp.name, p.conversations
      FROM metrics_top_products(${start}, ${end}, ${query.channelId ?? null}::uuid, ${TOP_PRODUCTS}) p
      LEFT JOIN catalog_products cp ON cp.sku = p.sku
      ORDER BY p.conversations DESC, p.sku
    `);

    const outcomeCounts = Object.fromEntries(CLOSE_OUTCOMES.map((key) => [key, 0])) as Record<
      (typeof CLOSE_OUTCOMES)[number],
      number
    >;
    let open = 0;
    for (const row of outcomes.rows) {
      if (row.outcome === null) open += row.n;
      else if (row.outcome in outcomeCounts)
        outcomeCounts[row.outcome as (typeof CLOSE_OUTCOMES)[number]] = row.n;
    }
    const closed = Object.values(outcomeCounts).reduce((total, n) => total + n, 0);
    const weekMap = new Map(byWeek.rows.map((row) => [row.grp, row]));
    const channelMap = new Map(byChannel.rows.map((row) => [row.grp, row]));
    const shown = channels.rows.filter((row) => !query.channelId || row.id === query.channelId);

    return {
      timezone,
      weeks,
      channels: channels.rows.map((row) => ({ id: row.id, name: row.name, phoneNumber: row.phone_number })),
      totals: funnel(totals.rows[0]),
      otherConversations: other.rows[0]?.n ?? 0,
      byWeek: weeks.map((weekStart) => ({ weekStart, funnel: funnel(weekMap.get(weekStart)) })),
      byChannel: shown.map((row) => ({ channelId: row.id, funnel: funnel(channelMap.get(row.id)) })),
      outcomes: { closed, open, ...outcomeCounts },
      handoffReasons: reasons.rows.map((row) => ({ reason: row.reason, count: row.n })),
      topProducts: products.rows.map((row) => ({
        sku: row.sku,
        name: row.name,
        conversations: row.conversations,
      })),
    };
  }
}
