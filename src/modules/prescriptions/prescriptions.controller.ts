import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { PrescriptionStatus } from '../../DB/model/Prescription.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  CreatePrescriptionDto,
  ReviewPrescriptionDto,
} from './dto/prescription.dto';
import { PrescriptionsService } from './prescriptions.service';

@ApiTags('Prescriptions')
@Controller('prescriptions')
export class PrescriptionsController {
  constructor(private readonly prescriptionsService: PrescriptionsService) {}

  @Auth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Upload private prescription for pharmacy review' })
  @Post()
  create(
    @User() actor: IAuthenticatedUser,
    @Body() dto: CreatePrescriptionDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.prescriptionsService.create(actor, dto, file);
  }

  @Auth()
  @ApiOperation({ summary: 'List prescriptions strictly scoped to customer/pharmacy/admin' })
  @Get()
  list(
    @User() actor: IAuthenticatedUser,
    @Query() query: PaginationQueryDto & { status?: PrescriptionStatus },
  ) {
    return this.prescriptionsService.list(actor, query);
  }

  @Auth()
  @ApiOperation({ summary: 'Get authorized temporary signed URL for prescription document' })
  @Get(':id/signed-url')
  getSignedUrl(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.prescriptionsService.getSignedDownloadUrl(actor, id);
  }

  @Auth([RoleSlug.PHARMACIST, RoleSlug.PHARMACY_OWNER, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Pharmacist review: approve/reject prescription with notes' })
  @Patch(':id/review')
  review(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewPrescriptionDto,
  ) {
    return this.prescriptionsService.review(actor, id, dto);
  }
}
