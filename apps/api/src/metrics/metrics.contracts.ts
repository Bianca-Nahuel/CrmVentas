// Contrato HTTP de Métricas comerciales (tarea 029): el embudo de ventas. Rendimiento (tarea 026) es cómo
// trabaja el equipo; esto es qué pasa con los interesados. Sin datos personales: solo conteos, SKUs y nombres
// de productos y números.
import { z } from 'zod';
import type { ApiRoute } from '../http/api-route.js';

export const METRICS_WEEK_RANGES = ['4', '8', '12', '26'] as const;
export const CLOSE_OUTCOMES = [
  'sold',
  'not_sold',
  'no_response',
  'not_a_lead',
  'other',
  'auto_inactive',
] as const;

const day = z.iso.date();

export const salesQuerySchema = z
  .object({
    weeks: z.enum(METRICS_WEEK_RANGES).optional(),
    channelId: z.uuid().optional(),
  })
  .strict();
export type SalesQuery = z.infer<typeof salesQuerySchema>;

/** Los pasos del embudo sobre los leads abiertos en el período, con su estado de hoy. */
const funnelSchema = z
  .object({
    leads: z.number().int(),
    /** Nivel máximo tibio o caliente. */
    qualified: z.number().int(),
    hot: z.number().int(),
    handedOff: z.number().int(),
    sold: z.number().int(),
    /** Porcentajes (un decimal) sobre los leads; null sin leads. */
    qualifiedPct: z.number().nullable(),
    hotPct: z.number().nullable(),
    handedOffPct: z.number().nullable(),
    conversionPct: z.number().nullable(),
  })
  .meta({ id: 'SalesFunnel' });

export const salesMetricsSchema = z
  .object({
    timezone: z.string(),
    weeks: z.array(day),
    channels: z.array(
      z
        .object({ id: z.uuid(), name: z.string(), phoneNumber: z.string().nullable() })
        .meta({ id: 'SalesChannelRef' }),
    ),
    totals: funnelSchema,
    /** Conversaciones de la bandeja "otros" del período (no son leads). */
    otherConversations: z.number().int(),
    byWeek: z.array(z.object({ weekStart: day, funnel: funnelSchema }).meta({ id: 'SalesWeek' })),
    byChannel: z.array(
      z.object({ channelId: z.uuid(), funnel: funnelSchema }).meta({ id: 'SalesByChannel' }),
    ),
    /** Cómo terminaron los leads del período que ya se cerraron. */
    outcomes: z
      .object({
        closed: z.number().int(),
        open: z.number().int(),
        ...Object.fromEntries(CLOSE_OUTCOMES.map((key) => [key, z.number().int()])),
      } as Record<'closed' | 'open' | (typeof CLOSE_OUTCOMES)[number], z.ZodNumber>)
      .meta({ id: 'SalesOutcomes' }),
    /** Motivo de la primera derivación (código; el panel lo traduce). */
    handoffReasons: z.array(
      z.object({ reason: z.string(), count: z.number().int() }).meta({ id: 'SalesHandoffReason' }),
    ),
    /** Productos que el asistente citó o abrió, en cuántas conversaciones (top 10). */
    topProducts: z.array(
      z
        .object({ sku: z.string(), name: z.string().nullable(), conversations: z.number().int() })
        .meta({ id: 'SalesTopProduct' }),
    ),
  })
  .meta({ id: 'SalesMetrics' });
export type SalesMetrics = z.infer<typeof salesMetricsSchema>;
export type SalesFunnel = z.infer<typeof funnelSchema>;

export const metricsRoutes: ApiRoute[] = [
  {
    method: 'get',
    path: '/metrics/sales',
    operationId: 'getSalesMetrics',
    summary: 'Embudo de ventas: leads, calificados, calientes, derivados y ventas por semana y número',
    query: salesQuerySchema,
    response: salesMetricsSchema,
  },
];
