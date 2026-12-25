import { Types } from 'mongoose';
import { OutboxStatus } from '../../DB/model/NotificationOutbox.model';
import { NotificationOutboxWorker } from './notification-outbox.worker';

function makeConfig(overrides: Record<string, unknown> = {}) {
  const defaults: Record<string, unknown> = {
    'notifications.outboxMode': 'strict_transactional',
    'notifications.outboxPollIntervalMs': 5000,
    'notifications.outboxBatchSize': 10,
    'notifications.outboxLeaseDurationMs': 30_000,
    'notifications.outboxHeartbeatIntervalMs': 0,
    'notifications.outboxMaxPublishAttempts': 3,
    'notifications.outboxMaxClaimCount': 24,
  };
  const merged = { ...defaults, ...overrides };
  return {
    get: jest.fn((key: string) => merged[key]),
  };
}

describe('NotificationOutboxWorker', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not start polling or require transactions in legacy mode', async () => {
    const outboxRepo = { updateMany: jest.fn(), findOneAndUpdate: jest.fn() };
    const gateway = { isReady: jest.fn(), emitNotification: jest.fn() };
    const txService = {
      ensureReady: jest.fn(),
      supportsTransactions: jest.fn(() => false),
    };
    const config = makeConfig({ 'notifications.outboxMode': 'legacy' });

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      config as never,
    );

    await worker.onModuleInit();
    expect(txService.ensureReady).not.toHaveBeenCalled();

    const count = await worker.processBatch();
    expect(count).toBe(0);
    await worker.onModuleDestroy();
  });

  it('fails fast during onModuleInit in strict_transactional mode on standalone MongoDB', async () => {
    const outboxRepo = { updateMany: jest.fn() };
    const gateway = { isReady: jest.fn() };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => false),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig() as never,
    );

    await expect(worker.onModuleInit()).rejects.toThrow(
      /requires a MongoDB Replica Set/i,
    );
    expect(txService.ensureReady).toHaveBeenCalledTimes(1);
    await worker.onModuleDestroy();
  });

  it('claims pending event atomically, verifies pre-emit ownership, emits, and marks published', async () => {
    const doc = {
      _id: new Types.ObjectId(),
      eventId: 'evt-1',
      payload: { _id: 'notif-1', title: 'Hello' },
      publishAttempts: 0,
      claimCount: 1,
    };

    const outboxRepo = {
      updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce(doc) // claimNext
        .mockResolvedValueOnce({ ...doc, status: OutboxStatus.PUBLISHED }) // mark published
        .mockResolvedValueOnce(null), // next claimNext -> stop
      findOne: jest.fn().mockResolvedValueOnce(doc), // pre-emit ownership check
    };
    const gateway = {
      isReady: jest.fn(() => true),
      emitNotification: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig() as never,
    );

    const processed = await worker.processBatch();
    expect(processed).toBe(1);
    expect(outboxRepo.updateMany).toHaveBeenCalledTimes(1); // deadLetterExceededClaims
    expect(outboxRepo.findOne).toHaveBeenCalledTimes(1); // pre-emit check
    expect(gateway.emitNotification).toHaveBeenCalledWith(doc.payload);

    // Verify published transition included leaseToken ownership check & publishAttempts increment
    const publishCall = outboxRepo.findOneAndUpdate.mock.calls[1][0];
    expect(publishCall.filter).toMatchObject({
      _id: doc._id,
      status: OutboxStatus.PROCESSING,
      leaseToken: expect.any(String),
    });
    expect(publishCall.update.$set.status).toBe(OutboxStatus.PUBLISHED);
    expect(publishCall.update.$inc).toEqual({ publishAttempts: 1 });
  });

  it('aborts without emitting or updating state when pre-emit ownership check fails', async () => {
    const doc = {
      _id: new Types.ObjectId(),
      eventId: 'evt-lost',
      payload: { _id: 'notif-lost' },
      publishAttempts: 0,
    };

    const outboxRepo = {
      updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce(doc) // claimNext
        .mockResolvedValueOnce(null), // next claimNext
      findOne: jest.fn().mockResolvedValueOnce(null), // pre-emit check failed!
    };
    const gateway = {
      isReady: jest.fn(() => true),
      emitNotification: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig() as never,
    );

    await worker.processBatch();

    expect(gateway.emitNotification).not.toHaveBeenCalled();
    // Only 2 findOneAndUpdate calls (claim + empty next claim), zero status transition updates
    expect(outboxRepo.findOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  it('retries with exponential backoff on transient emit failure and moves to FAILED at maxPublishAttempts', async () => {
    const docAttempt1 = {
      _id: new Types.ObjectId(),
      eventId: 'evt-retry',
      payload: { _id: 'notif-retry' },
      publishAttempts: 0,
    };

    const outboxRepo = {
      updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce(docAttempt1) // claimNext
        .mockResolvedValueOnce({ ...docAttempt1, status: OutboxStatus.PENDING }) // retry update
        .mockResolvedValueOnce(null), // next claimNext
      findOne: jest.fn().mockResolvedValueOnce(docAttempt1),
    };
    const gateway = {
      isReady: jest.fn(() => false), // gateway not ready -> transient error
      emitNotification: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig({ 'notifications.outboxMaxPublishAttempts': 3 }) as never,
    );

    await worker.processBatch();

    const retryCall = outboxRepo.findOneAndUpdate.mock.calls[1][0];
    expect(retryCall.update.$set.status).toBe(OutboxStatus.PENDING);
    expect(retryCall.update.$set.nextAttemptAt).toBeInstanceOf(Date);
    expect(retryCall.update.$set.lastError).toMatch(/not ready/i);
    expect(retryCall.update.$inc).toEqual({ publishAttempts: 1 });

    // Now simulate final attempt reaching maxPublishAttempts (publishAttempts: 2 -> 3)
    const docFinal = { ...docAttempt1, publishAttempts: 2 };
    outboxRepo.findOneAndUpdate
      .mockResolvedValueOnce(docFinal)
      .mockResolvedValueOnce({ ...docFinal, status: OutboxStatus.FAILED })
      .mockResolvedValueOnce(null);
    outboxRepo.findOne.mockResolvedValueOnce(docFinal);

    await worker.processBatch();
    const failCall = outboxRepo.findOneAndUpdate.mock.calls[4][0];
    expect(failCall.update.$set.status).toBe(OutboxStatus.FAILED);
    expect(failCall.update.$inc).toEqual({ publishAttempts: 1 });
  });

  it('aborts processing and makes no subsequent state transitions when heartbeat loses lease', async () => {
    jest.useFakeTimers();

    const doc = {
      _id: new Types.ObjectId(),
      eventId: 'evt-hb',
      payload: { _id: 'notif-hb' },
      publishAttempts: 0,
    };

    let resolvePreEmit!: (val: unknown) => void;
    const preEmitPromise = new Promise((r) => {
      resolvePreEmit = r;
    });

    const outboxRepo = {
      updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce(doc) // claimNext
        .mockResolvedValueOnce(null) // heartbeat returns null -> lease lost!
        .mockResolvedValueOnce(null), // next claimNext
      findOne: jest.fn(() => preEmitPromise),
    };
    const gateway = {
      isReady: jest.fn(() => true),
      emitNotification: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig({ 'notifications.outboxHeartbeatIntervalMs': 100 }) as never,
    );

    const batchPromise = worker.processBatch();

    // Let deadLetterExceededClaims + claimNext resolve so heartbeat timer is scheduled
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Advance timer so heartbeat fires and returns null (lease lost)
    await jest.advanceTimersByTimeAsync(150);

    // Now resolve preEmit check
    resolvePreEmit(doc);
    await batchPromise;

    expect(gateway.emitNotification).not.toHaveBeenCalled();
  });

  it('catches claimNext() errors in triggerTick(), resets isProcessing, and recovers on next tick', async () => {
    const doc = {
      _id: new Types.ObjectId(),
      eventId: 'evt-recover',
      payload: { _id: 'notif-recover', title: 'Recover' },
      publishAttempts: 0,
    };

    const outboxRepo = {
      updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
      findOneAndUpdate: jest
        .fn()
        .mockRejectedValueOnce(new Error('MongoNetworkError: connection closed')) // tick 1 claimNext fails
        .mockResolvedValueOnce(doc) // tick 2 claimNext succeeds
        .mockResolvedValueOnce({ ...doc, status: OutboxStatus.PUBLISHED }) // tick 2 mark published
        .mockResolvedValueOnce(null), // tick 2 end of batch
      findOne: jest.fn().mockResolvedValueOnce(doc),
    };
    const gateway = {
      isReady: jest.fn(() => true),
      emitNotification: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig() as never,
    );

    // Tick 1 fails in claimNext — triggerTick must resolve cleanly (no unhandled rejection)
    await expect(worker.triggerTick()).resolves.toBeUndefined();
    expect((worker as any).isProcessing).toBe(false);
    expect((worker as any).activeTickPromise).toBeNull();
    expect(gateway.emitNotification).not.toHaveBeenCalled();

    // Tick 2 recovers and publishes
    await expect(worker.triggerTick()).resolves.toBeUndefined();
    expect(gateway.emitNotification).toHaveBeenCalledWith(doc.payload);
    expect((worker as any).isProcessing).toBe(false);
  });

  it('catches deadLetterExceededClaims() errors in triggerTick() and resets state', async () => {
    const outboxRepo = {
      updateMany: jest.fn().mockRejectedValueOnce(new Error('Topology closed')),
      findOneAndUpdate: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      { isReady: jest.fn(), emitNotification: jest.fn() } as never,
      txService as never,
      makeConfig() as never,
    );

    await expect(worker.triggerTick()).resolves.toBeUndefined();
    expect(outboxRepo.findOneAndUpdate).not.toHaveBeenCalled();
    expect((worker as any).isProcessing).toBe(false);
    expect((worker as any).activeTickPromise).toBeNull();
  });

  it('waits for active tick during graceful shutdown even if the tick fails', async () => {
    let rejectDeadLetter!: (err: Error) => void;
    const deadLetterPromise = new Promise((_, reject) => {
      rejectDeadLetter = reject;
    });

    const outboxRepo = {
      updateMany: jest.fn(() => deadLetterPromise),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      { isReady: jest.fn(), emitNotification: jest.fn() } as never,
      txService as never,
      makeConfig() as never,
    );

    const tickPromise = worker.triggerTick();
    let shutdownCompleted = false;
    const shutdownPromise = worker.onModuleDestroy().then(() => {
      shutdownCompleted = true;
    });

    await Promise.resolve();
    expect(shutdownCompleted).toBe(false);

    // Simulate MongoDB disconnect while shutdown is waiting
    rejectDeadLetter(new Error('MongoServerSelectionError'));
    await Promise.all([tickPromise, shutdownPromise]);

    expect(shutdownCompleted).toBe(true);
    expect((worker as any).isProcessing).toBe(false);
  });

  it('catches transient refreshLease() MongoDB errors, logs warning, allows subsequent heartbeat recovery, and clears timer after completion', async () => {
    jest.useFakeTimers();

    const doc = {
      _id: new Types.ObjectId(),
      eventId: 'evt-hb-transient',
      payload: { _id: 'notif-hb-t', title: 'SecretTitle' },
      publishAttempts: 0,
    };

    let resolvePreEmit!: (val: unknown) => void;
    const preEmitPromise = new Promise((r) => {
      resolvePreEmit = r;
    });

    const outboxRepo = {
      updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce(doc) // 1. claimNext
        .mockRejectedValueOnce(new Error('MongoNetworkTimeoutError')) // 2. heartbeat #1 rejects
        .mockResolvedValueOnce(doc) // 3. heartbeat #2 succeeds
        .mockResolvedValueOnce({ ...doc, status: OutboxStatus.PUBLISHED }) // 4. mark published
        .mockResolvedValueOnce(null), // 5. next claimNext
      findOne: jest.fn(() => preEmitPromise),
    };
    const gateway = {
      isReady: jest.fn(() => true),
      emitNotification: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig({ 'notifications.outboxHeartbeatIntervalMs': 100 }) as never,
    );

    const warnSpy = jest.spyOn((worker as any).logger, 'warn');
    const batchPromise = worker.processBatch();

    // Flush deadLetterExceededClaims + claimNext so heartbeat interval starts
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Heartbeat #1 rejects — must NOT throw unhandled rejection or set leaseLost
    await jest.advanceTimersByTimeAsync(100);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Heartbeat renewal failed for outbox event evt-hb-transient'),
    );
    expect(warnSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('SecretTitle'),
    );

    // Heartbeat #2 succeeds — verifies leaseToken filter and subsequent recovery
    await jest.advanceTimersByTimeAsync(100);
    const hbCall = outboxRepo.findOneAndUpdate.mock.calls[2][0];
    expect(hbCall.filter).toMatchObject({
      _id: doc._id,
      status: OutboxStatus.PROCESSING,
      leaseToken: expect.any(String),
    });

    // Complete pre-emit & publish
    resolvePreEmit(doc);
    await batchPromise;

    expect(gateway.emitNotification).toHaveBeenCalledWith(doc.payload);

    // Advance timers well past heartbeat interval — no further heartbeat calls after completion
    const callsAfterDone = outboxRepo.findOneAndUpdate.mock.calls.length;
    await jest.advanceTimersByTimeAsync(500);
    expect(outboxRepo.findOneAndUpdate.mock.calls.length).toBe(callsAfterDone);
  });

  it('clears heartbeat timer when processing throws (pre-emit DB failure)', async () => {
    jest.useFakeTimers();

    const doc = {
      _id: new Types.ObjectId(),
      eventId: 'evt-hb-throw',
      payload: { _id: 'notif-hb-throw' },
      publishAttempts: 0,
    };

    const outboxRepo = {
      updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce(doc) // claimNext
        .mockResolvedValueOnce({ ...doc, status: OutboxStatus.PENDING }) // retry transition
        .mockResolvedValueOnce(null), // next claimNext
      findOne: jest.fn().mockRejectedValueOnce(new Error('DB read error')),
    };
    const gateway = {
      isReady: jest.fn(() => true),
      emitNotification: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig({ 'notifications.outboxHeartbeatIntervalMs': 100 }) as never,
    );

    await worker.processBatch();

    const callsAfterError = outboxRepo.findOneAndUpdate.mock.calls.length;
    await jest.advanceTimersByTimeAsync(500);
    expect(outboxRepo.findOneAndUpdate.mock.calls.length).toBe(callsAfterError);
  });

  it('waits for in-flight refreshLease() during cleanup/shutdown, prevents overlapping heartbeats, and ignores post-completion null', async () => {
    jest.useFakeTimers();

    const doc = {
      _id: new Types.ObjectId(),
      eventId: 'evt-hb-inflight',
      payload: { _id: 'notif-hb-inflight' },
      publishAttempts: 0,
    };

    let resolvePreEmit!: (val: unknown) => void;
    const preEmitPromise = new Promise((r) => {
      resolvePreEmit = r;
    });

    let resolveHeartbeat!: (val: unknown) => void;
    const heartbeatPromise = new Promise((r) => {
      resolveHeartbeat = r;
    });

    const outboxRepo = {
      updateMany: jest.fn(async () => ({ modifiedCount: 0 })),
      findOneAndUpdate: jest
        .fn()
        .mockResolvedValueOnce(doc) // 1. claimNext
        .mockImplementationOnce(() => heartbeatPromise) // 2. in-flight heartbeat
        .mockResolvedValueOnce({ ...doc, status: OutboxStatus.PUBLISHED }) // 3. mark published
        .mockResolvedValueOnce(null), // 4. next claimNext
      findOne: jest.fn(() => preEmitPromise),
    };
    const gateway = {
      isReady: jest.fn(() => true),
      emitNotification: jest.fn(),
    };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };

    const worker = new NotificationOutboxWorker(
      outboxRepo as never,
      gateway as never,
      txService as never,
      makeConfig({ 'notifications.outboxHeartbeatIntervalMs': 100 }) as never,
    );

    const warnSpy = jest.spyOn((worker as any).logger, 'warn');
    let tickFinished = false;
    const tickPromise = worker.triggerTick().then(() => {
      tickFinished = true;
    });

    // Flush deadLetterExceededClaims + claimNext so heartbeat timer is armed
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Advance 100ms -> starts heartbeat #1 (held unresolved)
    await jest.advanceTimersByTimeAsync(100);
    expect(outboxRepo.findOneAndUpdate).toHaveBeenCalledTimes(2);

    // Advance another 100ms while heartbeat #1 is still in flight -> must NOT overlap
    await jest.advanceTimersByTimeAsync(100);
    expect(outboxRepo.findOneAndUpdate).toHaveBeenCalledTimes(2);

    // Allow pre-emit + emitNotification + PUBLISHED transition to reach finally cleanup
    resolvePreEmit(doc);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Initiate shutdown while cleanup is waiting on the in-flight heartbeat
    let shutdownFinished = false;
    const shutdownPromise = worker.onModuleDestroy().then(() => {
      shutdownFinished = true;
    });

    await Promise.resolve();

    // Emitted and transitioned to PUBLISHED, but cleanup MUST still be waiting for in-flight heartbeat
    expect(gateway.emitNotification).toHaveBeenCalledTimes(1);
    expect(tickFinished).toBe(false);
    expect(shutdownFinished).toBe(false);

    // Resolve the in-flight heartbeat with null (since status is now PUBLISHED, not PROCESSING)
    resolveHeartbeat(null);
    await Promise.all([tickPromise, shutdownPromise]);

    expect(tickFinished).toBe(true);
    expect(shutdownFinished).toBe(true);
    // Must NOT log "Lost lease" after completion
    expect(warnSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('Lost lease during heartbeat'),
    );

    // Advance timers — no subsequent heartbeat callbacks
    const totalCalls = outboxRepo.findOneAndUpdate.mock.calls.length;
    await jest.advanceTimersByTimeAsync(500);
    expect(outboxRepo.findOneAndUpdate.mock.calls.length).toBe(totalCalls);
  });
});
