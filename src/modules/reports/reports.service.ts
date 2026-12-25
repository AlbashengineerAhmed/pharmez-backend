import { ForbiddenException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { OrderStatus } from '../../DB/model/Order.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';

@Injectable()
export class ReportsService {
  constructor(
    private readonly orderRepo: OrderRepositoryService,
    private readonly inventoryRepo: InventoryRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly userRepo: UserRepositoryService,
  ) {}

  async getPharmacyReport(actor: IAuthenticatedUser, pharmacyId?: string) {
    const targetPharmacyId =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN
        ? pharmacyId || actor.pharmacyId
        : actor.pharmacyId;

    if (!targetPharmacyId) {
      throw new ForbiddenException('Missing assigned pharmacy tenant');
    }
    if (
      pharmacyId &&
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN &&
      pharmacyId !== actor.pharmacyId
    ) {
      throw new ForbiddenException('Cannot access reports for another pharmacy');
    }

    const pid = new Types.ObjectId(targetPharmacyId);
    const [orders, inventoryItems] = await Promise.all([
      this.orderRepo.find({ filter: { pharmacyId: pid, isDeleted: { $ne: true } } }),
      this.inventoryRepo.find({ filter: { pharmacyId: pid } }),
    ]);

    const completed = orders.filter((o) => o.status === OrderStatus.DELIVERED);
    const pending = orders.filter((o) =>
      [OrderStatus.PENDING, OrderStatus.AWAITING_PAYMENT].includes(o.status),
    );
    const grossRevenue = Number(
      orders
        .filter((o) => ![OrderStatus.CANCELLED, OrderStatus.REJECTED].includes(o.status))
        .reduce((acc, o) => acc + o.totalAmount, 0)
        .toFixed(2),
    );

    const lowStockCount = inventoryItems.filter(
      (i) => i.quantity - i.reservedQuantity <= i.lowStockThreshold,
    ).length;

    return {
      pharmacyId: targetPharmacyId,
      totalOrders: orders.length,
      pendingOrders: pending.length,
      completedOrders: completed.length,
      grossRevenue,
      totalInventorySkus: inventoryItems.length,
      lowStockCount,
    };
  }

  async getPlatformReport() {
    const [totalUsers, activePharmacies, orders] = await Promise.all([
      this.userRepo.countDocuments({ isDeleted: { $ne: true } }),
      this.pharmacyRepo.countDocuments({
        isApproved: true,
        isActive: true,
        isDeleted: { $ne: true },
      }),
      this.orderRepo.find({ filter: { isDeleted: { $ne: true } } }),
    ]);

    const gmv = Number(
      orders
        .filter((o) => ![OrderStatus.CANCELLED, OrderStatus.REJECTED].includes(o.status))
        .reduce((sum, o) => sum + o.totalAmount, 0)
        .toFixed(2),
    );

    return {
      totalUsers,
      activePharmacies,
      totalOrders: orders.length,
      grossMerchandiseValue: gmv,
      ordersByStatus: orders.reduce<Record<string, number>>((acc, o) => {
        acc[o.status] = (acc[o.status] || 0) + 1;
        return acc;
      }, {}),
    };
  }

  async exportOrdersCsv(): Promise<string> {
    const orders = await this.orderRepo.find({
      filter: { isDeleted: { $ne: true } },
      sort: { createdAt: -1 },
      limit: 500,
    });
    const header = 'OrderNumber,Pharmacy,Status,PaymentMethod,PaymentStatus,TotalAmount,CreatedAt';
    const rows = orders.map(
      (o) =>
        `"${o.orderNumber}","${o.pharmacyNameSnapshot.replace(/"/g, '""')}","${o.status}","${o.paymentMethod}","${o.paymentStatus}",${o.totalAmount},"${new Date(
          (o as unknown as { createdAt?: Date }).createdAt ?? Date.now(),
        ).toISOString()}"`,
    );
    return [header, ...rows].join('\n');
  }
}
