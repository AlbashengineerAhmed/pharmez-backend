import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { PaymentGatewayService } from '../../common/service/payment-gateway.service';
import { PaymentsService } from './payments.service';
import { PaymentStatus } from '../../DB/model/Payment.model';

describe('PaymentsService Webhook Signature & Idempotency', () => {
  let gateway: PaymentGatewayService;
  let paymentsService: PaymentsService;

  const mockPaymentRepo = { findOne: jest.fn(), updateOne: jest.fn() };
  const mockTxRepo = { findOne: jest.fn(), create: jest.fn() };
  const mockOrderRepo = { updateOne: jest.fn() };
  const mockOrdersService = { confirmPaymentFromWebhook: jest.fn() };
  const mockAudit = { log: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    const config = new ConfigService({
      payment: {
        provider: 'mock_hmac',
        webhookSecret: 'unit-test-webhook-secret',
      },
    });
    gateway = new PaymentGatewayService(config);
    paymentsService = new PaymentsService(
      mockPaymentRepo as never,
      mockTxRepo as never,
      mockOrderRepo as never,
      gateway,
      mockOrdersService as never,
      mockAudit as never,
    );
  });

  it('rejects tampered webhook HMAC signatures', async () => {
    const payload = JSON.stringify({
      eventId: 'evt_1',
      type: 'payment.succeeded',
      orderId: new Types.ObjectId().toString(),
      amount: 200,
    });

    await expect(
      paymentsService.handleWebhook(payload, 'invalid-signature'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('processes valid webhook once and ignores duplicate deliveries idempotently', async () => {
    const orderId = new Types.ObjectId();
    const paymentId = new Types.ObjectId();
    const bodyObj = {
      eventId: 'evt_unique_999',
      type: 'payment.succeeded',
      providerIntentId: 'pi_mock_123',
      orderId: orderId.toString(),
      amount: 245,
    };
    const raw = JSON.stringify(bodyObj);
    const sig = gateway.signTestWebhookPayload(bodyObj);

    mockTxRepo.findOne.mockResolvedValueOnce(null);
    mockPaymentRepo.findOne.mockResolvedValueOnce({
      _id: paymentId,
      orderId,
      amount: 245,
      currency: 'EGP',
      status: PaymentStatus.REQUIRES_ACTION,
    });

    const first = await paymentsService.handleWebhook(raw, sig);
    expect(first).toEqual({
      received: true,
      duplicate: false,
      eventId: 'evt_unique_999',
    });
    expect(mockOrdersService.confirmPaymentFromWebhook).toHaveBeenCalledTimes(
      1,
    );

    // Duplicate delivery with same providerEventId
    mockTxRepo.findOne.mockResolvedValueOnce({ _id: new Types.ObjectId() });
    const second = await paymentsService.handleWebhook(raw, sig);
    expect(second).toEqual({
      received: true,
      duplicate: true,
      eventId: 'evt_unique_999',
    });
    expect(mockOrdersService.confirmPaymentFromWebhook).toHaveBeenCalledTimes(
      1,
    );
  });
});
