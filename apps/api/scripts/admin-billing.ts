// Configura la facturación de la IA de una empresa (tarea 008). Solo un administrador de la plataforma:
// se conecta como ventas_owner (DATABASE_URL_MIGRATIONS). En esta tarea, solo fuera de producción.
// Uso: npm run admin:billing -- --tenant <id> --mode platform --credits 50000
//        [--markup 1.5] [--alert 80] [--soft-limit] [--by "nombre"]
//   --soft-limit: avisa pero deja seguir pasado el 100 % (el tope global de la plataforma sigue valiendo).
//   Si cambia el plan a mitad de mes y el grant del mes ya se dio, la diferencia va como adjust.
import { parseArgs } from 'node:util';
import pg from 'pg';
import { loadLocalEnv } from '../src/config/load-env.js';
import { BillingAdminError, setBilling } from './lib/billing-admin.js';

if (process.env.NODE_ENV === 'production') {
  console.error('admin:billing no se ejecuta con NODE_ENV=production (en esta tarea).');
  process.exit(1);
}
loadLocalEnv();

const USAGE =
  'Uso: npm run admin:billing -- --tenant <id> --mode platform --credits <n> [--markup 1.5] [--alert 80] [--soft-limit] [--by "nombre"]';
const { values } = parseArgs({
  options: {
    tenant: { type: 'string' },
    mode: { type: 'string' },
    credits: { type: 'string' },
    markup: { type: 'string' },
    alert: { type: 'string' },
    'soft-limit': { type: 'boolean' },
    by: { type: 'string' },
  },
  strict: true,
});
const ownerUrl = process.env.DATABASE_URL_MIGRATIONS;
if (!values.tenant || !values.mode || !values.credits || !ownerUrl) {
  console.error(ownerUrl ? USAGE : 'Falta DATABASE_URL_MIGRATIONS (conexión de administrador).');
  process.exit(1);
}
if (values.mode !== 'platform' && values.mode !== 'byok') {
  console.error('--mode: platform o byok.');
  process.exit(1);
}
const alert = values.alert === undefined ? undefined : Number(values.alert);
if (alert !== undefined && (!Number.isInteger(alert) || alert < 1 || alert > 99)) {
  console.error('--alert: un entero entre 1 y 99.');
  process.exit(1);
}
if (values.markup !== undefined && !/^\d{1,2}(\.\d{1,3})?$/.test(values.markup)) {
  console.error('--markup: un número entre 0 y 10 con hasta 3 decimales.');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: ownerUrl, application_name: 'ventas-admin', max: 1 });
try {
  const result = await setBilling(pool, {
    tenantId: values.tenant.trim(),
    mode: values.mode,
    monthlyCredits: values.credits.trim(),
    markup: values.markup,
    alertThresholdPct: alert,
    hardLimit: values['soft-limit'] ? false : undefined,
    by: values.by ?? process.env.USERNAME ?? process.env.USER ?? 'admin',
  });
  console.log(
    `Facturación ${result.created ? 'creada' : 'actualizada'}: ${values.mode}, ${values.credits} créditos por mes.`,
  );
  if (result.adjusted) console.log(`Cambio de plan a mitad de mes: ajuste de ${result.adjusted} créditos.`);
} catch (error) {
  console.error(
    error instanceof BillingAdminError ? error.message : 'No se pudo guardar (ver el código del error).',
  );
  if (!(error instanceof BillingAdminError)) console.error((error as { code?: string }).code ?? error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
