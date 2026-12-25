import {
  Body,
  Controller,
  Delete,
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
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { CreateOfferDto, UpdateOfferDto } from './dto/offer.dto';
import { OffersService } from './offers.service';

@ApiTags('Offers')
@Controller('offers')
export class OffersController {
  constructor(private readonly offersService: OffersService) { }

  @ApiOperation({ summary: 'List active promotional pharmacy & platform offers' })
  @Get()
  list(
    @Query()
    query: PaginationQueryDto & { pharmacyId?: string; includeInactive?: boolean },
  ) {
    return this.offersService.listPublic(query);
  }

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Create offer (pharmacy-scoped or admin global)' })
  @Post()
  create(@User() actor: IAuthenticatedUser, @Body() dto: CreateOfferDto) {
    return this.offersService.create(actor, dto);
  }

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Update promotional offer' })
  @Patch(':id')
  update(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateOfferDto,
  ) {
    return this.offersService.update(actor, id, dto);
  }

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Toggle promotional offer active state' })
  @Patch(':id/toggle')
  toggle(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.offersService.toggle(actor, id);
  }

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Soft delete promotional offer' })
  @Delete(':id')
  remove(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.offersService.remove(actor, id);
  }
}
