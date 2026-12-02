import { Module } from '@nestjs/common';
import { TeamAccountsService } from './team-accounts.service.js';
import { TeamController } from './team.controller.js';
import { TeamService } from './team.service.js';

/** Equipo de la empresa (tarea 030): integrantes, roles, bajas y contraseñas temporales. */
@Module({
  controllers: [TeamController],
  providers: [TeamService, TeamAccountsService],
})
export class TeamModule {}
