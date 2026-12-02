// Equipo de la empresa activa (tarea 030). Las reglas se deciden acá, no en el panel:
// - el owner gestiona admins, vendedores y viewers; el admin, solo vendedores y viewers;
// - nadie se cambia el rol, se da de baja ni se resetea la contraseña a sí mismo por acá;
// - el rol owner no se asigna ni se quita, y a un owner no se lo toca;
// - la contraseña temporal nueva solo si la cuenta es únicamente de esta empresa (sin membresías en otra, ni
//   soporte de la plataforma ni bloqueada): si no, un owner podría quedarse con la cuenta de otra persona;
// - el alta crea siempre una cuenta nueva: un email que ya tiene cuenta no se suma desde el panel (409).
// Roles y bajas van por la transacción del request (ventas_app tiene UPDATE (status, role) en memberships con
// RLS por empresa); cuentas, contraseñas y sesiones, por TeamAccountsService (Better Auth).
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { AppTx, TenantContext } from '../db/tenant-context.js';
import { publishNotice } from '../realtime/publish.js';
import { TeamAccountsService } from './team-accounts.service.js';
import type {
  CreateMemberBody,
  ManagedRole,
  TeamList,
  TeamMember,
  UpdateMemberBody,
} from './team.contracts.js';
import { temporaryPassword } from './temp-password.js';

type Row = {
  user_id: string;
  name: string;
  email: string;
  role: TeamMember['role'];
  status: TeamMember['status'];
  channels: { id: string; name: string }[];
};

/** Roles que puede asignar (y a quiénes puede gestionar) cada rol del panel. */
export function assignableRoles(actorRole: string): ManagedRole[] {
  if (actorRole === 'owner') return ['admin', 'seller', 'viewer'];
  if (actorRole === 'admin') return ['seller', 'viewer'];
  return [];
}

const conflict = (code: string) => new ConflictException({ code });

@Injectable()
export class TeamService {
  constructor(private readonly accounts: TeamAccountsService) {}

  async list(tx: AppTx, context: TenantContext): Promise<TeamList> {
    const rows = await this.rows(tx);
    return {
      members: rows.map((row) => this.toMember(row, context)),
      assignableRoles: assignableRoles(context.role),
    };
  }

  async create(
    tx: AppTx,
    context: TenantContext,
    body: CreateMemberBody,
  ): Promise<{ member: TeamMember; temporaryPassword: string }> {
    if (!assignableRoles(context.role).includes(body.role))
      throw new ForbiddenException({ code: 'ROLE_NOT_ALLOWED' });
    // Un email que ya tiene cuenta (de esta empresa, de otra o de soporte) no se suma desde el panel: sin
    // verificación de email, quien creó esa cuenta puede tener su contraseña (alguien podría haberla creado
    // antes con el email de otra persona). Lo resuelve soporte verificando la identidad por otro medio. El 409
    // es el mismo en todos los casos y no devuelve datos de la cuenta.
    if (await this.accounts.findByEmail(body.email)) throw conflict('EMAIL_IN_USE');
    const password = temporaryPassword();
    let userId: string;
    try {
      userId = await this.accounts.createUser(body.email, body.name, password);
    } catch (error) {
      // Otra alta con el mismo email ganó la carrera: el mismo 409. Cualquier otro error sigue como está.
      if (await this.accounts.findByEmail(body.email)) throw conflict('EMAIL_IN_USE');
      throw error;
    }
    try {
      await this.accounts.addMember(context.tenantId, userId, body.role);
    } catch (error) {
      // Sin membresía, la contraseña temporal no le sirve a nadie: no queda una cuenta huérfana.
      await this.accounts.deleteUser(userId).catch(() => undefined);
      throw error;
    }
    const row = (await this.rows(tx, userId))[0];
    if (!row) throw new NotFoundException({ code: 'NOT_FOUND' });
    return { member: this.toMember(row, context), temporaryPassword: password };
  }

  async update(
    tx: AppTx,
    context: TenantContext,
    userId: string,
    body: UpdateMemberBody,
  ): Promise<TeamMember> {
    const target = await this.manageable(tx, context, userId);
    if (body.role && !assignableRoles(context.role).includes(body.role)) {
      throw new ForbiddenException({ code: 'ROLE_NOT_ALLOWED' });
    }
    await tx.execute(sql`
      UPDATE memberships SET
        role = COALESCE(${body.role ?? null}, role),
        status = COALESCE(${body.status ?? null}, status)
      WHERE tenant_id = app_tenant_id() AND user_id = ${userId}
    `);
    if (body.status === 'disabled' && target.status !== 'disabled') {
      // Corta el acceso: el TenantGuard ya rechaza la membresía dada de baja en el próximo request; además se
      // cierran sus sesiones en esta empresa y se avisa al tiempo real (se entrega con el commit).
      await this.accounts.revokeTenantSessions(userId, context.tenantId);
    }
    if (body.status !== undefined || body.role !== undefined) {
      await publishNotice(tx, { kind: 'access', tenantId: context.tenantId });
    }
    const row = (await this.rows(tx, userId))[0]!;
    return this.toMember(row, context);
  }

  async resetPassword(
    tx: AppTx,
    context: TenantContext,
    userId: string,
  ): Promise<{ temporaryPassword: string }> {
    await this.manageable(tx, context, userId);
    // Solo cuentas que son únicamente de esta empresa: ni soporte de la plataforma ni bloqueadas, y sin
    // membresías (activas o dadas de baja) en otra empresa.
    if (await this.accounts.isRestrictedUser(userId)) throw conflict('ACCOUNT_NOT_ALLOWED');
    if (await this.accounts.memberElsewhere(userId, context.tenantId))
      throw conflict('ACTIVE_IN_OTHER_TENANT');
    const password = temporaryPassword();
    await this.accounts.setPassword(userId, password);
    await publishNotice(tx, { kind: 'user', userId });
    return { temporaryPassword: password };
  }

  /** El integrante existe en esta empresa y quien pide puede gestionarlo. */
  private async manageable(tx: AppTx, context: TenantContext, userId: string): Promise<Row> {
    const row = (await this.rows(tx, userId))[0];
    if (!row) throw new NotFoundException({ code: 'NOT_FOUND' });
    if (userId === context.userId) throw conflict('SELF');
    if (row.role === 'owner') throw conflict('OWNER');
    if (!assignableRoles(context.role).includes(row.role))
      throw new ForbiddenException({ code: 'ROLE_NOT_ALLOWED' });
    return row;
  }

  private async rows(tx: AppTx, userId?: string): Promise<Row[]> {
    const result = await tx.execute<Row>(sql`
      SELECT m.user_id, u.name, u.email, m.role, m.status,
        COALESCE((
          SELECT json_agg(json_build_object('id', ch.id, 'name', ch.name) ORDER BY ch.name)
          FROM channel_members cm JOIN channels ch ON ch.id = cm.channel_id
          WHERE cm.user_id = m.user_id AND cm.tenant_id = m.tenant_id
        ), '[]'::json) AS channels
      FROM memberships m
      JOIN users u ON u.id = m.user_id
      WHERE m.tenant_id = app_tenant_id() ${userId ? sql`AND m.user_id = ${userId}` : sql``}
      ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'seller' THEN 2 ELSE 3 END,
        m.status, lower(u.name)
    `);
    return result.rows;
  }

  private toMember(row: Row, context: TenantContext): TeamMember {
    return {
      userId: row.user_id,
      name: row.name,
      email: row.email,
      role: row.role,
      status: row.status,
      isYou: row.user_id === context.userId,
      channels: row.role === 'seller' ? row.channels : [],
    };
  }
}
