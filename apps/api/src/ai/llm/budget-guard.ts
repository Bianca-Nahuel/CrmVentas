import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';

/**
 * Control de gasto antes y después de cada llamada al modelo. La implementación real es CreditBudgetGuard
 * (tarea 008, apps/api/src/ai/billing/); NoopBudgetGuard queda para los tests que arman un servicio a mano.
 */
export const AI_BUDGET_GUARD = Symbol('AI_BUDGET_GUARD');

export type ReserveResult =
  { ok: true; reservationId: string } | { ok: false; reason: 'no_credits' | 'platform_cap' | 'byok_budget' };

export interface AiBudgetGuard {
  /** Antes de llamar: reserva la estimación (tokens de entrada aproximados + maxOutputTokens × precio). */
  reserve(tenantId: string, estimateUsd: string): Promise<ReserveResult>;
  /**
   * Después de una llamada con costo (aunque la salida haya sido inválida). aiRunId es de ai_runs, de
   * ai_playground_runs (tarea 027) o de una revisión del analista (tarea 026): por eso no tiene FK.
   * Lleva la empresa porque el libro de créditos tiene RLS.
   */
  settle(tenantId: string, reservationId: string, actualUsd: string, aiRunId: string): Promise<void>;
  /** Si la llamada falló sin costo conocido. */
  release(tenantId: string, reservationId: string): Promise<void>;
}

/** No bloquea nada: solo para tests que no prueban el control de gasto. */
@Injectable()
export class NoopBudgetGuard implements AiBudgetGuard {
  async reserve(): Promise<ReserveResult> {
    return { ok: true, reservationId: randomUUID() };
  }

  async settle(): Promise<void> {}

  async release(): Promise<void> {}
}
