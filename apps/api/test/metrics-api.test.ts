// Tarea 029: GET /api/metrics/sales (Métricas comerciales). Los números de los describe son los puntos de la
// "Verificación" de docs/tareas/en-curso/029-metricas-comerciales.md.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMessage } from './ai-helpers.js';
import {
  addMember,
  asApp,
  createTenant,
  createUser,
  HttpClient,
  startTestContext,
  withTenant,
  type TestContext,
} from './helpers.js';
import { createChannelTenant, createChat, fakePhone, uid, type Chat } from './outbound-helpers.js';

let ctx: TestContext;
let tenantA: string;
let tenantB: string;
let ch1: string;
let ch2: string;
const emails: Record<'owner' | 'viewer' | 'seller' | 'ownerB', string> = {} as never;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (response: { body?: unknown }): any => response.body;

async function client(key: keyof typeof emails, tenantId: string) {
  const http = new HttpClient(ctx);
  expect((await http.signIn(emails[key])).status).toBe(200);
  expect((await http.post('/api/auth/organization/set-active', { organizationId: tenantId })).status).toBe(
    200,
  );
  return http;
}

/** Fila de conversation_metrics con lo que importa para el embudo (el resto, en sus valores por defecto). */
async function seedMetrics(
  chat: Chat,
  values: {
    tier?: 'cold' | 'warm' | 'hot' | null;
    handoff?: string | null;
    outcome?: string | null;
    inbox?: 'sales' | 'other';
    openedAgo?: string;
  },
) {
  await ctx.ownerPool.query(
    `INSERT INTO conversation_metrics (conversation_id, tenant_id, channel_id, opened_at, lead_tier_peak,
       handed_off_at, handoff_reason, closed_at, close_outcome, inbox)
     VALUES ($1, $2, $3, now() - $4::interval, $5,
       CASE WHEN $6::text IS NULL THEN NULL ELSE now() END, $6,
       CASE WHEN $7::text IS NULL THEN NULL ELSE now() END, $7, $8)
     ON CONFLICT (conversation_id) DO UPDATE SET opened_at = excluded.opened_at,
       lead_tier_peak = excluded.lead_tier_peak, handed_off_at = excluded.handed_off_at,
       handoff_reason = excluded.handoff_reason, closed_at = excluded.closed_at,
       close_outcome = excluded.close_outcome, inbox = excluded.inbox`,
    [
      chat.conversationId,
      chat.tenantId,
      chat.channelId,
      values.openedAgo ?? '0 seconds',
      values.tier ?? null,
      values.handoff ?? null,
      values.outcome ?? null,
      values.inbox ?? 'sales',
    ],
  );
}

/** Corrida de la IA con citas del catálogo (solo SKUs). */
async function seedRun(chat: Chat, citations: object) {
  const messageId = await addMessage(ctx, chat);
  await ctx.ownerPool.query(
    `INSERT INTO ai_runs (tenant_id, conversation_id, trigger_message_id, prompt_version, decision, catalog_citations)
     VALUES ($1, $2, $3, 'v2', 'replied', $4::jsonb)`,
    [chat.tenantId, chat.conversationId, messageId, JSON.stringify(citations)],
  );
}

