import {
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI, Modality } from '@google/genai';
import { AiModuleConfig } from '../config/ai-config';
import { AiModelRegistry } from '../config/ai-model-registry';
import {
  AiGenerateTextRequest,
  AiGenerateTextResponse,
  AiUsageMetadata,
} from '../interfaces/ai.interfaces';
import { AiPromptGuardService } from './ai-prompt-guard.service';
import { OllamaProviderService } from './ollama-provider.service';

@Injectable()
export class GeminiProviderService {
  private readonly logger = new Logger(GeminiProviderService.name);
  private readonly cfg: AiModuleConfig;
  private readonly client: GoogleGenAI | null;
  private readonly alphaClient: GoogleGenAI | null;

  constructor(
    private readonly configService: ConfigService,
    private readonly modelRegistry: AiModelRegistry,
    private readonly promptGuard: AiPromptGuardService,
    @Optional() private readonly ollamaProvider?: OllamaProviderService,
  ) {
    const loaded = this.configService.get<AiModuleConfig>('ai');
    if (!loaded) {
      throw new Error('AI config missing');
    }
    this.cfg = loaded;

    if (this.cfg.provider === 'ollama' && this.cfg.ollama?.enabled) {
      this.client = null;
      this.alphaClient = null;
      this.logger.log(
        `Active AI provider: ollama (model=${this.cfg.ollama.model}, baseUrl=${this.cfg.ollama.baseUrl})`,
      );
    } else if (this.cfg.enabled && this.cfg.apiKey) {
      this.client = new GoogleGenAI({ apiKey: this.cfg.apiKey });
      this.alphaClient = new GoogleGenAI({
        apiKey: this.cfg.apiKey,
        httpOptions: { apiVersion: 'v1alpha' },
      });
      this.logger.log(
        `GeminiProviderService initialized (chat=${this.cfg.models.chat}, multimodal=${this.cfg.models.multimodal})`,
      );
    } else {
      this.client = null;
      this.alphaClient = null;
      this.logger.warn(
        'GeminiProviderService running in local mock/fallback mode (GEMINI_API_KEY not configured or AI_ENABLED=false)',
      );
    }
  }

  getActiveProvider(): 'gemini' | 'ollama' {
    return this.cfg.provider ?? 'gemini';
  }

  isLiveConfigured(): boolean {
    if (!this.cfg.enabled) return false;
    if (this.cfg.provider === 'ollama') {
      return Boolean(this.cfg.ollama?.enabled && this.ollamaProvider?.isConfigured());
    }
    return Boolean(this.client);
  }

  async generateContent(
    req: AiGenerateTextRequest,
  ): Promise<AiGenerateTextResponse> {
    if (!this.cfg.enabled) {
      throw new ServiceUnavailableException('AI features are currently disabled');
    }

    if (this.cfg.provider === 'ollama') {
      if (!this.cfg.ollama?.enabled || !this.ollamaProvider) {
        throw new ServiceUnavailableException(
          'Ollama provider is selected but not enabled or available',
        );
      }
      return this.ollamaProvider.generateContent(req);
    }

    const descriptor = this.modelRegistry.getModel(req.capability);

    if (!this.client) {
      return this.mockGenerateContent(descriptor.modelId, req);
    }

    const modelsToTry = [descriptor.modelId];
    if (
      descriptor.fallbackModelId &&
      descriptor.fallbackModelId !== descriptor.modelId
    ) {
      modelsToTry.push(descriptor.fallbackModelId);
    }

    let lastError: unknown;
    for (const modelId of modelsToTry) {
      try {
        return await this.executeWithRetry(
          () => this.callGenerateContent(modelId, req),
          req.signal,
        );
      } catch (err) {
        lastError = err;
        this.logger.warn(
          `Gemini call failed for model=${modelId}: ${this.promptGuard.redactForLogs(err instanceof Error ? err.message : String(err))}`,
        );
        if (!this.isRetryableOrFallbackError(err)) {
          break;
        }
      }
    }

    throw new ServiceUnavailableException(
      `AI provider unavailable: ${this.promptGuard.redactForLogs(lastError instanceof Error ? lastError.message : 'Unknown error')}`,
    );
  }

