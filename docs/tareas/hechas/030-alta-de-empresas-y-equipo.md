# Tarea 030: alta de empresas y gestión del equipo

## Contexto

Para el MVP falta poder dar de alta a un cliente real (Lecer): hoy las empresas y los usuarios solo los crea el
seed. La spec de autenticación (`docs/specs/autenticacion.md`, "Flujos") prevé invitar por email, pero no hay
proveedor de email todavía: en el MVP las cuentas se crean con una **contraseña temporal** que se le pasa a la
persona por otro medio, y cada usuario la cambia desde el panel.

## Objetivo

1. Nosotros (la plataforma) damos de alta una empresa con su owner y su plan de créditos con un comando.
2. El owner y el admin manejan su equipo desde el panel (sección **Equipo**): alta de vendedores, admins y
   viewers, cambio de rol, baja y reactivación, y contraseña temporal nueva.
3. Cada usuario puede cambiar su contraseña desde el menú de usuario.

## Antes de empezar

- `CLAUDE.md`, `.claude/rules/*`, `docs/specs/autenticacion.md`, `apps/api/src/auth/auth.ts` (hooks, plugins
  organization y admin, `rejectDisabledMemberships`, avisos de tiempo real), `scripts/seed.ts` (cómo crea
  usuarios y empresas) y `libs/shared/src/auth/permissions.ts` (permiso `member`).
- La sección Números ya asigna vendedores a cada número (`PUT /api/channels/:id/members`).

## Pasos / requisitos

### Alta de empresa (plataforma)

1. `npm run admin:tenant -- --name "Lecer" --slug lecer --industry ceramicos --timezone America/Argentina/Buenos_Aires
   --owner-email ... --owner-name ... [--credits 50000]`:
   - crea el usuario owner (o usa el que ya existe con ese email) con una contraseña temporal generada, que se
     imprime **una sola vez** y nunca se guarda en texto plano;
   - crea la empresa con ese owner y, con `--credits`, su plan de créditos (mismo código que `admin:billing`);
   - idempotente: si el slug ya existe, no crea nada y lo dice.
   - Igual que los otros `admin:*`, solo fuera de producción en esta tarea (se habilita con el despliegue).

### Equipo (panel)

2. API `/api/team` con permiso `member` (owner y admin), en la empresa activa:
   - `GET`: integrantes (nombre, email, rol, activo o dado de baja, números asignados si es vendedor);
   - `POST`: alta con nombre, email, rol y contraseña temporal generada por el servidor (se devuelve una vez).
     Si el email ya tiene cuenta (por ejemplo, de otra empresa), se suma la membresía **sin tocar su
     contraseña** y no se devuelve ninguna;
   - `PATCH /:userId`: cambiar rol, dar de baja o reactivar;
   - `POST /:userId/password`: nueva contraseña temporal, **solo** si la persona no tiene membresías activas en
     otra empresa (si no, un owner podría tomar la cuenta de alguien de otra empresa).
3. Reglas (en el backend, con tests):
   - el owner gestiona admins, vendedores y viewers; el admin solo vendedores y viewers;
   - nadie se cambia el rol, se da de baja ni se resetea la contraseña a sí mismo por acá;
   - el rol owner no se asigna ni se quita desde el panel (transferir la empresa queda fuera);
   - dar de baja desactiva la membresía, revoca sus sesiones en esa empresa y corta su tiempo real.
4. Panel: sección **Equipo** en el menú (owner y admin) con la lista, alta, cambio de rol, baja/reactivación y
   "nueva contraseña temporal", mostrando la contraseña una sola vez con botón de copiar.

### Mi contraseña

5. "Cambiar contraseña" en el menú de usuario (contraseña actual + nueva, con el endpoint de Better Auth).

## Criterios de aceptación

- [ ] Con `admin:tenant`, la empresa nueva existe con su owner y su plan; el owner entra con la contraseña
      temporal y la cambia.
- [ ] El owner da de alta un vendedor, el vendedor entra; el admin no puede crear admins; el seller y el viewer
      reciben 403 en `/api/team`.
- [ ] Dado de baja, el vendedor pierde el acceso en el siguiente request; reactivado, vuelve a entrar.
- [ ] No se puede resetear la contraseña de alguien con membresía activa en otra empresa, ni tocar a un owner.
- [ ] Las contraseñas nunca aparecen en logs ni se guardan en texto plano.
- [ ] `npm run lint`, `npm run typecheck`, `npm run build` y el cliente de la API al día.

## Verificación (obligatoria)

