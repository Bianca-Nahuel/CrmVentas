import type { Routes } from '@angular/router';
import { TeamPage } from './team/team-page';

// Equipo (tarea 030) en su propio módulo lazy. El guard de la sección (member.update) ya lo pone app.routes.
export const TEAM_ROUTES: Routes = [{ path: '', component: TeamPage }];
