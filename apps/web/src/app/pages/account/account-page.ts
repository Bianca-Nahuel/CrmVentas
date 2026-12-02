import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { NotifyService } from '../../ui/toast';

/** Largo mínimo de la contraseña nueva (Better Auth exige 8; pedimos más). */
export const MIN_PASSWORD_LENGTH = 10;

/** Qué le falta a la contraseña nueva, o null si está bien. Pura: se prueba sin TestBed. */
export function newPasswordProblem(current: string, next: string, repeat: string): string | null {
  if (!current) return 'Escribí tu contraseña actual.';
  if (next.length < MIN_PASSWORD_LENGTH)
    return `La nueva tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (next.length > 128) return 'La nueva es muy larga (hasta 128 caracteres).';
  if (next === current) return 'La nueva tiene que ser distinta de la actual.';
  if (next !== repeat) return 'Las dos contraseñas nuevas no coinciden.';
  return null;
}

/**
 * Mi cuenta (tarea 030): cambiar la contraseña, por ejemplo la temporal que dio el owner. Para todos los roles.
 * Cierra las otras sesiones de la persona.
 */
@Component({
  selector: 'app-account-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="text-2xl sm:text-[28px] sm:leading-[34px]">Mi cuenta</h1>
    <p class="mt-1 text-muted">{{ auth.user()?.name }} · {{ auth.user()?.email }}</p>

    <form class="card mt-5 flex max-w-md flex-col gap-4 p-5" (submit)="$event.preventDefault(); save()">
      <h2 class="text-lg font-semibold text-text">Cambiar contraseña</h2>
      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-semibold text-text">Contraseña actual</span>
        <input
          class="input"
          type="password"
          autocomplete="current-password"
          [value]="current()"
          (input)="current.set($any($event.target).value)"
        />
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-semibold text-text">Contraseña nueva</span>
        <input
          class="input"
          type="password"
          autocomplete="new-password"
          [value]="next()"
          (input)="next.set($any($event.target).value)"
        />
        <span class="text-xs text-subtle">Al menos {{ minLength }} caracteres.</span>
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-semibold text-text">Repetí la contraseña nueva</span>
        <input
          class="input"
          type="password"
          autocomplete="new-password"
          [value]="repeat()"
          (input)="repeat.set($any($event.target).value)"
        />
      </label>
      @if (error(); as message) {
        <p class="text-sm font-medium text-error" role="alert">{{ message }}</p>
      }
      <p class="text-xs text-subtle">Se cierran tus sesiones en otros dispositivos.</p>
      <button type="submit" class="btn btn-primary self-start" [disabled]="saving()">
        {{ saving() ? 'Guardando…' : 'Cambiar contraseña' }}
      </button>
    </form>
  `,
})
export class AccountPage {
  protected readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  protected readonly minLength = MIN_PASSWORD_LENGTH;

  protected readonly current = signal('');
  protected readonly next = signal('');
  protected readonly repeat = signal('');
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  private readonly serverError = signal<string | null>(null);
  protected readonly error = computed(
    () =>
      this.serverError() ??
      (this.submitted() ? newPasswordProblem(this.current(), this.next(), this.repeat()) : null),
  );

  protected async save() {
    this.submitted.set(true);
    this.serverError.set(null);
    if (newPasswordProblem(this.current(), this.next(), this.repeat())) return;
    this.saving.set(true);
    try {
      const problem = await this.auth.changePassword(this.current(), this.next());
      if (problem) {
        this.serverError.set(problem);
        return;
      }
      this.current.set('');
      this.next.set('');
      this.repeat.set('');
      this.submitted.set(false);
      this.notify.success('Cambiaste tu contraseña.');
    } catch {
      this.serverError.set('No pudimos cambiar la contraseña. Probá de nuevo.');
    } finally {
      this.saving.set(false);
    }
  }
}
