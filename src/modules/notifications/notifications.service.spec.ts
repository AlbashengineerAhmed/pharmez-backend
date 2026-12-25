import { Types } from 'mongoose';
import { NotificationsService } from './notifications.service';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationType } from '../../DB/model/Notification.model';
import { AccountStatus, RoleSlug } from '../../common/types';

describe('NotificationsService & NotificationsGateway', () => {
  it('persists notification before emitting and skips emit when deferEmit=true', async () => {
    const callOrder: string[] = [];
    const createdDoc = {
      _id: new Types.ObjectId(),
      recipientId: new Types.ObjectId(),
      type: NotificationType.ORDER,
      title: 'Order Update',
      titleAr: '',
      body: 'Delivered',
      bodyAr: '',
      isRead: false,
      toObject() {
        return this;
      },
    };

    const notificationRepo = {
      create: jest.fn(async () => {
        callOrder.push('db.create');
        return createdDoc;
      }),
    };
    const pushProvider = { sendPush: jest.fn() };
    const gateway = {
      emitNotification: jest.fn(() => {
        callOrder.push('ws.emit');
      }),
    };

    const service = new NotificationsService(
      notificationRepo as never,
      pushProvider as never,
      gateway as never,
    );

    const res = await service.createAndEmit({
      recipientId: createdDoc.recipientId,
      type: NotificationType.ORDER,
      title: 'Order Update',
      body: 'Delivered',
    });

    expect(res).toBe(createdDoc);
    expect(callOrder).toEqual(['db.create', 'ws.emit']);

    callOrder.length = 0;
    const deferred = await service.createAndEmit(
      {
        recipientId: createdDoc.recipientId,
        type: NotificationType.ORDER,
        title: 'Order Update',
        body: 'Delivered',
      },
      { deferEmit: true },
    );
    expect(callOrder).toEqual(['db.create']);
    expect(deferred).toBe(createdDoc);

    service.emitPersisted(deferred!);
    expect(callOrder).toEqual(['db.create', 'ws.emit']);
  });

  it('suppresses duplicate dedupeKey errors without emitting', async () => {
    const notificationRepo = {
      create: jest.fn(async () => {
        const err = new Error('E11000 duplicate key') as Error & {
          code?: number;
        };
        err.code = 11000;
        throw err;
      }),
    };
    const gateway = { emitNotification: jest.fn() };
    const service = new NotificationsService(
      notificationRepo as never,
      { sendPush: jest.fn() } as never,
      gateway as never,
    );

    const res = await service.createAndEmit({
      pharmacyId: new Types.ObjectId(),
      targetRole: RoleSlug.PHARMACIST,
      type: NotificationType.INVENTORY,
      title: 'Low Stock Alert',
      body: 'Low stock',
      dedupeKey: 'low_stock:123:2026-11-28',
    });

    expect(res).toBeNull();
    expect(gateway.emitNotification).not.toHaveBeenCalled();
  });

  it('NotificationsGateway authenticates server-side rooms and emits to user, role, and pharmacy rooms', async () => {
    const userId = new Types.ObjectId();
    const pharmacyId = new Types.ObjectId();

    const tokenService = {
      verifyAccessToken: jest.fn(() => ({ sub: userId.toString() })),
    };
    const connection = {
      collection: jest.fn(() => ({
        findOne: jest.fn(async () => ({
          _id: userId,
          email: 'owner@pharmez.eg',
          name: 'Owner',
          role: RoleSlug.PHARMACY_OWNER,
          pharmacyId,
          status: AccountStatus.ACTIVE,
        })),
      })),
    };

    const gateway = new NotificationsGateway(
      tokenService as never,
      connection as never,
    );

    const emitMock = jest.fn();
    const toMock = jest.fn(() => ({ emit: emitMock }));
    gateway.server = { to: toMock } as never;

    const validClient = {
      id: 'sock-1',
      handshake: { auth: { token: 'jwt-token' }, headers: {} },
      data: {},
      join: jest.fn(async () => undefined),
      disconnect: jest.fn(),
    };
    await gateway.handleConnection(validClient as never);

    expect(validClient.disconnect).not.toHaveBeenCalled();
    expect(validClient.join).toHaveBeenCalledWith([
      `user:${userId.toString()}`,
      `role:${RoleSlug.PHARMACY_OWNER}`,
      `pharmacy:${pharmacyId.toString()}`,
    ]);

    const invalidClient = {
      id: 'sock-2',
      handshake: { auth: {}, headers: {} },
      data: {},
      join: jest.fn(),
      disconnect: jest.fn(),
    };
    await gateway.handleConnection(invalidClient as never);
    expect(invalidClient.disconnect).toHaveBeenCalled();

    gateway.emitNotification({
      _id: new Types.ObjectId(),
      recipientId: userId,
      targetRole: RoleSlug.PHARMACIST,
      pharmacyId,
      title: 'Rx Uploaded',
      body: 'Review needed',
      isRead: false,
    });

    expect(toMock).toHaveBeenCalledWith([
      `user:${userId.toString()}`,
      `role:${RoleSlug.PHARMACIST}`,
      `pharmacy:${pharmacyId.toString()}`,
    ]);
    expect(emitMock).toHaveBeenCalledWith(
      'notification_created',
      expect.objectContaining({ title: 'Rx Uploaded' }),
    );
  });

  it('strict_transactional: persists Notification and Outbox in same transaction and disables emitPersisted', async () => {
    const mockSession = { inTransaction: () => true };
    const createdDoc = {
      _id: new Types.ObjectId(),
      recipientId: new Types.ObjectId(),
      type: NotificationType.ORDER,
      title: 'Order Placed',
      body: 'Details',
      toObject() {
        return this;
      },
    };
    const notificationRepo = {
      create: jest.fn(async () => createdDoc),
    };
    const outboxRepo = {
      create: jest.fn(async () => ({ _id: new Types.ObjectId() })),
    };
    const gateway = { emitNotification: jest.fn() };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
      runInTransaction: jest.fn(async (work: any) => work(mockSession)),
    };
    const config = {
      get: jest.fn(() => 'strict_transactional'),
    };

    const service = new NotificationsService(
      notificationRepo as never,
      { sendPush: jest.fn() } as never,
      gateway as never,
      outboxRepo as never,
      txService as never,
      config as never,
    );

    await service.onModuleInit();
    const res = await service.createAndEmit({
      recipientId: createdDoc.recipientId,
      type: NotificationType.ORDER,
      title: 'Order Placed',
      body: 'Details',
    });

    expect(res).toBe(createdDoc);
    expect(txService.runInTransaction).toHaveBeenCalledWith(
      expect.any(Function),
      { requireTransaction: true },
    );
    expect(notificationRepo.create).toHaveBeenCalledWith(
      expect.any(Object),
      mockSession,
    );
    expect(outboxRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationId: createdDoc._id,
        eventType: 'notification_created',
        status: 'pending',
      }),
      mockSession,
    );
    expect(gateway.emitNotification).not.toHaveBeenCalled();

    // Calling emitPersisted directly must be a no-op in strict_transactional mode
    service.emitPersisted(createdDoc as never);
    expect(gateway.emitNotification).not.toHaveBeenCalled();
  });

  it('strict_transactional: rejects external ClientSession not inside an active transaction', async () => {
    const inactiveSession = { inTransaction: () => false };
    const notificationRepo = { create: jest.fn() };
    const outboxRepo = { create: jest.fn() };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
    };
    const config = { get: jest.fn(() => 'strict_transactional') };

    const service = new NotificationsService(
      notificationRepo as never,
      { sendPush: jest.fn() } as never,
      { emitNotification: jest.fn() } as never,
      outboxRepo as never,
      txService as never,
      config as never,
    );

    await expect(
      service.createAndEmit(
        { title: 'Test', body: 'Body' },
        { session: inactiveSession as never },
      ),
    ).rejects.toThrow(/active MongoDB transaction/i);

    expect(notificationRepo.create).not.toHaveBeenCalled();
    expect(outboxRepo.create).not.toHaveBeenCalled();
  });

  it('strict_transactional: handles E11000 outside runInTransaction after abort and returns null', async () => {
    const mockSession = { inTransaction: () => true };
    const notificationRepo = {
      create: jest.fn(async () => {
        const err = new Error('E11000') as Error & { code?: number };
        err.code = 11000;
        throw err;
      }),
    };
    const outboxRepo = { create: jest.fn() };
    const txService = {
      ensureReady: jest.fn(async () => undefined),
      supportsTransactions: jest.fn(() => true),
      runInTransaction: jest.fn(async (work: any) => work(mockSession)),
    };
    const config = { get: jest.fn(() => 'strict_transactional') };

    const service = new NotificationsService(
      notificationRepo as never,
      { sendPush: jest.fn() } as never,
      { emitNotification: jest.fn() } as never,
      outboxRepo as never,
      txService as never,
      config as never,
    );

    const res = await service.createAndEmit({
      title: 'Low Stock',
      body: 'Low',
      dedupeKey: 'low_stock:1:2026-11-29',
    });

    expect(res).toBeNull();
    expect(outboxRepo.create).not.toHaveBeenCalled();
  });
});
