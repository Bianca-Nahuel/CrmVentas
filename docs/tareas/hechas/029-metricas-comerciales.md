# Tarea 029: Métricas comerciales (embudo de ventas)

## Contexto

La sección **Métricas** del panel (`/metricas`, permiso `metrics.read`: owner, admin y viewer) todavía muestra
"Próximamente". El usuario la definió así: **Métricas es el análisis comercial y de ventas** (cuántos
interesados llegan, cuántos se califican, cuántos compran, qué piden), y **Rendimiento** (tarea 026) es cómo
trabaja el equipo (vendedores, tiempos de respuesta, calidad). Esta tarea no repite nada de Rendimiento.

Los datos ya existen: `conversation_metrics` (una fila por conversación: apertura, nivel máximo del lead,
derivación, cierre y resultado), `conversations` (bandeja `sales`/`other`, motivo de derivación) y
`ai_runs.catalog_citations` (SKUs consultados y citados por el asistente).

## Objetivo

Owner, admin y viewer ven, para un rango de semanas y opcionalmente un número: el embudo (leads → calificados
→ calientes → derivados → ventas) con las tasas de cada paso, su evolución semanal, la comparación por número,
cómo terminan las conversaciones cerradas, por qué se derivan y los productos más consultados.

## Antes de empezar

- `CLAUDE.md`, `.claude/rules/*`, skills `migracion-db` y `angular-developer`.
- Rendimiento (`apps/api/src/performance/`, `apps/web/src/app/pages/performance/`), sobre todo
  `conversation-metrics.ts`, `performance.contracts.ts` y los rangos de semanas.
- RLS de lectura de `conversation_metrics` (0023/0024: el viewer lee los totales) y de `conversations` /
  `ai_runs` (0015: el viewer **no** las lee).

## Pasos / requisitos

### Definiciones (cohorte por fecha de apertura)

- **Lead:** conversación de la bandeja `sales` abierta en el período (hora local de la empresa).
- **Calificado:** lead cuyo nivel máximo fue tibio o caliente. **Caliente:** nivel máximo caliente.
- **Derivado:** lead que la IA pasó a una persona (`handed_off_at`).
- **Venta:** lead cerrado con resultado `sold`. Conversión = ventas ÷ leads.
- Los resultados se cuentan sobre la cohorte con su estado de hoy (una conversación abierta en la semana 1 y
  vendida en la semana 3 cuenta como venta de la semana 1).

### Base

1. `conversation_metrics` suma `inbox` y `handoff_reason` (migración nueva, la llenan `refreshConversationMetrics`
   y `npm run dev:backfill-metrics`), así el viewer los lee con la política de totales que ya existe, sin leer
   `conversations`.
2. Productos más consultados: función `SECURITY DEFINER` `metrics_top_products(from, to, channel)` que devuelve
   solo SKU y cantidad de conversaciones (ver_producto o citado), para la empresa activa y solo si el usuario
   tiene rol owner, admin o viewer. Nada del cliente.

### API

3. `GET /api/metrics/sales?weeks=4|8|12|26&channelId=` (`metrics.read`), con contratos zod en
   `metrics.contracts.ts`: totales y tasas, semanas, por número, resultados de las cerradas, motivos de
   derivación y top 10 de productos (con el nombre del catálogo).

### Panel

4. Cliente regenerado, `api/metrics-api.ts`, página `pages/metrics/` (lazy en `SECTIONS`):
   - filtros de semanas y número;
   - tarjetas de KPIs y el embudo con el porcentaje de cada paso (texto, no solo color/forma);
   - gráfico semanal de leads, calientes y ventas (con tabla accesible);
   - tabla por número, resultados de las cerradas y motivos de derivación con nombres legibles;
   - productos más consultados;
   - estados: cargando, error con reintentar y sin datos.

## Criterios de aceptación

- [ ] Owner, admin y viewer ven Métricas; el seller recibe 403 y no ve la sección.
- [ ] Los números coinciden con los datos sembrados (test de API) y el viewer ve lo mismo que el owner.
- [ ] Ninguna respuesta trae teléfonos, nombres ni texto de mensajes; los productos van por SKU y nombre.
- [ ] Una empresa no ve métricas de otra.
- [ ] `npm run lint`, `npm run typecheck`, `npm run build` y el cliente de la API al día.

## Verificación (obligatoria)

