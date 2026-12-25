import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { PharmacyRequestStatus } from '../../DB/model/PharmacyRequest.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { ReviewPharmacyRequestDto } from '../pharmacy-requests/dto/pharmacy-request.dto';
import { AdminService } from './admin.service';

@ApiTags('Admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin dashboard statistics & operational oversight' })
  @Get('dashboard')
  dashboard() {
    return this.adminService.getDashboardOverview();
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: list pending/reviewed pharmacy requests (delegates to domain)' })
  @Get('pharmacy-requests')
  pharmacyRequests(
    @User() actor: IAuthenticatedUser,
    @Query() query: PaginationQueryDto & { status?: PharmacyRequestStatus },
  ) {
    return this.adminService.listPharmacyRequests(actor, query);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: approve or reject pharmacy onboarding application' })
  @Patch('pharmacy-requests/:id/review')
  reviewPharmacyRequest(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewPharmacyRequestDto,
  ) {
    return this.adminService.reviewPharmacyRequest(actor, id, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: prescriptions compliance oversight' })
  @Get('prescriptions')
  prescriptions(
    @User() actor: IAuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.adminService.listPrescriptions(actor, query);
  }
}
