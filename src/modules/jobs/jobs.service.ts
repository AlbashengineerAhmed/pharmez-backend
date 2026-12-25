import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { JobLockRepositoryService } from '../../DB/repository/JobLock.repository.service';
import { OtpCodeRepositoryService } from '../../DB/repository/OtpCode.repository.service';
import { RefreshTokenRepositoryService } from '../../DB/repository/RefreshToken.repository.service';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import { OrderStatus } from '../../DB/model/Order.model';
import { NotificationType } from '../../DB/model/Notification.model';
import { InventoryService } from '../inventory/inventory.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrderStatusHistoryService } from '../order-status-history/order-status-history.service';
import { RoleSlug } from '../../common/types';

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly jobLockRepo: JobLockRepositoryService,
    private readonly otpRepo: OtpCodeRepositoryService,
    private readonly refreshTokenRepo: RefreshTokenRepositoryService,
    private readonly orderRepo: OrderRepositoryService,
    private readonly inventoryRepo: InventoryRepositoryService,
    private readonly notificationsService: NotificationsService,
    private readonly inventoryService: InventoryService,
    private readonly historyService: OrderStatusHistoryService,
  ) { }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async cleanupExpiredTokensAndOtps(): Promise<void> {
    if (!(await this.acquireLock('cleanup_expired_tokens_otps', 120_000))) return;

    const now = new Date();
    const [otpRes, tokenRes] = await Promise.all([
      this.otpRepo.deleteMany({
        $or: [{ expiresAt: { $lt: now } }, { consumedAt: { $exists: true } }],
      }),
      this.refreshTokenRepo.deleteMany({ expiresAt: { $lt: now } }),
    ]);

    this.logger.log(
      `[Job:cleanup] Removed ${otpRes.deletedCount ?? 0} expired/consumed OTPs and ${tokenRes.deletedCount ?? 0} expired refresh tokens`,
    );
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async releaseExpiredOrderReservations(): Promise<number> {
    if (!(await this.acquireLock('release_expired_reservations', 120_000))) {
      return 0;
    }

    const now = new Date();
    const expiredOrders = await this.orderRepo.find({
      filter: {
        status: OrderStatus.AWAITING_PAYMENT,
        stockReleased: false,
        stockCommitted: false,
        reservationExpiresAt: { $lt: now },
      },
      limit: 50,
    });

    let releasedCount = 0;
    for (const order of expiredOrders) {
      const updated = await this.orderRepo.findOneAndUpdate({
        filter: {
          _id: order._id,
          status: OrderStatus.AWAITING_PAYMENT,
          stockReleased: false,
        },
        update: {
          status: OrderStatus.CANCELLED,
          cancellationReason: 'Payment window expired; reserved stock released',
          stockReleased: true,
        },
      });
      if (!updated) continue;

      await this.inventoryService.releaseOrderReservation({
        pharmacyId: order.pharmacyId.toString(),
        orderId: order._id.toString(),
        items: order.items.map((i) => ({
          medicineId: i.medicineId.toString(),
          quantity: i.quantity,
        })),
      });

      await this.historyService.record({
        orderId: order._id,
        pharmacyId: order.pharmacyId,
        fromStatus: OrderStatus.AWAITING_PAYMENT,
        toStatus: OrderStatus.CANCELLED,
        note: 'Automated reservation expiry cleanup',
        changedByRole: 'system_job',
      });
      releasedCount++;
    }

    if (releasedCount > 0) {
      this.logger.log(
        `[Job:reservations] Released ${releasedCount} expired unpaid orders`,
      );
    }
    return releasedCount;
  }

  @Cron(CronExpression.EVERY_HOUR)
  async scanLowStockAndExpiringBatches(): Promise<void> {
    if (!(await this.acquireLock('scan_inventory_alerts', 300_000))) return;

    const todayKey = new Date().toISOString().slice(0, 10);
    const lowStockItems = await this.inventoryRepo.find({
      filter: {
        $expr: {
          $lte: [
            { $subtract: ['$quantity', '$reservedQuantity'] },
            '$lowStockThreshold',
          ],
        },
      },
      limit: 100,
    });

    for (const inv of lowStockItems) {
      const dedupeKey = `low_stock:${inv._id.toString()}:${todayKey}`;
      await this.notificationsService.createAndEmit({
        pharmacyId: inv.pharmacyId,
        targetRole: RoleSlug.PHARMACIST,
        type: NotificationType.INVENTORY,
        title: 'Low Stock Alert',
        body: `SKU ${inv.medicineId.toString()} available stock (${inv.quantity - inv.reservedQuantity}) fell below threshold ${inv.lowStockThreshold}.`,
        href: '/pharmacy/inventory/low-stock',
        referenceId: inv._id.toString(),
        dedupeKey,
      });
    }

    const expiryCutoff = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const expiringItems = await this.inventoryRepo.find({
      filter: { nearestExpiryDate: { $lte: expiryCutoff } },
      limit: 100,
    });

    for (const inv of expiringItems) {
      const dedupeKey = `expiring:${inv._id.toString()}:${todayKey}`;
      await this.notificationsService.createAndEmit({
        pharmacyId: inv.pharmacyId,
        targetRole: RoleSlug.PHARMACIST,
        type: NotificationType.INVENTORY,
        title: 'Expiring Batch Alert',
        body: `Batch expiring before ${expiryCutoff.toISOString().slice(0, 10)} requires review.`,
        href: '/pharmacy/inventory/expiring',
        referenceId: inv._id.toString(),
        dedupeKey,
      });
    }
  }

  private async acquireLock(jobName: string, ttlMs: number): Promise<boolean> {
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + ttlMs);
    const existing = await this.jobLockRepo.findOne({ filter: { jobName } });

    if (!existing) {
      try {
        await this.jobLockRepo.create({ jobName, lockedUntil });
        return true;
      } catch {
        return false;
      }
    }

    const acquired = await this.jobLockRepo.findOneAndUpdate({
      filter: { jobName, lockedUntil: { $lt: now } },
      update: { lockedUntil, lastSuccessAt: now },
    });
    return Boolean(acquired);
  }
}
