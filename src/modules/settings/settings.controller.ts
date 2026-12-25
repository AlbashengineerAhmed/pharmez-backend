import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { RoleSlug } from '../../common/types';
import { UpdatePlatformSettingsDto } from './dto/setting.dto';
import { SettingsService } from './settings.service';

@ApiTags('Settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @ApiOperation({ summary: 'Get public platform banners, service areas & delivery defaults' })
  @Get('public')
  async getPublic() {
    const s = await this.settingsService.getPlatformSettings();
    return {
      platformName: s.platformName,
      defaultCurrency: s.defaultCurrency,
      defaultDeliveryFee: s.defaultDeliveryFee,
      codGlobalEnabled: s.codGlobalEnabled,
      banners: s.banners.filter((b) => b.isActive),
      serviceAreas: s.serviceAreas.filter((a) => a.isActive),
    };
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: get complete system settings' })
  @Get()
  getAll() {
    return this.settingsService.getPlatformSettings();
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: update system settings, banners, and service areas' })
  @Patch()
  update(@Body() dto: UpdatePlatformSettingsDto) {
    return this.settingsService.updatePlatformSettings(dto);
  }
}
