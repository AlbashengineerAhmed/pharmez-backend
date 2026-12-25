import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser } from '../../common/types';
import { OrderStatusHistoryService } from './order-status-history.service';

@ApiTags('Order Status History')
@Controller('orders/:orderId/history')
export class OrderStatusHistoryController {
  constructor(private readonly historyService: OrderStatusHistoryService) {}

  @Auth()
  @ApiOperation({ summary: 'Get order chronological status history timeline' })
  @Get()
  list(@User() actor: IAuthenticatedUser, @Param('orderId') orderId: string) {
    return this.historyService.listByOrder(actor, orderId);
  }
}
