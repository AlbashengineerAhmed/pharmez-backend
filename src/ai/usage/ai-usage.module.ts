import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AiFeatureSetting,
  AiFeatureSettingSchema,
  AiUsageLog,
  AiUsageLogSchema,
} from '../schemas';
import { AiUsageService } from './ai-usage.service';
import { AiUsageController } from './ai-usage.controller';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AiUsageLog.name, schema: AiUsageLogSchema },
      { name: AiFeatureSetting.name, schema: AiFeatureSettingSchema },
    ]),
  ],
  controllers: [AiUsageController],
  providers: [AiUsageService],
  exports: [AiUsageService],
})
export class AiUsageModule {}
