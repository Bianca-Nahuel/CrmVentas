// Trabajo horario de los créditos (tarea 008). Mismo patrón que performance-daily: pg-boss corre sin su
// programador, así que cada instancia de la API encola ai-billing-hourly al arrancar y cada hora con
// singletonSeconds de una hora (queda uno por hora para todo el sistema). Por cada empresa activa:
// - el grant del mes en su zona horaria (el primer día del mes, a la hora en que pase el trabajo);
// - libera las reservas huérfanas (el proceso se cayó entre reserve y settle).
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { ENV } from '../../config/config.module.js';
import type { Env } from '../../config/env.js';
import { APP_DB, type AppDatabase } from '../../db/database.module.js';
import { withTenantTransaction } from '../../db/tenant-context.js';
import { errorCode } from '../../jobs/error-code.js';
import { BOSS, QUEUES } from '../../jobs/jobs.module.js';
import { lockTenantBudget, releaseOrphans } from './ledger.js';

const HOUR_SECONDS = 3600;

@Injectable()
export class BillingHourlyWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('AiBillingHourly');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(APP_DB) private readonly database: AppDatabase,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.AI_BILLING_JOBS_ENABLED) return;
    await this.boss.work(QUEUES.aiBillingHourly, { localConcurrency: 1 }, async () => {
      await this.run();
    });
    await this.schedule();
    this.timer = setInterval(() => void this.schedule(), HOUR_SECONDS * 1000);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async schedule(): Promise<void> {
    try {
      await this.boss.send(QUEUES.aiBillingHourly, {}, { singletonSeconds: HOUR_SECONDS });
    } catch (error) {
      this.logger.warn({ msg: 'ai-billing-hourly: no se pudo encolar', code: errorCode(error) });
    }
  }

  /** Todas las empresas activas, una transacción por empresa: si falla una, siguen las otras. */
  async run(): Promise<{ tenants: number; granted: number; released: number }> {
    const tenants = await this.database.db.execute<{ id: string }>(
      sql`SELECT id FROM active_tenant_ids() AS id`,
    );
    let granted = 0;
    let released = 0;
    for (const { id } of tenants.rows) {
      try {
        const result = await this.runTenant(id);
        if (result.granted) granted++;
        released += result.released;
      } catch (error) {
        this.logger.warn({ msg: 'ai-billing-hourly', tenantId: id, code: errorCode(error) });
      }
    }
    this.logger.log({ msg: 'ai-billing-hourly', tenants: tenants.rows.length, granted, released });
    return { tenants: tenants.rows.length, granted, released };
  }

  async runTenant(tenantId: string, orphanMinutes?: number): Promise<{ granted: boolean; released: number }> {
    return withTenantTransaction(this.database.db, { tenantId }, async (tx) => {
      await lockTenantBudget(tx, tenantId);
      const grant = await tx.execute<{ granted: boolean }>(
        sql`SELECT ai_billing_grant_current(${tenantId}::uuid) AS granted`,
      );
      const released = await releaseOrphans(tx, orphanMinutes);
      return { granted: grant.rows[0]!.granted, released };
    });
  }
}
