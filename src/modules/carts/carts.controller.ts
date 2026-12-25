import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser } from '../../common/types';
import { CartsService } from './carts.service';
import {
  AddCartItemDto,
  ApplyCartCouponDto,
  UpdateCartItemDto,
} from './dto/cart.dto';

@ApiTags('Carts')
@Controller('cart')
export class CartsController {
  constructor(private readonly cartsService: CartsService) {}

  @Auth()
  @ApiOperation({ summary: 'Retrieve current customer single-pharmacy cart with server prices' })
  @Get()
  getCart(@User() user: IAuthenticatedUser) {
    return this.cartsService.getCart(user._id);
  }

  @Auth()
  @ApiOperation({ summary: 'Add medicine item to cart (enforces single-pharmacy MVP isolation)' })
  @Post('items')
  addItem(@User() user: IAuthenticatedUser, @Body() dto: AddCartItemDto) {
    return this.cartsService.addItem(user._id, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'Update cart item quantity' })
  @Patch('items/:medicineId')
  updateQuantity(
    @User() user: IAuthenticatedUser,
    @Param('medicineId') medicineId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.cartsService.updateItemQuantity(user._id, medicineId, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'Remove item from cart' })
  @Delete('items/:medicineId')
  removeItem(
    @User() user: IAuthenticatedUser,
    @Param('medicineId') medicineId: string,
  ) {
    return this.cartsService.removeItem(user._id, medicineId);
  }

  @Auth()
  @ApiOperation({ summary: 'Apply or remove coupon on cart' })
  @Patch('coupon')
  setCoupon(
    @User() user: IAuthenticatedUser,
    @Body() dto: ApplyCartCouponDto,
  ) {
    return this.cartsService.setCoupon(user._id, dto.couponCode);
  }

  @Auth()
  @ApiOperation({ summary: 'Clear customer cart' })
  @Delete()
  clear(@User() user: IAuthenticatedUser) {
    return this.cartsService.clearCart(user._id);
  }
}