1. Migración: corre sobre la base actual; el backfill llena `inbox` y `handoff_reason`; como `ventas_app` sin
   empresa, 0 filas; la función no devuelve nada para otra empresa ni para un seller.
2. Test de API con una cohorte sembrada (leads de `sales` y uno de `other`, niveles, derivaciones, cierres y
   citas del catálogo): totales, tasas, semanas, por número, resultados, motivos y productos correctos.
3. Test de API: viewer → mismos totales que el owner; seller → 403; sin sesión → 401; otra empresa → sus datos.
4. Test de API: filtro por número y rangos inválidos → 400.
5. Unitarios del panel: formato de tasas y nombres de motivos/resultados.
6. Prueba en el navegador (la hace el usuario) con Cerámicos Demo.
7. `npm run lint`, `npm run typecheck`, `npm run build`.

## Fuera de alcance

- Todo lo del equipo: vendedores, tiempos de respuesta, calidad (eso es Rendimiento).
- Montos de venta (no se registran), costos y créditos (eso es Consumo).
- Exportar a CSV o Excel, rangos de fechas libres y comparación contra el período anterior.
- Valores de los datos que pide el agente (qué ambientes, cuántos m²): queda para una tarea aparte.

## Entregable

Resumen: archivos tocados, resultado de cada punto de la verificación, veredicto de `revisor-codigo` y
`revisor-seguridad`, y decisiones tomadas que no estaban en la tarea.

## Resultado

Hecha el 2026-12-02 en la rama `claude/metricas-comerciales` (sale de `main` con el PR #7). Sin commitear.

### Archivos

- **Base:** `src/db/schema/performance.ts` (`inbox`, `handoff_reason`); `drizzle/0032_metricas_comerciales.sql` (columnas,
  backfill, `metrics_top_products()`, índice en `ai_runs`) y `0033_metricas_comerciales_permisos.sql` (grant de
  UPDATE de las columnas nuevas); `src/performance/conversation-metrics.ts` las llena.
- **API:** `apps/api/src/metrics/` (contracts, service, controller, module); `app.module.ts`; `scripts/openapi.ts`.
- **Panel:** cliente regenerado; `api/metrics-api.ts`; `pages/metrics/metrics-page.ts` (reusa `WeeklyChart`),
  `metrics-format.ts` (+ spec); `pages/metrics.routes.ts`; ruta en `app.routes.ts`.
- **Tests:** `apps/api/test/metrics-api.test.ts`, `apps/web/src/app/pages/metrics/metrics-format.spec.ts`.

### Verificación

| Punto | Estado |
| ----- | ------ |
| 1. Migración, backfill, función sin datos de otra empresa ni para el seller | aplicada; backfill revisado en la base; test escrito, sin correr |
| 2. Embudo con una cohorte sembrada | test escrito, sin correr; probado con datos reales (224 leads, 7 ventas) |
| 3. Viewer igual al owner, seller 403, sin sesión 401, otra empresa | test escrito, sin correr |
| 4. Filtros inválidos → 400 | test escrito, sin correr; `weeks=5` → 400 probado a mano |
| 5. Unitarios del panel | escritos, sin correr |
| 6. Navegador | el usuario; probado con Cerámicos Demo |
| 7. lint, typecheck, build | OK (typecheck: solo el error previo de `inbox-reply.test.ts:317`) |

Extra: `refreshConversationMetrics` corrido como `ventas_app` después de la 0033: OK.

### Revisores

- Los dos marcaron lo mismo en la primera ronda (código BLOQUEANTE, seguridad ALTO): faltaba el `GRANT UPDATE` de
  las columnas nuevas y el refresco de métricas fallaba en todo el flujo. Corregido con la 0033.
- `revisor-codigo`, además: el requisito de `BYPASSRLS` (a la deuda), etiquetas `byok_budget` y
  `unsupported_media`, test de `OUTCOME_LABELS`, semilla en `now()` y la cohorte de los productos (decisión
  #127). Corregidos.
- `revisor-seguridad`: un BAJO (sin `app.user_id` no se chequea el rol), anotado en la deuda.
- Segunda ronda: **APROBADO** por los dos (seguridad comprobó que la 0033 da UPDATE solo sobre las dos columnas
  nuevas y que el `ON CONFLICT` pasa como `ventas_app`).

### Decisiones fuera de la tarea

- La cohorte de los productos son las corridas de la IA del período, no los leads del período (#127).
- La tabla por número muestra solo los números con leads en el período.
