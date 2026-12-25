export interface AppConfig {
  nodeEnv: string;
  port: number;
  mongodbUri: string;
  jwt: {
    accessSecret: string;
    refreshSecret: string;
    accessExpiresIn: string;
    refreshExpiresIn: string;
  };
  frontendUrl: string;
  corsOrigins: string[];
  storage: {
    provider: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
  };
  payment: {
    provider: string;
    secretKey: string;
    webhookSecret: string;
  };
  email: {
    provider: string;
    apiKey: string;
  };
  sms: {
    provider: string;
    apiKey: string;
  };
  redisUrl: string;
  notifications: {
    outboxMode: 'legacy' | 'strict_transactional';
    outboxPollIntervalMs: number;
    outboxBatchSize: number;
    outboxLeaseDurationMs: number;
    outboxHeartbeatIntervalMs: number;
    outboxMaxPublishAttempts: number;
    outboxMaxClaimCount: number;
  };
}

function parseOutboxMode(raw: string | undefined): 'legacy' | 'strict_transactional' {
  if (!raw || raw.trim() === '') return 'legacy';
  const normalized = raw.trim();
  if (normalized === 'legacy' || normalized === 'strict_transactional') {
    return normalized;
  }
  throw new Error(
    `Invalid NOTIFICATIONS_OUTBOX_MODE="${normalized}". Allowed values: legacy, strict_transactional.`,
  );
}

function parseBoundedPositiveInt(
  name: string,
  raw: string | undefined,
  defaultValue: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > max) {
    throw new Error(
      `Invalid ${name}="${raw}". Must be an integer between 1 and ${max}.`,
    );
  }
  return parsed;
}

export const configuration = (): AppConfig => {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const accessSecret = process.env.JWT_ACCESS_SECRET || '';
  const refreshSecret = process.env.JWT_REFRESH_SECRET || '';

  if (nodeEnv === 'production' && (!accessSecret || !refreshSecret)) {
    throw new Error(
      'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET are required in production',
    );
  }

  const corsRaw =
    process.env.CORS_ORIGINS ||
    process.env.FRONTEND_URL ||
    'http://localhost:3000';

  return {
    nodeEnv,
    port: Number(process.env.PORT) || 4000,
    mongodbUri:
      process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/pharmez_dev',
    jwt: {
      accessSecret:
        accessSecret || 'dev-only-insecure-access-secret-min-32-characters',
      refreshSecret:
        refreshSecret || 'dev-only-insecure-refresh-secret-min-32-characters',
      accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
      refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    },
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
    corsOrigins: corsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    storage: {
      provider: process.env.STORAGE_PROVIDER || 'local',
      bucket: process.env.STORAGE_BUCKET || 'pharmez-uploads',
      accessKey: process.env.STORAGE_ACCESS_KEY || '',
      secretKey:
        process.env.STORAGE_SECRET_KEY || 'dev-local-signed-url-secret-key',
    },
    payment: {
      provider: process.env.PAYMENT_PROVIDER || 'mock_hmac',
      secretKey: process.env.PAYMENT_SECRET_KEY || '',
      webhookSecret:
        process.env.PAYMENT_WEBHOOK_SECRET || 'dev-webhook-hmac-secret',
    },
    email: {
      provider: process.env.EMAIL_PROVIDER || 'console',
      apiKey: process.env.EMAIL_API_KEY || '',
    },
    sms: {
      provider: process.env.SMS_PROVIDER || 'console',
      apiKey: process.env.SMS_API_KEY || '',
    },
    redisUrl: process.env.REDIS_URL || '',
    notifications: (() => {
      const outboxMode = parseOutboxMode(
        process.env.NOTIFICATIONS_OUTBOX_MODE,
      );
      const outboxPollIntervalMs = parseBoundedPositiveInt(
        'OUTBOX_POLL_INTERVAL_MS',
        process.env.OUTBOX_POLL_INTERVAL_MS,
        2000,
        3_600_000,
      );
      const outboxBatchSize = parseBoundedPositiveInt(
        'OUTBOX_BATCH_SIZE',
        process.env.OUTBOX_BATCH_SIZE,
        25,
        500,
      );
      const outboxLeaseDurationMs = parseBoundedPositiveInt(
        'OUTBOX_LEASE_DURATION_MS',
        process.env.OUTBOX_LEASE_DURATION_MS,
        30_000,
        3_600_000,
      );
      const outboxHeartbeatIntervalMs = parseBoundedPositiveInt(
        'OUTBOX_HEARTBEAT_INTERVAL_MS',
        process.env.OUTBOX_HEARTBEAT_INTERVAL_MS,
        10_000,
        3_600_000,
      );
      if (outboxHeartbeatIntervalMs >= outboxLeaseDurationMs) {
        throw new Error(
          `Invalid OUTBOX_HEARTBEAT_INTERVAL_MS (${outboxHeartbeatIntervalMs}): must be strictly less than OUTBOX_LEASE_DURATION_MS (${outboxLeaseDurationMs}).`,
        );
      }
      const outboxMaxPublishAttempts = parseBoundedPositiveInt(
        'OUTBOX_MAX_PUBLISH_ATTEMPTS',
        process.env.OUTBOX_MAX_PUBLISH_ATTEMPTS,
        8,
        100,
      );
      const outboxMaxClaimCount = parseBoundedPositiveInt(
        'OUTBOX_MAX_CLAIM_COUNT',
        process.env.OUTBOX_MAX_CLAIM_COUNT,
        24,
        500,
      );
      return {
        outboxMode,
        outboxPollIntervalMs,
        outboxBatchSize,
        outboxLeaseDurationMs,
        outboxHeartbeatIntervalMs,
        outboxMaxPublishAttempts,
        outboxMaxClaimCount,
      };
    })(),
  };
};
