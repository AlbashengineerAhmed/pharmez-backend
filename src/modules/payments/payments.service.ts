import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { PaymentRepositoryService } from '../../DB/repository/Payment.repository.service';
import { TransactionRepositoryService } from '../../DB/repository/Transaction.repository.service';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { PaymentStatus } from '../../DB/model/Payment.model';
import { TransactionType } from '../../DB/model/Transaction.model';
import {
  OrderPaymentMethod,
  OrderPaymentStatus,
} from '../../DB/model/Order.model';
import { PaymentGatewayService } from '../../common/service/payment-gateway.service';
import { OrdersService } from '../orders/orders.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  RefundPaymentDto,
  StartPaymentCheckoutDto,
} from './dto/payment.dto';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly paymentRepo: PaymentRepositoryService,
    private readonly txRepo: TransactionRepositoryService,
    private readonly orderRepo: OrderRepositoryService,
    private readonly gateway: PaymentGatewayService,
    private readonly ordersService: OrdersService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async startCheckout(
    actor: IAuthenticatedUser,
    dto: StartPaymentCheckoutDto,
  ) {
    // Idempotency key deduplication
    const existing = await this.paymentRepo.findOne({
      filter: { idempotencyKey: dto.idempotencyKey },
    });
    if (existing) {
      return existing;
    }

    const order = await this.orderRepo.findById({ id: dto.orderId });
    if (!order || order.isDeleted) {
      throw new NotFoundException('Order not found');
    }
    if (order.customerId.toString() !== actor._id) {
      throw new ForbiddenException('Cannot start payment for another user order');
    }
    if (order.paymentStatus === OrderPaymentStatus.PAID) {
      throw new BadRequestException('Order is already paid');
    }
    if (order.paymentMethod === OrderPaymentMethod.CASH_ON_DELIVERY) {
      throw new BadRequestException(
        'Cash on Delivery orders do not require online payment checkout',
      );
    }

    const intent = await this.gateway.createPaymentIntent({
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      amount: order.totalAmount,
      currency: 'EGP',
      customerEmail: actor.email,
      idempotencyKey: dto.idempotencyKey,
    });

    const payment = await this.paymentRepo.create({
      orderId: order._id,
      customerId: order.customerId,
      pharmacyId: order.pharmacyId,
      provider: intent.provider,
      providerIntentId: intent.providerIntentId,
      idempotencyKey: dto.idempotencyKey,
      amount: order.totalAmount,
      currency: 'EGP',
      method: order.paymentMethod,
      status: PaymentStatus.REQUIRES_ACTION,
      metadata: {
        orderNumber: order.orderNumber,
        checkoutUrl: intent.checkoutUrl,
      },
    });

    await this.txRepo.create({
      paymentId: payment._id,
      orderId: order._id,
      type: TransactionType.INTENT_CREATED,
      amount: order.totalAmount,
      currency: 'EGP',
      status: intent.status,
      summary: { provider: intent.provider },
    });

    await this.orderRepo.updateOne({
      filter: { _id: order._id },
      update: { paymentStatus: OrderPaymentStatus.PENDING },
    });

    return {
      payment,
      checkoutUrl: intent.checkoutUrl,
    };
  }

  async devConfirmMockPayment(actor: IAuthenticatedUser, orderId: string) {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Not available in production');
    }

    const order = await this.orderRepo.findById({ id: orderId });
    if (!order || order.isDeleted) {
      throw new NotFoundException('Order not found');
    }
    if (order.customerId.toString() !== actor._id) {
      throw new ForbiddenException('Not authorized to confirm this order payment');
    }

    const payment = await this.paymentRepo.findOne({
      filter: { orderId: order._id },
    });
    if (!payment || payment.provider !== 'mock_hmac') {
      throw new BadRequestException(
        'Mock confirmation applies only to mock_hmac checkout intents',
      );
    }

    const payloadObj = {
      eventId: `evt_mock_${payment._id.toString()}`,
      type: 'payment.succeeded',
      providerIntentId: payment.providerIntentId,
      orderId: order._id.toString(),
      amount: payment.amount,
    };
    const sig = this.gateway.signTestWebhookPayload(payloadObj);
    return this.handleWebhook(JSON.stringify(payloadObj), sig);
  }

  async handleWebhook(rawBody: Buffer | string, signatureHeader: string) {
    const event = this.gateway.verifyWebhookSignature(rawBody, signatureHeader);

    // Idempotent duplicate webhook guard
    const duplicateTx = await this.txRepo.findOne({
      filter: { providerEventId: event.eventId },
    });
    if (duplicateTx) {
      return { received: true, duplicate: true, eventId: event.eventId };
    }

    const payment = await this.paymentRepo.findOne({
      filter: event.providerIntentId
        ? { providerIntentId: event.providerIntentId }
        : { orderId: new Types.ObjectId(event.orderId) },
    });

    if (!payment) {
      throw new NotFoundException('Associated payment record not found');
    }

    if (event.type === 'payment.succeeded') {
      await this.paymentRepo.updateOne({
        filter: { _id: payment._id, status: { $ne: PaymentStatus.SUCCEEDED } },
        update: { status: PaymentStatus.SUCCEEDED, paidAt: new Date() },
      });

      await this.txRepo.create({
        paymentId: payment._id,
        orderId: payment.orderId,
        type: TransactionType.CHARGE,
        providerEventId: event.eventId,
        amount: payment.amount,
        currency: payment.currency,
        status: 'succeeded',
        summary: { eventType: event.type },
      });

      await this.ordersService.confirmPaymentFromWebhook(
        payment.orderId.toString(),
      );
    } else if (event.type === 'payment.failed') {
      await this.paymentRepo.updateOne({
        filter: { _id: payment._id },
        update: { status: PaymentStatus.FAILED },
      });

      await this.orderRepo.updateOne({
        filter: { _id: payment.orderId },
        update: { paymentStatus: OrderPaymentStatus.FAILED },
      });

      await this.txRepo.create({
        paymentId: payment._id,
        orderId: payment.orderId,
        type: TransactionType.WEBHOOK_EVENT,
        providerEventId: event.eventId,
        amount: payment.amount,
        currency: payment.currency,
        status: 'failed',
        summary: { eventType: event.type },
      });
    }

    return { received: true, duplicate: false, eventId: event.eventId };
  }

  async getById(actor: IAuthenticatedUser, id: string) {
    const payment = await this.paymentRepo.findById({ id });
    if (!payment) throw new NotFoundException('Payment not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isOwner = payment.customerId.toString() === actor._id;
    const isPharmacy =
      Boolean(actor.pharmacyId) &&
      payment.pharmacyId.toString() === actor.pharmacyId;

    if (!isAdmin && !isOwner && !isPharmacy) {
      throw new ForbiddenException('Not authorized to view this payment');
    }
    return payment;
  }

  async listPayments(actor: IAuthenticatedUser, query: PaginationQueryDto) {
    const filter: Record<string, unknown> = {};
    if (actor.role === RoleSlug.CUSTOMER) {
      filter.customerId = new Types.ObjectId(actor._id);
    } else if (
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST
    ) {
      filter.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    }
    return this.paymentRepo.paginate({
      filter,
      populate: { path: 'orderId', select: 'orderNumber status totalAmount' },
      page: query.page,
      limit: query.limit,
    });
  }

  async refund(
    actor: IAuthenticatedUser,
    paymentId: string,
    dto: RefundPaymentDto,
  ) {
    const payment = await this.paymentRepo.findById({ id: paymentId });
    if (!payment) throw new NotFoundException('Payment not found');

    if (payment.status !== PaymentStatus.SUCCEEDED) {
      throw new BadRequestException('Only succeeded payments can be refunded');
    }

    const refundAmount = dto.amount ?? payment.amount;
    if (refundAmount > payment.amount - payment.refundAmount) {
      throw new BadRequestException('Refund amount exceeds remaining balance');
    }

    const gatewayRes = await this.gateway.issueRefund({
      providerIntentId: payment.providerIntentId || payment._id.toString(),
      amount: refundAmount,
      reason: dto.reason,
    });

    const nextRefundedTotal = payment.refundAmount + refundAmount;
    const nextStatus =
      nextRefundedTotal >= payment.amount
        ? PaymentStatus.REFUNDED
        : PaymentStatus.PARTIALLY_REFUNDED;

    const updated = await this.paymentRepo.findOneAndUpdate({
      filter: { _id: payment._id },
      update: {
        status: nextStatus,
        refundAmount: nextRefundedTotal,
        refundReason: dto.reason ?? 'Admin refund processed',
      },
    });

    await this.orderRepo.updateOne({
      filter: { _id: payment.orderId },
      update: { paymentStatus: OrderPaymentStatus.REFUNDED },
    });

    await this.txRepo.create({
      paymentId: payment._id,
      orderId: payment.orderId,
      type: TransactionType.REFUND,
      amount: refundAmount,
      currency: payment.currency,
      status: gatewayRes.status,
      summary: { refundId: gatewayRes.refundId, reason: dto.reason },
    });

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      pharmacyId: payment.pharmacyId.toString(),
      action: 'PAYMENT_REFUNDED',
      resource: 'payments',
      resourceId: payment._id.toString(),
      metadata: { refundAmount },
    });

    return updated;
  }
}
