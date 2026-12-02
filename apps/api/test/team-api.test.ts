// Tarea 030: /api/team (equipo de la empresa). Los números de los describe son los puntos de la
// "Verificación" de docs/tareas/en-curso/030-alta-de-empresas-y-equipo.md.
import { Logger } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  addMember,
  createTenant,
  createUser,
  HttpClient,
  startTestContext,
  TEST_PASSWORD,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let tenantA: string;
let tenantB: string;
type Key =
  'owner' | 'admin' | 'admin2' | 'seller' | 'viewer' | 'shared' | 'formerB' | 'support' | 'ownerB' | 'onlyB';
const users = {} as Record<Key, { id: string; email: string }>;
const logged: string[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (response: { body?: unknown }): any => response.body;

async function client(key: Key, tenantId = tenantA) {
  const http = new HttpClient(ctx);
  expect((await http.signIn(users[key].email)).status).toBe(200);
  expect((await http.post('/api/auth/organization/set-active', { organizationId: tenantId })).status).toBe(
    200,
  );
  return http;
}

/** Login con una contraseña dada (las temporales que genera la API). */
async function signInWith(email: string, password: string) {
  const http = new HttpClient(ctx);
  const response = await http.post('/api/auth/sign-in/email', { email, password });
  return { http, status: response.status };
}

const put = (http: HttpClient, userId: string, body: object) =>
  http.request('PUT', `/api/team/${userId}`, body);

beforeAll(async () => {
  for (const level of ['log', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
      logged.push(JSON.stringify(args));
    });
  }
  ctx = await startTestContext();
  for (const key of [
    'owner',
    'admin',
    'admin2',
    'seller',
    'viewer',
    'shared',
    'formerB',
    'support',
    'ownerB',
    'onlyB',
  ] as Key[]) {
    users[key] = await createUser(ctx, `team-${key}`);
  }
  tenantA = await createTenant(ctx, 'team-a', users.owner.id);
  await addMember(ctx, tenantA, users.admin.id, 'admin');
  await addMember(ctx, tenantA, users.seller.id, 'seller');
  await addMember(ctx, tenantA, users.viewer.id, 'viewer');
  await addMember(ctx, tenantA, users.shared.id, 'seller');
  tenantB = await createTenant(ctx, 'team-b', users.ownerB.id);
  await addMember(ctx, tenantB, users.shared.id, 'seller');
  await addMember(ctx, tenantB, users.onlyB.id, 'seller');
  await addMember(ctx, tenantA, users.admin2.id, 'admin');
  // formerB: activo en A y dado de baja en B. support: administrador de la plataforma (soporte), sin empresa.
  await addMember(ctx, tenantA, users.formerB.id, 'seller');
  await addMember(ctx, tenantB, users.formerB.id, 'seller');
  await ctx.ownerPool.query(
    "UPDATE memberships SET status = 'disabled' WHERE tenant_id = $1 AND user_id = $2",
    [tenantB, users.formerB.id],
  );
  await ctx.ownerPool.query("UPDATE users SET role = 'admin' WHERE id = $1", [users.support.id]);
});

afterAll(async () => {
  await ctx?.close();
  vi.restoreAllMocks();
});

describe('2. listado y permisos', () => {
  it('el owner ve a todos y puede asignar admin, vendedor y viewer; el admin, vendedor y viewer', async () => {
    const owner = json(await (await client('owner')).get('/api/team'));
    expect(owner.assignableRoles).toEqual(['admin', 'seller', 'viewer']);
    const emails = owner.members.map((m: { email: string }) => m.email);
    for (const key of ['owner', 'admin', 'seller', 'viewer', 'shared'] as Key[])
      expect(emails).toContain(users[key].email);
    expect(owner.members.find((m: { email: string }) => m.email === users.owner.email)).toMatchObject({
      role: 'owner',
      isYou: true,
    });
    const admin = json(await (await client('admin')).get('/api/team'));
    expect(admin.assignableRoles).toEqual(['seller', 'viewer']);
  });

  it('seller y viewer → 403; sin sesión → 401', async () => {
    expect((await (await client('seller')).get('/api/team')).status).toBe(403);
    expect((await (await client('viewer')).get('/api/team')).status).toBe(403);
    expect((await new HttpClient(ctx).get('/api/team')).status).toBe(401);
  });
});

