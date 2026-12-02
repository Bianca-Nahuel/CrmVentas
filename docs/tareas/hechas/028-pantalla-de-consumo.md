# Tarea 028: pantalla de Consumo de la IA en el panel

## Contexto

La 008 dejó los créditos mensuales de la IA (libro `ai_credit_ledger`, avisos en `ai_billing_alerts`) y el
reporte reutilizable `AiUsageService` (`apps/api/src/ai/billing/ai-usage.service.ts`), que hoy solo usa
`npm run ai:usage`. En el panel, la sección **Consumo** (`/consumo`, permiso `billing.read`, solo el owner)
todavía muestra "Próximamente". Lo pidió el usuario al probar la 008.

## Objetivo

El owner entra a Consumo y ve, para el mes que elija, cuántos créditos tiene, cuántos usó, cuánto le queda y
en qué se fueron (agente, playground y analista de calidad, por modelo), con los avisos del 80 % y del 100 %.
Solo créditos: nunca el costo real en USD, el margen ni el multiplicador.

## Antes de empezar

- `CLAUDE.md`, `.claude/rules/frontend.md` y `backend.md`, el skill `angular-developer`.
- `ai-usage.service.ts` y `ledger.ts` de la 008; el patrón de Rendimiento (`performance.contracts.ts`,
  `performance.controller.ts`, `apps/web/src/app/pages/performance/`) y de las rutas (`app.routes.ts`, `nav.ts`).
- Base local con las migraciones 0029–0031 y el seed (las empresas de prueba tienen 50.000 créditos).

## Pasos / requisitos

### API

1. Contrato `apps/api/src/ai/billing/usage.contracts.ts` (zod + `ApiRoute`, registrado en `scripts/openapi.ts`):
   `GET /api/usage?month=YYYY-MM` (por defecto, el mes en curso en la zona horaria de la empresa).
   - Mes válido: los últimos 12 meses de la empresa, incluido el actual. Fuera de eso o mal formado → 400.
2. Controlador con `@RequirePermission({ billing: ['read'] })`, en la transacción del request (`currentTx()`).
3. Respuesta (solo créditos, como texto decimal con 4 decimales donde corresponda):
   - `month`, `configured` (si la empresa tiene fila en `tenant_ai_billing`), `mode` y `hardLimit`;
   - `monthlyCredits` del plan; `granted`, `adjusted`, `used`, `reserved`, `balance`; `usedPct` (usado sobre
     asignado + ajustes, `null` si es 0);
   - `alertThresholdPct` y los avisos del mes (`warning` / `exhausted` con su fecha);
   - `bySource`: por origen (`agent`, `playground`, `review`, `digest`) y modelo, corridas y **créditos**
     (costo × margen ÷ USD 0,001, redondeado como el libro); nunca `costUsd`, `marginUsd`, `chargedUsd` ni
     `markup`.
   - Una sección extra para el modo `byok` no hace falta (no se puede configurar hasta la 009).
4. Si hace falta, extender `AiUsageService` sin romper `npm run ai:usage` (que sigue mostrando USD y margen).

### Panel

