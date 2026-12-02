// Textos y números de Consumo (tarea 028). Funciones puras (se prueban sin TestBed).
import type { UsageBySource } from '../../api/generated';

const LOCALE = 'es-AR';

export const SOURCE_LABELS: Record<UsageBySource['source'], string> = {
  agent: 'Asistente en WhatsApp',
  playground: 'Pruebas del asistente',
  review: 'Revisiones de calidad',
  digest: 'Resúmenes semanales',
};

/** Créditos sin decimales cuando no hacen falta: "50.000", "41,2", "−10". */
export function creditsLabel(value: string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  const text = new Intl.NumberFormat(LOCALE, {
    maximumFractionDigits: Math.abs(number) < 100 ? 1 : 0,
  }).format(Math.abs(number));
  return number < 0 ? `−${text}` : text;
}

export function percentLabel(value: number | null | undefined): string {
  return value === null || value === undefined
    ? '—'
    : `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 }).format(value)} %`;
}

/** "diciembre de 2026" para un mes YYYY-MM. */
export function monthLabel(month: string): string {
  const date = new Date(`${month}-15T12:00:00Z`);
  return new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

/** Primer día del mes siguiente, legible: "1 de enero". */
export function resetLabel(month: string): string {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const next = new Date(Date.UTC(m === 12 ? year + 1 : year, m === 12 ? 0 : m, 1, 12));
  return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(next);
}

/** Fecha y hora de un aviso: "15/12, 14:05". */
export function dateTimeLabel(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export type UsageLevel = 'none' | 'ok' | 'warning' | 'exhausted';

/**
 * Estado de la barra según el porcentaje usado y el umbral de aviso de la empresa. Siempre va con texto e
 * ícono además del color.
 */
export function usageLevel(
  usedPct: number | null,
  alertThresholdPct: number | null,
  balance: string,
): UsageLevel {
  // Agotado se decide por el saldo, no por usedPct: viene redondeado a un decimal (99,96 % llega como 100).
  // Nada asignado en el mes (por ejemplo, un mes anterior al plan): none, salvo que igual se haya gastado.
  if (usedPct === null) return Number(balance) > 0 ? 'ok' : Number(balance) < 0 ? 'exhausted' : 'none';
  if (Number(balance) <= 0) return 'exhausted';
  if (usedPct >= (alertThresholdPct ?? 80)) return 'warning';
  return 'ok';
}

export const LEVEL_TEXT: Record<UsageLevel, string> = {
  none: 'Sin créditos asignados',
  ok: 'Con créditos disponibles',
  warning: 'Quedan pocos créditos',
  exhausted: 'Sin créditos',
};

export interface StatusMessage {
  tone: 'warning' | 'error';
  text: string;
}

/**
 * Qué le pasa al asistente según el estado: en presente para el mes en curso y en pasado para uno anterior,
 * y según el límite del plan (duro: deja de responder; blando: sigue).
 */
export function statusMessage(
  level: UsageLevel,
  options: { current: boolean; hardLimit: boolean | null; alertThresholdPct: number | null },
): StatusMessage | null {
  const hard = options.hardLimit !== false;
  if (level === 'none') {
    return options.current
      ? {
          tone: 'error',
          text: 'Tu plan no tiene créditos este mes: el asistente no responde y todas las conversaciones pasan a una persona.',
        }
      : null;
  }
  if (level === 'exhausted') {
    if (!options.current) {
      return {
        tone: 'error',
        text: hard
          ? 'Ese mes se terminaron los créditos: desde entonces el asistente no respondió y las conversaciones pasaron a una persona.'
          : 'Ese mes se pasaron los créditos; el plan dejó que el asistente siguiera respondiendo.',
      };
    }
    return {
      tone: 'error',
      text: hard
        ? 'Se terminaron los créditos del mes: el asistente no responde y todas las conversaciones pasan a una persona hasta que se renueven.'
        : 'Se pasaron los créditos del mes. Tu plan deja que el asistente siga respondiendo igual.',
    };
  }
  if (level === 'warning') {
    const threshold = options.alertThresholdPct ?? 80;
    if (!options.current)
      return { tone: 'warning', text: `Ese mes se usó más del ${threshold} % de los créditos.` };
    return {
      tone: 'warning',
      text: hard
        ? `Usaste más del ${threshold} % de los créditos del mes. Al llegar al 100 %, el asistente deja de responder y todo pasa a una persona.`
        : `Usaste más del ${threshold} % de los créditos del mes. Tu plan deja que el asistente siga respondiendo si se pasan.`,
    };
  }
  return null;
}

/** Ancho de la barra (0–100), aunque el uso pase el 100 %. */
export function barWidth(usedPct: number | null): number {
  if (usedPct === null) return 0;
  return Math.min(100, Math.max(0, usedPct));
}
