// Lo que el equipo (tarea 030) necesita de Better Auth: cuentas, contraseñas y sesiones viven en tablas que
// ventas_app no puede leer (accounts, sessions) o solo ve en parte (users, memberships de otras empresas). Todo
// pasa por la API de Better Auth (pool de ventas_auth), nunca por SQL directo desde el código de negocio.
// Ninguna función loguea emails ni contraseñas.
import { Injectable } from '@nestjs/common';
import { AuthService } from '@thallesp/nestjs-better-auth';
import type { Auth } from '../auth/auth.js';

export interface ExistingAccount {
  id: string;
  /** Administrador de la plataforma (soporte) o cuenta bloqueada: no se le cambia la contraseña desde una empresa. */
  restricted: boolean;
}

@Injectable()
export class TeamAccountsService {
  constructor(private readonly auth: AuthService<Auth>) {}

  private context() {
    return this.auth.instance.$context;
  }

  /** La cuenta con ese email (de cualquier empresa), o null. */
  async findByEmail(email: string): Promise<ExistingAccount | null> {
    const found = await (await this.context()).internalAdapter.findUserByEmail(email);
    return found ? { id: found.user.id, restricted: this.isRestricted(found.user) } : null;
  }

  async isRestrictedUser(userId: string): Promise<boolean> {
    const user = await (await this.context()).internalAdapter.findUserById(userId);
    return !user || this.isRestricted(user);
  }

  private isRestricted(user: object): boolean {
    const { role, banned } = user as { role?: string | null; banned?: boolean | null };
    return role === 'admin' || banned === true;
  }

  /** Cuenta nueva con email y contraseña (el registro público está desactivado: va por el plugin admin). */
  async createUser(email: string, name: string, password: string): Promise<string> {
    const created = await this.auth.api.createUser({ body: { email, name, password } });
    return created.user.id;
  }

  /** Borra una cuenta recién creada si el alta no se pudo completar (no deja cuentas sin contraseña conocida). */
  async deleteUser(userId: string): Promise<void> {
    await (await this.context()).internalAdapter.deleteUser(userId);
  }

  async addMember(tenantId: string, userId: string, role: string): Promise<void> {
    await this.auth.api.addMember({
      body: { userId, organizationId: tenantId, role: role as 'seller' },
    });
  }

  /**
   * Si la persona tiene alguna membresía (activa o dada de baja) en otra empresa. Una dada de baja también
   * cuenta: si esa empresa la reactivara, la cuenta seguiría en manos de quien le cambió la contraseña.
   */
  async memberElsewhere(userId: string, tenantId: string): Promise<boolean> {
    const ctx = await this.context();
    const members = await ctx.adapter.findMany<{ organizationId: string }>({
      model: 'member',
      where: [{ field: 'userId', value: userId }],
    });
    return members.some((member) => member.organizationId !== tenantId);
  }

  /** Contraseña nueva (Better Auth guarda el hash) y cierre de todas sus sesiones. */
  async setPassword(userId: string, password: string): Promise<void> {
    const ctx = await this.context();
    const hash = await ctx.password.hash(password);
    await ctx.internalAdapter.updatePassword(userId, hash);
    await ctx.internalAdapter.deleteUserSessions(userId);
  }

  /** Cierra las sesiones de la persona que tienen esta empresa como activa (baja en esta empresa). */
  async revokeTenantSessions(userId: string, tenantId: string): Promise<void> {
    const ctx = await this.context();
    const sessions = (await ctx.internalAdapter.listSessions(userId)) as {
      token: string;
      activeOrganizationId?: string | null;
    }[];
    const tokens = sessions
      .filter((session) => session.activeOrganizationId === tenantId)
      .map((session) => session.token);
    if (tokens.length > 0) await ctx.internalAdapter.deleteSessions(tokens);
  }
}
