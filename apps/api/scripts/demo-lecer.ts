// Demo de Lecer para presentaciones (tarea 031): empresa, equipo, dos números, configuración del agente, el
// catálogo real (copiado de la empresa que tiene cargado el Excel), conversaciones activas escritas a mano y
// ocho semanas de historial con métricas, revisiones de calidad y consumo de IA.
//
// Uso: npm run db:demo [-- --reset] [-- --catalog-from ceramicos-demo]
//   Si Lecer ya existe no hace nada; con --reset la borra (empresa y su equipo) y la vuelve a crear.
//
// Solo desarrollo, contra localhost (como db:seed). Clientes, teléfonos, chats y datos del negocio son
// INVENTADOS. Los números de Lecer no existen en WAHA: nada de lo que se responda desde el panel puede salir
// a un teléfono real. Ningún dato de clientes va a la consola.
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { loadLocalEnv } from '../src/config/load-env.js';
import type { PlannedConversation, PlannedMessage } from './demo/types.js';

if (process.env.NODE_ENV === 'production') {
  console.error('db:demo no se ejecuta con NODE_ENV=production.');
  process.exit(1);
}
loadLocalEnv();

const { eq, sql } = await import('drizzle-orm');
const { default: pg } = await import('pg');
const { parseEnv } = await import('../src/config/env.js');
const { createAppDatabase, createAuthDatabase } = await import('../src/db/pools.js');
const { createAuth } = await import('../src/auth/auth.js');
const { tenants, users } = await import('../src/db/schema/auth.js');
const { channels, contacts, conversations, messages } = await import('../src/db/schema/messaging.js');
const { withTenantTransaction } = await import('../src/db/tenant-context.js');
const { TenantConfigService } = await import('../src/ai/config/tenant-config.service.js');
const { refreshConversationMetrics } = await import('../src/performance/conversation-metrics.js');
const { setBilling } = await import('./lib/billing-admin.js');
const { lecerConfig } = await import('./demo/lecer-config.js');
const { DEMO_CHATS } = await import('./demo/lecer-chats.js');
const { buildHistory } = await import('./demo/lecer-history.js');
const productLinks = (await import('./fixtures/lecer-links.json', { with: { type: 'json' } }))
  .default as Record<string, string>;

type AppTx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];

const { values: args } = parseArgs({
  options: { reset: { type: 'boolean' }, 'catalog-from': { type: 'string' } },
  strict: true,
});
const CATALOG_FROM = args['catalog-from']?.trim() || 'ceramicos-demo';

// La misma contraseña de desarrollo que SEED_PASSWORD (seed.ts no se importa: correría el seed).
const DEMO_PASSWORD = 'dev-only-Password-123';
const SLUG = 'lecer';
const MONTHLY_CREDITS = '15000';
const MODEL = 'anthropic/claude-haiku-5.5';
const TEAM = {
  owner: { email: 'dueno@lecer.com.ar', name: 'Gustavo Ferraro' },
  admin: { email: 'admin@lecer.com.ar', name: 'Laura Benítez' },
  centro: { email: 'vendedor.centro@lecer.com.ar', name: 'Diego Sosa' },
  norte: { email: 'vendedor.norte@lecer.com.ar', name: 'Carolina Méndez' },
} as const;
/** Emails que usó una versión anterior de la demo: --reset los reconoce y los borra. */
const PREVIOUS_EMAILS = {
  owner: ['gustavo.ferraro@lecer.com.ar'],
  others: ['laura.benitez@lecer.com.ar', 'diego.sosa@lecer.com.ar', 'carolina.mendez@lecer.com.ar'],
};
const CHANNELS = {
  centro: { name: 'Lecer Centro', phone: '+5492230950100', session: 'demo-lecer-centro' },
  norte: { name: 'Lecer Norte', phone: '+5492230762200', session: 'demo-lecer-norte' },
} as const;

