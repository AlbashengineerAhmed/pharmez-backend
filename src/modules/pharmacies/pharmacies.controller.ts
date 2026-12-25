import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AdminPharmacyStatusDto,
  ListPharmaciesQueryDto,
  NearbyPharmaciesQueryDto,
  UpdatePharmacyProfileDto,
} from './dto/pharmacy.dto';
import { PharmaciesService } from './pharmacies.service';

@ApiTags('Pharmacies')
@Controller('pharmacies')
export class PharmaciesController {
  constructor(private readonly pharmaciesService: PharmaciesService) {}

  @ApiOperation({ summary: 'List approved active pharmacies (public storefront)' })
  @Get()
  listPublic(@Query() query: ListPharmaciesQueryDto) {
    return this.pharmaciesService.listPublic(query);
  }

  @ApiOperation({ summary: 'Find nearby active pharmacies using 2dsphere geo index' })
  @Get('nearby')
  findNearby(@Query() query: NearbyPharmaciesQueryDto) {
    return this.pharmaciesService.findNearby(query);
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'Get authenticated employee assigned pharmacy profile' })
  @Get('me')
  getMyPharmacy(@User() user: IAuthenticatedUser) {
    return this.pharmaciesService.getMyPharmacy(user);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: list all pharmacies including inactive' })
  @Get('admin/all')
  adminListAll(@Query() query: ListPharmaciesQueryDto) {
    return this.pharmaciesService.adminListAll(query);
  }

  @ApiOperation({ summary: 'Get active pharmacy details by slug or ObjectId' })
  @Get(':slugOrId')
  findBySlug(@Param('slugOrId') slugOrId: string) {
    return this.pharmaciesService.findPublicBySlugOrId(slugOrId);
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'Update pharmacy profile, working hours & delivery fees' })
  @Patch(':pharmacyId')
  updateProfile(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Body() dto: UpdatePharmacyProfileDto,
  ) {
    return this.pharmaciesService.updatePharmacyProfile(actor, pharmacyId, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: toggle pharmacy active/approved status' })
  @Patch(':pharmacyId/status')
  adminStatus(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Body() dto: AdminPharmacyStatusDto,
  ) {
    return this.pharmaciesService.adminUpdateStatus(actor, pharmacyId, dto);
  }
}
