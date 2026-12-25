import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiModuleConfig } from './ai-config';

export type AiModelCapability =
  | 'chat'
  | 'reasoning'
  | 'multimodal'
  | 'live'
  | 'tts'
  | 'embedding';

export interface AiModelDescriptor {
  capability: AiModelCapability;
  modelId: string;
  fallbackModelId?: string;
  supportsStreaming: boolean;
  supportsTools: boolean;
}

@Injectable()
export class AiModelRegistry {
  private readonly cfg: AiModuleConfig;

  constructor(private readonly configService: ConfigService) {
    const loaded = this.configService.get<AiModuleConfig>('ai');
    if (!loaded) {
      throw new Error('AI configuration namespace is not loaded');
    }
    this.cfg = loaded;
  }

  getModel(capability: AiModelCapability): AiModelDescriptor {
    switch (capability) {
      case 'chat':
        return {
          capability,
          modelId: this.cfg.models.chat,
          fallbackModelId:
            this.cfg.models.multimodal !== this.cfg.models.chat
              ? this.cfg.models.multimodal
              : undefined,
          supportsStreaming: true,
          supportsTools: true,
        };
      case 'reasoning':
        return {
          capability,
          modelId: this.cfg.models.reasoning,
          fallbackModelId: this.cfg.models.chat,
          supportsStreaming: true,
          supportsTools: true,
        };
      case 'multimodal':
        return {
          capability,
          modelId: this.cfg.models.multimodal,
          fallbackModelId:
            this.cfg.models.chat !== this.cfg.models.multimodal
              ? this.cfg.models.chat
              : undefined,
          supportsStreaming: true,
          supportsTools: true,
        };
      case 'live':
        return {
          capability,
          modelId: this.cfg.models.live,
          supportsStreaming: true,
          supportsTools: true,
        };
      case 'tts':
        return {
          capability,
          modelId: this.cfg.models.tts,
          supportsStreaming: false,
          supportsTools: false,
        };
      case 'embedding':
        return {
          capability,
          modelId: this.cfg.models.embedding,
          supportsStreaming: false,
          supportsTools: false,
        };
    }
  }

  listConfiguredModels(): Record<AiModelCapability, string> {
    return { ...this.cfg.models };
  }
}