const env = parseEnv();
const isLocalHost = (url: string) => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const ownerUrl = process.env.DATABASE_URL_MIGRATIONS;
if (
  env.NODE_ENV === 'production' ||
  !isLocalHost(env.BETTER_AUTH_URL) ||
  !isLocalHost(env.DATABASE_URL_AUTH) ||
  !isLocalHost(env.DATABASE_URL) ||
  !ownerUrl ||
  !isLocalHost(ownerUrl)
) {
  console.error(
    'db:demo solo se ejecuta en desarrollo, contra localhost (y necesita DATABASE_URL_MIGRATIONS).',
  );
  process.exit(1);
}

const authDatabase = createAuthDatabase(env.DATABASE_URL_AUTH);
const appDatabase = createAppDatabase(env.DATABASE_URL);
const owner = new pg.Pool({ connectionString: ownerUrl, application_name: 'ventas-demo', max: 2 });
const auth = createAuth(env, authDatabase.db);

// ── Utilidades ────────────────────────────────────────────────────────────────────────────────────────

/** Generador pseudoaleatorio con semilla: la demo sale igual en cada corrida. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = rng(31);
const usedPhones = new Set<string>([CHANNELS.centro.phone, CHANNELS.norte.phone]);
/**
 * Celular de Mar del Plata (+54 9 223 …) con el abonado empezando en 0: un rango que no se asigna, así ningún
 * número de la demo es de una persona real.
 */
function phone(): string {
  for (;;) {
    const number = `+5492230${String(Math.floor(random() * 1_000_000)).padStart(6, '0')}`;
    if (!usedPhones.has(number)) {
      usedPhones.add(number);
      return number;
    }
  }
}

/**
 * Arreglos de texto del Excel real (caracteres rotos al exportar): "Cer�mica", "BaÃ?era", "ParanÁ". Se aplican a
 * la copia de la demo; el Excel hay que corregirlo en origen (ver docs/catalogo-lecer-sin-link.md).
 */
function fixText(text: string): string {
  return text
    .replace(/Cer�mic/g, 'Cerámic')
    .replace(/Porcel�nic/g, 'Porcelánic')
    .replace(/BaÃ\?era/g, 'Bañera')
    .replace(/([a-z])([ÁÉÍÓÚÑ])/g, (_, before: string, upper: string) => before + upper.toLowerCase());
}

type Product = {
  sku: string;
  name: string;
  url: string | null;
};

// ── Empresa y equipo ──────────────────────────────────────────────────────────────────────────────────

class DemoError extends Error {}

/**
 * Borra la Lecer de la demo y su equipo. Solo si es la de la demo: todos sus canales con sesión demo-lecer-* y el
 * owner del equipo de la demo (una "Lecer" dada de alta a mano no se toca). Las cuentas del equipo se borran solo si
 * no son miembros de otra empresa.
 */
async function reset() {
  const emails = [
    ...Object.values(TEAM).map((member) => member.email),
    ...PREVIOUS_EMAILS.owner,
    ...PREVIOUS_EMAILS.others,
  ];
  const tenant = await owner.query<{ id: string; demo: boolean }>(
    `SELECT t.id,
       NOT EXISTS (SELECT 1 FROM channels c WHERE c.tenant_id = t.id AND c.external_id NOT LIKE 'demo-lecer-%')
       AND EXISTS (SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
                   WHERE m.tenant_id = t.id AND m.role = 'owner' AND u.email = ANY($2::text[])) AS demo
     FROM tenants t WHERE t.slug = $1`,
    [SLUG, [TEAM.owner.email, ...PREVIOUS_EMAILS.owner]],
  );
  const found = tenant.rows[0];
  if (found && !found.demo) {
    throw new DemoError(
      'La empresa con slug lecer no es la de la demo: no se borra. Borrala a mano si hace falta.',
    );
  }
  if (found) await owner.query('DELETE FROM tenants WHERE id = $1', [found.id]);
  await owner.query(
    `DELETE FROM users u WHERE u.email = ANY($1::text[])
       AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id)`,
    [emails],
  );
}

