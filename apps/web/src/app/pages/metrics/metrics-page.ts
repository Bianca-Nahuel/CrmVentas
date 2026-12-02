import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { SalesMetrics } from '../../api/generated';
import { MetricsApi } from '../../api/metrics-api';
import { WeeklyChart, type ChartSeries } from '../performance/weekly-chart';
import {
  FUNNEL_STEPS,
  OUTCOME_LABELS,
  WEEK_RANGES,
  countLabel,
  percentLabel,
  reasonLabel,
  stepWidth,
  type WeekRange,
} from './metrics-format';

/**
 * Métricas comerciales (tarea 029; owner, admin y viewer): el embudo de ventas, su evolución, por número,
 * cómo terminan los leads, por qué se derivan y qué productos se consultan. Cómo trabaja el equipo está en
 * Rendimiento. Decide la API (metrics.read).
 */
@Component({
  selector: 'app-metrics-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WeeklyChart],
  template: `
    <h1 class="text-2xl sm:text-[28px] sm:leading-[34px]">Métricas</h1>
    <p class="mt-1 text-muted">
      Cuántos interesados llegan, cuántos se califican y cuántos compran. Cómo trabaja el equipo está en
      Rendimiento.
    </p>

    <div class="mt-5 flex flex-col gap-3 sm:flex-row">
      <label class="flex flex-col gap-1.5 sm:w-48">
        <span class="text-sm font-semibold text-text">Período</span>
        <select class="input" [value]="weeks()" (change)="setWeeks($any($event.target).value)">
          @for (range of ranges; track range) {
            <option [value]="range" [selected]="range === weeks()">Últimas {{ range }} semanas</option>
          }
        </select>
      </label>
      @if (data(); as d) {
        @if (d.channels.length > 1) {
          <label class="flex flex-col gap-1.5 sm:w-64">
            <span class="text-sm font-semibold text-text">Número</span>
            <select class="input" [value]="channelId()" (change)="setChannel($any($event.target).value)">
              <option value="" [selected]="!channelId()">Todos</option>
              @for (channel of d.channels; track channel.id) {
                <option [value]="channel.id" [selected]="channel.id === channelId()">
                  {{ channel.name }}
                </option>
              }
            </select>
          </label>
        }
      }
    </div>

    <div class="mt-5">
      @if (status() === 'loading' && !data()) {
        <p class="text-muted">Cargando…</p>
      } @else if (status() === 'failed') {
        <div class="card flex flex-col items-start gap-3 p-5" role="alert">
          <p class="font-semibold text-text">No pudimos cargar las métricas.</p>
          <button type="button" class="btn btn-secondary btn-sm" (click)="load()">Reintentar</button>
        </div>
      } @else if (data(); as d) {
        <div class="flex flex-col gap-5" [class.opacity-60]="status() === 'loading'">
          <section class="card flex flex-col gap-4 p-5" data-testid="metrics-funnel">
            <h2 class="text-lg font-semibold text-text">Embudo de ventas</h2>
            @if (d.totals.leads === 0) {
              <p class="text-sm text-muted">No llegaron interesados en el período.</p>
            } @else {
              <ol class="flex flex-col gap-3">
                @for (step of steps; track step.key) {
                  <li class="grid gap-1 sm:grid-cols-[10rem_1fr_7rem] sm:items-center sm:gap-3">
                    <div>
                      <p class="font-semibold text-text">{{ step.label }}</p>
                      <p class="text-xs text-subtle">{{ step.hint }}</p>
                    </div>
                    <div class="h-6 w-full rounded-md bg-surface-2" aria-hidden="true">
                      <div
                        class="h-full rounded-md bg-primary"
                        [style.width.%]="width(d.totals[step.key], d.totals.leads)"
                      ></div>
                    </div>
                    <p class="text-sm text-text sm:text-right">
                      <strong>{{ count(d.totals[step.key]) }}</strong>
                      @if (step.pct) {
                        <span class="text-muted"> · {{ percent(d.totals[step.pct]) }}</span>
                      }
                    </p>
                  </li>
                }
              </ol>
              <p class="text-xs text-subtle">
                Cada interesado cuenta en la semana en que escribió por primera vez, con su estado de hoy. Los
                porcentajes son sobre los leads.
                @if (d.otherConversations) {
                  Además hubo {{ count(d.otherConversations) }} conversaciones que no eran de ventas.
                }
              </p>
            }
          </section>

          <section class="card p-5" data-testid="metrics-weekly">
            <app-weekly-chart title="Por semana" [weeks]="d.weeks" [series]="series()" />
          </section>

          @if (channelRows().length > 1) {
            <section class="card flex flex-col gap-3 p-5" data-testid="metrics-by-channel">
              <h2 class="text-lg font-semibold text-text">Por número</h2>
              <div class="overflow-x-auto">
                <table class="w-full text-left text-sm">
                  <thead class="text-xs text-subtle">
                    <tr class="border-b border-border">
                      <th scope="col" class="py-2 pr-3 font-semibold">Número</th>
                      <th scope="col" class="py-2 pr-3 text-right font-semibold">Leads</th>
                      <th scope="col" class="py-2 pr-3 text-right font-semibold">Calientes</th>
                      <th scope="col" class="py-2 pr-3 text-right font-semibold">Derivados</th>
                      <th scope="col" class="py-2 pr-3 text-right font-semibold">Ventas</th>
                      <th scope="col" class="py-2 text-right font-semibold">Conversión</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of channelRows(); track row.channelId) {
                      <tr class="border-b border-border last:border-0">
                        <td class="py-2 pr-3 text-text">{{ channelName(row.channelId) }}</td>
                        <td class="py-2 pr-3 text-right">{{ count(row.funnel.leads) }}</td>
                        <td class="py-2 pr-3 text-right">{{ count(row.funnel.hot) }}</td>
                        <td class="py-2 pr-3 text-right">{{ count(row.funnel.handedOff) }}</td>
                        <td class="py-2 pr-3 text-right">{{ count(row.funnel.sold) }}</td>
                        <td class="py-2 text-right">{{ percent(row.funnel.conversionPct) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          }

          <div class="grid gap-5 lg:grid-cols-2">
            <section class="card flex flex-col gap-3 p-5" data-testid="metrics-outcomes">
              <h2 class="text-lg font-semibold text-text">Cómo terminaron</h2>
              <p class="text-sm text-muted">
                {{ count(d.outcomes.closed) }} cerradas · {{ count(d.outcomes.open) }} todavía abiertas
              </p>
              @if (d.outcomes.closed) {
                <ul class="flex flex-col gap-1.5 text-sm">
                  @for (key of outcomeKeys; track key) {
                    @if (d.outcomes[key]) {
                      <li class="flex justify-between gap-3">
                        <span class="text-text">{{ outcomeLabels[key] }}</span>
                        <span class="text-muted">
                          {{ count(d.outcomes[key]) }} · {{ share(d.outcomes[key], d.outcomes.closed) }}
                        </span>
                      </li>
                    }
                  }
                </ul>
              }
            </section>

            <section class="card flex flex-col gap-3 p-5" data-testid="metrics-reasons">
              <h2 class="text-lg font-semibold text-text">Por qué se derivaron</h2>
              @if (d.handoffReasons.length === 0) {
                <p class="text-sm text-muted">Ninguna derivación en el período.</p>
              } @else {
                <ul class="flex flex-col gap-1.5 text-sm">
                  @for (row of d.handoffReasons; track row.reason) {
                    <li class="flex justify-between gap-3">
                      <span class="text-text">{{ reason(row.reason) }}</span>
                      <span class="text-muted">{{ count(row.count) }}</span>
                    </li>
                  }
                </ul>
              }
            </section>
          </div>

          <section class="card flex flex-col gap-3 p-5" data-testid="metrics-products">
            <h2 class="text-lg font-semibold text-text">Productos más consultados</h2>
            @if (d.topProducts.length === 0) {
              <p class="text-sm text-muted">El asistente no mostró productos del catálogo en el período.</p>
            } @else {
              <ol class="flex flex-col gap-1.5 text-sm">
                @for (product of d.topProducts; track product.sku) {
                  <li class="flex justify-between gap-3">
                    <span class="text-text">
                      {{ product.name ?? 'Producto' }}
                      <span class="font-mono text-xs text-subtle">({{ product.sku }})</span>
                    </span>
                    <span class="shrink-0 text-muted">
                      {{ count(product.conversations) }}
                      {{ product.conversations === 1 ? 'conversación' : 'conversaciones' }}
                    </span>
                  </li>
                }
              </ol>
              <p class="text-xs text-subtle">
                Productos que el asistente citó o abrió en una conversación de ventas.
              </p>
            }
          </section>
        </div>
      }
    </div>
  `,
})
export class MetricsPage implements OnInit {
  private readonly api = inject(MetricsApi);

