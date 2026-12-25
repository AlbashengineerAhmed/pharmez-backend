import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  RefundPaymentDto,
  StartPaymentCheckoutDto,
} from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Auth()
  @ApiOperation({ summary: 'Start payment gateway checkout intent with idempotency key' })
  @Post('checkout')
  startCheckout(
    @User() actor: IAuthenticatedUser,
    @Body() dto: StartPaymentCheckoutDto,
  ) {
    return this.paymentsService.startCheckout(actor, dto);
  }

  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Local dev helper (non-production mock_hmac only): trigger signed webhook confirmation',
  })
  @Post(':orderId/dev-confirm')
  devConfirm(
    @User() actor: IAuthenticatedUser,
    @Param('orderId') orderId: string,
  ) {
    return this.paymentsService.devConfirmMockPayment(actor, orderId);
  }

  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verified server-to-server payment webhook endpoint (HMAC signed)' })
  @Post('webhook')
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-webhook-signature') xWebhookSig: string,
    @Headers('stripe-signature') stripeSig: string,
  ) {
    const sig = xWebhookSig || stripeSig || '';
    const payload = req.rawBody ?? req.body;
    return this.paymentsService.handleWebhook(payload, sig);
  }

  @Auth()
  @ApiOperation({ summary: 'List payment history scoped to user, pharmacy, or admin' })
  @Get()
  list(@User() actor: IAuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.paymentsService.listPayments(actor, query);
  }

  @Auth()
  @ApiOperation({ summary: 'Get payment details by ID' })
  @Get(':id')
  getById(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.paymentsService.getById(actor, id);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: issue payment refund and log transaction' })
  @Post(':id/refund')
  refund(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RefundPaymentDto,
  ) {
    return this.paymentsService.refund(actor, id, dto);
  }
}
