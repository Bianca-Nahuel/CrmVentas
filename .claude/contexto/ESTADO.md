# Estado del proyecto

_Última actualización: 2026-12-02 (tarea 031, demo de Lecer)_

> Esta rama (`claude/bandeja-y-leads`) sale de `claude/panel-angular-base`, que sale de `main`. El estado de
> la tarea 010 del agente (rama `claude/hopeful-darwin-mfj88r`, decisiones #63–#67) no está acá: al mergear,
> juntar los dos `ESTADO.md`.

## Hecho

- **Prompt v3 y ajustes de la demo (2026-12-02, sin commitear):** la IA nombra los productos como un vendedor y manda links solo si el cliente los pide (decisión #130, capa fija v3 en producción). Demo de Lecer con emails por rol (`dueno@`, `admin@`, `vendedor.centro@`, `vendedor.norte@`) y chats sin links. Revisores aprobados (se sacaron marcas reales de la capa fija y frases de la demo que afirmaban disponibilidad). **Falta:** que el usuario corra las evals (`npm run evals -- --prompt v2 --max-usd 0.30` y después sin `--prompt`) y `npm run test`.

- **Tarea 031 (demo de Lecer para la presentación):** hecha el 2026-12-02, **sin commitear** (los cambios están sobre la rama ya mergeada `claude/waha-y-ajustes-panel`: commitear en una rama nueva desde `main`). Ver el "Resultado" en `docs/tareas/hechas/031-demo-lecer.md`, la decisión #129 y la deuda de la 031.
  - **Qué hay:** `npm run db:demo [-- --reset]` arma la empresa Lecer (dueño, admin y dos vendedores @lecer.com.ar con la contraseña de desarrollo del seed), dos números, configuración del agente, el catálogo real con precios y 79 links nuevos, 25 conversaciones activas y 8 semanas de historial. Arreglo del panel: motivos de derivación sin nombre en Métricas.
  - **Verificación:** corrida dos veces (no duplica) y con `--reset`; recorrido del panel como dueño y como vendedora; sin datos basura; lint OK; typecheck solo con el error previo de `inbox-reply.test.ts:317`. Tests sin correr (`metrics-format.spec.ts`).
  - **Revisores:** aprobaron los dos; se corrigieron los IMPORTANTE y el MEDIO.
  - **Al commitear:** dejar afuera `.claude/launch.json` y `tools/panel-pruebas/`.

- **Tarea 030 (alta de empresas y equipo):** hecha el 2026-12-02; mergeada a `main` en el PR #9 (y el PR #10: WAHA 2026.11.1, spinner del QR y datos obtenidos en tarjetas). Ver el "Resultado" en `docs/tareas/hechas/030-alta-de-empresas-y-equipo.md`, la decisión #128 y la deuda de la 030.
  - **Qué hay:** `npm run admin:tenant` (empresa + owner + plan), sección **Equipo** (alta con contraseña temporal, rol, baja/reactivación, contraseña nueva) y **Mi cuenta** (cambiar contraseña). Un email que ya tiene cuenta no se suma desde el panel (lo resuelve soporte).
  - **Verificación:** lint, typecheck y build OK; probado a mano en el navegador; tests escritos (`team-api.test.ts`, `team-format.spec.ts`, ajustes en `auth-flow.test.ts` y `nav.spec.ts`) y **sin correr**.
  - **Revisores:** aprobaron los dos en la tercera ronda (seguridad marcó la toma de cuentas por email ajeno; corregido).
  - **Al commitear:** dejar afuera `.claude/launch.json` y `tools/panel-pruebas/`.

- **Tarea 029 (Métricas comerciales):** hecha el 2026-12-02; mergeada a `main` en el PR #8. Ver el "Resultado" en `docs/tareas/hechas/029-metricas-comerciales.md`, la decisión #127 y la deuda de la 029.
  - **Qué hay:** `GET /api/metrics/sales` (owner, admin y viewer) y la sección Métricas: embudo, por semana, por número, cómo terminan, por qué se derivan y productos más consultados. Rendimiento sigue siendo lo del equipo.
  - **Migraciones 0032 y 0033:** ya aplicadas en la base local (la 0033 da el permiso de las columnas nuevas; sin ella se caía el refresco de métricas).
  - **Verificación:** lint, typecheck y build OK; probado en el navegador con Cerámicos Demo; refresco de métricas probado como ventas_app; tests escritos (`apps/api/test/metrics-api.test.ts`, `metrics-format.spec.ts`) y **sin correr**.
  - **Al commitear:** dejar afuera `.claude/launch.json` y `tools/panel-pruebas/`.

- **Tarea 028 (pantalla de Consumo):** hecha el 2026-12-02; mergeada a `main` en el PR #7. Ver el "Resultado" en `docs/tareas/hechas/028-pantalla-de-consumo.md` y la decisión #126.
  - **Qué hay:** `GET /api/usage` (solo owner, solo créditos) y la sección Consumo del panel (mes, saldo, avisos y uso por origen y modelo). El playground ya no muestra el costo en USD.
  - **Verificación:** lint, typecheck y build OK; probado en el navegador con Cerámicos Demo; tests escritos (`apps/api/test/usage-api.test.ts`, `usage-format.spec.ts`) y **sin correr**.
  - **Revisores:** aprobaron los dos; los hallazgos se corrigieron.
  - **Al commitear:** dejar afuera `.claude/launch.json` y `tools/panel-pruebas/`.

- **Tarea 008 (créditos y control de gasto de la IA):** hecha el 2026-12-02; mergeada a `main` en el PR #6 (junto con sacar el extractor de Catálogo → Configuración). Ver el "Resultado" en `docs/tareas/hechas/008-creditos-y-control-de-gasto.md`, las decisiones #118 a #125 y la deuda de la 008.
  - **Qué hay:** `tenant_ai_billing`, libro `ai_credit_ledger` solo de agregado y `ai_billing_alerts`; `CreditBudgetGuard` (lock por empresa, tope global `AI_PLATFORM_DAILY_USD_CAP`, avisos del 80 % y 100 %); trabajo `ai-billing-hourly` (grant mensual y reservas huérfanas); `npm run admin:billing`, `admin:credits` (como `ventas_owner`) y `ai:usage`.
  - **Migraciones 0029 a 0031:** ya aplicadas en la base local. El seed da 50.000 créditos por mes a las empresas de prueba (ya corrido).
  - **`AI_PLATFORM_DAILY_USD_CAP` es obligatoria con `AI_ENABLED=true`:** el usuario tiene que agregarla a su archivo de entorno local (en `.env.example` está con 20); sin ella la API no arranca.
  - **Verificación:** lint y build OK; typecheck solo con el error previo de `inbox-reply.test.ts:317`; tests escritos (`test/ai-billing.test.ts`) y **sin correr** (los corre el usuario).
  - **Revisores:** seguridad aprobó en la primera ronda; código en la segunda.
  - **Al commitear:** dejar afuera `.claude/launch.json` y `tools/panel-pruebas/`.

- **Tarea 027 (paneles de catálogo y configuración del agente):** hecha el 2026-11-02; commiteada y mergeada a `main` (PR #5). Ver el "Resultado" en `docs/tareas/hechas/027-paneles-catalogo-y-agente.md`, las decisiones #113 a #117 y la deuda de la 027.
  - **Qué hay:**
    - `/catalogo`: Productos, Importar en 3 pasos, Historial con "volver a la anterior" y Configuración con el probador del extractor;
    - `/agente`: 8 secciones con Signal Forms validadas con el mismo zod, historial con comparar y restaurar, y el playground (no envía ni guarda mensajes).
  - **Migraciones 0026 a 0028:** ya aplicadas en la base local.
  - **Dependencias:** `multer` y `@types/multer`.
  - **Verificación:**
    - punto A con curl: OK, salvo la prueba de concurrencia del tope del playground, que la hace el usuario;
    - lint y build: OK;
    - typecheck: falla solo en `apps/api/test/inbox-reply.test.ts:317`, que es previo;
    - tests: sin correr (decisión de la tarea); `catalog-db.test.ts:392` quedó roto, a propósito.
  - **Revisores:** aprobaron los dos.
  - **Falta:** la prueba del usuario en el navegador (punto B, con la guía en el Resultado).
  - **Bundle inicial en 515,63 kB:** ~11 kB son de Signal Forms (`@angular/core`). Decidir si se sube el presupuesto.
  - **Al commitear:** dejar afuera `.claude/launch.json` y `tools/panel-pruebas/`.

- **Tarea 011 (canales, conexión por QR):** hecha el 2026-11-02 en la rama `claude/canales-qr` (sale de `46b6e92`), commiteada y pusheada. Ver el "Resultado" en `docs/tareas/hechas/011-canales-conexion-por-qr.md`, las decisiones #94 a #101 y la deuda de la 011.
  - **Qué hay:** alta de números por QR desde `/canales` (sin cartel de riesgo, #101), reconectar, desconectar, cancelar y levantar la pausa; número único en toda la base; `channel_events`; cola `whatsapp-session-close`; tope de 20 sesiones abiertas por empresa.
  - **Verificación:** API 722/722, panel 101/101, e2e de canales, capturas y respuesta 84/84; lint y typecheck OK. Los dos revisores aprobaron; el usuario aprobó las capturas.
  - **Falta:** la prueba real con WAHA.

- **Tarea 025 (tiempo real de la bandeja, SSE):** hecha el 2026-11-01 en la rama `claude/tiempo-real-bandeja` (sale de `claude/responder-desde-panel`). Ver el "Resultado" en `docs/tareas/hechas/025-tiempo-real-bandeja.md` y las decisiones #88 a #93. El usuario aprobó las capturas. **Sin commitear todavía.**
  - **Qué hay:**
    - LISTEN/NOTIFY dentro de la transacción de cada cambio y `GET /api/events` filtrado por empresa y número, que se revalida y se corta con logout, sesión revocada, membresía, cambio de empresa o número quitado;
    - en el panel: `RealtimeService`, indicador de conexión, filas que se actualizan en su lugar, chip "Nueva", pastilla "↑ N nuevas" y "↓ N mensajes nuevos";
    - el refresco de 30 s queda solo como respaldo.
  - **Verificación:** API 673/673, panel 96/96, e2e 103/103 (desde un seed limpio), y lint, typecheck y build OK (497,94 kB). Los dos revisores aprobaron.
  - **Stash `025: formato de Prettier fuera de la tarea`:** `npm run format` reformateó archivos ajenos (`.claude/`, `CLAUDE.md`, evals, docs). Se guardaron en ese stash, sin commitear; decide el usuario.
  - **Los e2e ensucian la base de desarrollo** con conversaciones "Prueba …" que el seed no borra.
  - **Al commitear:** dejar afuera `tools/panel-pruebas/empresas.local.json` y `.claude/launch.json`.

- **Tarea 024 (responder desde el panel):** hecha el 2026-11-01 en la rama `claude/responder-desde-panel`, que sale de `claude/bandeja-y-leads` con la 014 commiteada (`e0ed17a`). Ver el "Resultado" en `docs/tareas/hechas/024-responder-desde-el-panel.md` y las decisiones #83 a #87.
  - **Qué hay:**
    - `POST /api/conversations/:id/messages`, idempotente y con 409 por cada regla de envío;
    - pausa de la IA y cancelación de sus respuestas en cola;
    - estado de cada mensaje (`delivery`) y `reply` en el detalle;
    - caja de respuesta, Reintentar y Actualizar en el panel;
    - proveedor de WhatsApp falso para los e2e y los tests (`WHATSAPP_FAKE_PROVIDER`).
  - **Verificación:** API 653/653, panel 83/83, e2e y lint, typecheck y build OK. Los dos revisores aprobaron.
  - **Capturas:** aprobadas por el usuario.
  - **Falta:** la prueba real con WAHA (con el OK del usuario).
  - **Al commitear:** dejar afuera `tools/panel-pruebas/empresas.local.json` y `.claude/launch.json`.
  - **Al mergear con la 010:** la `0018_outbound_superseded` es igual a su `0014_outbound_superseded`, así que queda una sola. Renumerar las migraciones 0014 a 0018 de esta rama.
  - **El seed ahora pausa los envíos de `sucursal-norte`** (riesgo de bloqueo), para mostrar el aviso.

- Tarea 014 (bandeja y grilla de leads): hecha el 2026-10-30 en la rama `claude/bandeja-y-leads`. Ver el "Resultado" en `docs/tareas/hechas/014-bandeja-y-grilla-de-leads.md` y las decisiones #76 a #82.
  - **Qué hay:** grilla de leads, bandeja con la conversación (solo lectura), reactivar la IA, números y vendedores, visibilidad por número (servicio + RLS) y cliente OpenAPI generado.
  - **Verificación:** API 626/626, panel 72/72, e2e 65/65, y lint, typecheck y build OK. Bundle inicial de 491,7 kB, con tabla nativa (#81). Los dos revisores aprobaron y el usuario aprobó las capturas.
  - **Al commitear:** dejar afuera `tools/panel-pruebas/empresas.local.json` y `.claude/launch.json`.
  - **Al mergear con la rama de la 010:** renumerar las migraciones 0014 a 0017 de esta rama para que vayan después de `0014_outbound_superseded`.

- Tarea 023 (base del panel en Angular, era el archivo `010-panel-angular-base.md`): hecha el 2026-10-30 en la rama `claude/panel-angular-base`. Ver el "Resultado" en `docs/tareas/hechas/023-panel-angular-base.md` y las decisiones #68 a #75.
  - **Stack del panel:** Angular 22 (zoneless) en `apps/web`, Angular CDK + Tailwind v4 y componentes propios.
  - **Identidad propia:** verde petróleo, Plus Jakarta Sans, tokens CSS y modo claro/oscuro. El nombre del producto, "Panel", es un marcador en `apps/web/src/app/brand.ts`.
  - **Pantallas:**
    - login, elegir empresa, sin acceso;
    - layout con barra lateral, que en el celular se colapsa en un menú;
    - menú y guards según los permisos de `libs/shared`.
  - **`/dev/diseno`:** solo existe en desarrollo y muestra el indicador de puntaje listo para la 014.
  - **API:**
    - `disableSignUp`; el seed crea usuarios con `createUser` y suma `baja@example.test`, con la membresía desactivada;
    - control de origen global (403 sin `Origin` confiable, salvo el webhook de WAHA);
    - `GET /api/me/tenants`;
    - permiso `billing` (solo owner).
  - **Verificación:** API 589/589, e2e de Playwright 11/11, 59 unitarios del panel y 32 capturas, que aprobó el usuario. Los dos revisores aprobaron. **Sin commitear todavía.**

- Tarea 007 (catálogo Excel y web): implementada en la nube (rama `claude/vibrant-dirac-ujisy4`) y probada en local el 2026-10-26. Ver el "Resultado" en `docs/tareas/hechas/007-catalogo-excel-y-web.md` y las decisiones #48–#62.
  - Migraciones 0011–0013: `catalog_products` (búsqueda con unaccent + trigramas), `catalog_imports`, `catalog_import_rows`, `product_snapshots`, `ai_runs.catalog_citations`, cola `catalog-refresh`.
  - `npm run dev:import-catalog` (vista previa, `--apply`, `--revert`) y `npm run dev:test-extractor` (un pedido, con las protecciones SSRF).
  - Herramientas `buscar_productos`, `ver_producto` y `calcular_cantidad`; marcas que escribe el código; prompt v2.
  - En la sesión local: DeepSeek pasó a `catalogTools: 'final_tool'` (probe 0/3 y 3/3); opción `exclusive` en el extractor (el JSON-LD de la web real trae la promo como único precio); el render saca la unidad repetida ("por m² por m²").
  - Evals: catálogo 22/26 con DeepSeek `final_tool` (Haiku 17/26); regresión de la 006 77/80. 579 tests. Prueba real por WhatsApp OK (precio de la web con promo y link, 45 m² → 23 cajas, stock → deriva). Los dos revisores aprobaron (solo menores, aplicados).
  - Empresa de prueba (`Cerámicos Demo`): config v4 con `catalog` y el extractor para lecer.com.ar; catálogo real importado (4659 productos). Commiteada en la rama.

- Tarea 006 (reemplazó a "primera respuesta de la IA"): agente configurable con puntaje de lead y calificación antes de derivar.
  - Config del agente versionada en `tenant_configs`, validada con zod en `libs/shared`, cargada con `npm run dev:set-config`. Fixtures de cerámicos e inmobiliaria.
  - Pipeline `ai-reply`: debounce 10 s, cola singleton por conversación, T1 con filtros, modelo fuera de transacción, T2 con lock y los mismos filtros.
  - El puntaje se calcula en código y `decide()` es una función pura; un texto generado solo sale como `SafeReply`, después de los controles de salida.
  - Prompt v1 en dos capas: `<negocio>`, `<datos_del_cliente>` y `<conversacion>`, con escape. Detector en código de disparadores críticos.
  - OpenRouter con `require_parameters`, `data_collection: 'deny'` y `zdr`, razonamiento `low` y ciclo de herramientas listo para la 007.
  - Modelo por defecto `deepseek/deepseek-v4.1-flash` (~USD 0,0009 por turno); `ALLOWED_MODELS` también tiene Haiku 5.5 y GPT-6 Luna.
  - `PresenceService`: visto + "escribiendo…" mientras la IA piensa, que bajó la respuesta de ~25 s a ~19 s.
  - Migraciones 0008–0010 (la 0010 deja a los workers leer la empresa activa).
  - Evals: 80 casos en `evals/`; DeepSeek 77/80 con todas las metas.
  - Decisiones #36–#47 y deuda de la 006. 371 tests. Prueba real OK. Aprobada por los dos revisores. Commiteada (1930c1c).
- Tarea 005: envío por outbox `outbound_messages` (migraciones 0006/0007, cola `whatsapp-outbound` singleton por chat), worker visto → escribiendo → enviar (claim atómico, lock por canal, nunca reenvía un `sending`, 5xx/timeout = `unknown_outcome`), ecos por `message.any` (de una persona → `user` y la IA pausada 12 h), acuses por `message.ack`, `blocked_risk` pausa el canal sin vencimiento. Commiteada (5100f3d).
- Tarea 004: webhook de WAHA con HMAC → cola `whatsapp-inbound` → worker idempotente. Commiteada (f125cc0).
- Tarea 003: tablas de mensajería con RLS y FKs compuestas. Commiteada (cdc370b).
- Tarea 002: NestJS + Better Auth, tres usuarios de base, `TenantGuard`. Commiteada (67b52bf).
- Tareas 000 y 001: proyecto ordenado y entorno de desarrollo.

## En curso

- Nada.

## Hecho (tarea 026)

- **Tarea 026 (revisión de vendedores):** hecha el 2026-11-02; commiteada y mergeada a `main` (PR #5). Ver el "Resultado" en `docs/tareas/hechas/026-revision-de-vendedores.md` y las decisiones #102 a #111. Los dos revisores aprobaron y el usuario aprobó las capturas.
  - **Verificación:** API 769/769, panel 107/107 y e2e 121/121; lint, typecheck y build OK.
  - **Evals del analista:** Haiku 24/24 y DeepSeek 20/24.
  - **Qué hay:**
    - cerrar conversaciones (manual y automático), con la vista "Cerradas";
    - métricas por conversación y semanales, en horario de atención y con atribución por vendedor;
    - el analista de calidad con citas verificadas (Haiku por defecto);
    - la sección Rendimiento.
  - **Migraciones nuevas:** de la 0021 a la 0025, ya aplicadas en la base local.
  - **Stash `026: formato de Prettier fuera de la tarea`:** `npm run format` volvió a tocar archivos ajenos; decide el usuario.
  - **Al commitear:** dejar afuera `.claude/launch.json` y `tools/panel-pruebas/`.
  - **Si `ng serve` muestra código viejo** después de cambiar `libs/shared`, correr `npx ng cache clean` (la caché de Vite guarda la versión anterior).

## Siguiente

- **Tareas 008, 028, 029 y 030:** correr `npm run test` (sobre todo `test/ai-billing.test.ts`, `test/usage-api.test.ts`, `test/metrics-api.test.ts` y `test/team-api.test.ts`) y agregar `AI_PLATFORM_DAILY_USD_CAP` al archivo de entorno local (hoy lo pasa `.claude/launch.json`). La 008, la 028 y la 029 ya están en `main` (PR #6, #7 y #8); la 030, commit y PR. Antes de desplegar: `db:migrate` (0029 a 0033). Antes de desplegar: `db:migrate` (0029 a 0031), configurar la facturación de cada empresa con `admin:billing` y el límite de gasto en la clave de OpenRouter. Siguiente tarea natural: la 009 (claves propias).
- **Antes de desplegar la 027:** `db:migrate` (0026 a 0028).
- **Deuda de la 027:** arreglar `catalog-db.test.ts:392`, escribir los tests de la tarea, pasar los límites en memoria a la base y decidir el presupuesto del bundle. Además, el extractor de Lecer de la empresa de prueba ya no encuentra el precio en la página (revisarlo con el probador del panel).

- **Antes de desplegar la 026:** `db:migrate` (de la 0021 a la 0025) y `npm run dev:backfill-metrics` para las conversaciones existentes.
- **Deuda de la 026:** ver "Deuda pendiente (tarea 026)" en `docs/decisiones.md`. Lo principal: que cada vendedor vea sus propias revisiones, el calendario de feriados y que el tope diario cuente los intentos fallidos.

- **Prueba real de la 011 con WAHA** (con el OK del usuario y el número de prueba): alta desde el panel, escaneo, entrante en la bandeja, desconectar y reconectar. Confirmar qué responde `/logout` en una sesión sin teléfono (se asumió 422).
- **Antes de desplegar:** `db:migrate` sobre una base vacía (la 0020 se editó después de aplicarla en local).
- **Bundle inicial en 501,25 kB** (aviso en 500 kB): decidir si se recorta o se sube el presupuesto.
- **Worktree de comparación de la 011:** en el scratchpad (`.../scratchpad/base`) hay uno con `node_modules` como junction. **No** usar `git worktree remove --force`: borraría el `node_modules` real. Quitar primero la junction (`rmdir`) y después `git worktree prune`.
- **Commit de la 025** (mensaje propuesto en la sesión). Pendiente de antes: commit de la 024 y la prueba real con WAHA (con el OK del usuario). Limpiar los datos de los e2e en la base de desarrollo (con el OK del usuario).
- **Seguimiento de la 024 (BAJO de seguridad):** con `dev:api` normal (WAHA real), responder a un lead del seed podría salir a un número inventado. Opción: que el seed deje el canal principal desconectado salvo que se pida otra cosa.

- **Commit de la 023:**
  - va con `package-lock.json`, que lleva las dependencias nuevas del panel;
  - sin `tools/panel-pruebas/empresas.local.json`, que no está ignorado en esta rama.
- **Después:** mergear la 023 y la 010 a `main`. Van a chocar en `ESTADO.md` y en la tabla de `docs/decisiones.md`; los números no se pisan (la 010 usa #63–#67 y la 023 #68–#75).
- **Panel:**
  - `npm run dev:web` levanta el panel en http://localhost:4200, con el sistema de diseño en `/dev/diseno`;
  - `npm run e2e:web` corre los e2e (con el seed cargado);
  - antes de los e2e o de `npm run test`, bajar cualquier `dev:api` con otro código: comparten la cola de pg-boss.
- **Deuda de la 023:**
  - rate limit en producción: escuchar en `127.0.0.1`, contadores en la base y límite por email;
  - nonce de la CSP de estilos, que se valida al configurar Caddy;
  - sacar el bloque `db` de `/api/me/context`;
  - pantalla de "reintentar" cuando la API está caída.

- `.claude/settings.json` quedó afuera del commit de la 006 (cambio del usuario): el revisor de seguridad sugirió volver a "preguntar" `node *`, `docker compose *` y `npm run db:*`.
- Tarea 007: commiteada y pusheada en `claude/vibrant-dirac-ujisy4`; falta mergearla a `main`. `package-lock.json` quedó modificado solo por `npm install` (saca `"dev": true` de los binarios de esbuild): no va en el commit.
- Seguimientos de la 007 (ver "Deuda pendiente (tarea 007)" en `docs/decisiones.md`): error de OpenRouter que deja al cliente sin respuesta y sin detalle registrado; lead caliente al que se le responde (CAT24, C16); 45 m² sin calcular en el primer turno (CAT05); parser `number_dot`.
- Empresa de prueba: actualizar o desactivar el disparador `custom_recomendacion` ("todavía no hay catálogo"); evaluar `availability_source: web` (la web muestra "PRODUCTO SIN STOCK"). El Excel real trae filas partidas y "�" en lugar de "á": pedirle a la empresa un archivo limpio.
- Proponer al usuario actualizar la línea de disponibilidad de `CLAUDE.md` (decisión #56).
- Deuda de la 006 que sigue abierta: tope de corridas por conversación y límite de gasto en la clave de OpenRouter (lo configura el usuario).
- Antes de `npm run test`, bajar `npm run dev:api` (comparten la cola de pg-boss).
- Evals: siempre con `--max-usd`. Una corrida completa de la 006 con DeepSeek cuesta ~USD 0,07 y los 26 de catálogo ~USD 0,06. Correr sin `--rubro` ni `--case` también incluye los de catálogo. En Windows, TaskStop corta el shell pero no el proceso node: terminarlo por PID (para `dev:api`, el que escucha en el 3000) y esperar a que venza su registro en `pgboss.instance` antes de `npm run test`.
- Tarea de endurecimiento de seguridad: ver las secciones de "Deuda" en `docs/decisiones.md`.

- **Para la presentación:** `npm run db:demo` (o `-- --reset` para rearmarla) y entrar con `dueno@lecer.com.ar` (admin@, vendedor.centro@ y vendedor.norte@). Para mostrar la IA en vivo, "Probar el agente" en Configuración del agente (usa la IA real y gasta créditos). Pedirle a Lecer el Excel corregido (deuda de la 031).
- **Camino al MVP (orden propuesto):** despliegue a producción (compose con Caddy y HTTPS, backups a B2, `admin:*` habilitados en producción, rate limit en la base y nonce de la CSP), prueba real de punta a punta con WhatsApp, aviso al vendedor cuando la IA deriva y catálogo de Lecer (extractor y Excel limpio).

## Bloqueos / pendientes externos

- Trámite de Tech Provider en Meta (para la API oficial): no iniciado.
- En otra máquina con un volumen de Postgres viejo hay que crear `ventas_auth` a mano (comando en `docs/entorno-dev.md`).
- Configurar un límite de gasto en la clave de OpenRouter y la privacidad (ZDR) a nivel cuenta: lo hace el usuario.