  protected readonly ranges = WEEK_RANGES;
  protected readonly steps = FUNNEL_STEPS;
  protected readonly outcomeLabels = OUTCOME_LABELS;
  protected readonly outcomeKeys = Object.keys(OUTCOME_LABELS) as (keyof typeof OUTCOME_LABELS)[];
  protected readonly count = countLabel;
  protected readonly percent = percentLabel;
  protected readonly reason = reasonLabel;
  protected readonly width = stepWidth;

  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly data = signal<SalesMetrics | null>(null);
  protected readonly weeks = signal<WeekRange>('8');
  protected readonly channelId = signal('');
  private request = 0;

  /** Por número: solo los que tuvieron leads en el período. */
  protected readonly channelRows = computed(() =>
    (this.data()?.byChannel ?? []).filter((row) => row.funnel.leads > 0),
  );

  protected readonly series = computed<ChartSeries[]>(() => {
    const weeks = this.data()?.byWeek ?? [];
    return [
      {
        label: 'Leads',
        values: weeks.map((w) => w.funnel.leads),
        line: 'solid',
        marker: 'circle',
        tone: 'primary',
      },
      {
        label: 'Calientes',
        values: weeks.map((w) => w.funnel.hot),
        line: 'dashed',
        marker: 'square',
        tone: 'warning',
      },
      {
        label: 'Ventas',
        values: weeks.map((w) => w.funnel.sold),
        line: 'dotted',
        marker: 'triangle',
        tone: 'muted',
      },
    ];
  });

  ngOnInit(): void {
    void this.load();
  }

  protected setWeeks(value: WeekRange) {
    this.weeks.set(value);
    void this.load();
  }

  protected setChannel(value: string) {
    this.channelId.set(value);
    void this.load();
  }

  protected channelName(id: string): string {
    return this.data()?.channels.find((channel) => channel.id === id)?.name ?? 'Número';
  }

  protected share(part: number, total: number): string {
    return percentLabel(total > 0 ? Math.round((part / total) * 1000) / 10 : null);
  }

  async load() {
    const request = ++this.request;
    this.status.set('loading');
    try {
      const result = await firstValueFrom(
        this.api.sales({ weeks: this.weeks(), ...(this.channelId() ? { channelId: this.channelId() } : {}) }),
      );
      // Si mientras tanto cambió un filtro, esta respuesta ya no sirve.
      if (request !== this.request) return;
      this.data.set(result);
      this.status.set('ready');
    } catch {
      if (request === this.request) this.status.set('failed');
    }
  }
}