beforeAll(async () => {
  ctx = await startTestContext();
  const first = await createChannelTenant(ctx, `met-${uid().slice(0, 6)}`);
  tenantA = first.tenantId;
  ch1 = first.channelId;
  const ownerRow = await ctx.ownerPool.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [
    first.ownerId,
  ]);
  emails.owner = ownerRow.rows[0]!.email;
  ch2 = await withTenant(ctx, tenantA, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO channels (tenant_id, name, phone_number, provider, connection_type, external_id, status,
         risk_accepted_at, risk_accepted_by)
       VALUES ($1, 'segundo', $2, 'waha', 'unofficial', $3, 'connected', now(), $4) RETURNING id`,
      [tenantA, `+${fakePhone()}`, `${ctx.prefix}_met2_${uid().slice(0, 6)}`, first.ownerId],
    );
    return rows[0]!.id;
  });
  const second = { ...first, channelId: ch2 };

  const viewer = await createUser(ctx, 'met-viewer');
  const seller = await createUser(ctx, 'met-seller');
  const ownerB = await createUser(ctx, 'met-owner-b');
  emails.viewer = viewer.email;
  emails.seller = seller.email;
  emails.ownerB = ownerB.email;
  await addMember(ctx, tenantA, viewer.id, 'viewer');
  await addMember(ctx, tenantA, seller.id, 'seller');
  tenantB = await createTenant(ctx, 'met-b', ownerB.id);

  // Cohorte de A (abiertas ahora, salvo la vieja):
  const cold = await createChat(ctx, first);
  await seedMetrics(cold, { tier: 'cold' });
  const warm = await createChat(ctx, first);
  await seedMetrics(warm, { tier: 'warm', handoff: 'asks_human', outcome: 'not_sold' });
  const hot1 = await createChat(ctx, first);
  await seedMetrics(hot1, { tier: 'hot', handoff: 'qualified', outcome: 'sold' });
  const hot2 = await createChat(ctx, second);
  await seedMetrics(hot2, { tier: 'hot', handoff: 'availability', outcome: 'sold' });
  const other = await createChat(ctx, second);
  await seedMetrics(other, { inbox: 'other', handoff: 'asks_human' });
  const old = await createChat(ctx, first);
  await seedMetrics(old, { tier: 'hot', outcome: 'sold', openedAgo: '30 weeks' });

  // Productos: SKU-1 citado en dos conversaciones; SKU-2 abierto con ver_producto; SKU-3 solo buscado (no
  // cuenta); SKU-OTHER en la bandeja "otros" (no cuenta).
  await seedRun(hot1, { cited: [{ sku: 'SKU-1', kind: 'precio' }], consulted: [] });
  await seedRun(hot2, {
    cited: [{ sku: 'SKU-1', kind: 'link' }],
    consulted: [
      { sku: 'SKU-2', tool: 'ver_producto' },
      { sku: 'SKU-3', tool: 'buscar_productos' },
    ],
  });
  await seedRun(other, { cited: [{ sku: 'SKU-OTHER', kind: 'precio' }], consulted: [] });
});

afterAll(async () => {
  await ctx?.close();
});

describe('2. el embudo con una cohorte sembrada', () => {
  it('totales, tasas, semanas, por número, resultados, motivos y productos', async () => {
    const body = json(await (await client('owner', tenantA)).get('/api/metrics/sales'));
    expect(body.weeks).toHaveLength(8);
    expect(body.totals).toEqual({
      leads: 4,
      qualified: 3,
      hot: 2,
      handedOff: 3,
      sold: 2,
      qualifiedPct: 75,
      hotPct: 50,
      handedOffPct: 75,
      conversionPct: 50,
    });
    expect(body.otherConversations).toBe(1);
    expect(body.byWeek.at(-1).funnel.leads).toBe(4);
    expect(
      body.byWeek.slice(0, -1).every((week: { funnel: { leads: number } }) => week.funnel.leads === 0),
    ).toBe(true);
    const byChannel = Object.fromEntries(
      body.byChannel.map((row: { channelId: string; funnel: object }) => [row.channelId, row.funnel]),
    );
    expect(byChannel[ch1]).toMatchObject({ leads: 3, hot: 1, sold: 1 });
    expect(byChannel[ch2]).toMatchObject({ leads: 1, hot: 1, sold: 1, conversionPct: 100 });
    expect(body.outcomes).toEqual({
      closed: 3,
      open: 1,
      sold: 2,
      not_sold: 1,
      no_response: 0,
      not_a_lead: 0,
      other: 0,
      auto_inactive: 0,
    });
    expect(body.handoffReasons).toEqual([
      { reason: 'asks_human', count: 1 },
      { reason: 'availability', count: 1 },
      { reason: 'qualified', count: 1 },
    ]);
    expect(body.topProducts).toEqual([
      { sku: 'SKU-1', name: null, conversations: 2 },
      { sku: 'SKU-2', name: null, conversations: 1 },
    ]);
    // Sin datos personales: ni teléfonos de clientes ni textos (los números de la empresa sí van).
    expect(JSON.stringify(body)).not.toMatch(/Hola|wa_id|contact/);
  });

  it('26 semanas no incluye una de hace 30; el filtro por número cambia todo', async () => {
    const owner = await client('owner', tenantA);
    expect(json(await owner.get('/api/metrics/sales?weeks=26')).totals.leads).toBe(4);
    const byCh2 = json(await owner.get(`/api/metrics/sales?channelId=${ch2}`));
    expect(byCh2.totals).toMatchObject({ leads: 1, sold: 1 });
    expect(byCh2.byChannel.map((row: { channelId: string }) => row.channelId)).toEqual([ch2]);
    expect(byCh2.topProducts).toEqual([
      { sku: 'SKU-1', name: null, conversations: 1 },
      { sku: 'SKU-2', name: null, conversations: 1 },
    ]);
  });
});

describe('3. permisos y aislamiento', () => {
  it('el viewer ve lo mismo que el owner', async () => {
    const owner = json(await (await client('owner', tenantA)).get('/api/metrics/sales'));
    const viewer = json(await (await client('viewer', tenantA)).get('/api/metrics/sales'));
    expect(viewer.totals).toEqual(owner.totals);
    expect(viewer.handoffReasons).toEqual(owner.handoffReasons);
    expect(viewer.topProducts).toEqual(owner.topProducts);
  });

  it('seller → 403; sin sesión → 401', async () => {
    expect((await (await client('seller', tenantA)).get('/api/metrics/sales')).status).toBe(403);
    expect((await new HttpClient(ctx).get('/api/metrics/sales')).status).toBe(401);
  });

  it('otra empresa ve solo lo suyo', async () => {
    const b = json(await (await client('ownerB', tenantB)).get('/api/metrics/sales'));
    expect(b.totals.leads).toBe(0);
    expect(b.topProducts).toEqual([]);
    expect(b.channels).toEqual([]);
  });

  it('la función de productos no devuelve nada para otra empresa ni para un seller', async () => {
    const range = [
      new Date(Date.now() - 86_400_000).toISOString(),
      new Date(Date.now() + 86_400_000).toISOString(),
    ];
    await asApp(ctx, { tenantId: tenantB }, async (c) => {
      const { rows } = await c.query('SELECT * FROM metrics_top_products($1, $2, NULL, 10)', range);
      expect(rows).toEqual([]);
    });
    const seller = await ctx.ownerPool.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
      emails.seller,
    ]);
    await asApp(ctx, { tenantId: tenantA, userId: seller.rows[0]!.id }, async (c) => {
      const { rows } = await c.query('SELECT * FROM metrics_top_products($1, $2, NULL, 10)', range);
      expect(rows).toEqual([]);
    });
    // Sin empresa activa, nada.
    await asApp(ctx, {}, async (c) => {
      const { rows } = await c.query('SELECT * FROM metrics_top_products($1, $2, NULL, 10)', range);
      expect(rows).toEqual([]);
    });
  });
});

describe('4. filtros inválidos', () => {
  it.each(['weeks=5', 'weeks=abc', 'channelId=abc', 'otro=1'])('%s → 400', async (query) => {
    const owner = await client('owner', tenantA);
    expect((await owner.get(`/api/metrics/sales?${query}`)).status).toBe(400);
  });
});

describe('1. refreshConversationMetrics llena la bandeja y el motivo', () => {
  it('copia inbox y el motivo de la primera derivación', async () => {
    const { refreshConversationMetrics } = await import('../src/performance/conversation-metrics.js');
    const { withTenantTransaction } = await import('../src/db/tenant-context.js');
    const { APP_DB } = await import('../src/db/database.module.js');
    const db = ctx.app.get(APP_DB);
    const chat = await createChat(ctx, { tenantId: tenantA, ownerId: '', channelId: ch1, session: '' });
    await addMessage(ctx, chat);
    await ctx.ownerPool.query(
      `UPDATE conversations SET inbox = 'other', handed_off_at = now(), handoff_reason = 'asks_human' WHERE id = $1`,
      [chat.conversationId],
    );
    await withTenantTransaction(db.db, { tenantId: tenantA }, (tx) =>
      refreshConversationMetrics(tx, chat.conversationId),
    );
    const { rows } = await ctx.ownerPool.query(
      'SELECT inbox, handoff_reason FROM conversation_metrics WHERE conversation_id = $1',
      [chat.conversationId],
    );
    expect(rows).toEqual([{ inbox: 'other', handoff_reason: 'asks_human' }]);
  });
});