describe('2. alta', () => {
  it('cuenta nueva con contraseña temporal: entra con ella', async () => {
    const email = `${ctx.prefix}-team-nuevo@example.test`;
    const response = await (
      await client('owner')
    ).post('/api/team', { name: 'Nuevo', email, role: 'seller' });
    expect(response.status).toBe(200);
    const body = json(response);
    expect(body.member).toMatchObject({ email, role: 'seller', status: 'active', isYou: false });
    expect(body.temporaryPassword).toMatch(/^([A-Za-z0-9]{4}-){3}[A-Za-z0-9]{4}$/);
    expect((await signInWith(email, body.temporaryPassword)).status).toBe(200);
    // La contraseña no queda en ningún log.
    expect(logged.some((line) => line.includes(body.temporaryPassword))).toBe(false);
  });

  it('un email que ya tiene cuenta (de otra empresa o de esta) → 409 igual, sin sumarla ni dar datos', async () => {
    const owner = await client('owner');
    for (const email of [users.onlyB.email, users.seller.email]) {
      const res = await owner.post('/api/team', { name: 'Otro nombre', email, role: 'viewer' });
      expect(res.status).toBe(409);
      expect(json(res)).toEqual({ code: 'EMAIL_IN_USE' });
    }
    // onlyB no quedó en A.
    const { rows } = await ctx.ownerPool.query(
      'SELECT 1 FROM memberships WHERE tenant_id = $1 AND user_id = $2',
      [tenantA, users.onlyB.id],
    );
    expect(rows).toEqual([]);
  });

  it('el admin no crea admins; sí vendedores', async () => {
    const admin = await client('admin');
    const denied = await admin.post('/api/team', {
      name: 'A',
      email: `${ctx.prefix}-team-admin2@example.test`,
      role: 'admin',
    });
    expect(denied.status).toBe(403);
    const ok = await admin.post('/api/team', {
      name: 'S',
      email: `${ctx.prefix}-team-seller2@example.test`,
      role: 'seller',
    });
    expect(ok.status).toBe(200);
  });

  it('datos inválidos → 400 (email, rol owner, campos de más)', async () => {
    const owner = await client('owner');
    expect((await owner.post('/api/team', { name: 'X', email: 'no-es-email', role: 'seller' })).status).toBe(
      400,
    );
    expect(
      (await owner.post('/api/team', { name: 'X', email: `${ctx.prefix}-x@example.test`, role: 'owner' }))
        .status,
    ).toBe(400);
    expect(
      (
        await owner.post('/api/team', {
          name: 'X',
          email: `${ctx.prefix}-y@example.test`,
          role: 'seller',
          password: 'mia',
        })
      ).status,
    ).toBe(400);
  });
});

describe('2. rol, baja y reactivación', () => {
  it('el owner cambia el rol; nadie se toca a sí mismo ni al dueño; el admin no toca a un admin', async () => {
    const owner = await client('owner');
    const changed = await put(owner, users.viewer.id, { role: 'seller' });
    expect(changed.status).toBe(200);
    expect(json(changed).role).toBe('seller');
    await put(owner, users.viewer.id, { role: 'viewer' });

    const self = await put(owner, users.owner.id, { role: 'admin' });
    expect([self.status, json(self).code]).toEqual([409, 'SELF']);
    const admin = await client('admin');
    const toOwner = await put(admin, users.owner.id, { status: 'disabled' });
    expect([toOwner.status, json(toOwner).code]).toEqual([409, 'OWNER']);
    const adminSelf = await put(admin, users.admin.id, { status: 'disabled' });
    expect(json(adminSelf).code).toBe('SELF');
    // Un admin no gestiona a otro admin ni asciende a alguien a admin.
    const promote = await put(admin, users.seller.id, { role: 'admin' });
    expect(promote.status).toBe(403);
  });

  it('dado de baja pierde el acceso en el siguiente request; reactivado vuelve a entrar', async () => {
    const seller = await client('seller');
    expect((await seller.get('/api/leads')).status).toBe(200);
    const owner = await client('owner');
    const off = await put(owner, users.seller.id, { status: 'disabled' });
    expect(json(off).status).toBe('disabled');
    // 401: la baja cierra sus sesiones en esta empresa (no alcanza con el 403 del TenantGuard).
    expect((await seller.get('/api/leads')).status).toBe(401);

    expect((await put(owner, users.seller.id, { status: 'active' })).status).toBe(200);
    const back = await client('seller');
    expect((await back.get('/api/leads')).status).toBe(200);
  });
});

