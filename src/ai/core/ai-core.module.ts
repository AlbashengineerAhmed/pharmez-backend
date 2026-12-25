import { Global, Module } from '@nestjs/common';
import { AiConfigModule } from '../config/ai-config.module';
import { GeminiProviderService } from './gemini-provider.service';
import { OllamaProviderService } from './ollama-provider.service';
import { AiPromptGuardService } from './ai-prompt-guard.service';

@Global()
@Module({
  imports: [AiConfigModule],
  providers: [GeminiProviderService, OllamaProviderService, AiPromptGuardService],
  exports: [GeminiProviderService, OllamaProviderService, AiPromptGuardService],
})
export class AiCoreModule {}
