import { describe, expect, it } from 'vitest';
import type { TeamMember } from '../../api/generated';
import { newPasswordProblem } from '../account/account-page';
import { canManage, teamErrorLabel } from './team-format';

const member = (overrides: Partial<TeamMember>): TeamMember => ({
  userId: '00000000-0000-7000-8000-000000000001',
  name: 'Ana',
  email: 'ana@example.test',
  role: 'seller',
  status: 'active',
  isYou: false,
  channels: [],
  ...overrides,
});

describe('canManage (qué filas muestran acciones)', () => {
  const owner = ['admin', 'seller', 'viewer'];
  const admin = ['seller', 'viewer'];
  it('el owner gestiona admins, vendedores y viewers; el admin solo vendedores y viewers', () => {
    expect(canManage(member({ role: 'admin' }), owner)).toBe(true);
    expect(canManage(member({ role: 'admin' }), admin)).toBe(false);
    expect(canManage(member({ role: 'seller' }), admin)).toBe(true);
    expect(canManage(member({ role: 'viewer' }), admin)).toBe(true);
  });

  it('nunca al dueño ni a uno mismo; sin roles asignables, a nadie', () => {
    expect(canManage(member({ role: 'owner' }), owner)).toBe(false);
    expect(canManage(member({ isYou: true }), owner)).toBe(false);
    expect(canManage(member({}), [])).toBe(false);
  });
});

describe('teamErrorLabel', () => {
  it('los códigos de la API con texto; uno desconocido, el genérico', () => {
    expect(teamErrorLabel('ACTIVE_IN_OTHER_TENANT')).toMatch(/otra empresa/);
    expect(teamErrorLabel('EMAIL_IN_USE')).toMatch(/ya tiene una cuenta/);
    expect(teamErrorLabel(undefined)).toMatch(/Probá de nuevo/);
  });
});

describe('newPasswordProblem', () => {
  it('pide la actual, largo mínimo, distinta y repetida igual', () => {
    expect(newPasswordProblem('', 'nueva-larga-1', 'nueva-larga-1')).toMatch(/actual/);
    expect(newPasswordProblem('vieja', 'corta', 'corta')).toMatch(/al menos 10/);
    expect(newPasswordProblem('misma-clave-1', 'misma-clave-1', 'misma-clave-1')).toMatch(/distinta/);
    expect(newPasswordProblem('vieja', 'nueva-larga-1', 'otra-cosa-12')).toMatch(/no coinciden/);
    expect(newPasswordProblem('vieja', 'nueva-larga-1', 'nueva-larga-1')).toBeNull();
  });
});
