import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Type } from '@google/genai';
import { aiConfig, AiModuleConfig } from '../config/ai-config';
import { AiModelRegistry } from '../config/ai-model-registry';
import { AiPromptGuardService } from '../core/ai-prompt-guard.service';
import { GeminiProviderService } from '../core/gemini-provider.service';
import { OllamaProviderService } from '../core/ollama-provider.service';
import { AiToolsService } from '../tools/ai-tools.service';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';

function makeOllamaConfig(overrides: Partial<AiModuleConfig> = {}): AiModuleConfig {
  return {
    enabled: true,
    provider: 'ollama',
    apiKey: '',
    defaultLanguage: 'ar',
    maxOutputTokens: 2048,
    requestTimeoutMs: 30000,
    maxFileSizeMb: 10,
    dailyLimits: { user: 100, pharmacy: 500, admin: 2000 },
    models: {
      chat: 'gemini-2.5-flash',
      reasoning: 'gemini-2.5-pro',
      multimodal: 'gemini-2.5-flash',
      live: 'gemini-2.5-flash-native-audio-preview-12-2025',
      tts: 'gemini-2.5-flash-preview-tts',
      embedding: 'text-embedding-004',
    },
    ollama: {
      enabled: true,
      baseUrl: 'http://127.0.0.1:11434',
      model: 'pharmez-ai',
      timeoutMs: 60000,
      keepAlive: '5m',
      contextWindow: 2048,
      temperature: 0.3,
    },
    ...overrides,
  };
}

