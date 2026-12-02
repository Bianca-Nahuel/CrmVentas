// Contrato HTTP del equipo (tarea 030): integrantes de la empresa activa, alta con contraseña temporal,
// cambio de rol, baja/reactivación y contraseña temporal nueva. Lo usan owner y admin (permiso member).
import { z } from 'zod';
import type { ApiRoute } from '../http/api-route.js';

/** Roles que se gestionan desde el panel: el owner no se crea ni se cambia por acá. */
export const MANAGED_ROLES = ['admin', 'seller', 'viewer'] as const;
export type ManagedRole = (typeof MANAGED_ROLES)[number];

const role = z.enum(['owner', ...MANAGED_ROLES]);

export const teamMemberSchema = z
  .object({
    userId: z.uuid(),
    name: z.string(),
    email: z.string(),
    role,
    status: z.enum(['active', 'disabled']),
    /** Es la persona que está usando el panel. */
    isYou: z.boolean(),
    /** Números que atiende (vendedores). */
    channels: z.array(z.object({ id: z.uuid(), name: z.string() }).meta({ id: 'TeamMemberChannel' })),
  })
  .meta({ id: 'TeamMember' });
export type TeamMember = z.infer<typeof teamMemberSchema>;

export const teamListSchema = z
  .object({
    members: z.array(teamMemberSchema),
    /** Roles que la persona del panel puede asignar (owner: admin, vendedor y viewer; admin: vendedor y viewer). */
    assignableRoles: z.array(z.enum(MANAGED_ROLES)),
  })
  .meta({ id: 'TeamList' });
export type TeamList = z.infer<typeof teamListSchema>;

export const createMemberBodySchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(254)
      .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email inválido'),
    role: z.enum(MANAGED_ROLES),
  })
  .strict();
export type CreateMemberBody = z.infer<typeof createMemberBodySchema>;

export const createMemberResponseSchema = z
  .object({
    member: teamMemberSchema,
    /** Se muestra una vez. */
    temporaryPassword: z.string(),
  })
  .meta({ id: 'CreateMemberResponse' });

export const memberParamsSchema = z.object({ userId: z.uuid() }).strict();

export const updateMemberBodySchema = z
  .object({
    role: z.enum(MANAGED_ROLES).optional(),
    status: z.enum(['active', 'disabled']).optional(),
  })
  .strict()
  .refine((body) => body.role !== undefined || body.status !== undefined, 'nada que cambiar');
export type UpdateMemberBody = z.infer<typeof updateMemberBodySchema>;

export const resetPasswordResponseSchema = z
  .object({ temporaryPassword: z.string() })
  .meta({ id: 'ResetPasswordResponse' });

export const teamRoutes: ApiRoute[] = [
  {
    method: 'get',
    path: '/team',
    operationId: 'listTeam',
    summary: 'Integrantes de la empresa activa y los roles que se pueden asignar',
    response: teamListSchema,
  },
  {
    method: 'post',
    path: '/team',
    operationId: 'createTeamMember',
    summary:
      'Alta de un integrante con una cuenta nueva y contraseña temporal (409 si el email ya tiene cuenta)',
    body: createMemberBodySchema,
    response: createMemberResponseSchema,
    conflict: true,
  },
  {
    method: 'put',
    path: '/team/{userId}',
    operationId: 'updateTeamMember',
    summary: 'Cambia el rol o da de baja / reactiva a un integrante',
    params: memberParamsSchema,
    body: updateMemberBodySchema,
    response: teamMemberSchema,
    conflict: true,
  },
  {
    method: 'post',
    path: '/team/{userId}/password',
    operationId: 'resetTeamMemberPassword',
    summary: 'Contraseña temporal nueva (solo si no está activo en otra empresa)',
    params: memberParamsSchema,
    response: resetPasswordResponseSchema,
    conflict: true,
  },
];
