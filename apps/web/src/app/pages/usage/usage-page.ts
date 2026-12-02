import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { CircleAlert, CircleCheck, CircleMinus, TriangleAlert } from 'lucide';
import { firstValueFrom } from 'rxjs';
import type { TenantUsage } from '../../api/generated';
import { UsageApi } from '../../api/usage-api';
import { Icon } from '../../ui/icon';
import {
  LEVEL_TEXT,
  SOURCE_LABELS,
  barWidth,
  creditsLabel,
  dateTimeLabel,
  monthLabel,
  percentLabel,
  resetLabel,
  statusMessage,
  usageLevel,
} from './usage-format';

/**
 * Consumo (tarea 028, solo el owner): créditos de IA del mes, avisos y en qué se usaron. Solo créditos: la
 * API no manda el costo en USD ni el margen. Decide la API (billing.read).
 */
@Component({
  selector: 'app-usage-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-2xl sm:text-[28px] sm:leading-[34px]">Consumo</h1>
        <p class="mt-1 text-muted">Los créditos que usa el asistente de IA de tu empresa.</p>
      </div>
      @if (data(); as d) {
        <label class="flex flex-col gap-1.5 sm:w-56">
          <span class="text-sm font-semibold text-text">Mes</span>
          <select
            class="input"
            [value]="d.month"
            (change)="selectMonth($any($event.target).value)"
            data-testid="usage-month"
          >
            @for (m of d.months; track m) {
              <option [value]="m">{{ monthName(m) }}</option>
            }
          </select>
        </label>
      }
    </div>

    <div class="mt-5">
      @if (status() === 'loading' && !data()) {
        <p class="text-muted">Cargando…</p>
      } @else if (status() === 'failed') {
        <div class="card flex flex-col items-start gap-3 p-5" role="alert">
          <p class="font-semibold text-text">No pudimos cargar el consumo.</p>
          <button type="button" class="btn btn-secondary btn-sm" (click)="load(month())">Reintentar</button>
        </div>
      } @else if (data(); as d) {
        @if (!d.configured) {
          <div class="card flex items-start gap-3 p-5" data-testid="usage-not-configured">
            <app-icon [icon]="alertIcon" [size]="20" class="mt-0.5 shrink-0 text-warning" />
            <div>
              <p class="font-semibold text-text">Tu empresa todavía no tiene un plan de IA.</p>
              <p class="text-sm text-muted">
                Hasta que se configure, el asistente no responde y todas las conversaciones pasan a una
                persona. Pedíselo a quien te dio acceso al panel.
              </p>
            </div>
          </div>
        } @else {
          <div class="flex flex-col gap-5" [class.opacity-60]="status() === 'loading'">
            <section class="card flex flex-col gap-4 p-5" data-testid="usage-balance">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <h2 class="text-lg font-semibold text-text">Créditos de {{ monthName(d.month) }}</h2>
                <span class="flex items-center gap-1.5 text-sm font-semibold" [class]="levelClass()">
                  <app-icon [icon]="levelIcon()" [size]="16" /> {{ levelText() }}
                </span>
              </div>

              <div>
                <div
                  class="h-3 w-full overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-label="Créditos usados"
                  [attr.aria-valuenow]="barWidth()"
                  [attr.aria-valuetext]="percent(d.usedPct) + ' usado'"
                  aria-valuemin="0"
                  aria-valuemax="100"
                >
                  <div class="h-full rounded-full" [class]="barClass()" [style.width.%]="barWidth()"></div>
                </div>
                <p class="mt-2 text-sm text-text">
                  Usaste <strong>{{ credits(d.credits.used) }}</strong> de
                  <strong>{{ credits(d.credits.assigned) }}</strong> créditos ({{ percent(d.usedPct) }}).
                </p>
              </div>

              <dl class="grid gap-3 sm:grid-cols-4">
                <div class="rounded-md bg-surface-2 p-3">
                  <dt class="text-xs text-subtle">Disponibles</dt>
                  <dd class="text-xl font-semibold text-text" data-testid="usage-available">
                    {{ credits(d.credits.balance) }}
                  </dd>
                </div>
                <div class="rounded-md bg-surface-2 p-3">
                  <dt class="text-xs text-subtle">En uso ahora</dt>
                  <dd class="text-xl font-semibold text-text">{{ credits(d.credits.reserved) }}</dd>
                </div>
                <div class="rounded-md bg-surface-2 p-3">
                  <dt class="text-xs text-subtle">Plan mensual</dt>
                  <dd class="text-xl font-semibold text-text">{{ credits(d.monthlyCredits) }}</dd>
                </div>
                <div class="rounded-md bg-surface-2 p-3">
                  <dt class="text-xs text-subtle">
                    {{ d.month === d.currentMonth ? 'Se renueva el' : 'Ajustes del mes' }}
                  </dt>
                  <dd class="text-xl font-semibold text-text">
                    {{ d.month === d.currentMonth ? reset(d.month) : credits(d.credits.adjusted) }}
                  </dd>
                </div>
              </dl>
              <p class="text-xs text-subtle">
                Los créditos que no se usan no pasan al mes siguiente. "En uso ahora" son respuestas que el
                asistente está preparando: se descuentan cuando terminan.
              </p>
            </section>

            @if (d.alerts.length || message()) {
              <section class="card flex flex-col gap-3 p-5" data-testid="usage-alerts">
                <h2 class="text-lg font-semibold text-text">Avisos</h2>
                @if (message(); as m) {
                  <p
                    class="flex items-start gap-2 rounded-md p-3 text-sm text-text"
                    [class]="m.tone === 'error' ? 'bg-error-soft' : 'bg-warning-soft'"
                  >
                    <app-icon
                      [icon]="m.tone === 'error' ? exhaustedIcon : alertIcon"
                      [size]="16"
                      class="mt-0.5 shrink-0"
                      [class]="m.tone === 'error' ? 'text-error' : 'text-warning'"
                    />
                    {{ m.text }}
                  </p>
                }
                @if (d.alerts.length) {
                  <ul class="flex flex-col gap-1 text-sm text-muted">
                    @for (alert of d.alerts; track alert.level) {
                      <li>
                        {{ alert.level === 'warning' ? 'Pasó el umbral de aviso' : 'Llegó al 100 %' }}
                        el {{ dateTime(alert.createdAt) }}.
                      </li>
                    }
                  </ul>
                }
              </section>
            }

            <section class="card flex flex-col gap-3 p-5" data-testid="usage-by-source">
              <h2 class="text-lg font-semibold text-text">En qué se usaron</h2>
              @if (d.bySource.length === 0) {
                <p class="text-sm text-muted">Sin consumo en {{ monthName(d.month) }}.</p>
              } @else {
                <div class="overflow-x-auto">
                  <table class="w-full text-left text-sm">
                    <thead class="text-xs text-subtle">
                      <tr class="border-b border-border">
                        <th scope="col" class="py-2 pr-3 font-semibold">Uso</th>
                        <th scope="col" class="py-2 pr-3 font-semibold">Modelo</th>
                        <th scope="col" class="py-2 pr-3 text-right font-semibold">Veces</th>
                        <th scope="col" class="py-2 text-right font-semibold">Créditos</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of d.bySource; track row.source + row.model) {
                        <tr class="border-b border-border last:border-0">
                          <td class="py-2 pr-3 text-text">{{ sourceLabels[row.source] }}</td>
                          <td class="py-2 pr-3 font-mono text-xs text-muted">{{ row.model }}</td>
                          <td class="py-2 pr-3 text-right text-text">{{ row.runs }}</td>
                          <td class="py-2 text-right text-text">{{ credits(row.credits) }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="text-xs text-subtle">
                  Los créditos de cada fila son aproximados; el total que cuenta es el de arriba.
                </p>
              }
            </section>
          </div>
        }
      }
    </div>
  `,
})
export class UsagePage implements OnInit {
  private readonly api = inject(UsageApi);

  protected readonly sourceLabels = SOURCE_LABELS;
  protected readonly alertIcon = TriangleAlert;
  protected readonly exhaustedIcon = CircleAlert;
  protected readonly credits = creditsLabel;
  protected readonly percent = percentLabel;
  protected readonly monthName = monthLabel;
  protected readonly reset = resetLabel;
  protected readonly dateTime = dateTimeLabel;

  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly data = signal<TenantUsage | null>(null);
  protected readonly month = signal<string | undefined>(undefined);

  protected readonly levelValue = computed(() => {
    const d = this.data();
    return d ? usageLevel(d.usedPct, d.alertThresholdPct, d.credits.balance) : 'ok';
  });
  // Con límite blando, pasarse no corta al asistente: no dice "Sin créditos".
  protected readonly levelText = computed(() =>
    this.levelValue() === 'exhausted' && this.data()?.hardLimit === false
      ? 'Pasaste los créditos del plan'
      : LEVEL_TEXT[this.levelValue()],
  );
  protected readonly levelIcon = computed(() =>
    this.levelValue() === 'ok'
      ? CircleCheck
      : this.levelValue() === 'exhausted'
        ? CircleAlert
        : this.levelValue() === 'warning'
          ? TriangleAlert
          : CircleMinus,
  );
  protected readonly levelClass = computed(
    () =>
      ({ none: 'text-muted', ok: 'text-success', warning: 'text-warning', exhausted: 'text-error' })[
        this.levelValue()
      ],
  );
  protected readonly barClass = computed(
    () =>
      ({ none: 'bg-primary', ok: 'bg-primary', warning: 'bg-warning', exhausted: 'bg-error' })[
        this.levelValue()
      ],
  );
  protected readonly message = computed(() => {
    const d = this.data();
    if (!d) return null;
    return statusMessage(this.levelValue(), {
      current: d.month === d.currentMonth,
      hardLimit: d.hardLimit,
      alertThresholdPct: d.alertThresholdPct,
    });
  });
  protected readonly barWidth = computed(() => barWidth(this.data()?.usedPct ?? null));

  ngOnInit(): void {
    void this.load();
  }

  protected selectMonth(month: string) {
    void this.load(month);
  }

  async load(month?: string) {
    this.month.set(month);
    this.status.set('loading');
    try {
      const result = await firstValueFrom(this.api.get(month));
      // Si mientras tanto se eligió otro mes, esta respuesta ya no sirve.
      if (this.month() !== month) return;
      this.data.set(result);
      this.status.set('ready');
    } catch {
      if (this.month() === month) this.status.set('failed');
    }
  }
}