describe('OllamaProviderService & Provider Selection', () => {
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };
  const guard = new AiPromptGuardService();

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  function createOllamaProvider(cfg: AiModuleConfig) {
    const configService = {
      get: jest.fn().mockReturnValue(cfg),
    } as unknown as ConfigService;
    return new OllamaProviderService(configService, guard);
  }

  it('1. returns a successful Ollama response with configured options', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'pharmez-ai',
        message: { role: 'assistant', content: 'Response from pharmez-ai' },
        done: true,
        done_reason: 'stop',
        prompt_eval_count: 18,
        eval_count: 9,
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const provider = createOllamaProvider(makeOllamaConfig());
    const res = await provider.generateContent({
      capability: 'chat',
      systemInstruction: 'You are Pharmez AI.',
      contents: 'Hello',
    });

    expect(res.text).toBe('Response from pharmez-ai');
    expect(res.model).toBe('pharmez-ai');
    expect(res.usage.promptTokenCount).toBe(18);
    expect(res.usage.candidatesTokenCount).toBe(9);
    expect(res.usage.totalTokenCount).toBe(27);
    expect(res.usage.estimatedCostUsd).toBe(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(init.body as string);
    expect(body.stream).toBe(false);
    expect(body.model).toBe('pharmez-ai');
    expect(body.keep_alive).toBe('5m');
    expect(body.options.num_ctx).toBe(2048);
    expect(body.options.temperature).toBe(0.3);
  });

  it('2. handles Arabic responses cleanly', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'pharmez-ai',
        message: {
          role: 'assistant',
          content: 'مرحباً بك في فارميز! كيف يمكنني مساعدتك اليوم؟',
        },
        done: true,
      }),
    }) as unknown as typeof fetch;

    const provider = createOllamaProvider(makeOllamaConfig());
    const res = await provider.generateContent({
      capability: 'chat',
      contents: 'أهلاً',
    });

    expect(res.text).toBe('مرحباً بك في فارميز! كيف يمكنني مساعدتك اليوم؟');
  });

  it('3. handles English responses cleanly and strips <think> tags if present', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'pharmez-ai',
        message: {
          role: 'assistant',
          content: '<think>checking context</think>Your order is being prepared.',
        },
        done: true,
      }),
    }) as unknown as typeof fetch;

    const provider = createOllamaProvider(makeOllamaConfig());
    const res = await provider.generateContent({
      capability: 'chat',
      contents: 'Where is my order?',
    });

    expect(res.text).toBe('Your order is being prepared.');
  });

  it('4. preserves conversation history with system, user, and assistant roles', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'pharmez-ai',
        message: { role: 'assistant', content: 'Panadol Extra is 45 EGP.' },
        done: true,
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const provider = createOllamaProvider(makeOllamaConfig());
    await provider.generateContent({
      capability: 'chat',
      systemInstruction: 'Use verified catalog only.',
      contents: [
        { role: 'user', parts: [{ text: 'Do you have Panadol?' }] },
        { role: 'model', parts: [{ text: 'Yes, Panadol Extra 500mg is available.' }] },
        { role: 'user', parts: [{ text: 'What is the price?' }] },
      ],
    });

    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.messages).toEqual([
      { role: 'system', content: 'Use verified catalog only.' },
      { role: 'user', content: 'Do you have Panadol?' },
      { role: 'assistant', content: 'Yes, Panadol Extra 500mg is available.' },
      { role: 'user', content: 'What is the price?' },
    ]);
  });

  it('5. handles unavailable Ollama instance gracefully without leaking internals', async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:11434')) as unknown as typeof fetch;

    const provider = createOllamaProvider(makeOllamaConfig());
    await expect(
      provider.generateContent({ capability: 'chat', contents: 'Hello' }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('6. handles request timeout gracefully', async () => {
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    global.fetch = jest.fn().mockRejectedValue(abortErr) as unknown as typeof fetch;

    const provider = createOllamaProvider(makeOllamaConfig());
    await expect(
      provider.generateContent({ capability: 'chat', contents: 'Hello' }),
    ).rejects.toThrow('Local AI provider request timed out');
  });

  it('7. handles invalid Ollama JSON or missing message gracefully', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ unexpected: true }),
    }) as unknown as typeof fetch;

    const provider = createOllamaProvider(makeOllamaConfig());
    await expect(
      provider.generateContent({ capability: 'chat', contents: 'Hello' }),
    ).rejects.toThrow('Local AI provider returned an invalid response');
  });

  it('8. validates provider selection and prevents selecting Ollama when OLLAMA_ENABLED=false', () => {
    process.env.AI_PROVIDER = 'ollama';
    process.env.OLLAMA_ENABLED = 'false';

    expect(() => aiConfig()).toThrow(
      'AI_PROVIDER=ollama cannot be selected when OLLAMA_ENABLED=false',
    );

    process.env.OLLAMA_ENABLED = 'true';
    process.env.OLLAMA_MODEL = 'pharmez-ai';
    const loaded = aiConfig();
    expect(loaded.provider).toBe('ollama');
    expect(loaded.ollama.enabled).toBe(true);
    expect(loaded.ollama.model).toBe('pharmez-ai');
  });

  it('9. preserves Gemini as default provider and delegates to Ollama only when selected', async () => {
    delete process.env.AI_PROVIDER;
    delete process.env.OLLAMA_ENABLED;
    const defaultCfg = aiConfig();
    expect(defaultCfg.provider).toBe('gemini');
    expect(defaultCfg.ollama.enabled).toBe(false);

    // When AI_PROVIDER=ollama, GeminiProviderService delegates to OllamaProviderService without silent fallback
    const ollamaCfg = makeOllamaConfig();
    const configService = {
      get: jest.fn().mockReturnValue(ollamaCfg),
    } as unknown as ConfigService;
    const registry = new AiModelRegistry(configService);
    const ollamaProvider = new OllamaProviderService(configService, guard);
    const router = new GeminiProviderService(
      configService,
      registry,
      guard,
      ollamaProvider,
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'pharmez-ai',
        message: { role: 'assistant', content: 'Routed to Ollama' },
        done: true,
      }),
    }) as unknown as typeof fetch;

    expect(router.getActiveProvider()).toBe('ollama');
    expect(router.isLiveConfigured()).toBe(true);
    const res = await router.generateContent({ capability: 'chat', contents: 'Hi' });
    expect(res.text).toBe('Routed to Ollama');
  });

  it('10. translates Gemini tool declarations and parses Ollama tool_calls', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'pharmez-ai',
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              function: {
                name: 'searchMedicines',
                arguments: { query: 'Panadol', maxPrice: 100 },
              },
            },
          ],
        },
        done: true,
        done_reason: 'tool_calls',
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const provider = createOllamaProvider(makeOllamaConfig());
    const res = await provider.generateContent({
      capability: 'chat',
      contents: [
        { role: 'user', parts: [{ text: 'Find Panadol under 100 EGP' }] },
      ],
      tools: [
        {
          functionDeclarations: [
            {
              name: 'searchMedicines',
              description: 'Search verified medicine catalog',
              parameters: {
                type: Type.OBJECT,
                properties: {
                  query: { type: Type.STRING },
                  maxPrice: { type: Type.NUMBER },
                },
                required: ['query'],
              },
            },
          ],
        },
      ],
    });

    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'searchMedicines',
          description: 'Search verified medicine catalog',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string' },
              maxPrice: { type: 'number' },
            },
            required: ['query'],
          },
        },
      },
    ]);
    expect(res.functionCalls).toEqual([
      { name: 'searchMedicines', args: { query: 'Panadol', maxPrice: 100 } },
    ]);
  });

  it('11. preserves RBAC authorization and tenant isolation in AiToolsService', async () => {
    const auditMock = { log: jest.fn().mockResolvedValue(undefined) };
    const toolsService = new AiToolsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      auditMock as never,
    );

    const customerActor = {
      _id: '507f1f77bcf86cd799439011',
      role: RoleSlug.CUSTOMER,
      permissions: [],
    } as unknown as IAuthenticatedUser;

    await expect(
      toolsService.executeTool(customerActor, 'getPlatformAnalytics', {}),
    ).rejects.toThrow(ForbiddenException);

    const pharmacistNoTenant = {
      _id: '507f1f77bcf86cd799439012',
      role: RoleSlug.PHARMACIST,
      pharmacyId: undefined,
      permissions: [],
    } as unknown as IAuthenticatedUser;

    await expect(
      toolsService.executeTool(pharmacistNoTenant, 'getLowStockMedicines', {}),
    ).rejects.toThrow(ForbiddenException);
  });
});
