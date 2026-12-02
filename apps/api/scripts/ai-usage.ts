// Reporte de consumo de la IA de una empresa en un mes (tarea 008). Corre como ventas_app con la empresa
// activa (RLS), con el mismo AiUsageService que va a usar el panel. Solo fuera de producción en esta tarea.
// Uso: npm run ai:usage -- --tenant <id> [--month 2026-11]   (por defecto, el mes en curso en UTC)
import { parseArgs } from 'node:util';
import { loadLocalEnv } from '../src/config/load-env.js';

if (process.env.NODE_ENV === 'production') {
  console.error('ai:usage no se ejecuta con NODE_ENV=production (en esta tarea).');
  process.exit(1);
}
loadLocalEnv();

const { parseEnv } = await import('../src/config/env.js');
const { createAppDatabase } = await import('../src/db/pools.js');
const { withTenantTransaction } = await import('../src/db/tenant-context.js');
const { AiUsageService } = await import('../src/ai/billing/ai-usage.service.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const { values } = parseArgs({
  options: { tenant: { type: 'string' }, month: { type: 'string' } },
  strict: true,
});
const tenantId = values.tenant?.trim();
const month = values.month?.trim() ?? new Date().toISOString().slice(0, 7);
if (!tenantId || !UUID.test(tenantId) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
  console.error('Uso: npm run ai:usage -- --tenant <id> [--month YYYY-MM]');
  process.exit(1);
}

const env = parseEnv();
const appDatabase = createAppDatabase(env.DATABASE_URL);
try {
  const report = await withTenantTransaction(appDatabase.db, { tenantId }, (tx) =>
    new AiUsageService().report(tx, month),
  );
  const b = report.billing;
  console.log(`Consumo de IA de ${tenantId} en ${report.month}`);
  console.log(
    b
      ? `Facturación: ${b.billingMode}, ${b.monthlyCredits} créditos/mes, margen ×${b.markup}, aviso al ${b.alertThresholdPct} %, ${b.hardLimit ? 'límite duro' : 'límite blando'}`
      : 'Facturación: sin configurar (la IA no corre)',
  );
  console.log('\nCréditos');
  console.table({
    asignados: report.credits.granted,
    ajustes: report.credits.adjusted,
    usados: report.credits.used,
    reservados: report.credits.reserved,
    saldo: report.credits.balance,
  });
  console.log('\nPlata (modo platform, USD)');
  console.table({
    'costo real': report.costUsd,
    cobrado: report.chargedUsd,
    margen: report.marginUsd,
  });
  console.log('\nCorridas por origen, proveedor y modelo (costo de cada corrida; estimated = estimado)');
  console.table(
    report.byModel.map((row) => ({
      origen: row.source,
      proveedor: row.provider ?? '-',
      modelo: row.model,
      modo: row.billingMode ?? '-',
      'fuente del costo': row.costSource ?? '-',
      corridas: row.runs,
      'costo USD': row.costUsd,
    })),
  );
} finally {
  await appDatabase.close();
}
