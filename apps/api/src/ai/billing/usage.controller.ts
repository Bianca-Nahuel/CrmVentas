import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermission } from '../../auth/decorators.js';
import { currentTx } from '../../db/tenant-context.js';
import { ZodValidationPipe } from '../../http/zod-validation.pipe.js';
import { AiUsageService } from './ai-usage.service.js';
import { usageQuerySchema, type UsageQuery } from './usage.contracts.js';

// Ruta y esquema: usage.contracts.ts. billing.read: solo el owner. Corre en la transacción del request, así
// la RLS del libro y de las corridas deja ver solo la empresa activa.
@Controller('usage')
export class UsageController {
  constructor(private readonly usage: AiUsageService) {}

  @RequirePermission({ billing: ['read'] })
  @Get()
  get(@Query(new ZodValidationPipe(usageQuerySchema)) query: UsageQuery) {
    return this.usage.forTenant(currentTx(), query.month);
  }
}
