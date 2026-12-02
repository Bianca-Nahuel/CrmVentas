// Créditos y control de gasto de la IA (tarea 008). Los permisos, la RLS, las funciones y la cola están en
// la migración 0030. Ninguna de estas tablas se edita desde la app:
// - tenant_ai_billing: ventas_app solo SELECT; la cambia un administrador con npm run admin:billing.
// - ai_credit_ledger: solo de agregado; ventas_app inserta reserve/settle/release y nada más.
// - ai_billing_alerts: un aviso por empresa, período y nivel.
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from './auth.js';

// Sin fila = platform con 0 créditos (la IA no corre). Nunca "ilimitado por defecto".
export const tenantAiBilling = pgTable(
  'tenant_ai_billing',
  {
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    billingMode: text('billing_mode').notNull().default('platform'),
    monthlyCredits: numeric('monthly_credits', { precision: 14, scale: 4 }).notNull().default('0'),
    // Créditos cobrados por cada crédito de costo (1 crédito = USD 0,001 de costo del modelo).
    markup: numeric('markup', { precision: 6, scale: 3 }).notNull().default('1.5'),
    alertThresholdPct: smallint('alert_threshold_pct').notNull().default(80),
    // false: avisa pero deja seguir pasado el 100 % (el tope global de la plataforma sigue valiendo).
    hardLimit: boolean('hard_limit').notNull().default(true),
    // Quién la cambió por última vez (el script de administración no tiene usuario de la app).
    updatedBy: text('updated_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('tenant_ai_billing_mode_check', sql`${t.billingMode} IN ('platform', 'byok')`),
    check('tenant_ai_billing_credits_check', sql`${t.monthlyCredits} >= 0`),
    check('tenant_ai_billing_markup_check', sql`${t.markup} > 0 AND ${t.markup} <= 10`),
    check('tenant_ai_billing_alert_check', sql`${t.alertThresholdPct} BETWEEN 1 AND 99`),
    check('tenant_ai_billing_updated_by_check', sql`length(${t.updatedBy}) BETWEEN 1 AND 120`),
  ],
);

// Libro de créditos. El saldo de un período es la suma de grant + adjust + settle más las reservas que
// todavía no tienen settle ni release. Cada fila tiene el signo de lo que hace con el saldo:
// - grant (+): asignación mensual; una por período.
// - adjust (±): compra extra, corrección o cambio de plan a mitad de mes; siempre con nota.
// - reserve (−): estimación antes de llamar al modelo; cuenta solo mientras está abierta.
// - settle (−): consumo real (usd_cost × margen en créditos); cierra la reserva.
// - release (0): cierra la reserva sin consumo (falló sin costo, o la liberó el trabajo de huérfanas).
export const aiCreditLedger = pgTable(
  'ai_credit_ledger',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    // Primer día del mes, en la zona horaria de la empresa.
    period: date('period').notNull(),
    kind: text('kind').notNull(),
    credits: numeric('credits', { precision: 14, scale: 4 }).notNull(),
    // Misma escala que ai_runs.cost_usd: con 6 decimales se perdería el costo de los turnos más baratos.
    usdCost: numeric('usd_cost', { precision: 12, scale: 8 }),
    reservationId: uuid('reservation_id'),
    // Sin FK: puede ser de ai_runs, de ai_playground_runs o de una revisión del analista.
    aiRunId: uuid('ai_run_id'),
    createdBy: text('created_by'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('ai_credit_ledger_tenant_period_idx').on(t.tenantId, t.period, t.kind),
    // settle/release buscan su reserva y el saldo busca si una reserva está cerrada: por reservation_id
    // con kind IN (...), que los índices únicos parciales no cubren.
    index('ai_credit_ledger_reservation_idx').on(t.reservationId),
    index('ai_credit_ledger_settle_created_idx')
      .on(t.createdAt)
      .where(sql`${t.kind} = 'settle'`),
    uniqueIndex('ai_credit_ledger_grant_unique')
      .on(t.tenantId, t.period)
      .where(sql`${t.kind} = 'grant'`),
    uniqueIndex('ai_credit_ledger_reserve_unique')
      .on(t.reservationId)
      .where(sql`${t.kind} = 'reserve'`),
    uniqueIndex('ai_credit_ledger_settle_unique')
      .on(t.reservationId)
      .where(sql`${t.kind} = 'settle'`),
    uniqueIndex('ai_credit_ledger_release_unique')
      .on(t.reservationId)
      .where(sql`${t.kind} = 'release'`),
    check('ai_credit_ledger_period_check', sql`extract(day FROM ${t.period}) = 1`),
    check(
      'ai_credit_ledger_kind_check',
      sql`${t.kind} IN ('grant', 'adjust', 'reserve', 'settle', 'release')`,
    ),
    // Qué signo y qué columnas lleva cada tipo: la app (que solo inserta reserve/settle/release) nunca
    // puede subir el saldo.
    check(
      'ai_credit_ledger_shape_check',
      sql`CASE ${t.kind}
        WHEN 'grant' THEN ${t.credits} >= 0 AND ${t.reservationId} IS NULL
        WHEN 'adjust' THEN ${t.credits} <> 0 AND ${t.reservationId} IS NULL AND ${t.note} IS NOT NULL
        WHEN 'reserve' THEN ${t.credits} <= 0 AND ${t.reservationId} IS NOT NULL
        WHEN 'settle' THEN ${t.credits} <= 0 AND ${t.reservationId} IS NOT NULL AND ${t.usdCost} IS NOT NULL
        WHEN 'release' THEN ${t.credits} = 0 AND ${t.reservationId} IS NOT NULL
        ELSE false END`,
    ),
    check('ai_credit_ledger_usd_check', sql`${t.usdCost} >= 0`),
    check('ai_credit_ledger_note_check', sql`length(${t.note}) BETWEEN 1 AND 200`),
    check('ai_credit_ledger_created_by_check', sql`length(${t.createdBy}) BETWEEN 1 AND 120`),
  ],
);

// Avisos de consumo: warning al cruzar alert_threshold_pct, exhausted al 100 %. Una vez por período.
export const aiBillingAlerts = pgTable(
  'ai_billing_alerts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    period: date('period').notNull(),
    level: text('level').notNull(),
    usedPct: numeric('used_pct', { precision: 7, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('ai_billing_alerts_unique').on(t.tenantId, t.period, t.level),
    check('ai_billing_alerts_level_check', sql`${t.level} IN ('warning', 'exhausted')`),
    check('ai_billing_alerts_period_check', sql`extract(day FROM ${t.period}) = 1`),
  ],
);

export const billingSchema = { tenantAiBilling, aiCreditLedger, aiBillingAlerts };