async function createTeam() {
  const ids = {} as Record<keyof typeof TEAM, string>;
  for (const [key, member] of Object.entries(TEAM) as [
    keyof typeof TEAM,
    (typeof TEAM)[keyof typeof TEAM],
  ][]) {
    const [existing] = await authDatabase.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, member.email));
    if (existing)
      throw new DemoError(`Ya existe una cuenta con el email del equipo de la demo (${key}). Usá --reset.`);
    const created = await auth.api.createUser({
      body: { email: member.email, name: member.name, password: DEMO_PASSWORD },
    });
    ids[key] = created.user.id;
  }
  const tenant = await auth.api.createOrganization({
    body: {
      name: 'Lecer',
      slug: SLUG,
      industry: 'ceramics',
      timezone: 'America/Argentina/Buenos_Aires',
      userId: ids.owner,
    },
  });
  if (!tenant) throw new Error('No se pudo crear la empresa');
  for (const [key, role] of [
    ['admin', 'admin'],
    ['centro', 'seller'],
    ['norte', 'seller'],
  ] as const) {
    await auth.api.addMember({ body: { userId: ids[key], organizationId: tenant.id, role } });
  }
  return { tenantId: tenant.id, ids };
}

// ── Catálogo ──────────────────────────────────────────────────────────────────────────────────────────

async function sourceCatalog() {
  const [source] = await authDatabase.db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, CATALOG_FROM));
  if (!source) throw new DemoError(`No existe la empresa ${CATALOG_FROM} para copiar el catálogo.`);
  return withTenantTransaction(appDatabase.db, { tenantId: source.id }, async (tx) => {
    const lookup = await new TenantConfigService().latest(tx);
    const config = lookup.kind === 'ok' ? lookup.config : null;
    const rows = await tx.execute<{
      sku: string;
      name: string;
      category: string | null;
      unit: string;
      units_per_package: string | null;
      pieces_per_package: number | null;
      url: string | null;
      attributes: Record<string, unknown>;
    }>(sql`
      SELECT sku, name, category, unit, units_per_package::text, pieces_per_package, url, attributes
      FROM catalog_products WHERE active ORDER BY sku
    `);
    const [lastImport] = (
      await tx.execute<{
        file_name: string;
        file_sha256: string;
        file_size: number;
        sheet_name: string;
        mapping: unknown;
      }>(sql`
        SELECT file_name, file_sha256, file_size, sheet_name, mapping FROM catalog_imports
        WHERE status = 'applied' ORDER BY applied_at DESC LIMIT 1
      `)
    ).rows;
    // Último precio leído de cada producto (lo muestra Catálogo y lo usa el asistente).
    const snapshots = await tx.execute<Record<string, unknown>>(sql`
      SELECT DISTINCT ON (s.product_id) p.sku, s.source, s.read_at, s.ok, s.error_code, s.list_price::text,
        s.promo_price::text, s.promo_condition, s.price_no_taxes::text, s.currency, s.price_unit,
        s.units_per_package::text, s.pieces_per_package, s.availability, s.description, s.extra, s.field_sources,
        s.final_url, s.http_status
      FROM product_snapshots s JOIN catalog_products p ON p.id = s.product_id
      WHERE s.ok ORDER BY s.product_id, s.read_at DESC
    `);
    if (!config?.catalog || rows.rows.length === 0 || !lastImport) {
      throw new DemoError(`${CATALOG_FROM} no tiene un catálogo importado para copiar.`);
    }
    return { catalogConfig: config.catalog, products: rows.rows, lastImport, snapshots: snapshots.rows };
  });
}