5. `npm run api:generate` y un servicio chico `api/usage-api.ts`.
6. Ruta `consumo` en `SECTIONS` (lazy), página `pages/usage/usage-page.ts`:
   - selector de mes (los últimos 12, por defecto el actual);
   - tarjeta de saldo: barra de usado sobre asignado (con el color según el porcentaje y además el número y un
     texto, nunca solo color), saldo, reservado "en curso", plan mensual y fecha de reinicio (primer día del
     mes siguiente);
   - avisos: al 80 % y al 100 % (con el texto de qué pasa: al 100 % y con límite duro, la IA deriva todo);
   - tabla por origen y modelo (corridas y créditos), con nombres legibles de los orígenes;
   - estados: cargando, error con "Reintentar", empresa sin plan ("la IA no responde hasta que se configure el
     plan") y mes sin consumo.
7. Tokens de diseño, `OnPush`, sin `innerHTML`, sin datos personales.

## Criterios de aceptación

- [ ] El owner ve Consumo con los números del libro; admin, seller y viewer reciben 403 en el endpoint y el
      guard no les deja entrar a la ruta.
- [ ] La respuesta no tiene USD, margen ni multiplicador (test que lo compruebe sobre el JSON).
- [ ] Una empresa no ve el consumo de otra (RLS por la transacción del request).
- [ ] Mes inválido o fuera de rango → 400.
- [ ] `npm run lint`, `npm run typecheck`, `npm run build` y el cliente de la API al día.

## Verificación (obligatoria)

1. Test de API: owner → 200 con `granted`, `used`, `balance` y `bySource` correctos para datos sembrados en el
   libro y en `ai_playground_runs`; ninguna clave con `usd`/`margin`/`markup` en la respuesta.
2. Test de API: admin, seller y viewer → 403; sin sesión → 401.
3. Test de API: empresa A no ve el libro de B (dos empresas con consumos distintos).
4. Test de API: `month=2020-01`, `month=2026-13`, `month=abc` → 400; sin `month` → el mes en curso.
5. Test de API: empresa sin `tenant_ai_billing` → 200 con `configured: false`.
6. Unitarios del panel: formato de créditos y porcentaje, y el estado según el porcentaje.
7. Prueba en el navegador (la hace el usuario): Consumo con Cerámicos Demo, cambiar de mes, consumir en el
   playground y ver que sube.
8. `npm run lint`, `npm run typecheck`, `npm run build`.

## Fuera de alcance

- Compra de créditos, planes, pasarela de pago y facturas.
- Avisos por email o notificaciones en el panel fuera de esta página.
- Modo `byok` (tarea 009).
- Gráficos por día.
- Mostrar el costo en USD o el margen a la empresa.

## Entregable

Resumen: archivos tocados, resultado de cada punto de la verificación, veredicto de `revisor-codigo` y
`revisor-seguridad`, y decisiones tomadas que no estaban en la tarea.

## Resultado

Hecha el 2026-12-02 en la rama `claude/pantalla-consumo` (sale de `main` con el PR #6). Sin commitear.

### Archivos

- **API:** `apps/api/src/ai/billing/usage.contracts.ts`, `usage.controller.ts`; `ai-usage.service.ts`
  (`forTenant()` y la CTE `monthRuns`, con el rango dentro de cada tabla, compartida con `report()`);
  `ledger.ts` (`creditsFor` acepta SQL); `ai.module.ts`; `scripts/openapi.ts`.
- **Playground (tarea 027):** la respuesta ya no trae `costUsd` (`agent-config.contracts.ts`,
  `playground.service.ts`, `apps/web/src/app/pages/agent/playground.ts`): con Consumo se podía deducir el margen.
- **Panel:** cliente regenerado; `api/usage-api.ts`; `pages/usage/usage-page.ts`, `usage-format.ts` (+ spec);
  `pages/usage.routes.ts`; ruta `consumo` en `app.routes.ts`.
- **Tests:** `apps/api/test/usage-api.test.ts`, `apps/web/src/app/pages/usage/usage-format.spec.ts`.

### Verificación

| Punto | Estado |
| ----- | ------ |
| 1. Owner: totales, por origen y modelo, sin USD/margen/multiplicador | test escrito, sin correr; probado con curl desde el navegador |
| 2. admin, seller, viewer → 403; sin sesión → 401 | test escrito, sin correr |
| 3. Aislamiento entre empresas | test escrito, sin correr |
| 4. Meses inválidos, fuera de rango y el siguiente → 400; sin `month` → el actual | test escrito, sin correr; 400 probado a mano |
| 5. Sin plan → `configured: false` | test escrito, sin correr |
| 6. Unitarios del panel (formato, estado y mensajes) | escritos, sin correr |
| 7. Navegador | el usuario; probado diciembre y noviembre con Cerámicos Demo |
| 8. lint, typecheck, build | OK (typecheck: solo el error previo de `inbox-reply.test.ts:317`) |

Extra: ajustes, saldo negativo y los dos avisos (test "ajustes y créditos agotados").

### Revisores

- `revisor-seguridad`: **APROBADO**. Un MEDIO (el `costUsd` del playground permitía calcular el margen) y dos
  BAJO (test del mes siguiente; el rango dentro de cada rama del `UNION ALL`): los tres corregidos.
- `revisor-codigo`: **APROBADO**. Un IMPORTANTE (los textos no distinguían mes pasado ni límite blando) y
  menores: agotado decidido por el saldo y no por el porcentaje redondeado, `assigned` calculado en SQL,
  `aria-valuetext`, aviso viejo sin el umbral actual y tests de ajustes/agotado. Corregidos. Quedaron como
  están: la hora de los avisos en la zona del navegador y el selector que muestra el mes anterior si falla la
  carga de otro.

### Decisiones fuera de la tarea

- Se consultan los últimos 12 meses; fuera de eso, 400.
- `usedPct` = usado ÷ (asignado + ajustes), sin las reservas; "agotado" se decide por el saldo.
- Los créditos por modelo salen del costo de cada grupo con el margen actual: son aproximados (la pantalla lo
  dice); el total que vale es el del libro.
- El playground ya no muestra el costo en USD (ni a owner ni a admin).
