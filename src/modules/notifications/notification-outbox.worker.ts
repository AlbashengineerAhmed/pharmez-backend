import { randomUUID } from 'crypto';
import * as os from 'os';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  NotificationOutboxDocument,
  OutboxStatus,
} from '../../DB/model/NotificationOutbox.model';
import { NotificationOutboxRepositoryService } from '../../DB/repository/NotificationOutbox.repository.service';
import { TransactionService } from '../../DB/transaction.service';
import { NotificationsGateway } from './notifications.gateway';

@Injectable()
export class NotificationOutboxWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationOutboxWorker.name);
  private readonly workerId = `${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;

  private pollTimer: NodeJS.Timeout | null = null;
  private isShuttingDown = false;
  private isProcessing = false;
  private activeTickPromise: Promise<void> | null = null;

  private readonly outboxMode: 'legacy' | 'strict_transactional';
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseDurationMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly maxPublishAttempts: number;
  private readonly maxClaimCount: number;

  constructor(
    private readonly outboxRepo: NotificationOutboxRepositoryService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly transactionService: TransactionService,
    private readonly configService: ConfigService,
  ) {
    this.outboxMode =
      this.configService.get<'legacy' | 'strict_transactional'>(
        'notifications.outboxMode',
      ) ?? 'legacy';
    this.pollIntervalMs =
      this.configService.get<number>('notifications.outboxPollIntervalMs') ??
      2000;
    this.batchSize =
      this.configService.get<number>('notifications.outboxBatchSize') ?? 25;
    this.leaseDurationMs =
      this.configService.get<number>('notifications.outboxLeaseDurationMs') ??
      30_000;
    this.heartbeatIntervalMs =
      this.configService.get<number>(
        'notifications.outboxHeartbeatIntervalMs',
      ) ?? 10_000;
    this.maxPublishAttempts =
      this.configService.get<number>(
        'notifications.outboxMaxPublishAttempts',
      ) ?? 8;
    this.maxClaimCount =
      this.configService.get<number>('notifications.outboxMaxClaimCount') ?? 24;
  }

  async onModuleInit(): Promise<void> {
    if (this.outboxMode !== 'strict_transactional') {
      this.logger.log(
        'NotificationOutboxWorker disabled (NOTIFICATIONS_OUTBOX_MODE=legacy)',
      );
      return;
    }

    // Deterministic startup check: wait for MongoDB topology validation first
    await this.transactionService.ensureReady();
    if (!this.transactionService.supportsTransactions()) {
      throw new Error(
        'Fatal: NOTIFICATIONS_OUTBOX_MODE=strict_transactional requires a MongoDB Replica Set or Sharded Cluster (standalone topology detected). Initialize a replica set (e.g. rs.initiate()) or set NOTIFICATIONS_OUTBOX_MODE=legacy.',
      );
    }

    this.startPolling();
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.activeTickPromise) {
      await this.activeTickPromise;
    }
  }

  private startPolling(): void {
    this.pollTimer = setInterval(() => {
      void this.triggerTick();
    }, this.pollIntervalMs);
    this.pollTimer.unref?.();
    this.logger.log(
      `NotificationOutboxWorker started (workerId=${this.workerId}, pollMs=${this.pollIntervalMs}, batchSize=${this.batchSize})`,
    );
  }

  async triggerTick(): Promise<void> {
    if (this.isShuttingDown || this.isProcessing) return;
    if (this.outboxMode !== 'strict_transactional') return;

    this.isProcessing = true;
    const tick = this.processBatch()
      .then(() => undefined)
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(
          `Outbox polling tick failed (workerId=${this.workerId}): ${message}`,
        );
      })
      .finally(() => {
        this.isProcessing = false;
        this.activeTickPromise = null;
      });
    this.activeTickPromise = tick;
    await tick;
  }

  async processBatch(): Promise<number> {
    if (this.isShuttingDown) return 0;

    // Atomically dead-letter any events that exceeded maxClaimCount
    await this.deadLetterExceededClaims();

    let processed = 0;
    for (let i = 0; i < this.batchSize; i++) {
      if (this.isShuttingDown) break;

      const leaseToken = randomUUID();
      const claimed = await this.claimNext(leaseToken);
      if (!claimed) break;

      await this.processClaimedEvent(claimed, leaseToken);
      processed++;
    }
    return processed;
  }

  private async deadLetterExceededClaims(): Promise<void> {
    const now = new Date();
    await this.outboxRepo.updateMany({
      filter: {
        $or: [
          { status: OutboxStatus.PENDING, nextAttemptAt: { $lte: now } },
          { status: OutboxStatus.PROCESSING, leaseExpiresAt: { $lte: now } },
        ],
        claimCount: { $gte: this.maxClaimCount },
      },
      update: {
        $set: {
          status: OutboxStatus.FAILED,
          lastError: `Exceeded maxClaimCount (${this.maxClaimCount}) due to repeated worker crashes`,
        },
        $unset: {
          lockedAt: 1,
          lockedBy: 1,
          leaseToken: 1,
          leaseExpiresAt: 1,
        },
      },
    });
  }

  private async claimNext(
    leaseToken: string,
  ): Promise<NotificationOutboxDocument | null> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + this.leaseDurationMs);

    return this.outboxRepo.findOneAndUpdate({
      filter: {
        $or: [
          { status: OutboxStatus.PENDING, nextAttemptAt: { $lte: now } },
          { status: OutboxStatus.PROCESSING, leaseExpiresAt: { $lte: now } },
        ],
        claimCount: { $lt: this.maxClaimCount },
      },
      sort: { nextAttemptAt: 1, createdAt: 1 },
      update: {
        $set: {
          status: OutboxStatus.PROCESSING,
          lockedBy: this.workerId,
          leaseToken,
          lockedAt: now,
          leaseExpiresAt,
        },
        $inc: { claimCount: 1 },
      },
    });
  }

  private async processClaimedEvent(
    doc: NotificationOutboxDocument,
    leaseToken: string,
  ): Promise<void> {
    let leaseLost = false;
    let isCompleted = false;
    let activeHeartbeatPromise: Promise<void> | null = null;
    let heartbeatTimer: NodeJS.Timeout | null = null;

    const refreshLease = async () => {
      if (
        leaseLost ||
        isCompleted ||
        activeHeartbeatPromise ||
        this.isShuttingDown
      ) {
        return;
      }
      const run = (async () => {
        try {
          const refreshed = await this.outboxRepo.findOneAndUpdate({
            filter: {
              _id: doc._id,
              status: OutboxStatus.PROCESSING,
              lockedBy: this.workerId,
              leaseToken,
            },
            update: {
              $set: {
                leaseExpiresAt: new Date(Date.now() + this.leaseDurationMs),
              },
            },
          });
          if (!refreshed && !isCompleted) {
            leaseLost = true;
            this.logger.warn(
              `Lost lease during heartbeat for outbox event ${doc.eventId} (workerId=${this.workerId})`,
            );
          }
        } catch (err: unknown) {
          // Transient DB errors do not prove ownership was lost; pre-emit / transition
          // ownership checks remain authoritative.
          const message = err instanceof Error ? err.message : String(err);
          this.logger.warn(
            `Heartbeat renewal failed for outbox event ${doc.eventId} (workerId=${this.workerId}): ${message}`,
          );
        } finally {
          activeHeartbeatPromise = null;
        }
      })();
      activeHeartbeatPromise = run;
      await run;
    };

    if (this.heartbeatIntervalMs > 0) {
      heartbeatTimer = setInterval(() => {
        void refreshLease();
      }, this.heartbeatIntervalMs);
      heartbeatTimer.unref?.();
    }

    try {
      // Pre-emit ownership & lease-expiration check
      if (leaseLost || this.isShuttingDown) return;

      const stillOwned = await this.outboxRepo.findOne({
        filter: {
          _id: doc._id,
          status: OutboxStatus.PROCESSING,
          lockedBy: this.workerId,
          leaseToken,
          leaseExpiresAt: { $gt: new Date() },
        },
      });

      if (!stillOwned || leaseLost || this.isShuttingDown) {
        this.logger.warn(
          `Aborting outbox event ${doc.eventId}: ownership lost or lease expired before emit`,
        );
        return;
      }

      if (!this.notificationsGateway.isReady()) {
        throw new Error('NotificationsGateway Socket.IO server is not ready');
      }

      // Invoke Socket.IO emit ("published" = server invoked emit without throwing)
      this.notificationsGateway.emitNotification(doc.payload);

      if (leaseLost) return;

      const markedPublished = await this.outboxRepo.findOneAndUpdate({
        filter: {
          _id: doc._id,
          status: OutboxStatus.PROCESSING,
          lockedBy: this.workerId,
          leaseToken,
          leaseExpiresAt: { $gt: new Date() },
        },
        update: {
          $set: {
            status: OutboxStatus.PUBLISHED,
            publishedAt: new Date(),
          },
          $inc: { publishAttempts: 1 },
          $unset: {
            lockedAt: 1,
            lockedBy: 1,
            leaseToken: 1,
            leaseExpiresAt: 1,
            lastError: 1,
          },
        },
      });

      if (!markedPublished) {
        this.logger.warn(
          `Lost lease after emit for outbox event ${doc.eventId}; skipping published update`,
        );
      }
    } catch (err: unknown) {
      if (leaseLost) return;

      const errorMessage = (err instanceof Error ? err.message : String(err)).slice(
        0,
        500,
      );
      const nextPublishAttempts = (doc.publishAttempts ?? 0) + 1;
      const exhausted = nextPublishAttempts >= this.maxPublishAttempts;

      const backoffMs =
        Math.min(1000 * 2 ** (nextPublishAttempts - 1), 300_000) +
        Math.floor(Math.random() * 250);

      const transitionUpdate = exhausted
        ? {
          $set: {
            status: OutboxStatus.FAILED,
            lastError: errorMessage,
          },
          $inc: { publishAttempts: 1 },
          $unset: {
            lockedAt: 1,
            lockedBy: 1,
            leaseToken: 1,
            leaseExpiresAt: 1,
          },
        }
        : {
          $set: {
            status: OutboxStatus.PENDING,
            nextAttemptAt: new Date(Date.now() + backoffMs),
            lastError: errorMessage,
          },
          $inc: { publishAttempts: 1 },
          $unset: {
            lockedAt: 1,
            lockedBy: 1,
            leaseToken: 1,
            leaseExpiresAt: 1,
          },
        };

      const transitioned = await this.outboxRepo.findOneAndUpdate({
        filter: {
          _id: doc._id,
          status: OutboxStatus.PROCESSING,
          lockedBy: this.workerId,
          leaseToken,
          leaseExpiresAt: { $gt: new Date() },
        },
        update: transitionUpdate,
      });

      if (!transitioned) {
        this.logger.warn(
          `Lost lease during error handling for outbox event ${doc.eventId}; skipping retry update`,
        );
      } else if (exhausted) {
        this.logger.error(
          `Outbox event ${doc.eventId} moved to FAILED after ${nextPublishAttempts} publish attempts: ${errorMessage}`,
        );
      }
    } finally {
      isCompleted = true;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      if (activeHeartbeatPromise) {
        await activeHeartbeatPromise;
      }
    }
  }
}
