import { Body, Controller, Get, Header, HttpCode, Param, Post, Put } from '@nestjs/common';
import { RequirePermission } from '../auth/decorators.js';
import { currentTenantContext, currentTx } from '../db/tenant-context.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import {
  createMemberBodySchema,
  memberParamsSchema,
  updateMemberBodySchema,
  type CreateMemberBody,
  type UpdateMemberBody,
} from './team.contracts.js';
import { TeamService } from './team.service.js';

// Rutas y esquemas: team.contracts.ts. Permiso member (owner y admin); qué rol puede tocar a quién lo decide
// TeamService. Las respuestas con contraseña temporal no se loguean.
const memberParam = new ZodValidationPipe(memberParamsSchema, { notFound: true });

@Controller('team')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @RequirePermission({ member: ['update'] })
  @Get()
  list() {
    return this.team.list(currentTx(), currentTenantContext());
  }

  @RequirePermission({ member: ['create'] })
  @Post()
  @HttpCode(200)
  // Trae la contraseña temporal: que no quede en ningún caché.
  @Header('Cache-Control', 'no-store')
  create(@Body(new ZodValidationPipe(createMemberBodySchema)) body: CreateMemberBody) {
    return this.team.create(currentTx(), currentTenantContext(), body);
  }

  @RequirePermission({ member: ['update'] })
  @Put(':userId')
  update(
    @Param(memberParam) params: { userId: string },
    @Body(new ZodValidationPipe(updateMemberBodySchema)) body: UpdateMemberBody,
  ) {
    return this.team.update(currentTx(), currentTenantContext(), params.userId, body);
  }

  @RequirePermission({ member: ['update'] })
  @Post(':userId/password')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  resetPassword(@Param(memberParam) params: { userId: string }) {
    return this.team.resetPassword(currentTx(), currentTenantContext(), params.userId);
  }
}
