import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiAnalyticsService } from './ai-analytics.service';

class GenerateAiReportDto {
  @IsOptional()
  @IsIn(['pharmacy', 'platform'])
  scope?: 'pharmacy' | 'platform';

  @IsIn(['daily', 'weekly', 'monthly', 'custom'])
  period: 'daily' | 'weekly' | 'monthly' | 'custom';

  @IsOptional()
  @IsString()
  fromDate?: string;

  @IsOptional()
  @IsString()
  toDate?: string;

  @IsOptional()
  @IsString()
  pharmacyId?: string;

  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';
}

@ApiTags('AI Analytics & Reports')
@Controller('ai/reports')
export class AiAnalyticsController {
  constructor(private readonly analyticsService: AiAnalyticsService) {}

  @Post('generate')
  @UseGuards(AiQuotaGuard)
  @Auth([
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.PHARMACIST,
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
  ])
  @ApiOperation({ summary: 'Generate grounded AI analytics report' })
  generate(
    @User() actor: IAuthenticatedUser,
    @Body() dto: GenerateAiReportDto,
  ) {
    return this.analyticsService.generateReport(actor, dto);
  }

  @Get()
  @Auth([
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.PHARMACIST,
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
  ])
  @ApiOperation({ summary: 'List generated AI reports scoped to tenant/role' })
  list(
    @User() actor: IAuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.analyticsService.listReports(
      actor,
      Number(page) || 1,
      Number(limit) || 20,
    );
  }

  @Get(':id')
  @Auth([
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.PHARMACIST,
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
  ])
  @ApiOperation({ summary: 'Get a single AI report by ID' })
  getById(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.analyticsService.getReportById(actor, id);
  }
}