  async *generateContentStream(
    req: AiGenerateTextRequest,
  ): AsyncGenerator<{
    textChunk: string;
    model: string;
    done: boolean;
    usage?: AiUsageMetadata;
  }> {
    if (!this.cfg.enabled) {
      throw new ServiceUnavailableException('AI features are currently disabled');
    }
    if (this.cfg.provider === 'ollama') {
      if (!this.cfg.ollama?.enabled || !this.ollamaProvider) {
        throw new ServiceUnavailableException(
          'Ollama provider is selected but not enabled or available',
        );
      }
      const res = await this.ollamaProvider.generateContent(req);
      const words = res.text ? res.text.split(' ') : [];
      for (const word of words) {
        yield { textChunk: `${word} `, model: res.model, done: false };
      }
      yield {
        textChunk: '',
        model: res.model,
        done: true,
        usage: res.usage,
      };
      return;
    }
    const descriptor = this.modelRegistry.getModel(req.capability);

    if (!this.client) {
      const mock = this.mockGenerateContent(descriptor.modelId, req);
      const words = mock.text.split(' ');
      for (const word of words) {
        yield { textChunk: `${word} `, model: mock.model, done: false };
      }
      yield {
        textChunk: '',
        model: mock.model,
        done: true,
        usage: mock.usage,
      };
      return;
    }

    const stream = await this.client.models.generateContentStream({
      model: descriptor.modelId,
      contents: req.contents as never,
      config: {
        systemInstruction: req.systemInstruction,
        maxOutputTokens: req.maxOutputTokens ?? this.cfg.maxOutputTokens,
        temperature: req.temperature ?? 0.3,
        tools: req.tools as never,
      },
    });

    let lastUsage: AiUsageMetadata | undefined;
    for await (const chunk of stream) {
      const textChunk = chunk.text ?? '';
      if (chunk.usageMetadata) {
        lastUsage = this.extractUsage(chunk.usageMetadata);
      }
      if (textChunk) {
        yield { textChunk, model: descriptor.modelId, done: false };
      }
    }
    yield {
      textChunk: '',
      model: descriptor.modelId,
      done: true,
      usage: lastUsage,
    };
  }

  async embedText(texts: string[]): Promise<number[][]> {
    if (!this.cfg.enabled) {
      throw new ServiceUnavailableException('AI features are currently disabled');
    }
    const modelId = this.modelRegistry.getModel('embedding').modelId;

    if (!this.client) {
      return texts.map((t) => this.deterministicMockEmbedding(t));
    }

    const response = await this.executeWithRetry(async () => {
      return this.client!.models.embedContent({
        model: modelId,
        contents: texts,
      });
    });

    const embeddings = (response.embeddings ?? []).map(
      (e) => e.values ?? [],
    );
    if (embeddings.length === 0) {
      return texts.map((t) => this.deterministicMockEmbedding(t));
    }
    return embeddings;
  }