async function copyCatalog(tx: AppTx, tenantId: string, source: Awaited<ReturnType<typeof sourceCatalog>>) {
  const { products, lastImport } = source;
  const [imported] = (
    await tx.execute<{ id: string }>(sql`
      INSERT INTO catalog_imports (tenant_id, file_name, file_sha256, file_size, sheet_name, mapping, status,
        rows_total, new_count, applied_at, created_at)
      VALUES (${tenantId}, ${lastImport.file_name}, ${lastImport.file_sha256}, ${lastImport.file_size},
        ${lastImport.sheet_name}, ${JSON.stringify(lastImport.mapping)}::jsonb, 'applied', ${products.length},
        ${products.length}, now() - interval '5 days', now() - interval '5 days')
      RETURNING id
    `)
  ).rows;
  let linked = 0;
  for (let start = 0; start < products.length; start += 500) {
    const batch = products.slice(start, start + 500).map((product) => {
      const found = product.url ? null : (productLinks[product.sku] ?? null);
      if (found) linked++;
      return {
        sku: product.sku,
        name: fixText(product.name),
        category: product.category ? fixText(product.category) : null,
        unit: product.unit,
        units_per_package: product.units_per_package,
        pieces_per_package: product.pieces_per_package,
        url: product.url ?? found,
        attributes: JSON.parse(fixText(JSON.stringify(product.attributes))) as Record<string, unknown>,
      };
    });
    await tx.execute(sql`
      INSERT INTO catalog_products (tenant_id, sku, name, category, unit, units_per_package, pieces_per_package,
        url, attributes, last_import_id)
      SELECT ${tenantId}, p.sku, p.name, p.category, p.unit, p.units_per_package::numeric, p.pieces_per_package,
        p.url, p.attributes, ${imported!.id}
      FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) AS p(sku text, name text, category text,
        unit text, units_per_package text, pieces_per_package integer, url text, attributes jsonb)
    `);
  }
  for (let start = 0; start < source.snapshots.length; start += 500) {
    const batch = source.snapshots.slice(start, start + 500).map((row) => ({
      ...row,
      description: typeof row.description === 'string' ? fixText(row.description) : null,
    }));
    await tx.execute(sql`
      INSERT INTO product_snapshots (tenant_id, product_id, source, import_id, read_at, ok, error_code, list_price,
        promo_price, promo_condition, price_no_taxes, currency, price_unit, units_per_package, pieces_per_package,
        availability, description, extra, field_sources, final_url, http_status)
      SELECT ${tenantId}, p.id, s.source, CASE WHEN s.source = 'excel' THEN ${imported!.id}::uuid END, s.read_at, s.ok,
        s.error_code, s.list_price::numeric, s.promo_price::numeric, s.promo_condition, s.price_no_taxes::numeric,
        s.currency, s.price_unit, s.units_per_package::numeric, s.pieces_per_package, s.availability, s.description,
        s.extra, s.field_sources, s.final_url, s.http_status
      FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) AS s(sku text, source text, read_at timestamptz,
        ok boolean, error_code text, list_price text, promo_price text, promo_condition text, price_no_taxes text,
        currency text, price_unit text, units_per_package text, pieces_per_package integer, availability text,
        description text, extra jsonb, field_sources jsonb, final_url text, http_status smallint)
      JOIN catalog_products p ON p.tenant_id = ${tenantId} AND p.sku = s.sku
    `);
  }
  return linked;
}

// ── Conversaciones ────────────────────────────────────────────────────────────────────────────────────

const HANDOFF_TEXTS = new Set([
  'Gracias por escribirnos. Ya le paso tu consulta a un vendedor, que sigue la conversación por acá.',
  'Gracias por escribirnos. Ahora estamos cerrados; un vendedor sigue la conversación por acá cuando abramos.',
]);
const ASK_TEXT = 'Todavía no puedo escuchar audios ni ver fotos. ¿Me lo podés escribir?';

interface ReadRecord {
  conversationId: string;
  userId: string;
  at: Date;
}

interface RunRecord {
  /** null: revisión de calidad (no es una corrida del agente). */
  id: string | null;
  at: Date;
  costUsd: number;
}

