import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiContentService } from './ai-content.service';

class GenerateProductDescriptionDto {
  @IsOptional()
  @IsString()
  medicineId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  genericName?: string;

  @IsOptional()
  @IsString()
  dosageForm?: string;

  @IsOptional()
  @IsString()
  strength?: string;

  @IsOptional()
  @IsString()
  packSize?: string;

  @IsIn(['ar', 'en', 'ar-EG'])
  targetLanguage: 'ar' | 'en' | 'ar-EG';
}

class TranslateContentDto {
  @IsString()
  @MaxLength(4000)
  text: string;

  @IsIn(['ar', 'en'])
  sourceLanguage: 'ar' | 'en';

  @IsIn(['ar', 'en'])
  targetLanguage: 'ar' | 'en';
}

@ApiTags('AI Product Content')
@Controller('ai/content')
export class AiContentController {
  constructor(private readonly contentService: AiContentService) {}

  @Post('product-description')
  @UseGuards(AiQuotaGuard)
  @Auth([
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.PHARMACIST,
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
  ])
  @ApiOperation({ summary: 'Generate factual Arabic/English product description draft' })
  generateDescription(
    @User() actor: IAuthenticatedUser,
    @Body() dto: GenerateProductDescriptionDto,
  ) {
    return this.contentService.generateProductDescription(actor, dto);
  }

  @Post('translate')
  @UseGuards(AiQuotaGuard)
  @Auth([
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.PHARMACIST,
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
  ])
  @ApiOperation({ summary: 'Translate pharmacy product or category text' })
  translate(
    @User() actor: IAuthenticatedUser,
    @Body() dto: TranslateContentDto,
  ) {
    return this.contentService.translateContent(actor, dto);
  }
}
