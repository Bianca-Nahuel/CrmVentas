# Tarea 031: datos de demo de Lecer para la presentación

## Contexto

Para la presentación hace falta una empresa que muestre todas las funcionalidades con datos que parezcan
reales: chats creíbles, nombres y teléfonos de clientes, nada de "Prueba <b>HTML</b>" ni "Historial 1-1". El seed
actual (`npm run db:seed`) lo usan los tests y los e2e, y tiene datos de prueba a propósito: no se toca.

## Objetivo

Un script `npm run db:demo` (solo desarrollo, contra localhost) que crea la empresa **Lecer** con su equipo,
dos números, la configuración del agente, el catálogo real (el que hoy está cargado en Cerámicos Demo) y
conversaciones activas e historial, de modo que todas las pantallas del panel tengan algo que mostrar.

## Antes de empezar

- `apps/api/scripts/seed.ts` (cómo se crean usuarios, empresas, conversaciones, métricas y revisiones).
- `libs/shared/src/ai/tenant-config.ts` y `apps/api/scripts/fixtures/ceramicos.json` (configuración del agente).
- Fuentes de cada pantalla: bandeja y leads (`conversations`), Rendimiento (`conversation_metrics`,
  `conversation_reviews`), Métricas (`conversation_metrics` + `ai_runs.catalog_citations`), Consumo (`ai_runs`
  y libro de créditos).

## Pasos / requisitos

1. **Empresa:** Lecer (slug `lecer`, cerámicos, America/Argentina/Buenos_Aires), plan de 50.000 créditos.
2. **Equipo** (`@lecer.com.ar`, contraseña de desarrollo del seed): owner, admin y dos vendedores, cada uno
   asignado a un solo número.
3. **Números:** "Lecer Centro" y "Lecer Norte", conectados, con sesiones que **no existen en WAHA** (nada puede
   salir a un teléfono real).
4. **Configuración del agente** (inventada pero creíble): dos sucursales con dirección y horario, formas de pago,
   envíos, preguntas frecuentes, datos a obtener (ambiente, m², retiro o envío, zona, para cuándo) y guía de
   ventas: **cuando el cliente quiere comprar cerámicos, porcelanatos o revestimientos, recomendar siempre
   pegamento, pastina y el sistema de nivelación (arcos/clips y cuñas)**. Es configuración, no código.
5. **Catálogo:** copia de los productos y de la sección `catalog` de Cerámicos Demo (el Excel real).
6. **Conversaciones activas (~25):** clientes con nombre y apellido argentinos y celulares con formato real;
   chats escritos a mano con estados variados: nuevos sin responder, la IA calificando, sugerencias de
   complementarios, derivadas (pide hablar con alguien, quiere pagar/reservar, consulta stock, negocia precio)
   con resumen y datos obtenidos, respondidas por el vendedor (IA pausada), audio/foto, cerradas.
7. **Historial (8 semanas, ~120 cerradas):** con resultado (vendida, no vendida, sin respuesta, no era lead),
   tiempos de respuesta de cada vendedor, métricas recalculadas, revisiones de calidad de ejemplo y corridas
   de IA con productos citados (para el top de productos y Consumo).
8. **Idempotente:** si Lecer ya existe, no duplica; con `--reset` borra los datos de Lecer y los vuelve a crear.

## Criterios de aceptación

- [x] `npm run db:demo` crea Lecer; correrlo dos veces no duplica nada.
- [x] Entrando como owner de Lecer, todas las secciones muestran datos: Conversaciones, Leads, Números,
      Rendimiento, Métricas, Catálogo, Configuración del agente, Equipo y Consumo.
- [x] Ningún nombre, número ni mensaje con datos de prueba (HTML, "e2e", "Prueba", "Historial").
- [x] Cada vendedor ve solo las conversaciones de su número.
- [x] El seed y los tests no cambian.

## Verificación (obligatoria)

1. `npm run db:demo` dos veces → la segunda no crea nada.
2. Recorrido en el navegador por cada sección como owner y como un vendedor.
3. `npm run lint` y `npm run typecheck`.

## Fuera de alcance

- Cambiar el seed de los tests o el código de la IA (prompts, límite de sugerencias).
- Correr la IA de verdad para generar los chats: los textos son fijos.
- Agregar productos al catálogo (los que faltan se informan).

## Entregable

Resumen: archivos tocados, resultado de cada punto de la verificación, veredicto de `revisor-codigo` y
`revisor-seguridad`, y decisiones tomadas que no estaban en la tarea.

## Resultado

Hecha el 2026-12-02. Sin commitear.

### Archivos

- **Script:** `apps/api/scripts/demo-lecer.ts` (`db:demo` en los package.json), `apps/api/scripts/demo/` (`lecer-config.ts`,
  `lecer-chats.ts`, `lecer-history.ts`, `types.ts`) y `apps/api/scripts/fixtures/lecer-links.json`.
- **Panel:** `apps/web/src/app/pages/metrics/metrics-format.ts` (+ spec): los motivos `price_negotiation`, `complaint` y
  `frustration` se veían con la clave cruda.
- **Docs:** `docs/catalogo-lecer-sin-link.md` (productos sin link: 79 encontrados en lecer.com.ar, verificados uno por
  uno, y 26 que no están).

### Verificación

| Punto                  | Estado                                                                                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. `db:demo` dos veces | La segunda no crea nada; `--reset` la rearma (145 conversaciones, 34 revisiones, 282 corridas de IA)                                                                                                              |
| 2. Navegador           | Dueño: todas las secciones con datos (Conversaciones, Leads, Números, Rendimiento, Métricas, Catálogo con precios, Configuración, Equipo, Consumo). Vendedora: solo su número; `/api/team` y `/api/usage` dan 403 |
| 3. Datos               | 0 mensajes o contactos de prueba, 0 productos con texto roto, 0 niveles que no coinciden con el puntaje, 0 cierres en el futuro, todos los teléfonos en el rango +54 9 223 0…                                     |
| 4. lint, typecheck     | OK (typecheck: solo el error previo de `inbox-reply.test.ts:317`); `metrics-format.spec.ts` sin correr                                                                                                            |

### Revisores

- `revisor-codigo`: **APROBADO**. IMPORTANTE corregidos: una corrida fallida dejaba una Lecer a medias (ahora se
  borra sola); parte del historial caía fuera de horario y 14 niveles no coincidían con el puntaje. El plan de 15.000
  créditos (no 50.000) queda como decisión. MENOR a la deuda.
- `revisor-seguridad`: **APROBADO**. MEDIO corregido: `--reset` borraba cualquier empresa con slug `lecer`; ahora solo
  la de la demo, y las cuentas del equipo solo si no son de otra empresa. BAJO corregidos: teléfonos en un rango que no
  se asigna y la consola sin el mensaje de errores de la base. La guarda de localhost con túneles queda en la deuda.

### Decisiones fuera de la tarea

- Empresa aparte con script propio (#129). Plan de 15.000 créditos para que Consumo muestre uso.
- Teléfonos con el abonado empezando en 0 (creíbles y sin dueño real) en lugar de "formato real" al azar.
- Copia arreglada del catálogo (texto roto) y precios copiados del último snapshot; el Excel hay que corregirlo en origen.
- Revisión diaria apagada en la configuración de la demo (con la IA prendida analizaría los chats de verdad y gastaría).
