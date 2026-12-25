import { registerAs } from '@nestjs/config';

export type AiProviderType = 'gemini' | 'ollama';

export interface OllamaProviderConfig {
  enabled: boolean;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  keepAlive: string;
  contextWindow: number;
  temperature: number;
}

export interface AiModuleConfig {
  enabled: boolean;
  provider: AiProviderType;
  apiKey: string;
  defaultLanguage: 'ar' | 'en' | 'ar-EG';
  maxOutputTokens: number;
  requestTimeoutMs: number;
  maxFileSizeMb: number;
  dailyLimits: {
    user: number;
    pharmacy: number;
    admin: number;
  };
  models: {
    chat: string;
    reasoning: string;
    multimodal: string;
    live: string;
    tts: string;
    embedding: string;
  };
  ollama: OllamaProviderConfig;
}

function parsePositiveInt(
  name: string,
  raw: string | undefined,
  fallback: number,
  max: number,
): number {
  if (!raw || raw.trim() === '') return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > max) {
    throw new Error(
      `Invalid ${name}="${raw}". Must be an integer between 1 and ${max}.`,
    );
  }
  return parsed;
}

function parseDefaultLanguage(raw: string | undefined): 'ar' | 'en' | 'ar-EG' {
  const val = (raw ?? 'ar').trim();
  if (val === 'ar' || val === 'en' || val === 'ar-EG') {
    return val;
  }
  throw new Error(
    `Invalid AI_DEFAULT_LANGUAGE="${val}". Allowed: ar, en, ar-EG.`,
  );
}

function parseProvider(raw: string | undefined): AiProviderType {
  const val = (raw ?? 'gemini').trim().toLowerCase();
  if (val === 'gemini' || val === 'ollama') {
    return val;
  }
  throw new Error(
    `Invalid AI_PROVIDER="${raw}". Allowed values: gemini, ollama.`,
  );
}

function parseOllamaBaseUrl(raw: string | undefined): string {
  const val = (raw ?? 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(val);
  } catch {
    throw new Error(`Invalid OLLAMA_BASE_URL="${raw}". Must be a valid HTTP(S) URL.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Invalid OLLAMA_BASE_URL="${raw}". Only http: and https: protocols are supported.`,
    );
  }
  return val;
}

export const aiConfig = registerAs('ai', (): AiModuleConfig => {
  const enabled = (process.env.AI_ENABLED ?? 'true').toLowerCase() !== 'false';
  const provider = parseProvider(process.env.AI_PROVIDER);
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  const ollamaEnabled =
    (process.env.OLLAMA_ENABLED ?? 'false').trim().toLowerCase() === 'true';

  if (provider === 'ollama' && !ollamaEnabled) {
    throw new Error(
      'Invalid AI configuration: AI_PROVIDER=ollama cannot be selected when OLLAMA_ENABLED=false.',
    );
  }

  return {
    enabled,
    provider,
    apiKey,
    defaultLanguage: parseDefaultLanguage(process.env.AI_DEFAULT_LANGUAGE),
    maxOutputTokens: parsePositiveInt(
      'AI_MAX_OUTPUT_TOKENS',
      process.env.AI_MAX_OUTPUT_TOKENS,
      2048,
      32768,
    ),
    requestTimeoutMs: parsePositiveInt(
      'AI_REQUEST_TIMEOUT_MS',
      process.env.AI_REQUEST_TIMEOUT_MS,
      30000,
      120000,
    ),
    maxFileSizeMb: parsePositiveInt(
      'AI_MAX_FILE_SIZE_MB',
      process.env.AI_MAX_FILE_SIZE_MB,
      10,
      50,
    ),
    dailyLimits: {
      user: parsePositiveInt(
        'AI_DAILY_USER_LIMIT',
        process.env.AI_DAILY_USER_LIMIT,
        100,
        100000,
      ),
      pharmacy: parsePositiveInt(
        'AI_DAILY_PHARMACY_LIMIT',
        process.env.AI_DAILY_PHARMACY_LIMIT,
        500,
        500000,
      ),
      admin: parsePositiveInt(
        'AI_DAILY_ADMIN_LIMIT',
        process.env.AI_DAILY_ADMIN_LIMIT,
        2000,
        1000000,
      ),
    },
    models: {
      chat: (process.env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash').trim(),
      reasoning: (
        process.env.GEMINI_REASONING_MODEL || 'gemini-2.5-pro'
      ).trim(),
      multimodal: (
        process.env.GEMINI_MULTIMODAL_MODEL || 'gemini-2.5-flash'
      ).trim(),
      live: (
        process.env.GEMINI_LIVE_MODEL ||
        'gemini-2.5-flash-native-audio-preview-12-2025'
      ).trim(),
      tts: (
        process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts'
      ).trim(),
      embedding: (
        process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004'
      ).trim(),
    },
    ollama: {
      enabled: ollamaEnabled,
      baseUrl: parseOllamaBaseUrl(process.env.OLLAMA_BASE_URL),
      model: (process.env.OLLAMA_MODEL || 'pharmez-ai').trim(),
      timeoutMs: parsePositiveInt(
        'OLLAMA_TIMEOUT_MS',
        process.env.OLLAMA_TIMEOUT_MS,
        60000,
        300000,
      ),
      keepAlive: (process.env.OLLAMA_KEEP_ALIVE || '5m').trim(),
      contextWindow: 2048,
      temperature: 0.3,
    },
  };
});