async function insertConversation(
  tx: AppTx,
  tenantId: string,
  channelIds: Record<'centro' | 'norte', string>,
  sellerIds: Record<'centro' | 'norte', string>,
  ownerId: string,
  products: Map<string, Product>,
  plan: PlannedConversation,
  runs: RunRecord[],
  reads: ReadRecord[],
) {
  const channelId = channelIds[plan.channel];
  const sellerId = sellerIds[plan.channel];
  const first = plan.messages[0]!.at;
  const last = plan.messages.at(-1)!.at;
  const lastInbound = [...plan.messages].reverse().find((message) => message.who === 'c')!.at;
  const [contact] = await tx
    .insert(contacts)
    .values({ tenantId, waId: phone(), profileName: plan.name, firstSeenAt: first, lastSeenAt: lastInbound })
    .returning({ id: contacts.id });

  // Productos que nombra la IA: {cita:Nombre exacto|cómo lo dice} → el texto natural (sin links); el SKU cuenta
  // como producto consultado para el top de Métricas.
  const cited: string[][] = [];
  const texts = plan.messages.map((message) => {
    const skus: string[] = [];
    const text = message.text?.replace(/\{cita:([^}|]+)\|([^}]+)\}/g, (_, name: string, say: string) => {
      const product = products.get(name);
      if (!product) throw new DemoError(`Producto de la demo que no está en el catálogo: ${name}`);
      skus.push(product.sku);
      return say;
    });
    if (text?.includes('{')) throw new DemoError('Marca de producto mal escrita en un chat de la demo.');
    cited.push(skus);
    return text ?? null;
  });

  const handoffAt = plan.handoff
    ? (plan.messages.find((message) => message.who === 'ia' && HANDOFF_TEXTS.has(message.text ?? ''))?.at ??
      last)
    : null;
  const [conversation] = await tx
    .insert(conversations)
    .values({
      tenantId,
      channelId,
      contactId: contact!.id,
      createdAt: first,
      lastMessageAt: last,
      lastInboundAt: lastInbound,
      leadScore: plan.score,
      leadScorePeak: plan.score,
      leadTier: plan.tier,
      leadScoreAt: last,
      qualificationTurns: Math.min(plan.messages.filter((message) => message.who === 'c').length, 6),
      suggestionsCount: Math.min(cited.filter((skus) => skus.length > 1).length, 2),
      extractedData: plan.extracted,
      handedOffAt: handoffAt,
      handoffReason: plan.handoff?.reason ?? null,
      handoffSummary: plan.handoff?.summary ?? null,
      aiPausedUntil: plan.pausedUntil,
      status: plan.closed ? 'closed' : 'open',
      closedAt: plan.closed?.at ?? null,
      closedBy: plan.closed?.bySeller ? sellerId : null,
      closeOutcome: plan.closed?.outcome ?? null,
    })
    .returning({ id: conversations.id });

  const inserted = await tx
    .insert(messages)
    .values(
      plan.messages.map((message, index) => ({
        tenantId,
        conversationId: conversation!.id,
        channelId,
        externalId: `demo-${randomUUID()}`,
        direction: message.who === 'c' ? 'inbound' : 'outbound',
        senderType: message.who === 'c' ? 'contact' : message.who === 'ia' ? 'ai' : 'user',
        sentByUserId: message.who === 'v' ? sellerId : null,
        type: message.media ?? 'text',
        body: texts[index] ?? null,
        status: message.who === 'c' ? 'received' : 'read',
        raw: { demo: true },
        sentAt: message.at,
      })),
    )
    .returning({ id: messages.id });
  const ids = inserted.map((row) => row.id);

  // Una corrida de IA por cada mensaje de la IA, con el mensaje del cliente que la disparó.
  let triggerId: string | null = null;
  for (const [index, message] of plan.messages.entries()) {
    if (message.who === 'c') triggerId = ids[index]!;
    if (message.who !== 'ia' || !triggerId) continue;
    const text = message.text ?? '';
    const handoff = HANDOFF_TEXTS.has(text);
    const skus = cited[index]!;
    const costUsd = Number((0.006 + random() * 0.012 + skus.length * 0.003).toFixed(8));
    const [run] = (
      await tx.execute<{ id: string }>(sql`
        INSERT INTO ai_runs (tenant_id, conversation_id, trigger_message_id, prompt_version, config_version,
          provider, model, billing_mode, input_tokens, output_tokens, cost_usd, cost_source, latency_ms, score,
          decision, handoff_reason, catalog_citations, created_at)
        VALUES (${tenantId}, ${conversation!.id}, ${triggerId}, 'v2', 1, 'openrouter', ${MODEL}, 'platform',
          ${2600 + Math.floor(random() * 2400)}, ${90 + Math.floor(random() * 160)}, ${costUsd}, 'provider',
          ${1500 + Math.floor(random() * 3000)}, ${plan.score},
          ${handoff ? 'handed_off' : text === ASK_TEXT ? 'asked_text' : 'replied'},
          ${handoff ? (plan.handoff?.reason ?? 'asks_human') : null},
          ${
            skus.length
              ? JSON.stringify({
                  consulted: skus.map((sku) => ({ tool: 'ver_producto', sku })),
                  cited: [],
                })
              : null
          }::jsonb,
          ${message.at.toISOString()}::timestamptz)
        RETURNING id
      `)
    ).rows;
    runs.push({ id: run!.id, at: message.at, costUsd });
  }

  // Vistas: el dueño y el vendedor del número ya la abrieron (se cargan al final, ver markRead).
  if (plan.read) {
    for (const userId of [ownerId, sellerId])
      reads.push({ conversationId: conversation!.id, userId, at: last });
  }

  await refreshConversationMetrics(tx, conversation!.id);
  const review = plan.review?.(ids);
  if (review && plan.closed) {
    const reviewAt = new Date(Math.min(Date.now(), plan.closed.at.getTime() + 86_400_000));
    const reviewCost = Number((0.004 + random() * 0.004).toFixed(8));
    runs.push({ id: null, at: reviewAt, costUsd: reviewCost });
    await tx.execute(sql`
      INSERT INTO conversation_reviews (tenant_id, conversation_id, channel_id, last_message_id, last_message_at,
        prompt_version, config_version, model, cost_usd, customer_outcome, resolved, output, discarded,
        attributed_user_id, created_at)
      SELECT ${tenantId}, ${conversation!.id}, ${channelId}, ${ids.at(-1)!}, ${last.toISOString()}::timestamptz,
        'review-v1', 1, ${MODEL}, ${reviewCost}, ${review.customerOutcome},
        ${review.resolved}, ${JSON.stringify(review.output)}::jsonb, '[]'::jsonb, cm.attributed_user_id,
        ${reviewAt.toISOString()}::timestamptz
      FROM conversation_metrics cm WHERE cm.conversation_id = ${conversation!.id}
    `);
  }
}

