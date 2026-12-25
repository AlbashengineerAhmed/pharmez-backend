import { Types } from 'mongoose';
import { NotificationsService } from './notifications.service';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RoleSlug } from '../../common/types';

/**
 * Tests for the read-status mutation methods:
 *   - markAsRead   (single notification, with ownership check)
 *   - markAllAsRead (atomic per-ID claim loop, concurrency-safe)
 *
 * Repository methods mocked:
 *   - findById         → used by markAsRead to load & ownership-check the notification
 *   - findOneAndUpdate → used by markAsRead (write) and markAllAsRead (atomic claim)
 *   - find             → used by markAllAsRead to list unread candidate IDs
 *
 * The gateway is mocked to capture emitted events without real sockets.
 */
describe('NotificationsService – read mutations security & events', () => {
  let service: NotificationsService;
  let repo: jest.Mocked<any>;
  let gateway: jest.Mocked<any>;

  const mockUserId = new Types.ObjectId().toHexString();
  const mockUser = {
    _id: mockUserId,
    role: RoleSlug.CUSTOMER as any,
    pharmacyId: undefined,
  } as any;

  beforeEach(() => {
    repo = {
      findById: jest.fn(),
      find: jest.fn(),
      findOneAndUpdate: jest.fn(),
      updateOne: jest.fn(),
    } as any;
    gateway = {
      emitNotificationRead: jest.fn(),
      emitNotificationReadAll: jest.fn(),
    } as any;
    service = new NotificationsService(repo as never, {} as any, gateway as never);
  });

  // ─── markAsRead ────────────────────────────────────────────────────────────

  it('markAsRead: emits notification_read for the notification owner', async () => {
    const notif = {
      _id: new Types.ObjectId(),
      recipientId: new Types.ObjectId(mockUser._id),
    } as any;
    repo.findById.mockResolvedValue(notif);
    const updated = { ...notif, isRead: true, readAt: new Date() };
    repo.findOneAndUpdate.mockResolvedValue(updated);

    const result = await service.markAsRead(mockUser, 'any-id');

    expect(result).toBe(updated);
    expect(gateway.emitNotificationRead).toHaveBeenCalledWith(mockUser._id, {
      notificationId: updated._id.toString(),
      isRead: true,
      readAt: updated.readAt,
    });
    // userId from authenticated actor, never from request body
    expect(gateway.emitNotificationRead.mock.calls[0][0]).toBe(mockUser._id);
  });

  it('markAsRead: throws ForbiddenException when actor does not own the notification', async () => {
    const notif = {
      _id: new Types.ObjectId(),
      recipientId: new Types.ObjectId('64b0c3f1a1234567890abcff'), // different user
    } as any;
    repo.findById.mockResolvedValue(notif);

    await expect(service.markAsRead(mockUser, 'id')).rejects.toThrow(ForbiddenException);
    expect(gateway.emitNotificationRead).not.toHaveBeenCalled();
  });

  it('markAsRead: throws NotFoundException when notification does not exist', async () => {
    repo.findById.mockResolvedValue(null);

    await expect(service.markAsRead(mockUser, 'missing')).rejects.toThrow(NotFoundException);
    expect(gateway.emitNotificationRead).not.toHaveBeenCalled();
  });

  it('markAsRead: role-targeted notification is accessible by any user with that role', async () => {
    const notif = {
      _id: new Types.ObjectId(),
      recipientId: undefined,
      targetRole: RoleSlug.CUSTOMER,
    } as any;
    repo.findById.mockResolvedValue(notif);
    const updated = { ...notif, isRead: true, readAt: new Date() };
    repo.findOneAndUpdate.mockResolvedValue(updated);

    const result = await service.markAsRead(mockUser, 'id');
    expect(result).toBe(updated);
    expect(gateway.emitNotificationRead).toHaveBeenCalledTimes(1);
  });

  it('markAsRead: pharmacy-targeted notification is accessible by an actor with matching pharmacyId', async () => {
    const pharmacyId = new Types.ObjectId().toHexString();
    const actor = { _id: mockUserId, role: RoleSlug.PHARMACY_OWNER, pharmacyId } as any;
    const notif = {
      _id: new Types.ObjectId(),
      recipientId: undefined,
      pharmacyId: new Types.ObjectId(pharmacyId),
    } as any;
    repo.findById.mockResolvedValue(notif);
    const updated = { ...notif, isRead: true, readAt: new Date() };
    repo.findOneAndUpdate.mockResolvedValue(updated);

    const result = await service.markAsRead(actor, 'id');
    expect(result).toBe(updated);
  });

  it('markAsRead: calling twice emits twice (idempotent at event level)', async () => {
    const notif = { _id: new Types.ObjectId(), recipientId: new Types.ObjectId(mockUser._id) } as any;
    repo.findById.mockResolvedValue(notif);
    const updated = { ...notif, isRead: true, readAt: new Date() };
    repo.findOneAndUpdate.mockResolvedValue(updated);

    await service.markAsRead(mockUser, 'id');
    await service.markAsRead(mockUser, 'id');

    expect(gateway.emitNotificationRead).toHaveBeenCalledTimes(2);
  });

  // ─── markAllAsRead ────────────────────────────────────────────────────────

  it('markAllAsRead: atomically claims each unread notification and emits with correct ids', async () => {
    const id1 = new Types.ObjectId();
    const id2 = new Types.ObjectId();
    const id3 = new Types.ObjectId();

    // find() returns candidate documents
    repo.find.mockResolvedValue([{ _id: id1 }, { _id: id2 }, { _id: id3 }]);

    // findOneAndUpdate returns the updated doc for each candidate (all unread, all claimed)
    repo.findOneAndUpdate
      .mockResolvedValueOnce({ _id: id1 })
      .mockResolvedValueOnce({ _id: id2 })
      .mockResolvedValueOnce({ _id: id3 });

    const result = await service.markAllAsRead(mockUser);

    expect(result.updatedCount).toBe(3);
    expect(result.ids).toHaveLength(3);
    expect(result.ids).toContain(id1.toString());
    expect(result.ids).toContain(id2.toString());
    expect(result.ids).toContain(id3.toString());

    expect(gateway.emitNotificationReadAll).toHaveBeenCalledWith(
      mockUser._id,
      expect.objectContaining({
        updatedCount: 3,
        ids: expect.arrayContaining([id1.toString(), id2.toString(), id3.toString()]),
        isRead: true,
      }),
    );
  });

  it('markAllAsRead: already-read notifications (raced away) are excluded from result', async () => {
    const id1 = new Types.ObjectId();
    const id2 = new Types.ObjectId();

    repo.find.mockResolvedValue([{ _id: id1 }, { _id: id2 }]);

    // id1 claimed successfully; id2 returns null (already read by another concurrent call)
    repo.findOneAndUpdate
      .mockResolvedValueOnce({ _id: id1 })
      .mockResolvedValueOnce(null); // raced — another caller already marked it read

    const result = await service.markAllAsRead(mockUser);

    expect(result.updatedCount).toBe(1);
    expect(result.ids).toEqual([id1.toString()]);
    expect(gateway.emitNotificationReadAll).toHaveBeenCalledWith(
      mockUser._id,
      expect.objectContaining({ updatedCount: 1, ids: [id1.toString()] }),
    );
  });

  it('markAllAsRead: when two concurrent calls run, each notification is claimed exactly once', async () => {
    const id1 = new Types.ObjectId();
    const id2 = new Types.ObjectId();
    const id3 = new Types.ObjectId();

    // Both calls see the same candidate list
    repo.find.mockResolvedValue([{ _id: id1 }, { _id: id2 }, { _id: id3 }]);

    // Simulate concurrent ownership: call A claims id1 & id3; call B claims id2 only
    // findOneAndUpdate is called 6 times total (3 per call)
    repo.findOneAndUpdate
      // Call A
      .mockResolvedValueOnce({ _id: id1 })   // A gets id1
      .mockResolvedValueOnce(null)            // A loses id2 (B got it first)
      .mockResolvedValueOnce({ _id: id3 })   // A gets id3
      // Call B
      .mockResolvedValueOnce(null)            // B loses id1 (A got it first)
      .mockResolvedValueOnce({ _id: id2 })   // B gets id2
      .mockResolvedValueOnce(null);           // B loses id3 (A got it first)

    const [resultA, resultB] = await Promise.all([
      service.markAllAsRead(mockUser),
      service.markAllAsRead(mockUser),
    ]);

    // Combined ids must cover all 3 unique notifications, no duplicates
    const allIds = [...resultA.ids, ...resultB.ids];
    const uniqueIds = new Set(allIds);
    expect(uniqueIds.size).toBe(3);
    expect(uniqueIds.has(id1.toString())).toBe(true);
    expect(uniqueIds.has(id2.toString())).toBe(true);
    expect(uniqueIds.has(id3.toString())).toBe(true);

    // Counts must sum to 3 (each notification claimed exactly once)
    expect(resultA.updatedCount + resultB.updatedCount).toBe(3);
  });

  it('markAllAsRead: concurrent markAsRead and markAllAsRead do not double-count a notification', async () => {
    const id1 = new Types.ObjectId();

    // Single candidate
    repo.find.mockResolvedValue([{ _id: id1 }]);

    // markAsRead uses findById + findOneAndUpdate
    const notif = { _id: id1, recipientId: new Types.ObjectId(mockUser._id) } as any;
    const updatedNotif = { ...notif, isRead: true, readAt: new Date() };

    // markAllAsRead's findOneAndUpdate returns null (single markAsRead won the race)
    repo.findById.mockResolvedValue(notif);
    repo.findOneAndUpdate
      .mockResolvedValueOnce(updatedNotif)   // markAsRead wins
      .mockResolvedValueOnce(null);           // markAllAsRead loses the atomic claim

    const [singleResult, allResult] = await Promise.all([
      service.markAsRead(mockUser, id1.toHexString()),
      service.markAllAsRead(mockUser),
    ]);

    expect(singleResult).toBe(updatedNotif);
    expect(allResult.updatedCount).toBe(0);
    expect(allResult.ids).toHaveLength(0);

    // Single markAsRead emits notification_read
    expect(gateway.emitNotificationRead).toHaveBeenCalledTimes(1);
    // markAllAsRead still emits (with 0 count), so callers know the operation completed
    expect(gateway.emitNotificationReadAll).toHaveBeenCalledWith(
      mockUser._id,
      expect.objectContaining({ updatedCount: 0, ids: [] }),
    );
  });

  it('markAllAsRead: returns zero count and empty ids when user has no unread notifications', async () => {
    repo.find.mockResolvedValue([]);

    const result = await service.markAllAsRead(mockUser);

    expect(result.updatedCount).toBe(0);
    expect(result.ids).toHaveLength(0);
    expect(result.markedAllRead).toBe(true);
    expect(gateway.emitNotificationReadAll).toHaveBeenCalledWith(
      mockUser._id,
      expect.objectContaining({ updatedCount: 0, ids: [] }),
    );
    // findOneAndUpdate must not be called when there are no candidates
    expect(repo.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('markAllAsRead: propagates DB error without emitting', async () => {
    repo.find.mockRejectedValue(new Error('db connection lost'));

    await expect(service.markAllAsRead(mockUser)).rejects.toThrow('db connection lost');
    expect(gateway.emitNotificationReadAll).not.toHaveBeenCalled();
  });

  it('markAllAsRead: propagates findOneAndUpdate failure mid-loop, emits for already-succeeded IDs, then rethrows', async () => {
    const id1 = new Types.ObjectId();
    const id2 = new Types.ObjectId();
    const id3 = new Types.ObjectId();

    repo.find.mockResolvedValue([{ _id: id1 }, { _id: id2 }, { _id: id3 }]);
    repo.findOneAndUpdate
      .mockResolvedValueOnce({ _id: id1 })          // id1 succeeds
      .mockResolvedValueOnce({ _id: id2 })          // id2 succeeds
      .mockRejectedValueOnce(new Error('timeout')); // id3 throws

    // Should rethrow after emitting
    await expect(service.markAllAsRead(mockUser)).rejects.toThrow('timeout');

    // Despite the error, the successfully-claimed IDs MUST be emitted
    // so the frontend reflects the actual DB state.
    expect(gateway.emitNotificationReadAll).toHaveBeenCalledTimes(1);
    const emittedPayload = gateway.emitNotificationReadAll.mock.calls[0][1];
    expect(emittedPayload.updatedCount).toBe(2);
    expect(emittedPayload.ids).toEqual([id1.toString(), id2.toString()]);
    expect(emittedPayload.isRead).toBe(true);
  });

  it('markAllAsRead: consistent readAt timestamp across all updated documents and emitted payload', async () => {
    const id1 = new Types.ObjectId();
    const id2 = new Types.ObjectId();

    const updatedDoc1 = { _id: id1, isRead: true, readAt: new Date() };
    const updatedDoc2 = { _id: id2, isRead: true, readAt: new Date() };

    repo.find.mockResolvedValue([{ _id: id1 }, { _id: id2 }]);
    repo.findOneAndUpdate
      .mockResolvedValueOnce(updatedDoc1)
      .mockResolvedValueOnce(updatedDoc2);

    const beforeCall = new Date();
    await service.markAllAsRead(mockUser);
    const afterCall = new Date();

    // Inspect the update argument passed to findOneAndUpdate for each call
    const calls = repo.findOneAndUpdate.mock.calls;
    const readAt1: Date = calls[0][0].update.readAt;
    const readAt2: Date = calls[1][0].update.readAt;

    // Both calls must use the same timestamp object (same reference in this service implementation)
    expect(readAt1).toBe(readAt2);

    // The emitted payload readAt must be that same timestamp
    const emittedReadAt: Date = gateway.emitNotificationReadAll.mock.calls[0][1].readAt;
    expect(emittedReadAt).toBe(readAt1);

    // The timestamp must fall within the duration of the method call
    expect(readAt1.getTime()).toBeGreaterThanOrEqual(beforeCall.getTime());
    expect(readAt1.getTime()).toBeLessThanOrEqual(afterCall.getTime());
  });

  it('markAllAsRead: only marks notifications with recipientId === actor._id (not role/pharmacy ones)', async () => {
    // The service filter is { recipientId: actor._id, isRead: false }.
    // Role-/pharmacy-targeted notifications are excluded from the find() candidate query.
    // We verify the find() was called with recipientId === actor._id.
    repo.find.mockResolvedValue([]);

    await service.markAllAsRead(mockUser);

    const findCall = repo.find.mock.calls[0][0];
    expect(findCall.filter).toMatchObject({
      recipientId: expect.objectContaining({ _bsontype: 'ObjectId' }),
      isRead: false,
    });
    // The recipientId in the filter must match the actor
    expect(findCall.filter.recipientId.toString()).toBe(mockUser._id);
  });

  it('markAllAsRead: emits only to the authenticated actor\'s private room (userId from actor)', async () => {
    repo.find.mockResolvedValue([]);
    repo.findOneAndUpdate.mockResolvedValue(null);

    await service.markAllAsRead(mockUser);

    // First argument to emitNotificationReadAll must be the actor's userId, not anything from request
    const emittedUserId = gateway.emitNotificationReadAll.mock.calls[0][0];
    expect(emittedUserId).toBe(mockUser._id);
  });
});
