import type { Routes } from '@angular/router';
import { UsagePage } from './usage/usage-page';

// Consumo (tarea 028) en su propio módulo lazy. El guard de la sección (billing.read) ya lo pone app.routes.
export const USAGE_ROUTES: Routes = [{ path: '', component: UsagePage }];