/** Si un momento cae en el horario de atención de la demo (hora de Argentina, UTC-3). */
function inBusinessHours(time: number): boolean {
  const local = new Date(time - 3 * 3_600_000);
  const day = local.getUTCDay();
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (day === 0) return false;
  return day === 6 ? minute >= 510 && minute < 780 : minute >= 480 && minute < 1080;
}

/**
 * Minutos de horario de atención hacia atrás → fecha. Los chats activos se ubican dentro del horario aunque
 * el script corra de noche o un domingo: si no, las respuestas de los vendedores contarían 0 minutos.
 */
function businessClock(now: number) {
  let anchor = Math.floor(now / 60_000) * 60_000;
  while (!inBusinessHours(anchor)) anchor -= 60_000;
  const cache = new Map<number, number>([[0, anchor]]);
  let walked = 0;
  let cursor = anchor;
  const at = (minutesAgo: number) => {
    while (walked < minutesAgo) {
      cursor -= 60_000;
      if (inBusinessHours(cursor)) cache.set(++walked, cursor);
    }
    return new Date(cache.get(minutesAgo)!);
  };
  // La noche anterior al último día hábil, 22:40 (para un mensaje fuera de horario).
  const local = new Date(anchor - 3 * 3_600_000);
  const lastNight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 1, 40);
  return { at, lastNight };
}

