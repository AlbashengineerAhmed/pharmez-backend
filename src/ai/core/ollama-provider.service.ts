import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiModuleConfig } from '../config/ai-config';
import {
  AiGenerateTextRequest,
  AiGenerateTextResponse,
  AiUsageMetadata,
} from '../interfaces/ai.interfaces';
import { AiPromptGuardService } from './ai-prompt-guard.service';

interface OllamaMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: OllamaToolCall[];
}

interface OllamaToolCall {
  function?: {
    name?: string;
    arguments?: Record<string, unknown> | string;
  };
}

interface OllamaChatResponse {
  model?: string;
  message?: {
    role?: string;
    content?: string;
    thinking?: string;
    tool_calls?: OllamaToolCall[];
  };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

interface GeminiPartLike {
  text?: string;
  inlineData?: { mimeType?: string; data?: string };
  functionCall?: { name?: string; args?: Record<string, unknown> };
  functionResponse?: { name?: string; response?: Record<string, unknown> };
}

interface GeminiContentLike {
  role?: string;
  parts?: GeminiPartLike[];
}

interface GeminiToolGroupLike {
  functionDeclarations?: Array<{
    name?: string;
    description?: string;
    parameters?: Record<string, unknown>;
  }>;
}

@Injectable()
export class OllamaProviderService {
  private readonly logger = new Logger(OllamaProviderService.name);
  private readonly cfg: AiModuleConfig;

  constructor(
    private readonly configService: ConfigService,
    private readonly promptGuard: AiPromptGuardService,
  ) {
    const loaded = this.configService.get<AiModuleConfig>('ai');
    if (!loaded) {
      throw new Error('AI config missing');
    }
    this.cfg = loaded;

    if (this.cfg.provider === 'ollama' && this.cfg.ollama.enabled) {
      this.logger.log(
        `OllamaProviderService active (model=${this.cfg.ollama.model}, baseUrl=${this.cfg.ollama.baseUrl}, num_ctx=${this.cfg.ollama.contextWindow})`,
      );
    }
  }

  isConfigured(): boolean {
    return Boolean(this.cfg.enabled && this.cfg.ollama.enabled);
  }

