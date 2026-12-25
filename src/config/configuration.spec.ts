import { configuration } from './configuration';

describe('configuration() Outbox validation', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.NOTIFICATIONS_OUTBOX_MODE;
    delete process.env.OUTBOX_POLL_INTERVAL_MS;
    delete process.env.OUTBOX_BATCH_SIZE;
    delete process.env.OUTBOX_LEASE_DURATION_MS;
    delete process.env.OUTBOX_HEARTBEAT_INTERVAL_MS;
    delete process.env.OUTBOX_MAX_PUBLISH_ATTEMPTS;
    delete process.env.OUTBOX_MAX_CLAIM_COUNT;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('uses safe legacy defaults when Outbox env vars are unset', () => {
    const cfg = configuration();
    expect(cfg.notifications).toEqual({
      outboxMode: 'legacy',
      outboxPollIntervalMs: 2000,
      outboxBatchSize: 25,
      outboxLeaseDurationMs: 30_000,
      outboxHeartbeatIntervalMs: 10_000,
      outboxMaxPublishAttempts: 8,
      outboxMaxClaimCount: 24,
    });
  });

  it('accepts valid custom Outbox configuration', () => {
    process.env.NOTIFICATIONS_OUTBOX_MODE = 'strict_transactional';
    process.env.OUTBOX_POLL_INTERVAL_MS = '1500';
    process.env.OUTBOX_BATCH_SIZE = '50';
    process.env.OUTBOX_LEASE_DURATION_MS = '20000';
    process.env.OUTBOX_HEARTBEAT_INTERVAL_MS = '5000';
    process.env.OUTBOX_MAX_PUBLISH_ATTEMPTS = '5';
    process.env.OUTBOX_MAX_CLAIM_COUNT = '15';

    const cfg = configuration();
    expect(cfg.notifications).toEqual({
      outboxMode: 'strict_transactional',
      outboxPollIntervalMs: 1500,
      outboxBatchSize: 50,
      outboxLeaseDurationMs: 20_000,
      outboxHeartbeatIntervalMs: 5000,
      outboxMaxPublishAttempts: 5,
      outboxMaxClaimCount: 15,
    });
  });

  it('rejects invalid NOTIFICATIONS_OUTBOX_MODE instead of falling back silently', () => {
    process.env.NOTIFICATIONS_OUTBOX_MODE = 'strict';
    expect(() => configuration()).toThrow(/NOTIFICATIONS_OUTBOX_MODE/i);
  });

  it('rejects zero, negative, or non-integer OUTBOX_* numeric settings', () => {
    process.env.OUTBOX_POLL_INTERVAL_MS = '0';
    expect(() => configuration()).toThrow(/OUTBOX_POLL_INTERVAL_MS/i);

    process.env.OUTBOX_POLL_INTERVAL_MS = '2000';
    process.env.OUTBOX_BATCH_SIZE = '-5';
    expect(() => configuration()).toThrow(/OUTBOX_BATCH_SIZE/i);

    process.env.OUTBOX_BATCH_SIZE = '25';
    process.env.OUTBOX_MAX_PUBLISH_ATTEMPTS = '1000';
    expect(() => configuration()).toThrow(/OUTBOX_MAX_PUBLISH_ATTEMPTS/i);
  });

  it('rejects OUTBOX_HEARTBEAT_INTERVAL_MS >= OUTBOX_LEASE_DURATION_MS', () => {
    process.env.OUTBOX_LEASE_DURATION_MS = '10000';
    process.env.OUTBOX_HEARTBEAT_INTERVAL_MS = '10000';
    expect(() => configuration()).toThrow(/OUTBOX_HEARTBEAT_INTERVAL_MS/i);

    process.env.OUTBOX_HEARTBEAT_INTERVAL_MS = '15000';
    expect(() => configuration()).toThrow(/OUTBOX_HEARTBEAT_INTERVAL_MS/i);
  });
});