/** Conversaciones activas: los minutos de horario de atención hacia atrás pasan a fechas. */
function activePlans(now: number): PlannedConversation[] {
  const clock = businessClock(now);
  return DEMO_CHATS.map((chat) => {
    const first = chat.lines[0]![1];
    const at = (minutesAgo: number) =>
      chat.afterHours ? new Date(clock.lastNight + (first - minutesAgo) * 60_000) : clock.at(minutesAgo);
    const planned = chat.lines.map(([who, minutesAgo, content]): PlannedMessage =>
      content === 'audio' || content === 'image'
        ? { who, at: at(minutesAgo), text: null, media: content }
        : { who, at: at(minutesAgo), text: content },
    );
    const last = planned.at(-1)!.at;
    return {
      name: chat.name,
      channel: chat.channel,
      score: chat.score,
      tier: chat.tier,
      extracted: chat.extracted ?? {},
      handoff: chat.handoff ?? null,
      pausedUntil: chat.pausedHours ? new Date(now + chat.pausedHours * 3_600_000) : null,
      closed: chat.closed
        ? { outcome: chat.closed, at: new Date(Math.min(now, last.getTime() + 30 * 60_000)), bySeller: true }
        : null,
      read: chat.read ?? false,
      messages: planned,
    };
  });
}

/** Las RLS de conversation_reads solo dejan escribir las filas propias: van con el pool de administrador. */
async function markRead(tenantId: string, reads: ReadRecord[]) {
  for (const read of reads) {
    await owner.query(
      `INSERT INTO conversation_reads (tenant_id, conversation_id, user_id, last_read_at)
       VALUES ($1, $2, $3, $4::timestamptz + interval '1 minute') ON CONFLICT DO NOTHING`,
      [tenantId, read.conversationId, read.userId, read.at],
    );
  }
}

// ── Créditos (Consumo) ────────────────────────────────────────────────────────────────────────────────

