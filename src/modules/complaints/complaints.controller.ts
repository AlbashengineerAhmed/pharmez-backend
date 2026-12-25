import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ComplaintStatus } from '../../DB/model/Complaint.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AssignComplaintDto,
  CreateComplaintDto,
  UpdateComplaintStatusDto,
} from './dto/complaint.dto';
import { ComplaintsService } from './complaints.service';

@ApiTags('Complaints')
@Controller('complaints')
export class ComplaintsController {
  constructor(private readonly complaintsService: ComplaintsService) {}

  @Auth()
  @ApiOperation({ summary: 'Submit complaint against an order/pharmacy' })
  @Post()
  create(@User() actor: IAuthenticatedUser, @Body() dto: CreateComplaintDto) {
    return this.complaintsService.create(actor, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'List complaints scoped by customer, pharmacy, support, or admin' })
  @Get()
  list(
    @User() actor: IAuthenticatedUser,
    @Query() query: PaginationQueryDto & { status?: ComplaintStatus },
  ) {
    return this.complaintsService.list(actor, query);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN, RoleSlug.SUPPORT_AGENT])
  @ApiOperation({ summary: 'Assign complaint to compliance/support handler' })
  @Patch(':id/assign')
  assign(@Param('id') id: string, @Body() dto: AssignComplaintDto) {
    return this.complaintsService.assign(id, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN, RoleSlug.SUPPORT_AGENT])
  @ApiOperation({ summary: 'Update complaint investigation status & resolution' })
  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateComplaintStatusDto,
  ) {
    return this.complaintsService.updateStatus(id, dto);
  }
}