1. `admin:tenant` contra la base local: crea empresa + owner + plan; repetido, no duplica.
2. Tests de API de `/api/team`: listado, alta (nuevo y email existente), cambio de rol, baja (403 al siguiente
   request) y reactivación, contraseña temporal, y cada regla del punto 3 (incluido admin vs owner y otra
   empresa).
3. Aislamiento: un owner de A no ve ni toca integrantes de B (incluido mandar un `userId` de B).
4. Unitarios del panel de lo que tenga lógica (permisos de las acciones por rol).
5. Prueba en el navegador (la hace el usuario): alta, entrar con el vendedor, baja, cambiar la contraseña.
6. `npm run lint`, `npm run typecheck`, `npm run build`.

## Fuera de alcance

- Invitaciones y recuperación de contraseña por email (falta proveedor de email).
- Transferir la empresa a otro owner o eliminarla; panel de administración de la plataforma.
- Obligar a cambiar la contraseña temporal en el primer ingreso (se recomienda, queda para después).
- Habilitar los scripts `admin:*` en producción (tarea de despliegue).

## Entregable

Resumen: archivos tocados, resultado de cada punto de la verificación, veredicto de `revisor-codigo` y
`revisor-seguridad`, y decisiones tomadas que no estaban en la tarea.

## Resultado

Hecha el 2026-12-02 en la rama `claude/equipo-y-empresas` (sale de `main` con el PR #8). Sin commitear.

### Archivos

- **Script:** `apps/api/scripts/admin-tenant.ts` (+ `admin:tenant` en los package.json).
- **API:** `apps/api/src/team/` (temp-password, contracts, team-accounts.service, team.service, controller, module);
  `app.module.ts`, `scripts/openapi.ts`; `src/auth/auth.ts` (rutas de miembros de Better Auth cerradas por HTTP).
- **Panel:** cliente regenerado; `api/team-api.ts`; `pages/team/` (página, format, spec); `pages/team.routes.ts`;
  "Equipo" en `core/nav.ts`; `pages/account/account-page.ts` y ruta `cuenta`; link en `pages/layout/user-menu.ts`;
  `changePassword` en `core/auth/auth-client.ts` y `auth.service.ts`.
- **Tests:** `apps/api/test/team-api.test.ts`; ajustes en `auth-flow.test.ts` (el control de invitar ahora espera
  `USE_TEAM_API`), `nav.spec.ts` y el fake de `auth.service.spec.ts`; `team-format.spec.ts`.

### Verificación

| Punto | Estado |
| ----- | ------ |
| 1. `admin:tenant` crea empresa + owner + plan; repetido no duplica | corrido contra la base local (empresa de prueba borrada después); `--credits abc` se rechaza antes de tocar la base |
| 2. `/api/team`: listado, alta, rol, baja, reactivación, contraseña, reglas | probado a mano con la sesión del navegador; test escrito, sin correr |
| 3. Aislamiento entre empresas | test escrito, sin correr |
| 4. Unitarios del panel | escritos, sin correr |
| 5. Navegador | Equipo y Mi cuenta cargan bien; la prueba completa la hace el usuario |
| 6. lint, typecheck, build | OK (typecheck: solo el error previo de `inbox-reply.test.ts:317`) |

### Revisores

- `revisor-codigo`: tres rondas. Primera: cuentas de soporte de la plataforma tomables, rutas de Better Auth que
  salteaban las reglas, baja sin probar el cierre de sesiones, cuentas huérfanas, `--credits` tarde. Segunda: un
  regex roto al aplicar los cambios y un catch demasiado amplio. Todo corregido; **APROBADO** en la tercera.
- `revisor-seguridad`: ALTO en la segunda ronda: sumar una cuenta existente permitía copar el email de alguien de
  otra empresa (y bloquear su reset). Corregido: el alta solo crea cuentas nuevas (409 `EMAIL_IN_USE`),
  `admin:tenant` exige `--existing-owner`, `Cache-Control: no-store`. **APROBADO** en la tercera. Dos BAJO a la deuda.

### Decisiones fuera de la tarea

- **Cambio respecto del plan aprobado:** un email que ya tiene cuenta no se suma desde el panel (el plan decía que
  sí). Lo pidió la revisión de seguridad; lo resuelve soporte (#128).
- El reset exige que la cuenta no tenga ninguna membresía en otra empresa (ni dada de baja) y que no sea de soporte
  ni esté bloqueada.
- Las rutas de miembros de Better Auth se cierran por HTTP; `PUT` en vez de `PATCH`.
- La contraseña nueva pide al menos 10 caracteres.
