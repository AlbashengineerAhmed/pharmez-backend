import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { CouponsService } from './coupons.service';
import {
  CreateCouponDto,
  UpdateCouponDto,
  ValidateCouponDto,
} from './dto/coupon.dto';

@ApiTags('Coupons')
@Controller('coupons')
export class CouponsController {
  constructor(private readonly couponsService: CouponsService) {}

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: list coupons' })
  @Get()
  list(@Query() query: PaginationQueryDto & { activeOnly?: boolean }) {
    return this.couponsService.list(query);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: create coupon' })
  @Post()
  create(@Body() dto: CreateCouponDto) {
    return this.couponsService.create(dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: update coupon' })
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCouponDto) {
    return this.couponsService.update(id, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: toggle coupon active flag' })
  @Patch(':id/toggle')
  toggle(@Param('id') id: string) {
    return this.couponsService.toggle(id);
  }

  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate coupon code and compute server-side discount' })
  @Post('validate')
  async validate(
    @User() user: IAuthenticatedUser,
    @Body() dto: ValidateCouponDto,
  ) {
    const { coupon, discountAmount } =
      await this.couponsService.validateAndComputeDiscount({
        code: dto.code,
        customerId: user._id,
        orderSubtotal: dto.orderSubtotal,
        pharmacyId: dto.pharmacyId,
      });

    return {
      valid: true,
      id: coupon._id.toString(),
      code: coupon.code,
      description: coupon.description ?? '',
      descriptionAr: coupon.descriptionAr ?? '',
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      minOrderAmount: coupon.minOrderAmount ?? 0,
      maxDiscountAmount: coupon.maxDiscountAmount,
      usageLimit: coupon.usageLimit ?? 1000,
      usedCount: coupon.usedCount ?? 0,
      expiresAt: coupon.expiresAt,
      isActive: coupon.isActive,
      discountAmount,
    };
  }
}
