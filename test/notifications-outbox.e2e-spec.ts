import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule, getConnectionToken } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { configuration } from '../src/config/configuration';
import { CommonModule } from '../src/common/common.module';
import { DatabaseModule } from '../src/DB/database.module';
import { TransactionService } from '../src/DB/transaction.service';
import { NotificationRepositoryService } from '../src/DB/repository/Notification.repository.service';
import { NotificationOutboxRepositoryService } from '../src/DB/repository/NotificationOutbox.repository.service';
import {
  OutboxEventType,
  OutboxStatus,
} from '../src/DB/model/NotificationOutbox.model';
import { NotificationType } from '../src/DB/model/Notification.model';
import { NotificationsModule } from '../src/modules/notifications/notifications.module';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { NotificationsGateway } from '../src/modules/notifications/notifications.gateway';
import { NotificationOutboxWorker } from '../src/modules/notifications/notification-outbox.worker';

/**
 * Replica-set & startup-mode integration tests for Phase 3 Transactional Outbox.
 *
 * Requires `MONGODB_TEST_RS_URI` pointing to a transaction-capable MongoDB Replica Set
 * and `MONGODB_TEST_STANDALONE_URI` pointing to a standalone MongoDB instance.
 */
describe('Notifications Transactional Outbox (Replica Set Integration)', () => {
  const rsUri = process.env.MONGODB_TEST_RS_URI;
  const standaloneUri =
    process.env.MONGODB_TEST_STANDALONE_URI ||
    'mongodb://127.0.0.1:27017/pharmez_outbox_standalone_test';

  if (!rsUri) {
    it('fails explicitly if MONGODB_TEST_RS_URI is not provided for RS integration run', () => {
      throw new Error(
        'MONGODB_TEST_RS_URI must be set to run Replica Set integration tests',
      );
    });
    return;
  }

  let moduleRef: TestingModule | undefined;
  let connection: Connection;
  let txService: TransactionService;
  let notificationsService: NotificationsService;
  let notificationRepo: NotificationRepositoryService;
  let outboxRepo: NotificationOutboxRepositoryService;
  let worker: NotificationOutboxWorker;
  let gateway: NotificationsGateway;
  let configService: ConfigService;

  beforeAll(async () => {
    process.env.NOTIFICATIONS_OUTBOX_MODE = 'strict_transactional';
    // Use long poll interval in tests so background timer does not race manual processBatch() calls
    process.env.OUTBOX_POLL_INTERVAL_MS = '60000';

    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
        MongooseModule.forRoot(rsUri),
        CommonModule,
        DatabaseModule,
        NotificationsModule,
      ],
    }).compile();

    await moduleRef.init();

    connection = moduleRef.get<Connection>(getConnectionToken());
    txService = moduleRef.get(TransactionService);
    notificationsService = moduleRef.get(NotificationsService);
    notificationRepo = moduleRef.get(NotificationRepositoryService);
    outboxRepo = moduleRef.get(NotificationOutboxRepositoryService);
    worker = moduleRef.get(NotificationOutboxWorker);
    gateway = moduleRef.get(NotificationsGateway);
    configService = moduleRef.get(ConfigService);

    expect(txService.supportsTransactions()).toBe(true);

    // Ensure indexes are synced on the fresh RS database
    await connection.collection('notifications').drop().catch(() => undefined);
    await connection.collection('notification_outbox').drop().catch(() => undefined);
    await connection.model('Notification').syncIndexes();
    await connection.model('NotificationOutbox').syncIndexes();
  }, 30_000);

  afterAll(async () => {
    if (moduleRef) {
      await moduleRef.close();
    }
  }, 15_000);

  beforeEach(async () => {
    jest.restoreAllMocks();
    await connection.collection('notifications').deleteMany({});
    await connection.collection('notification_outbox').deleteMany({});
  });

  it('1. commits Notification + Outbox atomically in same transaction', async () => {
    const emitSpy = jest
      .spyOn(gateway, 'emitNotification')
      .mockImplementation(() => undefined);
    jest.spyOn(gateway, 'isReady').mockReturnValue(true);

    const recipientId = new Types.ObjectId();
    const created = await notificationsService.createAndEmit({
      recipientId,
      type: NotificationType.ORDER,
      title: 'RS Atomic Order',
      body: 'Committed together',
    });

    expect(created).toBeTruthy();
    expect(emitSpy).not.toHaveBeenCalled();

    const outboxDoc = await outboxRepo.findOne({
      filter: { notificationId: created!._id },
    });
    expect(outboxDoc).toBeTruthy();
    expect(outboxDoc!.status).toBe(OutboxStatus.PENDING);

    await worker.processBatch();

    expect(emitSpy).toHaveBeenCalledTimes(1);
    const published = await outboxRepo.findById({
      id: outboxDoc!._id.toString(),
    });
    expect(published?.status).toBe(OutboxStatus.PUBLISHED);
    expect(published?.publishAttempts).toBe(1);
    expect(published?.claimCount).toBe(1);
  });

  it('2. rolls back Outbox when Notification insertion fails', async () => {
    const recipientId = new Types.ObjectId();
    const createSpy = jest
      .spyOn(notificationRepo, 'create')
      .mockRejectedValueOnce(new Error('Simulated notification write failure'));

    await expect(
      notificationsService.createAndEmit({
        recipientId,
        type: NotificationType.SYSTEM,
        title: 'Notif Fail Test',
        body: 'Should roll back',
      }),
    ).rejects.toThrow('Simulated notification write failure');

    createSpy.mockRestore();

    expect(await notificationRepo.countDocuments({ recipientId })).toBe(0);
    expect(await outboxRepo.countDocuments({ recipientId })).toBe(0);
  });

  it('3. rolls back Notification when Outbox insertion fails in same transaction', async () => {
    const recipientId = new Types.ObjectId();
    const createSpy = jest
      .spyOn(outboxRepo, 'create')
      .mockRejectedValueOnce(new Error('Simulated outbox write failure'));

    await expect(
      notificationsService.createAndEmit({
        recipientId,
        type: NotificationType.SYSTEM,
        title: 'Rollback Test',
        body: 'Should roll back',
      }),
    ).rejects.toThrow('Simulated outbox write failure');

    createSpy.mockRestore();

    const persisted = await notificationRepo.findOne({
      filter: { recipientId, title: 'Rollback Test' },
    });
    expect(persisted).toBeNull();
  });

  it('4. handles duplicate dedupeKey E11000 by aborting transaction and returning null', async () => {
    const recipientId = new Types.ObjectId();
    const dedupeKey = `rs-dedupe-${Date.now()}`;

    const first = await notificationsService.createAndEmit({
      recipientId,
      type: NotificationType.INVENTORY,
      title: 'Dedupe Test',
      body: 'First',
      dedupeKey,
    });
    expect(first).toBeTruthy();

    const second = await notificationsService.createAndEmit({
      recipientId,
      type: NotificationType.INVENTORY,
      title: 'Dedupe Test',
      body: 'Duplicate',
      dedupeKey,
    });
    expect(second).toBeNull();

    expect(
      await notificationRepo.countDocuments({ recipientId }),
    ).toBe(1);
    expect(
      await outboxRepo.countDocuments({ notificationId: first!._id }),
    ).toBe(1);
  });

  it('5. recovers and publishes expired processing leases', async () => {
    const emitSpy = jest
      .spyOn(gateway, 'emitNotification')
      .mockImplementation(() => undefined);
    jest.spyOn(gateway, 'isReady').mockReturnValue(true);

    const notifId = new Types.ObjectId();
    const outbox = await outboxRepo.create({
      eventId: `evt-expired-${Date.now()}`,
      notificationId: notifId,
      eventType: OutboxEventType.NOTIFICATION_CREATED,
      payload: { _id: notifId.toString(), title: 'Expired Lease' },
      status: OutboxStatus.PROCESSING,
      claimCount: 1,
      publishAttempts: 0,
      lockedBy: 'crashed-worker',
      leaseToken: 'dead-token',
      lockedAt: new Date(Date.now() - 60_000),
      leaseExpiresAt: new Date(Date.now() - 10_000),
      nextAttemptAt: new Date(Date.now() - 60_000),
    });

    await worker.processBatch();

    expect(emitSpy).toHaveBeenCalledTimes(1);
    const updated = await outboxRepo.findById({ id: outbox._id.toString() });
    expect(updated?.status).toBe(OutboxStatus.PUBLISHED);
    expect(updated?.claimCount).toBe(2);
    expect(updated?.publishAttempts).toBe(1);
  });

  it('6. recovers pending events after worker restart', async () => {
    const emitSpy = jest
      .spyOn(gateway, 'emitNotification')
      .mockImplementation(() => undefined);
    jest.spyOn(gateway, 'isReady').mockReturnValue(true);

    // Simulate event persisted while worker is stopped
    await worker.onModuleDestroy();

    const created = await notificationsService.createAndEmit({
      recipientId: new Types.ObjectId(),
      type: NotificationType.ORDER,
      title: 'Restart Recovery',
      body: 'Queued while worker stopped',
    });
    expect(created).toBeTruthy();
    expect(emitSpy).not.toHaveBeenCalled();

    // Start a fresh worker instance
    const restartedWorker = new NotificationOutboxWorker(
      outboxRepo,
      gateway,
      txService,
      configService,
    );
    await restartedWorker.onModuleInit();
    await restartedWorker.processBatch();
    await restartedWorker.onModuleDestroy();

    expect(emitSpy).toHaveBeenCalledTimes(1);
    const outbox = await outboxRepo.findOne({
      filter: { notificationId: created!._id },
    });
    expect(outbox?.status).toBe(OutboxStatus.PUBLISHED);
  });

  it('7. strict_transactional mode disables legacy direct Socket.IO emission (emitPersisted)', async () => {
    const emitSpy = jest
      .spyOn(gateway, 'emitNotification')
      .mockImplementation(() => undefined);

    const created = await notificationsService.createAndEmit({
      recipientId: new Types.ObjectId(),
      type: NotificationType.SYSTEM,
      title: 'No Direct Emit',
      body: 'Strict mode',
    });
    expect(created).toBeTruthy();

    notificationsService.emitPersisted(created!);
    expect(emitSpy).not.toHaveBeenCalled();
  });

  it('8. two concurrent workers cannot both claim the same unexpired event', async () => {
    const emitSpy = jest
      .spyOn(gateway, 'emitNotification')
      .mockImplementation(() => undefined);
    jest.spyOn(gateway, 'isReady').mockReturnValue(true);

    const created = await notificationsService.createAndEmit({
      recipientId: new Types.ObjectId(),
      type: NotificationType.ORDER,
      title: 'Concurrent Claim',
      body: 'Only one worker must claim',
    });

    const workerA = new NotificationOutboxWorker(
      outboxRepo,
      gateway,
      txService,
      configService,
    );
    const workerB = new NotificationOutboxWorker(
      outboxRepo,
      gateway,
      txService,
      configService,
    );

    const [countA, countB] = await Promise.all([
      workerA.processBatch(),
      workerB.processBatch(),
    ]);

    expect(countA + countB).toBe(1);
    expect(emitSpy).toHaveBeenCalledTimes(1);

    const outbox = await outboxRepo.findOne({
      filter: { notificationId: created!._id },
    });
    expect(outbox?.status).toBe(OutboxStatus.PUBLISHED);
    expect(outbox?.claimCount).toBe(1);
    expect(outbox?.publishAttempts).toBe(1);
  });

  it('9. stale leaseToken cannot modify a newer claim in MongoDB', async () => {
    const notifId = new Types.ObjectId();
    const doc = await outboxRepo.create({
      eventId: `evt-stale-${Date.now()}`,
      notificationId: notifId,
      eventType: OutboxEventType.NOTIFICATION_CREATED,
      payload: { _id: notifId.toString(), title: 'Lease Fencing' },
      status: OutboxStatus.PROCESSING,
      claimCount: 2,
      publishAttempts: 0,
      lockedBy: 'newer-worker',
      leaseToken: 'newer-lease-token',
      lockedAt: new Date(),
      leaseExpiresAt: new Date(Date.now() + 30_000),
    });

    // Stale worker attempts ownership-guarded transition with old leaseToken
    const staleAttempt = await outboxRepo.findOneAndUpdate({
      filter: {
        _id: doc._id,
        status: OutboxStatus.PROCESSING,
        lockedBy: 'older-worker',
        leaseToken: 'stale-lease-token',
        leaseExpiresAt: { $gt: new Date() },
      },
      update: {
        $set: { status: OutboxStatus.PUBLISHED, publishedAt: new Date() },
      },
    });

    expect(staleAttempt).toBeNull();
    const current = await outboxRepo.findById({ id: doc._id.toString() });
    expect(current?.status).toBe(OutboxStatus.PROCESSING);
    expect(current?.lockedBy).toBe('newer-worker');
    expect(current?.leaseToken).toBe('newer-lease-token');
  });

  it('10. atomically dead-letters events exceeding maxClaimCount under concurrent workers', async () => {
    const emitSpy = jest
      .spyOn(gateway, 'emitNotification')
      .mockImplementation(() => undefined);
    jest.spyOn(gateway, 'isReady').mockReturnValue(true);

    const notifId = new Types.ObjectId();
    const poisoned = await outboxRepo.create({
      eventId: `evt-poison-${Date.now()}`,
      notificationId: notifId,
      eventType: OutboxEventType.NOTIFICATION_CREATED,
      payload: { _id: notifId.toString(), title: 'Poison Event' },
      status: OutboxStatus.PENDING,
      claimCount: 24, // equals default OUTBOX_MAX_CLAIM_COUNT
      publishAttempts: 0,
      nextAttemptAt: new Date(Date.now() - 1000),
    });

    const workerA = new NotificationOutboxWorker(
      outboxRepo,
      gateway,
      txService,
      configService,
    );
    const workerB = new NotificationOutboxWorker(
      outboxRepo,
      gateway,
      txService,
      configService,
    );

    const [a, b] = await Promise.all([
      workerA.processBatch(),
      workerB.processBatch(),
    ]);

    expect(a + b).toBe(0);
    expect(emitSpy).not.toHaveBeenCalled();

    const finalDoc = await outboxRepo.findById({ id: poisoned._id.toString() });
    expect(finalDoc?.status).toBe(OutboxStatus.FAILED);
    expect(finalDoc?.lastError).toMatch(/maxClaimCount/i);
  });

  it('11. verifies actual notification_outbox indexes in MongoDB', async () => {
    const indexes = await connection
      .collection('notification_outbox')
      .indexes();

    console.log('VERIFIED_OUTBOX_INDEXES=' + JSON.stringify(indexes));

    const eventIdIdx = indexes.find((i) => i.key?.eventId === 1);
    expect(eventIdIdx?.unique).toBe(true);

    const notifEventIdx = indexes.find(
      (i) => i.key?.notificationId === 1 && i.key?.eventType === 1,
    );
    expect(notifEventIdx?.unique).toBe(true);

    const pendingIdx = indexes.find(
      (i) =>
        i.key?.status === 1 &&
        i.key?.nextAttemptAt === 1 &&
        i.key?.createdAt === 1,
    );
    expect(pendingIdx).toBeDefined();

    const leaseIdx = indexes.find(
      (i) => i.key?.status === 1 && i.key?.leaseExpiresAt === 1,
    );
    expect(leaseIdx).toBeDefined();

    const ttlIdx = indexes.find((i) => i.key?.publishedAt === 1);
    expect(ttlIdx?.expireAfterSeconds).toBe(604800);
    expect(ttlIdx?.partialFilterExpression).toEqual({
      status: OutboxStatus.PUBLISHED,
    });
  });

  it('12. fails startup immediately in strict_transactional mode on standalone MongoDB', async () => {
    process.env.NOTIFICATIONS_OUTBOX_MODE = 'strict_transactional';
    let standaloneStrictMod: TestingModule | undefined;

    try {
      standaloneStrictMod = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
          MongooseModule.forRoot(standaloneUri, {
            serverSelectionTimeoutMS: 3000,
          }),
          CommonModule,
          DatabaseModule,
          NotificationsModule,
        ],
      }).compile();

      await expect(standaloneStrictMod.init()).rejects.toThrow(
        /requires a MongoDB Replica Set/i,
      );
    } finally {
      if (standaloneStrictMod) {
        await standaloneStrictMod.close();
      }
      process.env.NOTIFICATIONS_OUTBOX_MODE = 'strict_transactional';
    }
  }, 15_000);

  it('13. starts cleanly and preserves Phase 2 behavior in legacy mode on standalone MongoDB', async () => {
    process.env.NOTIFICATIONS_OUTBOX_MODE = 'legacy';
    let standaloneLegacyMod: TestingModule | undefined;

    try {
      standaloneLegacyMod = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
          MongooseModule.forRoot(standaloneUri, {
            serverSelectionTimeoutMS: 3000,
          }),
          CommonModule,
          DatabaseModule,
          NotificationsModule,
        ],
      }).compile();

      await standaloneLegacyMod.init();

      const legacyNotifService = standaloneLegacyMod.get(NotificationsService);
      const legacyGateway = standaloneLegacyMod.get(NotificationsGateway);
      const legacyOutboxRepo = standaloneLegacyMod.get(
        NotificationOutboxRepositoryService,
      );
      const legacyNotifRepo = standaloneLegacyMod.get(
        NotificationRepositoryService,
      );

      const emitSpy = jest
        .spyOn(legacyGateway, 'emitNotification')
        .mockImplementation(() => undefined);

      const recipientId = new Types.ObjectId();
      const created = await legacyNotifService.createAndEmit({
        recipientId,
        type: NotificationType.SYSTEM,
        title: 'Legacy Standalone Test',
        body: 'Direct emit, no outbox',
      });

      expect(created).toBeTruthy();
      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(
        await legacyOutboxRepo.countDocuments({ notificationId: created!._id }),
      ).toBe(0);

      // Cleanup test document from standalone DB
      await legacyNotifRepo.deleteOne({ _id: created!._id });
    } finally {
      if (standaloneLegacyMod) {
        await standaloneLegacyMod.close();
      }
      process.env.NOTIFICATIONS_OUTBOX_MODE = 'strict_transactional';
    }
  }, 15_000);
});
