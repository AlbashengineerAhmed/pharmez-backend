import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiPrescriptionService } from './ai-prescription.service';

class AnalyzePrescriptionDto {
  @IsOptional()
  @IsString()
  prescriptionId?: string;

  @IsOptional()
  @IsString()
  pharmacyId?: string;
}

class ReviewPrescriptionAnalysisDto {
  @IsIn(['approved_by_pharmacist', 'rejected_by_pharmacist'])
  decision: 'approved_by_pharmacist' | 'rejected_by_pharmacist';

  @IsString()
  @MaxLength(2000)
  notes: string;

  @IsOptional()
  @IsArray()
  editedItems?: unknown[];
}

class RequestClarificationDto {
  @IsString()
  @MaxLength(2000)
  note: string;
}

@ApiTags('AI Prescriptions')
@Controller('ai/prescriptions')
export class AiPrescriptionController {
  constructor(private readonly rxService: AiPrescriptionService) { }

  @Post('analyze')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Analyze a private prescription image or PDF (draft only)' })
  analyze(
    @User() actor: IAuthenticatedUser,
    @Body() dto: AnalyzePrescriptionDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.rxService.analyzePrescription(actor, {
      prescriptionId: dto.prescriptionId,
      pharmacyId: dto.pharmacyId,
      file,
    });
  }

  @Get(':id')
  @Auth()
  @ApiOperation({ summary: 'Get prescription AI extraction draft with signed preview URL' })
  getOne(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.rxService.getAnalysis(actor, id);
  }

  @Post(':id/review')
  @Auth([
    RoleSlug.PHARMACIST,
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
  ])
  @ApiOperation({ summary: 'Pharmacist review: approve or reject prescription' })
  review(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewPrescriptionAnalysisDto,
  ) {
    return this.rxService.reviewAnalysis(actor, id, dto);
  }

  @Post(':id/request-clarification')
  @Auth([
    RoleSlug.PHARMACIST,
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
  ])
  @ApiOperation({ summary: 'Request clarification on an unclear prescription' })
  requestClarification(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RequestClarificationDto,
  ) {
    return this.rxService.requestClarification(actor, id, dto.note);
  }
}
