// Textos y reglas de pantalla del Equipo (tarea 030). Funciones puras (se prueban sin TestBed). Solo deciden
// qué botones mostrar: quien decide de verdad es la API.
import type { TeamMember } from '../../api/generated';

const ERRORS: Record<string, string> = {
  EMAIL_IN_USE:
    'Ese email ya tiene una cuenta. Por seguridad no se puede sumar desde acá: escribinos a soporte para verificarlo.',
  ROLE_NOT_ALLOWED: 'Tu rol no puede asignar ese rol ni gestionar a esa persona.',
  SELF: 'No podés cambiar tu propio rol ni darte de baja desde acá.',
  OWNER: 'Al dueño de la empresa no se lo puede modificar desde acá.',
  ACTIVE_IN_OTHER_TENANT:
    'Esa persona tiene su cuenta también en otra empresa: no le podemos cambiar la contraseña. Que la cambie desde su menú.',
  ACCOUNT_NOT_ALLOWED: 'Esa cuenta no se puede sumar ni modificar desde el panel. Escribinos a soporte.',
  VALIDATION_ERROR: 'Revisá los datos.',
};

export function teamErrorLabel(code: string | undefined): string {
  return (code && ERRORS[code]) ?? 'No pudimos hacer el cambio. Probá de nuevo.';
}

/** Si la persona del panel puede tocar a este integrante (rol, baja, contraseña). */
export function canManage(member: TeamMember, assignableRoles: readonly string[]): boolean {
  return !member.isYou && member.role !== 'owner' && assignableRoles.includes(member.role);
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
