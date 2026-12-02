import 'reflect-metadata';
import { loadLocalEnv } from '../src/config/load-env.js';

loadLocalEnv();

// WAHA en los tests: valores propios (nunca la clave real) y una API inalcanzable, así ningún test
// habla con el WAHA de desarrollo ni depende de cómo esté el .env.
process.env.WAHA_WEBHOOK_HMAC_KEY = 'test-only-waha-hmac-key-0123456789abcdef';
process.env.WAHA_BASE_URL = 'http://127.0.0.1:9';
process.env.WAHA_API_KEY = 'test-only-waha-api-key';
process.env.WAHA_WEBHOOK_URL = 'http://host.docker.internal:3000/api/webhooks/waha';
// El trabajo diario de la tarea 026 cerraría y revisaría conversaciones de desarrollo: los tests lo llaman a mano.
process.env.PERFORMANCE_DAILY_ENABLED = 'false';
// Créditos (tarea 008): el trabajo horario le daría el grant a empresas de desarrollo; los tests lo llaman a
// mano. El tope global tiene un valor fijo (el .env puede tener AI_ENABLED=true sin él); los tests del tope
// arman su propio guard.
process.env.AI_BILLING_JOBS_ENABLED = 'false';
process.env.AI_PLATFORM_DAILY_USD_CAP = '1000';
// Los workers buscan trabajos cada 0,5 s (el mínimo de pg-boss) y no cada 1 s: los tests esperan menos.
process.env.JOBS_POLLING_SECONDS = '0.5';