  async synthesizeSpeech(params: {
    text: string;
    language: 'ar' | 'en' | 'ar-EG';
  }): Promise<{
    audioBase64: string | null;
    mimeType: string;
    model: string;
    fallbackToText: boolean;
  }> {
    const modelId = this.modelRegistry.getModel('tts').modelId;
    if (!this.client) {
      return {
        audioBase64: null,
        mimeType: 'audio/wav',
        model: modelId,
        fallbackToText: true,
      };
    }

    try {
      const response = await this.executeWithRetry(() =>
        this.client!.models.generateContent({
          model: modelId,
          contents: params.text,
          config: {
            responseModalities: [Modality.AUDIO],
          },
        }),
      );
      const parts = response.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          return {
            audioBase64: part.inlineData.data,
            mimeType: part.inlineData.mimeType || 'audio/pcm',
            model: modelId,
            fallbackToText: false,
          };
        }
      }
      return {
        audioBase64: null,
        mimeType: 'audio/wav',
        model: modelId,
        fallbackToText: true,
      };
    } catch (err) {
      this.logger.warn(
        `TTS failed, falling back to text: ${this.promptGuard.redactForLogs(err instanceof Error ? err.message : String(err))}`,
      );
      return {
        audioBase64: null,
        mimeType: 'audio/wav',
        model: modelId,
        fallbackToText: true,
      };
    }
  }

  async createLiveEphemeralToken(params: {
    expireSeconds: number;
    systemInstruction: string;
  }): Promise<{
    token: string;
    expiresAt: string;
    model: string;
    isMock: boolean;
  }> {
    const modelId = this.modelRegistry.getModel('live').modelId;
    const expireDate = new Date(Date.now() + params.expireSeconds * 1000);
    const expiresAt = expireDate.toISOString();

    if (!this.alphaClient) {
      return {
        token: `mock_ephemeral_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
        expiresAt,
        model: modelId,
        isMock: true,
      };
    }

    try {
      const authToken = await this.alphaClient.authTokens.create({
        config: {
          uses: 1,
          expireTime: expiresAt,
          newSessionExpireTime: new Date(
            Date.now() + Math.min(params.expireSeconds, 120) * 1000,
          ).toISOString(),
          liveConnectConstraints: {
            model: modelId,
            config: {
              responseModalities: [Modality.AUDIO],
              systemInstruction: params.systemInstruction,
            },
          },
        },
      });
      return {
        token: authToken.name ?? '',
        expiresAt,
        model: modelId,
        isMock: false,
      };
    } catch (err) {
      this.logger.warn(
        `Ephemeral token creation failed, returning mock session token: ${this.promptGuard.redactForLogs(err instanceof Error ? err.message : String(err))}`,
      );
      return {
        token: `fallback_ephemeral_${Date.now()}`,
        expiresAt,
        model: modelId,
        isMock: true,
      };
    }
  }

  private async callGenerateContent(
    modelId: string,
    req: AiGenerateTextRequest,
  ): Promise<AiGenerateTextResponse> {
    const timeoutController = new AbortController();
    const timeoutHandle = setTimeout(
      () => timeoutController.abort(),
      this.cfg.requestTimeoutMs,
    );

    const onExternalAbort = () => timeoutController.abort();
    if (req.signal) {
      req.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const response = await this.client!.models.generateContent({
        model: modelId,
        contents: req.contents as never,
        config: {
          systemInstruction: req.systemInstruction,
          maxOutputTokens: req.maxOutputTokens ?? this.cfg.maxOutputTokens,
          temperature: req.temperature ?? 0.3,
          tools: req.tools as never,
          responseMimeType: req.responseMimeType,
          responseJsonSchema: req.responseJsonSchema,
          abortSignal: timeoutController.signal,
        },
      });

      const functionCalls = (response.functionCalls ?? []).map((fc) => ({
        name: fc.name ?? '',
        args: (fc.args ?? {}) as Record<string, unknown>,
      }));

      return {
        text: response.text ?? '',
        model: modelId,
        usage: this.extractUsage(response.usageMetadata),
        functionCalls,
        finishReason: response.candidates?.[0]?.finishReason,
        rawCandidates: response.candidates,
      };
    } finally {
      clearTimeout(timeoutHandle);
      if (req.signal) {
        req.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  private async executeWithRetry<T>(
    fn: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const maxAttempts = 3;
    let delayMs = 400;
    let lastErr: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (signal?.aborted) {
        throw new Error('Request cancelled');
      }
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (attempt === maxAttempts || !this.isRetryableOrFallbackError(err)) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        delayMs *= 2;
      }
    }
    throw lastErr;
  }

  private isRetryableOrFallbackError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    return (
      msg.includes('429') ||
      msg.includes('rate') ||
      msg.includes('quota') ||
      msg.includes('503') ||
      msg.includes('500') ||
      msg.includes('timeout') ||
      msg.includes('unavailable') ||
      msg.includes('econnreset')
    );
  }

  private extractUsage(meta?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  }): AiUsageMetadata {
    const promptTokenCount = meta?.promptTokenCount ?? 0;
    const candidatesTokenCount = meta?.candidatesTokenCount ?? 0;
    const totalTokenCount =
      meta?.totalTokenCount ?? promptTokenCount + candidatesTokenCount;
    const estimatedCostUsd = Number(
      (
        (promptTokenCount * 0.00000015 + candidatesTokenCount * 0.0000006)
      ).toFixed(6),
    );
    return {
      promptTokenCount,
      candidatesTokenCount,
      totalTokenCount,
      estimatedCostUsd,
    };
  }

  private mockGenerateContent(
    modelId: string,
    req: AiGenerateTextRequest,
  ): AiGenerateTextResponse {
    const contentStr =
      typeof req.contents === 'string'
        ? req.contents
        : JSON.stringify(req.contents);
    return {
      text: `[Mock Gemini ${modelId}] Processed request safely (${contentStr.slice(0, 120)}).`,
      model: modelId,
      usage: {
        promptTokenCount: Math.ceil(contentStr.length / 4),
        candidatesTokenCount: 24,
        totalTokenCount: Math.ceil(contentStr.length / 4) + 24,
        estimatedCostUsd: 0.00002,
      },
      functionCalls: [],
      finishReason: 'STOP',
    };
  }

  private deterministicMockEmbedding(text: string): number[] {
    const dim = 32;
    const vec = new Array<number>(dim).fill(0);
    for (let i = 0; i < text.length; i++) {
      vec[i % dim] += text.charCodeAt(i) / 255;
    }
    const norm = Math.sqrt(vec.reduce((a, b) => a + b * b, 0)) || 1;
    return vec.map((v) => Number((v / norm).toFixed(5)));
  }
}
