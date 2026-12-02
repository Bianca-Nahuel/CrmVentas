import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermission } from '../auth/decorators.js';
import { currentTx } from '../db/tenant-context.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { salesQuerySchema, type SalesQuery } from './metrics.contracts.js';
import { MetricsService } from './metrics.service.js';

// Ruta y esquema: metrics.contracts.ts. metrics.read: owner, admin y viewer (el seller no). Corre en la
// transacción del request: la RLS deja ver solo la empresa activa.
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @RequirePermission({ metrics: ['read'] })
  @Get('sales')
  sales(@Query(new ZodValidationPipe(salesQuerySchema)) query: SalesQuery) {
    return this.metrics.sales(currentTx(), query);
  }
}
