import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OutboundModule } from '../messaging/outbound/outbound.module.js';
import { AgentConfigController } from './config/agent-config.controller.js';
import { AgentConfigService } from './config/agent-config.service.js';
import { PlaygroundService } from './config/playground.service.js';
import { TenantConfigService } from './config/tenant-config.service.js';
import { BillingHourlyWorker } from './billing/billing-hourly.worker.js';
import { AiUsageService } from './billing/ai-usage.service.js';
import { CreditBudgetGuard } from './billing/credit-budget-guard.js';
import { UsageController } from './billing/usage.controller.js';
import { AI_BUDGET_GUARD } from './llm/budget-guard.js';
import { LLM_CLIENT_FACTORY, PlatformLlmClientFactory } from './llm/llm-client.factory.js';
import { AiReplyService } from './reply/ai-reply.service.js';
import { AiReplyWorker } from './reply/ai-reply.worker.js';

/**
 * Agente de IA (tarea 006): configuración por empresa, cliente de modelos y worker de ai-reply. Créditos
 * (CreditBudgetGuard), trabajo horario y reporte de consumo (tarea 008); la 009 reemplaza el
 * LLM_CLIENT_FACTORY sin tocar el pipeline. Panel de la configuración y playground (tarea 027).
 */
@Module({
  imports: [OutboundModule, CatalogModule],
  controllers: [AgentConfigController, UsageController],
  providers: [
    AgentConfigService,
    PlaygroundService,
    TenantConfigService,
    { provide: LLM_CLIENT_FACTORY, useClass: PlatformLlmClientFactory },
    { provide: AI_BUDGET_GUARD, useClass: CreditBudgetGuard },
    BillingHourlyWorker,
    AiUsageService,
    AiReplyService,
    AiReplyWorker,
  ],
  // LLM_CLIENT_FACTORY y AI_BUDGET_GUARD también los usa el analista de calidad (tarea 026).
  exports: [TenantConfigService, LLM_CLIENT_FACTORY, AI_BUDGET_GUARD, AiUsageService],
})
export class AiModule {}
