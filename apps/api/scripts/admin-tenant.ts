// Alta de una empresa cliente con su owner (tarea 030). Solo un administrador de la plataforma.
// - El owner se crea con una contraseña temporal que se imprime UNA vez. Si el email ya tiene cuenta, se
//   corta, salvo --existing-owner (confirmado con la persona por otro medio): esa cuenta no se toca.
// - Con --credits, además el plan de créditos de IA (como npm run admin:billing).
// Idempotente: si el slug ya existe, no crea nada. En esta tarea, solo fuera de producción.
// Uso: npm run admin:tenant -- --name "Lecer" --slug lecer --industry ceramicos
//        --timezone America/Argentina/Buenos_Aires --owner-email ana@lecer.com.ar --owner-name "Ana"
//        [--credits 50000] [--existing-owner]
//   --existing-owner: usar una cuenta que ya existe con ese email (solo si se confirmó que es de esa persona).
import { parseArgs } from 'node:util';
import { loadLocalEnv } from '../src/config/load-env.js';

if (process.env.NODE_ENV === 'production') {
  console.error('admin:tenant no se ejecuta con NODE_ENV=production (en esta tarea).');
  process.exit(1);
}
loadLocalEnv();

const { eq } = await import('drizzle-orm');
const { default: pg } = await import('pg');
const { parseEnv } = await import('../src/config/env.js');
const { createAuthDatabase } = await import('../src/db/pools.js');
const { createAuth } = await import('../src/auth/auth.js');
const { tenants, users } = await import('../src/db/schema/auth.js');
const { temporaryPassword } = await import('../src/team/temp-password.js');
const { BillingAdminError, setBilling } = await import('./lib/billing-admin.js');

const USAGE =
  'Uso: npm run admin:tenant -- --name "Empresa" --slug empresa --industry rubro --timezone America/Argentina/Buenos_Aires --owner-email email --owner-name "Nombre" [--credits 50000] [--existing-owner]';
const { values } = parseArgs({
  options: {
    name: { type: 'string' },
    slug: { type: 'string' },
    industry: { type: 'string' },
    timezone: { type: 'string' },
    'owner-email': { type: 'string' },
    'owner-name': { type: 'string' },
    credits: { type: 'string' },
    'existing-owner': { type: 'boolean' },
  },
  strict: true,
});
const name = values.name?.trim();
const slug = values.slug?.trim().toLowerCase();
const industry = values.industry?.trim();
const timezone = values.timezone?.trim();
const ownerEmail = values['owner-email']?.trim().toLowerCase();
const ownerName = values['owner-name']?.trim();
if (!name || !slug || !industry || !timezone || !ownerEmail || !ownerName) {
  console.error(USAGE);
  process.exit(1);
}
if (!/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/.test(slug)) {
  console.error('--slug: minúsculas, números y guiones (hasta 50).');
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail) || ownerEmail.length > 254) {
  console.error('--owner-email: un email válido.');
  process.exit(1);
}
if (name.length > 120 || ownerName.length > 120 || industry.length > 60) {
  console.error('--name y --owner-name: hasta 120 caracteres; --industry: hasta 60.');
  process.exit(1);
}
if (values.credits !== undefined && !/^\d{1,10}(\.\d{1,4})?$/.test(values.credits.trim())) {
  console.error('--credits: un número >= 0 con hasta 4 decimales.');
  process.exit(1);
}
const ownerUrl = process.env.DATABASE_URL_MIGRATIONS;
if (values.credits !== undefined && !ownerUrl) {
  console.error('--credits necesita DATABASE_URL_MIGRATIONS (conexión de administrador).');
  process.exit(1);
}

const env = parseEnv();
const authDatabase = createAuthDatabase(env.DATABASE_URL_AUTH);
const auth = createAuth(env, authDatabase.db);
try {
  const [existingTenant] = await authDatabase.db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, slug));
  if (existingTenant) {
    console.log(`Ya existe una empresa con el slug "${slug}" (${existingTenant.id}): no se creó nada.`);
    process.exit(0);
  }

  let password: string | null = null;
  const [existingUser] = await authDatabase.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, ownerEmail));
  let ownerId = existingUser?.id;
  // Sin verificación de email, una cuenta que ya existe puede haberla creado otra persona con ese email
  // (y tener su contraseña). Se usa solo si quien da el alta lo confirmó por otro medio (--existing-owner).
  if (ownerId && !values['existing-owner']) {
    console.error(
      'Ese email ya tiene una cuenta. Confirmá con la persona que es suya (por otro medio) y volvé a correr con --existing-owner.',
    );
    process.exit(1);
  }
  if (!ownerId) {
    password = temporaryPassword();
    // createUser del plugin admin: el registro público está desactivado (disableSignUp).
    const created = await auth.api.createUser({ body: { email: ownerEmail, name: ownerName, password } });
    ownerId = created.user.id;
    // Se muestra ya: si después falla la empresa, la cuenta existe y al reintentar se usa esta contraseña.
    console.log(`Owner creado: ${ownerEmail}.`);
    console.log(`Contraseña temporal (se muestra una sola vez; que la cambie al entrar): ${password}`);
  }
  const tenant = await auth.api.createOrganization({
    body: { name, slug, industry, timezone, userId: ownerId },
  });
  if (!tenant) throw new Error('No se pudo crear la empresa');
  console.log(`Empresa creada: ${name} (${tenant.id}).`);
  if (!password) console.log(`Owner: ${ownerEmail} (ya tenía cuenta: entra con su contraseña).`);

  if (values.credits !== undefined) {
    const pool = new pg.Pool({ connectionString: ownerUrl, application_name: 'ventas-admin', max: 1 });
    try {
      await setBilling(pool, {
        tenantId: tenant.id,
        mode: 'platform',
        monthlyCredits: values.credits.trim(),
        by: process.env.USERNAME ?? process.env.USER ?? 'admin',
      });
      console.log(`Plan de IA: ${values.credits.trim()} créditos por mes.`);
    } catch (error) {
      console.error(
        error instanceof BillingAdminError
          ? `La empresa se creó, pero no el plan: ${error.message} (cargalo con npm run admin:billing).`
          : 'La empresa se creó, pero no el plan (cargalo con npm run admin:billing).',
      );
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  } else {
    console.log('Sin plan de IA: la IA no responde hasta cargarlo con npm run admin:billing.');
  }
  console.log('Siguiente: entrar al panel, guardar la configuración del agente y conectar el número.');
} catch (error) {
  // Sin el detalle: puede traer el email.
  console.error(
    'No se pudo dar de alta la empresa:',
    (error as { code?: string; status?: string }).status ?? 'error',
  );
  process.exitCode = 1;
} finally {
  await authDatabase.close();
}
