import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

export interface CreatePaymentIntentInput {
  orderId: string;
  orderNumber: string;
  amount: number;
  currency: string;
  customerEmail: string;
  idempotencyKey: string;
}

export interface PaymentIntentResult {
  provider: string;
  providerIntentId: string;
  checkoutUrl: string;
  status: 'requires_action' | 'succeeded';
}

export interface VerifiedWebhookEvent {
  eventId: string;
  type: 'payment.succeeded' | 'payment.failed' | 'payment.refunded';
  providerIntentId: string;
  orderId: string;
  amount: number;
}

export interface IPaymentGateway {
  createPaymentIntent(
    input: CreatePaymentIntentInput,
  ): Promise<PaymentIntentResult>;
  verifyWebhookSignature(
    rawBody: Buffer | string,
    signatureHeader: string,
  ): VerifiedWebhookEvent;
  issueRefund(params: {
    providerIntentId: string;
    amount: number;
    reason?: string;
  }): Promise<{ refundId: string; status: 'refunded' }>;
}

@Injectable()
export class PaymentGatewayService implements IPaymentGateway {
  constructor(private readonly configService: ConfigService) {}

  async createPaymentIntent(
    input: CreatePaymentIntentInput,
  ): Promise<PaymentIntentResult> {
    const provider =
      this.configService.get<string>('payment.provider') || 'mock_hmac';
    const frontendUrl =
      this.configService.get<string>('frontendUrl') || 'http://localhost:3000';
    const providerIntentId = `pi_${provider}_${crypto
      .createHash('sha256')
      .update(`${input.orderId}:${input.idempotencyKey}`)
      .digest('hex')
      .slice(0, 24)}`;

    return {
      provider,
      providerIntentId,
      checkoutUrl: `${frontendUrl}/checkout?intent=${providerIntentId}&order=${input.orderNumber}`,
      status: 'requires_action',
    };
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    signatureHeader: string,
  ): VerifiedWebhookEvent {
    const secret =
      this.configService.get<string>('payment.webhookSecret') ||
      'dev-webhook-hmac-secret';

    if (!signatureHeader) {
      throw new UnauthorizedException('Missing webhook signature header');
    }

    const bodyString = Buffer.isBuffer(rawBody)
      ? rawBody.toString('utf8')
      : typeof rawBody === 'string'
        ? rawBody
        : JSON.stringify(rawBody);

    const expectedHmac = crypto
      .createHmac('sha256', secret)
      .update(bodyString)
      .digest('hex');

    const providedHex = signatureHeader.replace(/^sha256=/i, '').trim();
    const providedBuf = Buffer.from(providedHex, 'utf8');
    const expectedBuf = Buffer.from(expectedHmac, 'utf8');

    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new UnauthorizedException('Invalid payment webhook signature');
    }

    const parsed = JSON.parse(bodyString) as Partial<VerifiedWebhookEvent>;
    if (!parsed.eventId || !parsed.type || !parsed.orderId) {
      throw new BadRequestException('Malformed payment webhook payload');
    }

    return {
      eventId: parsed.eventId,
      type: parsed.type,
      providerIntentId: parsed.providerIntentId || '',
      orderId: parsed.orderId,
      amount: Number(parsed.amount || 0),
    };
  }

  signTestWebhookPayload(payload: object): string {
    const secret =
      this.configService.get<string>('payment.webhookSecret') ||
      'dev-webhook-hmac-secret';
    return crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(payload))
      .digest('hex');
  }

  async issueRefund(_params: {
    providerIntentId: string;
    amount: number;
    reason?: string;
  }): Promise<{ refundId: string; status: 'refunded' }> {
    return {
      refundId: `re_${crypto.randomBytes(10).toString('hex')}`,
      status: 'refunded',
    };
  }
}
