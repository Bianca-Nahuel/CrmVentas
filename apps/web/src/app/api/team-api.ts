import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import {
  ApiConfiguration,
  createTeamMember,
  listTeam,
  resetTeamMemberPassword,
  updateTeamMember,
  type CreateTeamMember$Params,
  type UpdateTeamMember$Params,
} from './generated';

/** Equipo de la empresa (tarea 030). owner y admin; las reglas las decide la API. */
@Injectable({ providedIn: 'root' })
export class TeamApi {
  private readonly http = inject(HttpClient);
  private readonly rootUrl = inject(ApiConfiguration).rootUrl;

  list() {
    return listTeam(this.http, this.rootUrl).pipe(map((r) => r.body));
  }

  create(body: CreateTeamMember$Params['body']) {
    return createTeamMember(this.http, this.rootUrl, { body }).pipe(map((r) => r.body));
  }

  update(userId: string, body: UpdateTeamMember$Params['body']) {
    return updateTeamMember(this.http, this.rootUrl, { userId, body }).pipe(map((r) => r.body));
  }

  resetPassword(userId: string) {
    return resetTeamMemberPassword(this.http, this.rootUrl, { userId }).pipe(map((r) => r.body));
  }
}
