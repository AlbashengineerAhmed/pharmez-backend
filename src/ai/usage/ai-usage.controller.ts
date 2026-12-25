import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsOptional, IsString } from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiUsageService } from './ai-usage.service';

class UpdateFeatureSettingDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedRoles?: string[];
}

@ApiTags('AI Usage & Settings')
@Controller('ai')
export class AiUsageController {
  constructor(private readonly usageService: AiUsageService) {}

  @Get('usage')
  @Auth()
  @ApiOperation({ summary: 'Get AI token, audio, request, and quota usage' })
  getUsage(
    @User() actor: IAuthenticatedUser,
    @Query('scope') scope?: string,
  ) {
    return this.usageService.getUsageSummary(actor, scope);
  }

  @Get('settings')
  @Auth()
  @ApiOperation({ summary: 'Get AI feature settings and configured models' })
  getSettings(@User() actor: IAuthenticatedUser) {
    return this.usageService.getSettings(actor);
  }

  @Patch('settings/:featureKey')
  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Update AI feature settings (Admin only)' })
  updateSetting(
    @User() actor: IAuthenticatedUser,
    @Param('featureKey') featureKey: string,
    @Body() dto: UpdateFeatureSettingDto,
  ) {
    return this.usageService.updateFeatureSetting(actor, featureKey, dto);
  }
}
