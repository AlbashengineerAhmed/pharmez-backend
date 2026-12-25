import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { aiConfig } from './ai-config';
import { AiModelRegistry } from './ai-model-registry';

@Global()
@Module({
  imports: [ConfigModule.forFeature(aiConfig)],
  providers: [AiModelRegistry],
  exports: [AiModelRegistry, ConfigModule],
})
export class AiConfigModule {}
