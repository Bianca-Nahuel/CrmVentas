import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import type { TenantRole } from '@ventas/shared/auth';
import { Copy, KeyRound, UserPlus } from 'lucide';
import { firstValueFrom } from 'rxjs';
import type { TeamList, TeamMember } from '../../api/generated';
import { TeamApi } from '../../api/team-api';
import { ROLE_LABELS } from '../../core/roles';
import { ConfirmService } from '../../ui/confirm-dialog';
import { Icon } from '../../ui/icon';
import { NotifyService } from '../../ui/toast';
import { EMAIL_PATTERN, canManage, teamErrorLabel } from './team-format';

type ManagedRole = TeamList['assignableRoles'][number];

/**
 * Equipo (tarea 030; owner y admin): integrantes, alta con contraseña temporal, cambio de rol, baja y
 * reactivación, y contraseña temporal nueva. La contraseña se muestra una sola vez. Decide la API.
 */
@Component({
  selector: 'app-team-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-2xl sm:text-[28px] sm:leading-[34px]">Equipo</h1>
        <p class="mt-1 text-muted">
          Quiénes usan el panel. Qué números atiende cada vendedor se elige en Números.
        </p>
      </div>
      @if (data()?.assignableRoles?.length && !adding()) {
        <button type="button" class="btn btn-primary self-start" (click)="openAdd()" data-testid="team-add">
          <app-icon [icon]="addIcon" [size]="18" /> Sumar persona
        </button>
      }
    </div>

    @if (secret(); as s) {
      <section
        class="card mt-5 flex flex-col gap-3 border-primary p-5"
        role="status"
        data-testid="team-secret"
      >
        <p class="font-semibold text-text">Contraseña temporal de {{ s.name }}</p>
        <p class="text-sm text-muted">
          Pasásela por un medio privado. Se muestra una sola vez: al salir de esta pantalla no se puede volver
          a ver. Que la cambie desde su menú al entrar.
        </p>
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <code class="rounded-md bg-surface-2 px-3 py-2 font-mono text-base text-text">{{
            s.password
          }}</code>
          <button type="button" class="btn btn-secondary btn-sm self-start" (click)="copy(s.password)">
            <app-icon [icon]="copyIcon" [size]="16" /> Copiar
          </button>
          <button type="button" class="btn btn-secondary btn-sm self-start" (click)="secret.set(null)">
            Listo
          </button>
        </div>
      </section>
    }

    @if (adding()) {
      <form class="card mt-5 flex flex-col gap-4 p-5" (submit)="$event.preventDefault(); add()">
        <h2 class="text-lg font-semibold text-text">Sumar persona</h2>
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="flex flex-col gap-1.5">
            <span class="text-sm font-semibold text-text">Nombre</span>
            <input
              class="input"
              maxlength="120"
              [value]="name()"
              (input)="name.set($any($event.target).value)"
            />
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="text-sm font-semibold text-text">Email</span>
            <input
              class="input"
              type="email"
              maxlength="254"
              autocomplete="off"
              [value]="email()"
              (input)="email.set($any($event.target).value)"
            />
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="text-sm font-semibold text-text">Rol</span>
            <select class="input" (change)="role.set($any($event.target).value)">
              @for (r of data()?.assignableRoles ?? []; track r) {
                <option [value]="r" [selected]="r === role()">{{ roleLabels[r] }}</option>
              }
            </select>
          </label>
        </div>
        <p class="text-xs text-subtle">
          Se crea con una contraseña temporal que se muestra una sola vez. Si el email ya tiene una cuenta,
          escribinos a soporte.
        </p>
        @if (formError(); as message) {
          <p class="text-sm font-medium text-error" role="alert">{{ message }}</p>
        }
        <div class="flex gap-2">
          <button type="submit" class="btn btn-primary" [disabled]="busy()">
            {{ busy() ? 'Guardando…' : 'Sumar' }}
          </button>
          <button type="button" class="btn btn-secondary" (click)="adding.set(false)">Cancelar</button>
        </div>
      </form>
    }

    <div class="mt-5">
      @if (status() === 'loading' && !data()) {
        <p class="text-muted">Cargando…</p>
      } @else if (status() === 'failed') {
        <div class="card flex flex-col items-start gap-3 p-5" role="alert">
          <p class="font-semibold text-text">No pudimos cargar el equipo.</p>
          <button type="button" class="btn btn-secondary btn-sm" (click)="load()">Reintentar</button>
        </div>
      } @else if (data(); as d) {
        <ul class="card divide-y divide-border" data-testid="team-list">
          @for (member of d.members; track member.userId) {
            <li class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div class="min-w-0">
                <p class="font-semibold text-text">
                  {{ member.name }}
                  @if (member.isYou) {
                    <span class="text-sm font-normal text-muted">(vos)</span>
                  }
                </p>
                <p class="truncate text-sm text-muted">{{ member.email }}</p>
                <p class="mt-1 text-xs text-subtle">
                  {{ roleLabels[member.role] }}
                  @if (member.status === 'disabled') {
                    · <span class="font-semibold text-error">Dado de baja</span>
                  }
                  @if (member.role === 'seller') {
                    ·
                    {{
                      member.channels.length ? 'Atiende: ' + channelNames(member) : 'Sin números asignados'
                    }}
                  }
                </p>
              </div>
              @if (manageable(member, d.assignableRoles)) {
                <div class="flex flex-wrap items-center gap-2">
                  <label class="sr-only" [for]="'role-' + member.userId">Rol de {{ member.name }}</label>
                  <select
                    class="input w-auto"
                    [id]="'role-' + member.userId"
                    [disabled]="busy()"
                    (change)="changeRole(member, $any($event.target).value)"
                  >
                    @for (r of d.assignableRoles; track r) {
                      <option [value]="r" [selected]="r === member.role">{{ roleLabels[r] }}</option>
                    }
                  </select>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    [disabled]="busy()"
                    (click)="toggleStatus(member)"
                  >
                    {{ member.status === 'disabled' ? 'Reactivar' : 'Dar de baja' }}
                  </button>
                  @if (member.status === 'active') {
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      [disabled]="busy()"
                      (click)="resetPassword(member)"
                    >
                      <app-icon [icon]="keyIcon" [size]="16" /> Nueva contraseña
                    </button>
                  }
                </div>
              }
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class TeamPage implements OnInit {
  private readonly api = inject(TeamApi);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotifyService);

  protected readonly roleLabels: Record<TenantRole, string> = ROLE_LABELS;
  protected readonly addIcon = UserPlus;
  protected readonly copyIcon = Copy;
  protected readonly keyIcon = KeyRound;
  protected readonly manageable = canManage;

  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly data = signal<TeamList | null>(null);
  protected readonly busy = signal(false);
  protected readonly adding = signal(false);
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly role = signal<ManagedRole>('seller');
  protected readonly formError = signal<string | null>(null);
  /** Contraseña recién generada: solo en memoria, se borra con "Listo" o al salir. */
  protected readonly secret = signal<{ name: string; password: string } | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  async load() {
    this.status.set('loading');
    try {
      this.data.set(await firstValueFrom(this.api.list()));
      this.status.set('ready');
    } catch {
      this.status.set('failed');
    }
  }

  protected channelNames(member: TeamMember): string {
    return member.channels.map((channel) => channel.name).join(', ');
  }

  protected openAdd() {
    this.name.set('');
    this.email.set('');
    this.role.set(
      this.data()?.assignableRoles.includes('seller')
        ? 'seller'
        : (this.data()?.assignableRoles[0] ?? 'seller'),
    );
    this.formError.set(null);
    this.adding.set(true);
  }

  protected async add() {
    const name = this.name().trim();
    const email = this.email().trim().toLowerCase();
    if (!name || !EMAIL_PATTERN.test(email)) {
      this.formError.set('Completá el nombre y un email válido.');
      return;
    }
    this.busy.set(true);
    this.formError.set(null);
    try {
      const result = await firstValueFrom(this.api.create({ name, email, role: this.role() }));
      this.adding.set(false);
      this.secret.set({ name: result.member.name, password: result.temporaryPassword });
      await this.load();
    } catch (error) {
      this.formError.set(teamErrorLabel(this.code(error)));
    } finally {
      this.busy.set(false);
    }
  }

  protected async changeRole(member: TeamMember, role: ManagedRole) {
    if (role === member.role) return;
    await this.run(
      () => firstValueFrom(this.api.update(member.userId, { role })),
      `Cambiaste el rol de ${member.name}.`,
    );
  }

  protected async toggleStatus(member: TeamMember) {
    const disabling = member.status === 'active';
    if (disabling) {
      const ok = await firstValueFrom(
        this.confirm.ask({
          title: `¿Dar de baja a ${member.name}?`,
          message: 'Deja de poder entrar al panel de esta empresa en el momento. Se puede reactivar después.',
          confirmLabel: 'Dar de baja',
        }),
      );
      if (!ok) return;
    }
    await this.run(
      () => firstValueFrom(this.api.update(member.userId, { status: disabling ? 'disabled' : 'active' })),
      disabling ? `Diste de baja a ${member.name}.` : `Reactivaste a ${member.name}.`,
    );
  }

  protected async resetPassword(member: TeamMember) {
    const ok = await firstValueFrom(
      this.confirm.ask({
        title: `¿Nueva contraseña para ${member.name}?`,
        message: 'La contraseña actual deja de funcionar y se cierran sus sesiones abiertas.',
        confirmLabel: 'Generar contraseña',
      }),
    );
    if (!ok) return;
    this.busy.set(true);
    try {
      const result = await firstValueFrom(this.api.resetPassword(member.userId));
      this.secret.set({ name: member.name, password: result.temporaryPassword });
    } catch (error) {
      this.notify.show(teamErrorLabel(this.code(error)));
    } finally {
      this.busy.set(false);
    }
  }

  protected async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.notify.success('Copiada.');
    } catch {
      this.notify.show('No se pudo copiar: seleccionala a mano.');
    }
  }

  private async run(action: () => Promise<unknown>, done: string) {
    this.busy.set(true);
    try {
      await action();
      this.notify.success(done);
    } catch (error) {
      this.notify.show(teamErrorLabel(this.code(error)));
    } finally {
      this.busy.set(false);
      await this.load();
    }
  }

  private code(error: unknown): string | undefined {
    return error instanceof HttpErrorResponse ? (error.error as { code?: string } | null)?.code : undefined;
  }
}
