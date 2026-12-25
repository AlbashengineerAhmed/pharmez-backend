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
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  InvitePharmacyStaffDto,
  UpdatePharmacyStaffDto,
} from './dto/pharmacy-staff.dto';
import { PharmacyStaffService } from './pharmacy-staff.service';

@ApiTags('Pharmacy Staff')
@Controller('pharmacies/:pharmacyId/staff')
export class PharmacyStaffController {
  constructor(private readonly staffService: PharmacyStaffService) {}

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'List pharmacy employees and permissions (tenant-scoped)' })
  @Get()
  list(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
  ) {
    return this.staffService.listForPharmacy(actor, pharmacyId);
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'Invite or assign pharmacist/assistant to pharmacy' })
  @Post()
  invite(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Body() dto: InvitePharmacyStaffDto,
  ) {
    return this.staffService.inviteOrAssign(actor, pharmacyId, dto);
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'Update staff member permissions or active status' })
  @Patch(':staffId')
  update(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Param('staffId') staffId: string,
    @Body() dto: UpdatePharmacyStaffDto,
  ) {
    return this.staffService.updateStaff(actor, pharmacyId, staffId, dto);
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'Remove staff member from pharmacy' })
  @Delete(':staffId')
  remove(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Param('staffId') staffId: string,
  ) {
    return this.staffService.removeStaff(actor, pharmacyId, staffId);
  }
}
