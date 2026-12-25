import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  CreateTestOrderDto,
  UpdateTestOrderStatusDto,
} from './dto/test-order.dto';
import { TestOrdersService } from './test-orders.service';

@ApiTags('Test Orders')
@Controller('test-orders')
export class TestOrdersController {
  constructor(private readonly testOrdersService: TestOrdersService) {}

  @Auth()
  @ApiOperation({ summary: 'Book a medical test / home sample collection' })
  @Post()
  create(@User() actor: IAuthenticatedUser, @Body() dto: CreateTestOrderDto) {
    return this.testOrdersService.create(actor, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'List diagnostic test orders scoped by role' })
  @Get()
  list(@User() actor: IAuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.testOrdersService.list(actor, query);
  }

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Update diagnostic test order status and result key' })
  @Patch(':id/status')
  updateStatus(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateTestOrderStatusDto,
  ) {
    return this.testOrdersService.updateStatus(actor, id, dto);
  }
}
