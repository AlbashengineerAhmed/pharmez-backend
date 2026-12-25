import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { SkipEnvelope } from '../../common/interceptors/response.interceptor';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Pharmacy sales, orders & inventory summary report' })
  @Get('pharmacy')
  pharmacyReport(
    @User() actor: IAuthenticatedUser,
    @Query('pharmacyId') pharmacyId?: string,
  ) {
    return this.reportsService.getPharmacyReport(actor, pharmacyId);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin platform analytics & GMV report' })
  @Get('admin')
  platformReport() {
    return this.reportsService.getPlatformReport();
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @SkipEnvelope()
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="pharmez-orders-report.csv"')
  @ApiOperation({ summary: 'Admin CSV export of platform orders' })
  @Get('admin/export')
  exportCsv() {
    return this.reportsService.exportOrdersCsv();
  }
}
