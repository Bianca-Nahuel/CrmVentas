// Textos y números de Métricas comerciales (tarea 029). Funciones puras (se prueban sin TestBed).
import type { SalesFunnel, SalesOutcomes } from '../../api/generated';

const LOCALE = 'es-AR';

export const WEEK_RANGES = ['4', '8', '12', '26'] as const;
export type WeekRange = (typeof WEEK_RANGES)[number];

export function countLabel(value: number): string {
  return new Intl.NumberFormat(LOCALE).format(value);
}

export function percentLabel(value: number | null | undefined): string {
  return value === null || value === undefined
    ? '—'
    : `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 }).format(value)} %`;
}

/** Los pasos del embudo, en orden, con su texto. */
export const FUNNEL_STEPS = [
  { key: 'leads', pct: null, label: 'Leads', hint: 'Escribieron a ventas en el período' },
  { key: 'qualified', pct: 'qualifiedPct', label: 'Calificados', hint: 'Llegaron a tibio o caliente' },
  { key: 'hot', pct: 'hotPct', label: 'Calientes', hint: 'Llegaron a caliente' },
  { key: 'handedOff', pct: 'handedOffPct', label: 'Derivados', hint: 'El asistente los pasó a una persona' },
  { key: 'sold', pct: 'conversionPct', label: 'Ventas', hint: 'Cerrados con venta' },
] as const satisfies readonly {
  key: keyof SalesFunnel;
  pct: keyof SalesFunnel | null;
  label: string;
  hint: string;
}[];

/** Ancho de la barra de un paso, relativo a los leads (0–100). */
export function stepWidth(value: number, leads: number): number {
  if (leads <= 0) return 0;
  return Math.max(0, Math.min(100, (value / leads) * 100));
}

export const OUTCOME_LABELS: Record<Exclude<keyof SalesOutcomes, 'closed' | 'open'>, string> = {
  sold: 'Venta',
  not_sold: 'No compró',
  no_response: 'Dejó de responder',
  not_a_lead: 'No era un interesado',
  other: 'Otro motivo',
  auto_inactive: 'Cerrada por inactividad',
};

const REASON_LABELS: Record<string, string> = {
  asks_human: 'Pidió hablar con una persona',
  availability: 'Consultó disponibilidad o stock',
  payment_or_reservation: 'Quiso pagar o reservar',
  price_negotiation: 'Quiso negociar el precio',
  complaint: 'Hizo un reclamo',
  frustration: 'Se mostró molesto',
  cannot_answer: 'El asistente no tenía la respuesta',
  qualified: 'Calificó con todos los datos',
  hot_turns: 'Siguió caliente sin completar los datos',
  max_turns: 'Llegó al máximo de preguntas',
  after_hours: 'Escribió fuera de horario',
  model: 'Lo decidió el asistente',
  invalid_output: 'Error del asistente',
  no_credits: 'Sin créditos de IA',
  platform_cap: 'Límite diario de la plataforma',
  byok_budget: 'Se agotó el presupuesto propio de IA',
  unsupported_media: 'Mandó audio, foto o archivo',
  'blocked:suggestion_limit': 'Llegó al máximo de sugerencias',
};

/**
 * Motivo de derivación legible. Los propios de la empresa ("custom_obra_grande") se muestran con su nombre;
 * los que terminan en ":incompleto" o ":idioma", con la aclaración.
 */
export function reasonLabel(reason: string): string {
  const [base = '', suffix] = reason.split(':', 2);
  if (reason in REASON_LABELS) return REASON_LABELS[reason]!;
  if (base === 'blocked') return 'Respuesta frenada por un control';
  const main =
    REASON_LABELS[base] ??
    (base.startsWith('custom_') ? `Regla propia: ${base.slice(7).replaceAll('_', ' ')}` : base);
  if (suffix === 'incompleto') return `${main} (sin todos los datos)`;
  if (suffix === 'idioma') return `${main} (otro idioma)`;
  return main;
}
