import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { ApiConfiguration, getSalesMetrics, type GetSalesMetrics$Params } from './generated';

/** Métricas comerciales (tarea 029): el embudo de ventas. owner, admin y viewer; lo decide la API. */
@Injectable({ providedIn: 'root' })
export class MetricsApi {
  private readonly http = inject(HttpClient);
  private readonly rootUrl = inject(ApiConfiguration).rootUrl;

  sales(params: GetSalesMetrics$Params) {
    return getSalesMetrics(this.http, this.rootUrl, params).pipe(map((response) => response.body));
  }
}
