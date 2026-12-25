import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { TransactionService } from '../../DB/transaction.service';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { CartRepositoryService } from '../../DB/repository/Cart.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import { AddressRepositoryService } from '../../DB/repository/Address.repository.service';
import { PrescriptionRepositoryService } from '../../DB/repository/Prescription.repository.service';
import { SettingRepositoryService } from '../../DB/repository/Setting.repository.service';
import { InventoryMovementRepositoryService } from '../../DB/repository/InventoryMovement.repository.service';
import {
  OrderPaymentMethod,
  OrderPaymentStatus,
  OrderStatus,
} from '../../DB/model/Order.model';
import { NotificationType } from '../../DB/model/Notification.model';
import { InventoryMovementType } from '../../DB/model/InventoryMovement.model';
import { InventoryService } from '../inventory/inventory.service';
import { CouponsService } from '../coupons/coupons.service';
import { OrderStatusHistoryService } from '../order-status-history/order-status-history.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  CancelOrderDto,
  CreateOrderDto,
  UpdateOrderStatusDto,
} from './dto/order.dto';

export const ORDER_ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.PENDING]: [
    OrderStatus.ACCEPTED,
    OrderStatus.REJECTED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.AWAITING_PAYMENT]: [OrderStatus.PENDING, OrderStatus.CANCELLED],
  [OrderStatus.ACCEPTED]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  [OrderStatus.PREPARING]: [
    OrderStatus.READY_FOR_PICKUP,
    OrderStatus.OUT_FOR_DELIVERY,
  ],
  [OrderStatus.READY_FOR_PICKUP]: [OrderStatus.OUT_FOR_DELIVERY],
  [OrderStatus.OUT_FOR_DELIVERY]: [
    OrderStatus.DELIVERED,
    OrderStatus.FAILED_DELIVERY,
    OrderStatus.READY_FOR_PICKUP,
  ],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.FAILED_DELIVERY]: [OrderStatus.READY_FOR_PICKUP],
  [OrderStatus.REJECTED]: [],
  [OrderStatus.CANCELLED]: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return ORDER_ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly transactionService: TransactionService,
    private readonly orderRepo: OrderRepositoryService,
    private readonly cartRepo: CartRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly medicineRepo: MedicineRepositoryService,
    private readonly inventoryRepo: InventoryRepositoryService,
    private readonly movementRepo: InventoryMovementRepositoryService,
    private readonly addressRepo: AddressRepositoryService,
    private readonly prescriptionRepo: PrescriptionRepositoryService,
    private readonly settingRepo: SettingRepositoryService,
    private readonly notificationsService: NotificationsService,
    private readonly inventoryService: InventoryService,
    private readonly couponsService: CouponsService,
    private readonly historyService: OrderStatusHistoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createFromCart(actor: IAuthenticatedUser, dto: CreateOrderDto) {
    const cid = new Types.ObjectId(actor._id);
    const cart = await this.cartRepo.findOne({ filter: { customerId: cid } });
    if (!cart || !cart.pharmacyId || cart.items.length === 0) {
      throw new BadRequestException('Cannot place order from an empty cart');
    }

    const pharmacy = await this.pharmacyRepo.findOne({
      filter: {
        _id: cart.pharmacyId,
        isApproved: true,
        isActive: true,
        isDeleted: { $ne: true },
      },
    });
    if (!pharmacy) {
      throw new BadRequestException('Selected pharmacy is no longer available');
    }

    const platformSettings = await this.settingRepo.findOne({
      filter: { key: 'platform' },
    });

    if (
      dto.paymentMethod === OrderPaymentMethod.CASH_ON_DELIVERY &&
      (!pharmacy.codEnabled || platformSettings?.codGlobalEnabled === false)
    ) {
      throw new BadRequestException(
        'Cash on Delivery is disabled for this pharmacy or platform',
      );
    }

    // Resolve delivery address snapshot
    let addressSnapshot = dto.deliveryAddress;
    if (!addressSnapshot && dto.addressId) {
      const addrDoc = await this.addressRepo.findOne({
        filter: {
          _id: new Types.ObjectId(dto.addressId),
          userId: cid,
          isDeleted: { $ne: true },
        },
      });
      if (!addrDoc) throw new NotFoundException('Saved address not found');
      addressSnapshot = {
        label: addrDoc.label,
        governorate: addrDoc.governorate,
        city: addrDoc.city,
        street: addrDoc.street,
        building: addrDoc.building,
        phone: addrDoc.phone,
        notes: addrDoc.notes,
      };
    }
    if (!addressSnapshot) {
      const defaultAddr = await this.addressRepo.findOne({
        filter: { userId: cid, isDeleted: { $ne: true } },
      });
      if (!defaultAddr) {
        throw new BadRequestException(
          'A valid deliveryAddress or addressId is required',
        );
      }
      addressSnapshot = {
        label: defaultAddr.label,
        governorate: defaultAddr.governorate,
        city: defaultAddr.city,
        street: defaultAddr.street,
        building: defaultAddr.building,
        phone: defaultAddr.phone,
        notes: defaultAddr.notes,
      };
    }

    // Load fresh medicines & pharmacy inventory prices (never trust client totals)
    const medIds = cart.items.map((i) => i.medicineId);
    const [medicines, inventories] = await Promise.all([
      this.medicineRepo.find({
        filter: { _id: { $in: medIds }, isActive: true, isDeleted: { $ne: true } },
      }),
      this.inventoryRepo.find({
        filter: {
          pharmacyId: pharmacy._id,
          medicineId: { $in: medIds },
          isAvailable: true,
        },
      }),
    ]);

    const medMap = new Map(medicines.map((m) => [m._id.toString(), m]));
    const invMap = new Map(inventories.map((inv) => [inv.medicineId.toString(), inv]));

    let subtotal = 0;
    let needsPrescription = false;
    const snapshotItems: {
      medicineId: Types.ObjectId;
      name: string;
      nameAr: string;
      packSize: string;
      requiresPrescription: boolean;
      unitPrice: number;
      quantity: number;
      totalPrice: number;
    }[] = [];

    for (const cartItem of cart.items) {
      const med = medMap.get(cartItem.medicineId.toString());
      const inv = invMap.get(cartItem.medicineId.toString());
      if (!med || !inv) {
        throw new BadRequestException(
          `Medicine ${cartItem.medicineId.toString()} is unavailable at this pharmacy`,
        );
      }
      if (med.requiresPrescription) needsPrescription = true;

      const unitPrice = inv.sellingPrice;
      const lineTotal = Number((unitPrice * cartItem.quantity).toFixed(2));
      subtotal += lineTotal;
      snapshotItems.push({
        medicineId: med._id,
        name: med.name,
        nameAr: med.nameAr,
        packSize: med.packSize,
        requiresPrescription: med.requiresPrescription,
        unitPrice,
        quantity: cartItem.quantity,
        totalPrice: lineTotal,
      });
    }

    if (needsPrescription) {
      if (!dto.prescriptionId) {
        throw new BadRequestException(
          'Prescription ID is required because your order includes prescription-only medicines',
        );
      }
      const rx = await this.prescriptionRepo.findOne({
        filter: {
          _id: new Types.ObjectId(dto.prescriptionId),
          customerId: cid,
          pharmacyId: pharmacy._id,
        },
      });
      if (!rx) {
        throw new ForbiddenException(
          'Invalid prescription for this customer and pharmacy',
        );
      }
    }

    subtotal = Number(subtotal.toFixed(2));
    const couponToUse = dto.couponCode || cart.couponCode;
    let couponId: Types.ObjectId | undefined;
    let couponCode: string | undefined;
    let discountAmount = 0;

    if (couponToUse) {
      const couponRes = await this.couponsService.validateAndComputeDiscount({
        code: couponToUse,
        customerId: actor._id,
        orderSubtotal: subtotal,
        pharmacyId: pharmacy._id.toString(),
      });
      couponId = couponRes.coupon._id;
      couponCode = couponRes.coupon.code;
      discountAmount = couponRes.discountAmount;
    }

    let deliveryFee =
      pharmacy.deliveryFee ?? platformSettings?.defaultDeliveryFee ?? 25;
    if (couponToUse && couponId && discountAmount === 0) {
      const cDoc = await this.couponsService.validateAndComputeDiscount({
        code: couponToUse,
        customerId: actor._id,
        orderSubtotal: subtotal,
        pharmacyId: pharmacy._id.toString(),
      });
      if (String(cDoc.coupon.discountType) === 'free_delivery') {
        deliveryFee = 0;
      }
    }
    const totalAmount = Number(
      Math.max(0, subtotal - discountAmount + deliveryFee).toFixed(2),
    );

    const initialStatus =
      dto.paymentMethod === OrderPaymentMethod.CASH_ON_DELIVERY
        ? OrderStatus.PENDING
        : OrderStatus.AWAITING_PAYMENT;
    const timeoutMins = platformSettings?.reservationTimeoutMinutes ?? 30;
    const reservationExpiresAt =
      initialStatus === OrderStatus.AWAITING_PAYMENT
        ? new Date(Date.now() + timeoutMins * 60 * 1000)
        : undefined;

    let createdNotification: Awaited<
      ReturnType<NotificationsService['createAndEmit']>
    > = null;

    const orderResult = await this.transactionService.runInTransaction(
      async (session) => {
      const orderObjectId = new Types.ObjectId();
      const orderNumber = `PHZ-${new Date().getFullYear()}-${orderObjectId.toString().slice(-6).toUpperCase()}`;

      // Atomically reserve inventory for every line item
      await this.inventoryService.reserveStockForOrder({
        pharmacyId: pharmacy._id.toString(),
        orderId: orderObjectId.toString(),
        items: snapshotItems.map((i) => ({
          medicineId: i.medicineId.toString(),
          quantity: i.quantity,
        })),
        actorId: actor._id,
        session,
      });

      if (couponId) {
        await this.couponsService.recordRedemption(couponId, session);
      }

      const createdOrder = await this.orderRepo.create(
        {
          _id: orderObjectId,
          orderNumber,
          customerId: cid,
          pharmacyId: pharmacy._id,
          pharmacyNameSnapshot: pharmacy.name,
          pharmacyNameArSnapshot: pharmacy.nameAr,
          items: snapshotItems,
          deliveryAddress: addressSnapshot,
          subtotal,
          discountAmount,
          deliveryFee,
          totalAmount,
          couponCode,
          couponId,
          paymentMethod: dto.paymentMethod,
          paymentStatus: OrderPaymentStatus.UNPAID,
          status: initialStatus,
          prescriptionId: dto.prescriptionId
            ? new Types.ObjectId(dto.prescriptionId)
            : undefined,
          reservationExpiresAt,
          stockCommitted: false,
          stockReleased: false,
        },
        session,
      );

      await this.historyService.record(
        {
          orderId: createdOrder._id,
          pharmacyId: createdOrder.pharmacyId,
          toStatus: initialStatus,
          note:
            initialStatus === OrderStatus.PENDING
              ? 'Order placed with Cash on Delivery; stock reserved'
              : 'Order created awaiting verified payment; stock reserved',
          changedBy: actor._id,
          changedByRole: actor.role,
        },
        session,
      );

      await this.cartRepo.updateOne({
        filter: { _id: cart._id },
        update: { pharmacyId: null, items: [], $unset: { couponCode: 1 } },
        session,
      });

      createdNotification = await this.notificationsService.createAndEmit(
        {
          recipientId: pharmacy.ownerId,
          pharmacyId: pharmacy._id,
          type: NotificationType.ORDER,
          title: `New Order ${orderNumber}`,
          body: `Order ${orderNumber} placed for ${totalAmount} EGP`,
          href: `/pharmacy/orders/${createdOrder._id.toString()}`,
          referenceId: createdOrder._id.toString(),
        },
        { session, deferEmit: true },
      );

      await this.auditLogsService.log({
        actorId: actor._id,
        actorRole: actor.role,
        pharmacyId: pharmacy._id.toString(),
        action: 'ORDER_CREATED',
        resource: 'orders',
        resourceId: createdOrder._id.toString(),
        metadata: { orderNumber, totalAmount, paymentMethod: dto.paymentMethod },
      });

      return createdOrder;
    });

    if (createdNotification) {
      this.notificationsService.emitPersisted(createdNotification);
    }

    return orderResult;
  }

  async listOrders(
    actor: IAuthenticatedUser,
    query: PaginationQueryDto & { status?: OrderStatus; pharmacyId?: string },
  ) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.status) filter.status = query.status;

    if (actor.role === RoleSlug.CUSTOMER) {
      filter.customerId = new Types.ObjectId(actor._id);
    } else if (
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST
    ) {
      if (!actor.pharmacyId) {
        throw new ForbiddenException('Missing pharmacy assignment');
      }
      filter.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    } else if (actor.role === RoleSlug.DELIVERY_AGENT) {
      filter.deliveryAgentId = new Types.ObjectId(actor._id);
    } else if (query.pharmacyId && Types.ObjectId.isValid(query.pharmacyId)) {
      filter.pharmacyId = new Types.ObjectId(query.pharmacyId);
    }

    if (query.search) {
      filter.orderNumber = { $regex: query.search, $options: 'i' };
    }

    return this.orderRepo.paginate({
      filter,
      populate: [
        { path: 'customerId', select: 'name email phone' },
        { path: 'pharmacyId', select: 'name nameAr slug phone address' },
        { path: 'deliveryAgentId', select: 'name phone' },
      ],
      page: query.page,
      limit: query.limit,
    });
  }

  async findOrderById(actor: IAuthenticatedUser, orderId: string) {
    const order = await this.orderRepo.findById({
      id: orderId,
      populate: [
        { path: 'customerId', select: 'name email phone' },
        { path: 'pharmacyId', select: 'name nameAr slug phone address' },
        { path: 'deliveryAgentId', select: 'name phone' },
      ],
    });
    if (!order || order.isDeleted) {
      throw new NotFoundException('Order not found');
    }

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isCustomer = order.customerId?._id
      ? order.customerId._id.toString() === actor._id
      : String(order.customerId) === actor._id;
    const orderPhId = order.pharmacyId?._id
      ? order.pharmacyId._id.toString()
      : String(order.pharmacyId);
    const isPharmacy = Boolean(actor.pharmacyId) && orderPhId === actor.pharmacyId;
    const courierId = order.deliveryAgentId
      ? String(
          (order.deliveryAgentId as { _id?: Types.ObjectId })._id ??
            order.deliveryAgentId,
        )
      : undefined;
    const isCourier = Boolean(courierId) && courierId === actor._id;

    if (!isAdmin && !isCustomer && !isPharmacy && !isCourier) {
      throw new ForbiddenException('Not authorized to access this order');
    }

    const timeline = await this.historyService.findRawForOrder(order._id);
    const plain = order.toObject() as unknown as Record<string, unknown>;
    return {
      ...plain,
      timeline,
    };
  }

  async transitionStatus(
    actor: IAuthenticatedUser,
    orderId: string,
    dto: UpdateOrderStatusDto,
  ) {
    const order = await this.orderRepo.findById({ id: orderId });
    if (!order || order.isDeleted) throw new NotFoundException('Order not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isPharmacy =
      (actor.role === RoleSlug.PHARMACY_OWNER ||
        actor.role === RoleSlug.PHARMACIST) &&
      actor.pharmacyId === order.pharmacyId.toString();

    if (!isAdmin && !isPharmacy) {
      throw new ForbiddenException(
        'Only assigned pharmacy staff or administrators can update preparation status',
      );
    }

    if (!isAdmin && !canTransitionOrderStatus(order.status, dto.status)) {
      throw new BadRequestException(
        `Invalid order state transition from '${order.status}' to '${dto.status}'`,
      );
    }

    let createdNotification: Awaited<
      ReturnType<NotificationsService['createAndEmit']>
    > = null;

    const orderResult = await this.transactionService.runInTransaction(
      async (session) => {
      let stockCommitted = order.stockCommitted;
      let stockReleased = order.stockReleased;

      if (dto.status === OrderStatus.ACCEPTED && !order.stockCommitted) {
        await this.inventoryService.commitOrderStock({
          pharmacyId: order.pharmacyId.toString(),
          orderId: order._id.toString(),
          items: order.items.map((i) => ({
            medicineId: i.medicineId.toString(),
            quantity: i.quantity,
          })),
          actorId: actor._id,
          session,
        });
        stockCommitted = true;
      }

      if (
        (dto.status === OrderStatus.REJECTED ||
          dto.status === OrderStatus.CANCELLED) &&
        !order.stockReleased
      ) {
        if (!order.stockCommitted) {
          await this.inventoryService.releaseOrderReservation({
            pharmacyId: order.pharmacyId.toString(),
            orderId: order._id.toString(),
            items: order.items.map((i) => ({
              medicineId: i.medicineId.toString(),
              quantity: i.quantity,
            })),
            actorId: actor._id,
            session,
          });
        } else {
          await this.restockCommittedItems(
            order,
            actor._id,
            `Restocked after ${dto.status}`,
            session,
          );
        }
        stockReleased = true;
      }

      const updated = await this.orderRepo.findOneAndUpdate({
        filter: { _id: order._id, status: order.status },
        update: {
          status: dto.status,
          stockCommitted,
          stockReleased,
          ...(dto.status === OrderStatus.REJECTED && dto.note
            ? { rejectionReason: dto.note }
            : {}),
        },
        session,
      });

      if (!updated) {
        throw new ConflictException(
          'Order status changed concurrently; please refresh and retry',
        );
      }

      await this.historyService.record(
        {
          orderId: order._id,
          pharmacyId: order.pharmacyId,
          fromStatus: order.status,
          toStatus: dto.status,
          note: dto.note ?? `Transitioned to ${dto.status}`,
          changedBy: actor._id,
          changedByRole: actor.role,
        },
        session,
      );

      createdNotification = await this.notificationsService.createAndEmit(
        {
          recipientId: order.customerId,
          type: NotificationType.ORDER,
          title: `Order ${order.orderNumber} Update`,
          body: `Your order status is now '${dto.status}'.`,
          href: `/orders/${order._id.toString()}`,
          referenceId: order._id.toString(),
        },
        { session, deferEmit: true },
      );

      return updated;
    });

    if (createdNotification) {
      this.notificationsService.emitPersisted(createdNotification);
    }

    return orderResult;
  }

  async cancelOrderByCustomer(
    actor: IAuthenticatedUser,
    orderId: string,
    dto: CancelOrderDto,
  ) {
    const order = await this.orderRepo.findById({ id: orderId });
    if (!order || order.isDeleted) throw new NotFoundException('Order not found');

    const isOwner = order.customerId.toString() === actor._id;
    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('Not authorized to cancel this order');
    }

    if (
      ![
        OrderStatus.PENDING,
        OrderStatus.AWAITING_PAYMENT,
        OrderStatus.ACCEPTED,
      ].includes(order.status)
    ) {
      throw new BadRequestException(
        `Order cannot be cancelled while in status '${order.status}'`,
      );
    }

    return this.transactionService.runInTransaction(async (session) => {
      if (!order.stockReleased) {
        if (!order.stockCommitted) {
          await this.inventoryService.releaseOrderReservation({
            pharmacyId: order.pharmacyId.toString(),
            orderId: order._id.toString(),
            items: order.items.map((i) => ({
              medicineId: i.medicineId.toString(),
              quantity: i.quantity,
            })),
            actorId: actor._id,
            session,
          });
        } else {
          await this.restockCommittedItems(
            order,
            actor._id,
            'Restocked upon order cancellation',
            session,
          );
        }
      }

      const updated = await this.orderRepo.findOneAndUpdate({
        filter: { _id: order._id, status: order.status },
        update: {
          status: OrderStatus.CANCELLED,
          cancellationReason: dto.reason ?? 'Cancelled by customer',
          stockReleased: true,
        },
        session,
      });

      if (!updated) throw new ConflictException('Order modified concurrently');

      await this.historyService.record(
        {
          orderId: order._id,
          pharmacyId: order.pharmacyId,
          fromStatus: order.status,
          toStatus: OrderStatus.CANCELLED,
          note: dto.reason ?? 'Cancelled by customer',
          changedBy: actor._id,
          changedByRole: actor.role,
        },
        session,
      );

      return updated;
    });
  }

  /**
   * Called strictly after server-side payment webhook verification.
   * Guarded idempotently so duplicate webhooks never commit stock twice.
   */
  async confirmPaymentFromWebhook(orderId: string) {
    return this.transactionService.runInTransaction(async (session) => {
      const order = await this.orderRepo.findOneAndUpdate({
        filter: {
          _id: new Types.ObjectId(orderId),
          status: OrderStatus.AWAITING_PAYMENT,
        },
        update: {
          status: OrderStatus.PENDING,
          paymentStatus: OrderPaymentStatus.PAID,
          $unset: { reservationExpiresAt: 1 },
        },
        session,
      });

      if (!order) {
        // Already confirmed or cancelled — idempotent no-op
        return null;
      }

      if (!order.stockCommitted) {
        await this.inventoryService.commitOrderStock({
          pharmacyId: order.pharmacyId.toString(),
          orderId: order._id.toString(),
          items: order.items.map((i) => ({
            medicineId: i.medicineId.toString(),
            quantity: i.quantity,
          })),
          session,
        });
        await this.orderRepo.updateOne({
          filter: { _id: order._id },
          update: { stockCommitted: true },
          session,
        });
      }

      await this.historyService.record(
        {
          orderId: order._id,
          pharmacyId: order.pharmacyId,
          fromStatus: OrderStatus.AWAITING_PAYMENT,
          toStatus: OrderStatus.PENDING,
          note: 'Payment confirmed by verified webhook; inventory committed',
          changedByRole: 'webhook',
        },
        session,
      );

      return this.orderRepo.findById({ id: order._id.toString(), session });
    });
  }

  private async restockCommittedItems(
    order: {
      _id: Types.ObjectId;
      pharmacyId: Types.ObjectId;
      items: { medicineId: Types.ObjectId; quantity: number }[];
    },
    actorId: string,
    reason: string,
    session?: import('mongoose').ClientSession,
  ) {
    for (const item of order.items) {
      const updatedInv = await this.inventoryRepo.adjustStockAtomic({
        pharmacyId: order.pharmacyId.toString(),
        medicineId: item.medicineId.toString(),
        delta: item.quantity,
        session,
      });
      if (updatedInv) {
        await this.movementRepo.create(
          {
            inventoryId: updatedInv._id,
            pharmacyId: order.pharmacyId,
            medicineId: item.medicineId,
            type: InventoryMovementType.RETURN,
            quantityDelta: item.quantity,
            reservedDelta: 0,
            previousQuantity: updatedInv.quantity - item.quantity,
            newQuantity: updatedInv.quantity,
            referenceId: order._id.toString(),
            reason,
            performedBy: new Types.ObjectId(actorId),
          },
          session,
        );
      }
    }
  }
}
