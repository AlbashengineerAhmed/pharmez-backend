import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { OrderStatus } from '../../DB/model/Order.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  CancelOrderDto,
  CreateOrderDto,
  UpdateOrderStatusDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Auth()
  @ApiOperation({ summary: 'Place order from customer cart with atomic stock reservation & server pricing' })
  @Post()
  create(@User() actor: IAuthenticatedUser, @Body() dto: CreateOrderDto) {
    return this.ordersService.createFromCart(actor, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'List orders scoped to authenticated role (customer/pharmacy/delivery/admin)' })
  @Get()
  list(
    @User() actor: IAuthenticatedUser,
    @Query()
    query: PaginationQueryDto & { status?: OrderStatus; pharmacyId?: string },
  ) {
    return this.ordersService.listOrders(actor, query);
  }

  @Auth()
  @ApiOperation({ summary: 'Get single order details with strict object-level authorization' })
  @Get(':id')
  findOne(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.ordersService.findOrderById(actor, id);
  }

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Accept, reject, or advance order preparation status' })
  @Patch(':id/status')
  updateStatus(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.transitionStatus(actor, id, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'Cancel eligible order and release/restock inventory' })
  @Patch(':id/cancel')
  cancel(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CancelOrderDto,
  ) {
    return this.ordersService.cancelOrderByCustomer(actor, id, dto);
  }
}
