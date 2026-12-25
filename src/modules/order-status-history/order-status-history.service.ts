import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ClientSession, Types } from 'mongoose';
import { OrderStatusHistoryRepositoryService } from '../../DB/repository/OrderStatusHistory.repository.service';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { OrderStatus } from '../../DB/model/Order.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';

@Injectable()
export class OrderStatusHistoryService {
  constructor(
    private readonly historyRepo: OrderStatusHistoryRepositoryService,
    private readonly orderRepo: OrderRepositoryService,
  ) {}

  async record(
    params: {
      orderId: Types.ObjectId;
      pharmacyId: Types.ObjectId;
      fromStatus?: OrderStatus;
      toStatus: OrderStatus;
      note?: string;
      changedBy?: string;
      changedByRole?: string;
    },
    session?: ClientSession,
  ) {
    return this.historyRepo.create(
      {
        orderId: params.orderId,
        pharmacyId: params.pharmacyId,
        fromStatus: params.fromStatus,
        toStatus: params.toStatus,
        note: params.note ?? '',
        changedBy:
          params.changedBy && Types.ObjectId.isValid(params.changedBy)
            ? new Types.ObjectId(params.changedBy)
            : undefined,
        changedByRole: params.changedByRole ?? 'system',
      },
      session,
    );
  }

  async listByOrder(actor: IAuthenticatedUser, orderId: string) {
    const order = await this.orderRepo.findById({ id: orderId });
    if (!order || order.isDeleted) throw new NotFoundException('Order not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isCustomer = order.customerId.toString() === actor._id;
    const isPharmacy =
      Boolean(actor.pharmacyId) &&
      order.pharmacyId.toString() === actor.pharmacyId;
    const isCourier =
      order.deliveryAgentId && order.deliveryAgentId.toString() === actor._id;

    if (!isAdmin && !isCustomer && !isPharmacy && !isCourier) {
      throw new ForbiddenException('Not authorized to view this order timeline');
    }

    return this.historyRepo.find({
      filter: { orderId: order._id },
      sort: { createdAt: 1 },
    });
  }

  async findRawForOrder(orderId: Types.ObjectId) {
    return this.historyRepo.find({
      filter: { orderId },
      sort: { createdAt: 1 },
    });
  }
}