  async generateContent(
    req: AiGenerateTextRequest,
  ): Promise<AiGenerateTextResponse> {
    if (!this.cfg.enabled) {
      throw new ServiceUnavailableException('AI features are currently disabled');
    }
    if (!this.cfg.ollama.enabled) {
      throw new ServiceUnavailableException(
        'Ollama provider is disabled (OLLAMA_ENABLED=false)',
      );
    }

    const messages = this.buildMessages(req.systemInstruction, req.contents);
    const tools = this.buildTools(req.tools);

    const payload: Record<string, unknown> = {
      model: this.cfg.ollama.model,
      messages,
      stream: false,
      think: false,
      keep_alive: this.cfg.ollama.keepAlive,
      options: {
        num_ctx: this.cfg.ollama.contextWindow,
        temperature: req.temperature ?? this.cfg.ollama.temperature,
        num_predict: req.maxOutputTokens ?? this.cfg.maxOutputTokens,
      },
    };

    if (tools.length > 0) {
      payload.tools = tools;
    }

    if (req.responseJsonSchema) {
      payload.format = req.responseJsonSchema;
    } else if (req.responseMimeType === 'application/json') {
      payload.format = 'json';
    }

    const timeoutController = new AbortController();
    const timeoutHandle = setTimeout(
      () => timeoutController.abort(),
      this.cfg.ollama.timeoutMs,
    );

    const onExternalAbort = () => timeoutController.abort();
    if (req.signal) {
      req.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const endpoint = `${this.cfg.ollama.baseUrl}/api/chat`;
    const startedAt = Date.now();

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: timeoutController.signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        this.logger.warn(
          `Ollama HTTP ${response.status} after ${Date.now() - startedAt}ms: ${this.promptGuard.redactForLogs(errBody.slice(0, 200))}`,
        );
        throw new ServiceUnavailableException(
          'Local AI provider returned an error',
        );
      }

      let data: OllamaChatResponse;
      try {
        data = (await response.json()) as OllamaChatResponse;
      } catch {
        this.logger.warn('Ollama returned invalid JSON response');
        throw new ServiceUnavailableException(
          'Local AI provider returned an invalid response',
        );
      }

      if (!data || typeof data !== 'object' || !data.message) {
        this.logger.warn('Ollama response missing message object');
        throw new ServiceUnavailableException(
          'Local AI provider returned an invalid response',
        );
      }

      if (data.error) {
        this.logger.warn(
          `Ollama error field: ${this.promptGuard.redactForLogs(data.error)}`,
        );
        throw new ServiceUnavailableException(
          'Local AI provider returned an error',
        );
      }

      const rawContent =
        typeof data.message.content === 'string' ? data.message.content : '';
      const cleanText = this.stripThinkingTags(rawContent).trim();
      const functionCalls = this.extractToolCalls(data.message.tool_calls);

      const promptTokenCount = data.prompt_eval_count ?? 0;
      const candidatesTokenCount = data.eval_count ?? 0;
      const usage: AiUsageMetadata = {
        promptTokenCount,
        candidatesTokenCount,
        totalTokenCount: promptTokenCount + candidatesTokenCount,
        estimatedCostUsd: 0,
      };

      this.logger.debug(
        `Ollama /api/chat completed model=${data.model ?? this.cfg.ollama.model} durationMs=${Date.now() - startedAt} tokens=${usage.totalTokenCount} toolCalls=${functionCalls.length}`,
      );

      return {
        text: cleanText,
        model: data.model ?? this.cfg.ollama.model,
        usage,
        functionCalls,
        finishReason: data.done_reason ?? (data.done ? 'STOP' : undefined),
      };
    } catch (err) {
      if (err instanceof ServiceUnavailableException) {
        throw err;
      }

      const isAbort =
        err instanceof Error &&
        (err.name === 'AbortError' ||
          err.message.toLowerCase().includes('abort'));

      if (isAbort) {
        this.logger.warn(
          `Ollama request timed out after ${this.cfg.ollama.timeoutMs}ms`,
        );
        throw new ServiceUnavailableException(
          'Local AI provider request timed out',
        );
      }

      this.logger.warn(
        `Ollama connection failure: ${this.promptGuard.redactForLogs(err instanceof Error ? err.message : String(err))}`,
      );
      throw new ServiceUnavailableException(
        'Local AI provider is unavailable',
      );
    } finally {
      clearTimeout(timeoutHandle);
      if (req.signal) {
        req.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  private buildMessages(
    systemInstruction: string | undefined,
    contents: unknown,
  ): OllamaMessage[] {
    const messages: OllamaMessage[] = [];

    if (systemInstruction && systemInstruction.trim()) {
      messages.push({
        role: 'system',
        content: systemInstruction.trim(),
      });
    }

    if (typeof contents === 'string') {
      messages.push({ role: 'user', content: contents });
      return messages;
    }

    if (Array.isArray(contents)) {
      for (const item of contents) {
        if (typeof item === 'string') {
          messages.push({ role: 'user', content: item });
          continue;
        }
        if (item && typeof item === 'object' && 'parts' in item) {
          const entry = item as GeminiContentLike;
          const parts = Array.isArray(entry.parts) ? entry.parts : [];
          const role = entry.role === 'model' ? 'assistant' : 'user';

          const textParts: string[] = [];
          const toolCalls: OllamaToolCall[] = [];
          const toolResponses: OllamaMessage[] = [];

          for (const part of parts) {
            if (typeof part.text === 'string' && part.text.trim()) {
              textParts.push(part.text);
            } else if (part.functionCall?.name) {
              toolCalls.push({
                function: {
                  name: part.functionCall.name,
                  arguments: part.functionCall.args ?? {},
                },
              });
            } else if (part.functionResponse?.name) {
              toolResponses.push({
                role: 'tool',
                content: JSON.stringify(part.functionResponse.response ?? {}),
              });
            } else if (part.inlineData) {
              textParts.push(
                `[Attached binary media (${part.inlineData.mimeType ?? 'application/octet-stream'})]`,
              );
            }
          }

          if (toolResponses.length > 0) {
            messages.push(...toolResponses);
          } else if (textParts.length > 0 || toolCalls.length > 0) {
            const msg: OllamaMessage = {
              role,
              content: textParts.join('\n'),
            };
            if (toolCalls.length > 0) {
              msg.tool_calls = toolCalls;
            }
            messages.push(msg);
          }
          continue;
        }
        if (item && typeof item === 'object' && 'text' in item) {
          const t = (item as { text?: unknown }).text;
          if (typeof t === 'string') {
            messages.push({ role: 'user', content: t });
          }
        }
      }
      return messages;
    }

    if (contents !== undefined && contents !== null) {
      messages.push({ role: 'user', content: JSON.stringify(contents) });
    }

    return messages;
  }

  private buildTools(tools: unknown[] | undefined): Array<Record<string, unknown>> {
    if (!Array.isArray(tools) || tools.length === 0) {
      return [];
    }

    const result: Array<Record<string, unknown>> = [];
    for (const group of tools) {
      const decls = (group as GeminiToolGroupLike)?.functionDeclarations;
      if (!Array.isArray(decls)) continue;
      for (const decl of decls) {
        if (!decl?.name) continue;
        result.push({
          type: 'function',
          function: {
            name: decl.name,
            description: decl.description ?? '',
            parameters: decl.parameters
              ? this.normalizeSchemaTypes(decl.parameters)
              : { type: 'object', properties: {} },
          },
        });
      }
    }
    return result;
  }

  private normalizeSchemaTypes(node: unknown): unknown {
    if (Array.isArray(node)) {
      return node.map((item) => this.normalizeSchemaTypes(item));
    }
    if (!node || typeof node !== 'object') {
      return node;
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === 'type' && typeof v === 'string') {
        out[k] = v.toLowerCase();
      } else {
        out[k] = this.normalizeSchemaTypes(v);
      }
    }
    return out;
  }

  private extractToolCalls(
    rawCalls: OllamaToolCall[] | undefined,
  ): Array<{ name: string; args: Record<string, unknown> }> {
    if (!Array.isArray(rawCalls)) return [];
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];

    for (const tc of rawCalls) {
      const name = tc?.function?.name;
      if (!name) continue;

      let args: Record<string, unknown> = {};
      const rawArgs = tc.function?.arguments;
      if (typeof rawArgs === 'string') {
        try {
          const parsed = JSON.parse(rawArgs) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            args = parsed as Record<string, unknown>;
          }
        } catch {
          args = {};
        }
      } else if (
        rawArgs &&
        typeof rawArgs === 'object' &&
        !Array.isArray(rawArgs)
      ) {
        args = rawArgs;
      }

      calls.push({ name, args });
    }

    return calls;
  }

  private stripThinkingTags(text: string): string {
    return text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  }
}