async function chargeRuns(tenantId: string, runs: RunRecord[]) {
  const billing = await owner.query<{ markup: string }>(
    'SELECT markup::text FROM tenant_ai_billing WHERE tenant_id = $1',
    [tenantId],
  );
  const markup = Number(billing.rows[0]!.markup);
  const period = (date: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric',
      month: '2-digit',
    })
      .format(date)
      .concat('-01');
  const client = await owner.connect();
  try {
    await client.query('BEGIN');
    for (const month of new Set(runs.map((run) => period(run.at)))) {
      await client.query(
        `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, created_by, created_at)
         VALUES ($1, $2::date, 'grant', $3, 'system:monthly', $2::date)
         ON CONFLICT (tenant_id, period) WHERE kind = 'grant' DO NOTHING`,
        [tenantId, month, MONTHLY_CREDITS],
      );
    }
    for (const run of runs) {
      const reservation = randomUUID();
      const credits = ((run.costUsd * markup) / 0.001).toFixed(4);
      await client.query(
        `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, reservation_id, created_by, created_at)
         VALUES ($1, $2::date, 'reserve', -60, $3, 'system:ai', $4)`,
        [tenantId, period(run.at), reservation, run.at],
      );
      await client.query(
        `INSERT INTO ai_credit_ledger (tenant_id, period, kind, credits, usd_cost, reservation_id, ai_run_id, created_by, created_at)
         VALUES ($1, $2::date, 'settle', $3, $4, $5, $6, 'system:ai', $7)`,
        [tenantId, period(run.at), `-${credits}`, run.costUsd.toFixed(8), reservation, run.id, run.at],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// ── Principal ─────────────────────────────────────────────────────────────────────────────────────────

/** Si una corrida falla a mitad de camino, se borra lo creado: no queda una Lecer a medias. */
let creating = false;
try {
  const [existing] = await authDatabase.db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, SLUG));
  if (existing && !args.reset) {
    console.log('Lecer ya existe: no se creó nada. Para volver a armarla: npm run db:demo -- --reset');
    process.exit(0);
  }
  if (args.reset) await reset();
  creating = true;

  const source = await sourceCatalog();
  const { tenantId, ids } = await createTeam();
  const now = Date.now();
  const runs: RunRecord[] = [];
  const reads: ReadRecord[] = [];

  const summary = await withTenantTransaction(appDatabase.db, { tenantId }, async (tx) => {
    const channelIds = {} as Record<'centro' | 'norte', string>;
    for (const key of ['centro', 'norte'] as const) {
      const connectedAt = new Date(now - 75 * 24 * 3_600_000);
      const [channel] = await tx
        .insert(channels)
        .values({
          tenantId,
          name: CHANNELS[key].name,
          phoneNumber: CHANNELS[key].phone,
          provider: 'waha',
          connectionType: 'unofficial',
          externalId: CHANNELS[key].session,
          status: 'connected',
          connectedAt,
          defaultUserId: ids[key],
          riskAcceptedAt: connectedAt,
          riskAcceptedBy: ids.owner,
          createdAt: connectedAt,
        })
        .returning({ id: channels.id });
      channelIds[key] = channel!.id;
      await tx.execute(sql`
        INSERT INTO channel_members (tenant_id, channel_id, user_id, created_by)
        VALUES (${tenantId}, ${channel!.id}, ${ids[key]}, ${ids.owner})
      `);
    }
    await new TenantConfigService().insertVersion(
      tx,
      lecerConfig([channelIds.centro, channelIds.norte], source.catalogConfig),
    );
    const linked = await copyCatalog(tx, tenantId, source);
    const productRows = await tx.execute<Product>(sql`SELECT sku, name, url FROM catalog_products`);
    const products = new Map(productRows.rows.map((row) => [row.name, row]));

    const sellerIds = { centro: ids.centro, norte: ids.norte };
    const active = activePlans(now);
    const history = buildHistory(now, random);
    for (const plan of [...history, ...active]) {
      await insertConversation(tx, tenantId, channelIds, sellerIds, ids.owner, products, plan, runs, reads);
    }
    return { linked, products: productRows.rows.length, active: active.length, history: history.length };
  });

  await setBilling(owner, { tenantId, mode: 'platform', monthlyCredits: MONTHLY_CREDITS, by: 'demo' });
  await chargeRuns(tenantId, runs);
  await markRead(tenantId, reads);

  console.log('Demo de Lecer lista.');
  console.log(
    `  Catálogo: ${summary.products} productos (${summary.linked} con el link encontrado en la web). Conversaciones: ${summary.active} activas y ${summary.history} de historial. Corridas de IA: ${runs.length}.`,
  );
  console.log('  Ingresar con (contraseña: la de desarrollo del seed):');
  for (const [role, member] of Object.entries(TEAM)) console.log(`    ${role.padEnd(6)} ${member.email}`);
} catch (error) {
  // Sin el detalle completo: puede traer datos de la demo.
  // Solo los mensajes propios del script o el código del error: el mensaje de un error de la base puede traer
  // la consulta con sus parámetros (nombres y teléfonos).
  const failure = error as { code?: string; cause?: { code?: string } };
  console.error(
    'No se pudo armar la demo:',
    error instanceof DemoError
      ? error.message
      : (failure.cause?.code ?? failure.code ?? (error as Error).name),
  );
  process.exitCode = 1;
  if (creating) {
    await reset().then(
      () => console.error('Se borró lo que se había creado de Lecer.'),
      () => console.error('No se pudo borrar lo creado: correr npm run db:demo -- --reset.'),
    );
  }
} finally {
  await Promise.all([authDatabase.close(), appDatabase.close(), owner.end()]);
}
