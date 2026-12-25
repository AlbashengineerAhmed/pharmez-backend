import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiReport, AiReportSchema } from '../schemas';
import { AiAnalyticsService } from './ai-analytics.service';
import { AiAnalyticsController } from './ai-analytics.controller';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: AiReport.name, schema: AiReportSchema }]),
  ],
  controllers: [AiAnalyticsController],
  providers: [AiAnalyticsService],
  exports: [AiAnalyticsService],
})
export class AiAnalyticsModule {}
