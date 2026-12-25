// Updated NotificationsService with Phase 3 strict_transactional Outbox support
import { randomUUID } from 'crypto';
import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientSession, Types } from 'mongoose';
import { NotificationRepositoryService } from '../../DB/repository/Notification.repository.service';
import { NotificationOutboxRepositoryService } from '../../DB/repository/NotificationOutbox.repository.service';
import {
  NotificationDocument,
  NotificationType,
} from '../../DB/model/Notification.model';
import {
  OutboxEventType,
  OutboxStatus,
} from '../../DB/model/NotificationOutbox.model';
import { TransactionService } from '../../DB/transaction.service';
import { NotificationProviderService } from '../../common/service/notification-provider.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { BroadcastNotificationDto } from './dto/notification.dto';
import { NotificationsGateway } from './notifications.gateway';

export interface CreateNotificationInput {
  recipientId?: Types.ObjectId | string;
  targetRole?: RoleSlug;
  pharmacyId?: Types.ObjectId | string;
  type?: NotificationType;
  title: string;
  titleAr?: string;
  body: string;
  bodyAr?: string;
  href?: string;
  referenceId?: string;
  dedupeKey?: string;
}

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly outboxMode: 'legacy' | 'strict_transactional';

  constructor(
    private readonly notificationRepo: NotificationRepositoryService,
    private readonly pushProvider: NotificationProviderService,
    private readonly notificationsGateway: NotificationsGateway,
    @Optional() private readonly outboxRepo?: NotificationOutboxRepositoryService,
    @Optional() private readonly transactionService?: TransactionService,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.outboxMode =
      this.configService?.get<'legacy' | 'strict_transactional'>(
        'notifications.outboxMode',
      ) ?? 'legacy';
  }

  async onModuleInit(): Promise<void> {
    if (this.outboxMode === 'strict_transactional') {
      if (!this.transactionService || !this.outboxRepo) {
        throw new InternalServerErrorException(
          'strict_transactional mode requires TransactionService and NotificationOutboxRepositoryService',
        );
      }
      await this.transactionService.ensureReady();
      if (!this.transactionService.supportsTransactions()) {
        throw new Error(
          'Fatal: NOTIFICATIONS_OUTBOX_MODE=strict_transactional requires a MongoDB Replica Set or Sharded Cluster (standalone topology detected).',
        );
      }
    }
  }

  // ---------------------------------------------------------------------
  // Creation & emission
  // ---------------------------------------------------------------------
  async createAndEmit(
    input: CreateNotificationInput,
    options?: { session?: ClientSession; deferEmit?: boolean },
  ): Promise<NotificationDocument | null> {
    const payload: Record<string, unknown> = {
      type: input.type ?? NotificationType.SYSTEM,
      title: input.title,
      titleAr: input.titleAr ?? '',
      body: input.body,
      bodyAr: input.bodyAr ?? '',
    };
    if (input.recipientId) {
      payload.recipientId =
        typeof input.recipientId === 'string'
          ? new Types.ObjectId(input.recipientId)
          : input.recipientId;
    }
    if (input.targetRole) payload.targetRole = input.targetRole;
    if (input.pharmacyId) {
      payload.pharmacyId =
        typeof input.pharmacyId === 'string'
          ? new Types.ObjectId(input.pharmacyId)
          : input.pharmacyId;
    }
    if (input.href !== undefined) payload.href = input.href;
    if (input.referenceId !== undefined) payload.referenceId = input.referenceId;
    if (input.dedupeKey !== undefined) payload.dedupeKey = input.dedupeKey;

    if (this.outboxMode === 'strict_transactional') {
      return this.createWithOutboxStrict(payload, input.dedupeKey, options?.session);
    }

    // Legacy mode (Phase 2): Notification only, direct Socket.IO emit
    let created: NotificationDocument;
    try {
      created = await this.notificationRepo.create(
        payload as Partial<NotificationDocument>,
        options?.session,
      );
    } catch (err: unknown) {
      // Preserve dedupeKey idempotency: never emit on duplicate key rejection
      const code = (err as { code?: number })?.code;
      if (input.dedupeKey && code === 11000) {
        return null;
      }
      throw err;
    }

    if (!options?.deferEmit) {
      this.emitPersisted(created);
    }
    return created;
  }

  private async createWithOutboxStrict(
    payload: Record<string, unknown>,
    dedupeKey: string | undefined,
    externalSession?: ClientSession,
  ): Promise<NotificationDocument | null> {
    if (!this.outboxRepo || !this.transactionService) {
      throw new InternalServerErrorException(
        'strict_transactional mode requires NotificationOutboxRepositoryService and TransactionService',
      );
    }

    const persistPair = async (
      session: ClientSession,
    ): Promise<NotificationDocument> => {
      const created = await this.notificationRepo.create(
        payload as Partial<NotificationDocument>,
        session,
      );
      const serialized =
        typeof created.toObject === 'function'
          ? (created.toObject() as unknown as Record<string, unknown>)
          : (created as unknown as Record<string, unknown>);

      await this.outboxRepo!.create(
        {
          eventId: randomUUID(),
          notificationId: created._id,
          eventType: OutboxEventType.NOTIFICATION_CREATED,
          recipientId: created.recipientId,
          payload: serialized,
          status: OutboxStatus.PENDING,
          nextAttemptAt: new Date(),
        },
        session,
      );
      return created;
    };

    if (externalSession) {
      if (
        typeof externalSession.inTransaction !== 'function' ||
        !externalSession.inTransaction()
      ) {
        throw new InternalServerErrorException(
          'strict_transactional mode requires an active MongoDB transaction on the supplied ClientSession',
        );
      }
      return persistPair(externalSession);
    }

    try {
      return await this.transactionService.runInTransaction(
        async (session) => {
          if (!session || !session.inTransaction()) {
            throw new InternalServerErrorException(
              'strict_transactional mode requires an active MongoDB transaction',
            );
          }
          return persistPair(session);
        },
        { requireTransaction: true },
      );
    } catch (err: unknown) {
      // E11000 inside the transaction has already aborted it; classify outside and return null
      const code = (err as { code?: number })?.code;
      if (dedupeKey && code === 11000) {
        return null;
      }
      throw err;
    }
  }

  emitPersisted(notification: NotificationDocument): void {
    // Disabled in strict_transactional mode: NotificationOutboxWorker owns all emissions
    if (this.outboxMode === 'strict_transactional') return;
    this.notificationsGateway.emitNotification(notification);
  }

  async getOutboxStats() {
    if (!this.outboxRepo) {
      return {
        mode: this.outboxMode,
        pendingCount: 0,
        processingCount: 0,
        failedCount: 0,
        publishedCount: 0,
        oldestPendingAgeMs: 0,
        recentFailed: [],
      };
    }

    const [
      pendingCount,
      processingCount,
      failedCount,
      publishedCount,
      oldestPending,
      recentFailed,
    ] = await Promise.all([
      this.outboxRepo.countDocuments({ status: OutboxStatus.PENDING }),
      this.outboxRepo.countDocuments({ status: OutboxStatus.PROCESSING }),
      this.outboxRepo.countDocuments({ status: OutboxStatus.FAILED }),
      this.outboxRepo.countDocuments({ status: OutboxStatus.PUBLISHED }),
      this.outboxRepo.find({
        filter: { status: OutboxStatus.PENDING },
        sort: { createdAt: 1 },
        limit: 1,
      }),
      this.outboxRepo.find({
        filter: { status: OutboxStatus.FAILED },
        sort: { updatedAt: -1 },
        limit: 10,
      }),
    ]);

    const oldestCreatedAt = (oldestPending[0] as unknown as { createdAt?: Date })
      ?.createdAt;
    const oldestPendingAgeMs = oldestCreatedAt
      ? Math.max(0, Date.now() - new Date(oldestCreatedAt).getTime())
      : 0;

    return {
      mode: this.outboxMode,
      pendingCount,
      processingCount,
      failedCount,
      publishedCount,
      oldestPendingAgeMs,
      recentFailed: recentFailed.map((item) => ({
        eventId: item.eventId,
        notificationId: item.notificationId,
        claimCount: item.claimCount,
        publishAttempts: item.publishAttempts,
        lastError: item.lastError,
      })),
    };
  }

  // ---------------------------------------------------------------------
  // Query helpers
  // ---------------------------------------------------------------------
  async listForUser(actor: IAuthenticatedUser, query: PaginationQueryDto) {
    const orClauses: Record<string, unknown>[] = [
      { recipientId: new Types.ObjectId(actor._id) },
      { targetRole: actor.role },
    ];
    if (actor.pharmacyId) {
      orClauses.push({ pharmacyId: new Types.ObjectId(actor.pharmacyId) });
    }
    return this.notificationRepo.paginate({
      filter: { $or: orClauses },
      page: query.page,
      limit: query.limit ?? 20,
      sort: { createdAt: -1 },
    });
  }

  // Count unread notifications for the authenticated user
  async countUnreadForUser(actor: IAuthenticatedUser): Promise<number> {
    const orClauses: Record<string, unknown>[] = [
      { recipientId: new Types.ObjectId(actor._id) },
      { targetRole: actor.role },
    ];
    if (actor.pharmacyId) {
      orClauses.push({ pharmacyId: new Types.ObjectId(actor.pharmacyId) });
    }
    const filter = { $or: orClauses, isRead: false } as any;
    return this.notificationRepo.countDocuments(filter);
  }

  // ---------------------------------------------------------------------
  // Mutations – read status
  // ---------------------------------------------------------------------
  async markAsRead(actor: IAuthenticatedUser, id: string) {
    const notif = await this.notificationRepo.findById({ id });
    if (!notif) throw new NotFoundException('Notification not found');

    const isOwner =
      notif.recipientId?.toString() === actor._id ||
      notif.targetRole === actor.role ||
      (Boolean(actor.pharmacyId) &&
        notif.pharmacyId?.toString() === actor.pharmacyId);
    if (!isOwner && actor.role !== RoleSlug.ADMIN && actor.role !== RoleSlug.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot modify another user notification');
    }

    const updated = await this.notificationRepo.findOneAndUpdate({
      filter: { _id: notif._id },
      update: { isRead: true, readAt: new Date() },
    });

    if (updated) {
      this.notificationsGateway.emitNotificationRead(actor._id, {
        notificationId: updated._id.toString(),
        isRead: true,
        readAt: updated.readAt as Date,
      });
    }
    return updated;
  }

  async markAllAsRead(actor: IAuthenticatedUser) {
    // Single timestamp for the entire operation: all successfully updated documents and the
    // emitted socket event share the same readAt value, keeping the payload consistent.
    const readAt = new Date();

    // Build filter for unread, user-owned notifications only.
    // Role-targeted and pharmacy-targeted notifications are intentionally excluded from
    // bulk-read to preserve the existing business rule.
    const targetFilter = {
      recipientId: new Types.ObjectId(actor._id),
      isRead: false,
    } as any;

    // Retrieve candidate IDs. Each document will then be claimed with an atomic
    // findOneAndUpdate that re-checks { isRead: false } in the predicate, so any
    // notification that was already read by a concurrent request will simply return null
    // and will not appear in idsMarked.
    const candidateDocs = await this.notificationRepo.find({
      filter: targetFilter,
      select: '_id',
    });
    const candidateIds = (candidateDocs ?? []).map((doc: any) => doc._id);

    // ─── PERFORMANCE NOTE ────────────────────────────────────────────────────
    // Claims are made sequentially rather than via Promise.all / bulkWrite because:
    //   1. Atomic correctness: each findOneAndUpdate includes { isRead: false } in
    //      its own filter, preventing two concurrent callers from claiming the same
    //      document regardless of execution order.
    //   2. Parallelising the claims with Promise.all would not risk double-marking
    //      (the atomic predicate prevents that), but it would increase peak MongoDB
    //      connection pressure on large notification sets.
    //   3. For typical user workloads (< 500 unread) the sequential approach is
    //      fast enough (< 100 ms). If profiling shows a bottleneck on users with
    //      thousands of unread notifications, migrate to bulkWrite with
    //      { updateOne: { filter: { _id, recipientId, isRead:false }, update: ... } }
    //      entries, which preserves the atomic-per-document guarantee while reducing
    //      round-trips from N to 1.
    // ─────────────────────────────────────────────────────────────────────────

    // ─── PARTIAL-FAILURE HANDLING ─────────────────────────────────────────────
    // If findOneAndUpdate throws mid-loop (e.g. network timeout, MongoDB step-down):
    //   - Some documents may have already transitioned to isRead:true in the database.
    //   - We CANNOT roll back those transitions (no distributed transaction support).
    //   - We MUST still emit the notification_read_all event for the IDs that DID
    //     succeed so the frontend reflects the actual DB state.
    //   - We re-throw the error after emitting so the caller (controller) returns a
    //     5xx and the client knows the operation did not complete fully. The user can
    //     retry; already-read notifications will simply return null on the next attempt
    //     and will not be double-counted.
    // ─────────────────────────────────────────────────────────────────────────
    const idsMarked: string[] = [];
    let caughtError: unknown = undefined;

    for (const id of candidateIds) {
      try {
        const updated = await this.notificationRepo.findOneAndUpdate({
          filter: {
            _id: id,
            recipientId: new Types.ObjectId(actor._id),
            isRead: false,
          },
          update: { isRead: true, readAt },
        });
        if (updated) {
          idsMarked.push(updated._id.toString());
        }
      } catch (err) {
        // Capture the first DB error; break so we stop making further requests.
        caughtError = err;
        break;
      }
    }

    // Always emit for the successfully-claimed IDs, even on partial failure.
    // This keeps the frontend in sync with what actually happened in the DB.
    const updatedCount = idsMarked.length;
    this.notificationsGateway.emitNotificationReadAll(actor._id, {
      updatedCount,
      ids: idsMarked,
      isRead: true,
      readAt,
    });

    if (caughtError) {
      // Re-throw so the HTTP layer returns a 500 and the client knows the
      // operation was only partially completed.
      throw caughtError;
    }

    return { markedAllRead: true, updatedCount, ids: idsMarked };
  }


  // ---------------------------------------------------------------------
  // Broadcast helper (unchanged)
  // ---------------------------------------------------------------------
  async broadcast(dto: BroadcastNotificationDto) {
    const created = await this.createAndEmit({
      targetRole: dto.targetRole ?? RoleSlug.CUSTOMER,
      type: dto.type ?? NotificationType.SYSTEM,
      title: dto.title.trim(),
      titleAr: dto.titleAr?.trim() ?? '',
      body: dto.body.trim(),
      bodyAr: dto.bodyAr?.trim() ?? '',
    });

    if (created) {
      await this.pushProvider.sendPush({
        recipientId: `role:${dto.targetRole ?? RoleSlug.CUSTOMER}`,
        title: created.title,
      });
    }
    return created;
  }
}
