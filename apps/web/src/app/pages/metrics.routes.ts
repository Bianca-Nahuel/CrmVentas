import type { Routes } from '@angular/router';
import { MetricsPage } from './metrics/metrics-page';

// Métricas comerciales (tarea 029) en su propio módulo lazy. El guard de la sección (metrics.read) ya lo
// pone app.routes.
export const METRICS_ROUTES: Routes = [{ path: '', component: MetricsPage }];
