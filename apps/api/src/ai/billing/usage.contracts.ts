// Contrato HTTP de Consumo (tarea 028): lo que ve el owner en el panel. Solo créditos: nunca el costo real
// en USD, el margen ni el multiplicador (esos quedan para npm run ai:usage, de la plataforma).
import { z } from 'zod';
import type { ApiRoute } from '../../http/api-route.js';

/** Meses que se pueden consultar, incluido el actual (en la zona horaria de la empresa). */
export const USAGE_MONTHS = 12;

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM');
// Créditos como texto decimal (numeric de la base, 4 decimales): sin floats.
const credits = z.string().regex(/^-?\d+(\.\d+)?$/);

export const usageQuerySchema = z.object({ month: month.optional() }).strict();
export type UsageQuery = z.infer<typeof usageQuerySchema>;

export const USAGE_SOURCES = ['agent', 'playground', 'review', 'digest'] as const;

export const tenantUsageSchema = z
  .object({
    month,
    currentMonth: month,
    /** Los meses que se pueden elegir, del más nuevo al más viejo. */
    months: z.array(month),
    /** Sin plan configurado, la IA de la empresa no corre. */
    configured: z.boolean(),
    mode: z.enum(['platform', 'byok']).nullable(),
    hardLimit: z.boolean().nullable(),
    monthlyCredits: credits.nullable(),
    alertThresholdPct: z.number().int().nullable(),
    credits: z
      .object({
        granted: credits,
        adjusted: credits,
        /** granted + adjusted: la base del porcentaje. */
        assigned: credits,
        used: credits,
        reserved: credits,
        balance: credits,
      })
      .meta({ id: 'UsageCredits' }),
    /** Usado sobre asignado + ajustes (0–100+, un decimal); null si no hay nada asignado. */
    usedPct: z.number().nullable(),
    alerts: z.array(
      z
        .object({ level: z.enum(['warning', 'exhausted']), createdAt: z.iso.datetime({ offset: true }) })
        .meta({ id: 'UsageAlert' }),
    ),
    bySource: z.array(
      z
        .object({
          source: z.enum(USAGE_SOURCES),
          model: z.string(),
          runs: z.number().int(),
          /** Créditos de esas corridas con el margen actual; null sin plan configurado. */
          credits: credits.nullable(),
        })
        .meta({ id: 'UsageBySource' }),
    ),
  })
  .meta({ id: 'TenantUsage' });
export type TenantUsage = z.infer<typeof tenantUsageSchema>;

export const usageRoutes: ApiRoute[] = [
  {
    method: 'get',
    path: '/usage',
    operationId: 'getUsage',
    summary: 'Consumo de créditos de IA de la empresa en un mes (solo el owner)',
    query: usageQuerySchema,
    response: tenantUsageSchema,
  },
];
