import { Module } from '@nestjs/common';
import { AiModule } from './ai/ai.module.js';
import { AppAuthModule } from './auth/app-auth.module.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { InboxModule } from './inbox/inbox.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { MeController } from './me/me.controller.js';
import { OutboundModule } from './messaging/outbound/outbound.module.js';
import { MetricsModule } from './metrics/metrics.module.js';
import { PerformanceModule } from './performance/performance.module.js';
import { TeamModule } from './team/team.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { InboundModule } from './whatsapp/inbound/inbound.module.js';
import { WhatsappModule } from './whatsapp/whatsapp.module.js';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AppAuthModule,
    JobsModule,
    WhatsappModule,
    InboundModule,
    OutboundModule,
    AiModule,
    InboxModule,
    PerformanceModule,
    MetricsModule,
    TeamModule,
    RealtimeModule,
  ],
  controllers: [HealthController, MeController],
})
export class AppModule {}
