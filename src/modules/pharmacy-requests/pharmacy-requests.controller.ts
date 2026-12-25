import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { PharmacyRequestStatus } from '../../DB/model/PharmacyRequest.model';
import {
  CreatePharmacyRequestDto,
  ReviewPharmacyRequestDto,
} from './dto/pharmacy-request.dto';
import { PharmacyRequestsService } from './pharmacy-requests.service';

@ApiTags('Pharmacy Requests')
@Controller('pharmacy-requests')
export class PharmacyRequestsController {
  constructor(private readonly requestsService: PharmacyRequestsService) {}

  @Auth()
  @ApiOperation({ summary: 'Submit a new pharmacy onboarding application with license' })
  @Post()
  submit(
    @User() actor: IAuthenticatedUser,
    @Body() dto: CreatePharmacyRequestDto,
  ) {
    return this.requestsService.submit(actor, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'List authenticated user submitted pharmacy requests' })
  @Get('my')
  listMy(@User() actor: IAuthenticatedUser) {
    return this.requestsService.listMyRequests(actor);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: review queue of pharmacy applications' })
  @Get()
  adminList(
    @User() actor: IAuthenticatedUser,
    @Query() query: PaginationQueryDto & { status?: PharmacyRequestStatus },
  ) {
    return this.requestsService.adminList(query, actor);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: approve (provisions pharmacy & owner) or reject application' })
  @Patch(':id/review')
  adminReview(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewPharmacyRequestDto,
  ) {
    return this.requestsService.adminReview(actor, id, dto);
  }
}
