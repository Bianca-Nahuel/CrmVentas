import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { ApiConfiguration, getUsage } from './generated';

/** Consumo de créditos de IA (tarea 028). Solo el owner (billing.read): lo decide la API. */
@Injectable({ providedIn: 'root' })
export class UsageApi {
  private readonly http = inject(HttpClient);
  private readonly rootUrl = inject(ApiConfiguration).rootUrl;

  /** Sin mes: el actual de la empresa. */
  get(month?: string) {
    return getUsage(this.http, this.rootUrl, month ? { month } : {}).pipe(map((response) => response.body));
  }
}