describe('2. contraseña temporal nueva', () => {
  it('reemplaza la anterior y cierra sus sesiones', async () => {
    const viewer = await client('viewer');
    expect((await viewer.get('/api/metrics/sales')).status).toBe(200);
    const response = await (await client('owner')).post(`/api/team/${users.viewer.id}/password`);
    expect(response.status).toBe(200);
    const { temporaryPassword } = json(response);
    expect((await viewer.get('/api/metrics/sales')).status).toBe(401);
    expect((await signInWith(users.viewer.email, TEST_PASSWORD)).status).not.toBe(200);
    expect((await signInWith(users.viewer.email, temporaryPassword)).status).toBe(200);
    expect(logged.some((line) => line.includes(temporaryPassword))).toBe(false);
  });

  it('no si la persona está activa en otra empresa, ni para el dueño ni para uno mismo', async () => {
    const owner = await client('owner');
    const shared = await owner.post(`/api/team/${users.shared.id}/password`);
    expect([shared.status, json(shared).code]).toEqual([409, 'ACTIVE_IN_OTHER_TENANT']);
    // Y sigue entrando con la suya.
    expect((await client('shared')).cookies.size).toBeGreaterThan(0);
    const self = await owner.post(`/api/team/${users.owner.id}/password`);
    expect(json(self).code).toBe('SELF');
    const toOwner = await (await client('admin')).post(`/api/team/${users.owner.id}/password`);
    expect(json(toOwner).code).toBe('OWNER');
  });
});

describe('cuentas que no se tocan desde una empresa', () => {
  it('el admin no gestiona a otro admin', async () => {
    const admin = await client('admin');
    const res = await put(admin, users.admin2.id, { status: 'disabled' });
    expect([res.status, json(res).code]).toEqual([403, 'ROLE_NOT_ALLOWED']);
    const pw = await admin.post(`/api/team/${users.admin2.id}/password`);
    expect(json(pw).code).toBe('ROLE_NOT_ALLOWED');
  });

  it('una cuenta de soporte de la plataforma no se suma ni se le cambia la contraseña', async () => {
    const owner = await client('owner');
    const add = await owner.post('/api/team', {
      name: 'Soporte',
      email: users.support.email,
      role: 'seller',
    });
    // El mismo 409 que cualquier email con cuenta: no revela que es de soporte.
    expect([add.status, json(add).code]).toEqual([409, 'EMAIL_IN_USE']);
    // Aunque la membresía exista (alta desde el servidor), el reset tampoco.
    await addMember(ctx, tenantA, users.support.id, 'seller');
    const pw = await owner.post(`/api/team/${users.support.id}/password`);
    expect([pw.status, json(pw).code]).toEqual([409, 'ACCOUNT_NOT_ALLOWED']);
  });

  it('el reset tampoco si la membresía en la otra empresa está dada de baja', async () => {
    const pw = await (await client('owner')).post(`/api/team/${users.formerB.id}/password`);
    expect([pw.status, json(pw).code]).toEqual([409, 'ACTIVE_IN_OTHER_TENANT']);
  });

  it('las rutas de membresía de Better Auth no se usan por HTTP (se saltearían las reglas)', async () => {
    const admin = await client('admin');
    const { rows } = await ctx.ownerPool.query<{ id: string }>(
      'SELECT id FROM memberships WHERE tenant_id = $1 AND user_id = $2',
      [tenantA, users.seller.id],
    );
    for (const [path, body] of [
      ['update-member-role', { memberId: rows[0]!.id, role: 'admin', organizationId: tenantA }],
      ['remove-member', { memberIdOrEmail: rows[0]!.id, organizationId: tenantA }],
      ['invite-member', { email: `${ctx.prefix}-inv@example.test`, role: 'admin', organizationId: tenantA }],
      ['leave', { organizationId: tenantA }],
    ] as const) {
      const res = await admin.post(`/api/auth/organization/${path}`, body);
      expect(res.status, path).toBe(403);
      expect(res.body?.code, path).toBe('USE_TEAM_API');
    }
  });
});

describe('3. aislamiento', () => {
  it('el owner de A no ve ni toca a quien solo está en B', async () => {
    // ownerB solo está en B.
    const owner = await client('owner');
    const list = json(await owner.get('/api/team'));
    expect(list.members.map((m: { email: string }) => m.email)).not.toContain(users.ownerB.email);
    expect((await put(owner, users.ownerB.id, { status: 'disabled' })).status).toBe(404);
    expect((await owner.post(`/api/team/${users.ownerB.id}/password`)).status).toBe(404);
    expect((await put(owner, 'no-es-uuid', { status: 'disabled' })).status).toBe(404);
    // Y B sigue igual.
    const b = json(await (await client('ownerB', tenantB)).get('/api/team'));
    expect(b.members.find((m: { email: string }) => m.email === users.onlyB.email)).toMatchObject({
      role: 'seller',
      status: 'active',
    });
  });
});
