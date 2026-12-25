import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiSupportService } from './ai-support.service';

class ClassifySupportDto {
  @IsString()
  @MaxLength(3000)
  text: string;

  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';
}

class SummarizeSupportDto {
  @IsString()
  @MaxLength(300)
  subject: string;

  @IsArray()
  @IsString({ each: true })
  messages: string[];

  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';
}

@ApiTags('AI Support')
@Controller('ai/support')
export class AiSupportController {
  constructor(private readonly supportService: AiSupportService) {}

  @Post('classify')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @ApiOperation({ summary: 'Classify customer complaint or support intent' })
  classify(
    @User() actor: IAuthenticatedUser,
    @Body() dto: ClassifySupportDto,
  ) {
    return this.supportService.classify(actor, dto);
  }

  @Post('summarize')
  @UseGuards(AiQuotaGuard)
  @Auth([
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
    RoleSlug.SUPPORT_AGENT,
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.PHARMACIST,
  ])
  @ApiOperation({ summary: 'Summarize support ticket and draft human-reviewed reply' })
  summarize(
    @User() actor: IAuthenticatedUser,
    @Body() dto: SummarizeSupportDto,
  ) {
    return this.supportService.summarizeAndDraftReply(actor, dto);
  }
}
