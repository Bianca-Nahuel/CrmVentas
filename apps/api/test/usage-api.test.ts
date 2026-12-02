// Tarea 028: GET /api/usage (pantalla de Consumo). Los números de los describe son los puntos de la
// "Verificación" de docs/tareas/en-curso/028-pantalla-de-consumo.md.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adjustCredits, setBilling } from '../scripts/lib/billing-admin.js';
import { CreditBudgetGuard } from '../src/ai/billing/credit-budget-guard.js';
import { APP_DB, type AppDatabase } from '../src/db/database.module.js';
import {
  addMember,
  createTenant,
  createUser,
  HttpClient,
  startTestContext,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let guard: CreditBudgetGuard;
const RUN_ID = '00000000-0000-7000-8000-000000000002';

const users: Record<'owner' | 'admin' | 'seller' | 'viewer' | 'ownerB', { id: string; email: string }> =
  {} as never;
let tenantA: string;
let tenantB: string;
let noPlan: string;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (response: { body?: unknown }): any => response.body;

async function client(key: keyof typeof users, tenantId: string) {
  const http = new HttpClient(ctx);
  expect((await http.signIn(users[key].email)).status).toBe(200);
  expect((await http.post('/api/auth/organization/set-active', { organizationId: tenantId })).status).toBe(
    200,
  );
  return http;
}

/** Mes en curso en Buenos Aires (la zona de las empresas de prueba). */
function currentMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}`;
}

/** Gasta `usd` en la empresa por el guard real (reserve + settle). */
async function spend(tenantId: string, usd: string) {
  const r = await guard.reserve(tenantId, '0.001');
  if (!r.ok) throw new Error('reserva rechazada');
  await guard.settle(tenantId, r.reservationId, usd, RUN_ID);
}

beforeAll(async () => {
  ctx = await startTestContext();
  guard = new CreditBudgetGuard(
    { ...ctx.env, AI_PLATFORM_DAILY_USD_CAP: 1000 },
    ctx.app.get<AppDatabase>(APP_DB),
  );
  for (const key of Object.keys({
    owner: 0,
    admin: 0,
    seller: 0,
    viewer: 0,
    ownerB: 0,
  }) as (keyof typeof users)[])
    users[key] = await createUser(ctx, `usage-${key}`);
  tenantA = await createTenant(ctx, 'usage-a', users.owner.id);
  await addMember(ctx, tenantA, users.admin.id, 'admin');
  await addMember(ctx, tenantA, users.seller.id, 'seller');
  await addMember(ctx, tenantA, users.viewer.id, 'viewer');
  tenantB = await createTenant(ctx, 'usage-b', users.ownerB.id);
  noPlan = await createTenant(ctx, 'usage-noplan', users.owner.id);

  // A: 1000 créditos con margen ×1 → USD 0,3 = 300 créditos usados (80 % de aviso no se cruza).
  await setBilling(ctx.ownerPool, {
    tenantId: tenantA,
    mode: 'platform',
    monthlyCredits: '1000',
    markup: '1',
    by: 'test',
  });
  await spend(tenantA, '0.1');
  await spend(tenantA, '0.2');
  // B: 500 créditos, gasta otra cosa.
  await setBilling(ctx.ownerPool, {
    tenantId: tenantB,
    mode: 'platform',
    monthlyCredits: '500',
    markup: '1',
    by: 'test',
  });
  await spend(tenantB, '0.45');

  // Corridas del playground de A (no necesitan conversación) y una de B que A no tiene que ver.
  await ctx.ownerPool.query(
    `INSERT INTO ai_playground_runs (tenant_id, prompt_version, provider, model, billing_mode, cost_usd, cost_source, decision)
     VALUES ($1, 'v2', 'openrouter', 'm/uno', 'platform', 0.1, 'provider', 'replied'),
            ($1, 'v2', 'openrouter', 'm/uno', 'platform', 0.2, 'provider', 'replied'),
            ($2, 'v2', 'openrouter', 'm/de-b', 'platform', 0.45, 'provider', 'replied')`,
    [tenantA, tenantB],
  );
});

afterAll(async () => {
  await ctx?.close();
});

describe('1. el owner ve su consumo, solo en créditos', () => {
  it('totales del libro, corridas por origen y modelo, y ningún dato de plata', async () => {
    const owner = await client('owner', tenantA);
    const response = await owner.get('/api/usage');
    expect(response.status).toBe(200);
    const body = json(response);
    expect(body).toMatchObject({
      month: currentMonth(),
      currentMonth: currentMonth(),
      configured: true,
      mode: 'platform',
      hardLimit: true,
      monthlyCredits: '1000.0000',
      alertThresholdPct: 80,
      credits: {
        granted: '1000.0000',
        adjusted: '0',
        assigned: '1000.0000',
        used: '300.0000',
        reserved: '0',
        balance: '700.0000',
      },
      usedPct: 30,
      alerts: [],
      bySource: [{ source: 'playground', model: 'm/uno', runs: 2, credits: '300.0000' }],
    });
    expect(body.months).toHaveLength(12);
    expect(body.months[0]).toBe(currentMonth());
    // Nada de USD, margen ni multiplicador, en ningún nivel del JSON.
    expect(JSON.stringify(body)).not.toMatch(/usd|margin|markup|charged|cost/i);
  });
});

describe('2. permisos', () => {
  it.each(['admin', 'seller', 'viewer'] as const)('%s → 403', async (key) => {
    const http = await client(key, tenantA);
    expect((await http.get('/api/usage')).status).toBe(403);
  });

  it('sin sesión → 401', async () => {
    expect((await new HttpClient(ctx).get('/api/usage')).status).toBe(401);
  });
});

describe('3. aislamiento', () => {
  it('cada owner ve solo lo de su empresa', async () => {
    const a = json(await (await client('owner', tenantA)).get('/api/usage'));
    const b = json(await (await client('ownerB', tenantB)).get('/api/usage'));
    expect(a.credits.used).toBe('300.0000');
    expect(b.credits).toMatchObject({ granted: '500.0000', used: '450.0000', balance: '50.0000' });
    expect(a.bySource.map((row: { model: string }) => row.model)).not.toContain('m/de-b');
    expect(b.bySource).toEqual([{ source: 'playground', model: 'm/de-b', runs: 1, credits: '450.0000' }]);
    // B cruzó el 80 %: tiene el aviso; A no.
    expect(b.alerts).toEqual([{ level: 'warning', createdAt: expect.any(String) }]);
    expect(a.alerts).toEqual([]);
  });
});

describe('4. meses', () => {
  it.each(['2020-01', '2026-13', 'abc', '2026-1'])('month=%s → 400', async (month) => {
    const owner = await client('owner', tenantA);
    expect((await owner.get(`/api/usage?month=${month}`)).status).toBe(400);
  });

  it('el mes siguiente al actual → 400', async () => {
    const owner = await client('owner', tenantA);
    const [year, month] = currentMonth().split('-').map(Number) as [number, number];
    const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
    expect((await owner.get(`/api/usage?month=${next}`)).status).toBe(400);
  });

  it('un mes de los últimos 12 → 200 (sin consumo); un parámetro desconocido → 400', async () => {
    const owner = await client('owner', tenantA);
    const months: string[] = json(await owner.get('/api/usage')).months;
    const previous = json(await owner.get(`/api/usage?month=${months[11]}`));
    expect(previous).toMatchObject({
      month: months[11],
      credits: { granted: '0', used: '0', balance: '0' },
      usedPct: null,
      bySource: [],
    });
    expect((await owner.get('/api/usage?mes=2026-01')).status).toBe(400);
  });
});

describe('ajustes y créditos agotados', () => {
  it('asignado = grant + ajustes; pasado el 100 % hay aviso de agotado y el saldo queda negativo', async () => {
    const tenantC = await createTenant(ctx, 'usage-c', users.owner.id);
    await setBilling(ctx.ownerPool, {
      tenantId: tenantC,
      mode: 'platform',
      monthlyCredits: '100',
      markup: '1',
      by: 'test',
    });
    await spend(tenantC, '0.01'); // da el grant del mes
    await adjustCredits(ctx.ownerPool, {
      tenantId: tenantC,
      credits: '50',
      note: 'compra extra',
      by: 'test',
    });
    await spend(tenantC, '0.15'); // 160 de 150
    const body = json(await (await client('owner', tenantC)).get('/api/usage'));
    expect(body.credits).toEqual({
      granted: '100.0000',
      adjusted: '50.0000',
      assigned: '150.0000',
      used: '160.0000',
      reserved: '0',
      balance: '-10.0000',
    });
    expect(body.usedPct).toBe(106.7);
    expect(body.hardLimit).toBe(true);
    // Los dos se registran en el mismo settle (misma hora): se comparan sin orden.
    expect(body.alerts.map((alert: { level: string }) => alert.level).sort()).toEqual([
      'exhausted',
      'warning',
    ]);
  });
});

describe('5. empresa sin plan', () => {
  it('200 con configured: false', async () => {
    const owner = await client('owner', noPlan);
    const body = json(await owner.get('/api/usage'));
    expect(body).toMatchObject({
      configured: false,
      mode: null,
      hardLimit: null,
      monthlyCredits: null,
      alertThresholdPct: null,
      usedPct: null,
    });
  });
});
