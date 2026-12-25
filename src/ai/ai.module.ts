import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AiConfigModule } from './config/ai-config.module';
import { AiCoreModule } from './core/ai-core.module';
import { AiAuditModule } from './audit/ai-audit.module';
import { AiUsageModule } from './usage/ai-usage.module';
import { AiFeedbackModule } from './feedback/ai-feedback.module';
import { AiToolsModule } from './tools/ai-tools.module';
import { AiSearchModule } from './search/ai-search.module';
import { AiChatModule } from './chat/ai-chat.module';
import { AiPrescriptionModule } from './prescriptions/ai-prescription.module';
import { AiVoiceModule } from './voice/ai-voice.module';
import { AiAnalyticsModule } from './analytics/ai-analytics.module';
import { AiSupportModule } from './support/ai-support.module';
import { AiContentModule } from './content/ai-content.module';
import { AiKnowledgeModule } from './knowledge/ai-knowledge.module';
import { AiCorrelationInterceptor } from './common/ai-correlation.interceptor';

@Module({
  imports: [
    AiConfigModule,
    AiCoreModule,
    AiAuditModule,
    AiUsageModule,
    AiFeedbackModule,
    AiToolsModule,
    AiSearchModule,
    AiChatModule,
    AiPrescriptionModule,
    AiVoiceModule,
    AiAnalyticsModule,
    AiSupportModule,
    AiContentModule,
    AiKnowledgeModule,
  ],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: AiCorrelationInterceptor,
    },
  ],
})
export class AiModule {}
