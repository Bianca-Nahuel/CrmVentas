// Ajusta los créditos del mes en curso de una empresa (tarea 008): compra extra, corrección o devolución.
// Solo un administrador de la plataforma: se conecta como ventas_owner (DATABASE_URL_MIGRATIONS). En esta
// tarea, solo fuera de producción.
// Uso: npm run admin:credits -- --tenant <id> --adjust 10000 --note "compra extra" [--by "nombre"]
//   --adjust negativo descuenta.
import { parseArgs } from 'node:util';
import pg from 'pg';
import { loadLocalEnv } from '../src/config/load-env.js';
import { adjustCredits, BillingAdminError } from './lib/billing-admin.js';

if (process.env.NODE_ENV === 'production') {
  console.error('admin:credits no se ejecuta con NODE_ENV=production (en esta tarea).');
  process.exit(1);
}
loadLocalEnv();

const USAGE = 'Uso: npm run admin:credits -- --tenant <id> --adjust <n> --note "motivo" [--by "nombre"]';
const { values } = parseArgs({
  options: {
    tenant: { type: 'string' },
    adjust: { type: 'string' },
    note: { type: 'string' },
    by: { type: 'string' },
  },
  strict: true,
  allowNegative: true,
});
const ownerUrl = process.env.DATABASE_URL_MIGRATIONS;
if (!values.tenant || !values.adjust || !values.note || !ownerUrl) {
  console.error(ownerUrl ? USAGE : 'Falta DATABASE_URL_MIGRATIONS (conexión de administrador).');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: ownerUrl, application_name: 'ventas-admin', max: 1 });
try {
  const { period } = await adjustCredits(pool, {
    tenantId: values.tenant.trim(),
    credits: values.adjust.trim(),
    note: values.note,
    by: values.by ?? process.env.USERNAME ?? process.env.USER ?? 'admin',
  });
  console.log(`Ajuste de ${values.adjust} créditos registrado en el período ${period}.`);
} catch (error) {
  console.error(
    error instanceof BillingAdminError ? error.message : 'No se pudo guardar (ver el código del error).',
  );
  if (!(error instanceof BillingAdminError)) console.error((error as { code?: string }).code ?? error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
