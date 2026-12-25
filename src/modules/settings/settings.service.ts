import { Injectable } from '@nestjs/common';
import { SettingRepositoryService } from '../../DB/repository/Setting.repository.service';
import { UpdatePlatformSettingsDto } from './dto/setting.dto';

@Injectable()
export class SettingsService {
  constructor(private readonly settingRepo: SettingRepositoryService) {}

  async getPlatformSettings() {
    let settings = await this.settingRepo.findOne({
      filter: { key: 'platform' },
    });
    if (!settings) {
      settings = await this.settingRepo.create({
        key: 'platform',
        platformName: 'Pharmez',
        defaultCurrency: 'EGP',
        defaultDeliveryFee: 25,
        codGlobalEnabled: true,
        taxRatePercent: 0,
        reservationTimeoutMinutes: 30,
        banners: [],
        serviceAreas: [
          { governorate: 'Cairo', city: 'Maadi', deliveryFee: 25, isActive: true },
          { governorate: 'Cairo', city: 'Zamalek', deliveryFee: 30, isActive: true },
          { governorate: 'Giza', city: 'Dokki', deliveryFee: 25, isActive: true },
        ],
      });
    }
    return settings;
  }

  async updatePlatformSettings(dto: UpdatePlatformSettingsDto) {
    await this.getPlatformSettings();
    const update: Record<string, unknown> = {};
    if (dto.platformName !== undefined) update.platformName = dto.platformName;
    if (dto.defaultCurrency !== undefined) update.defaultCurrency = dto.defaultCurrency;
    if (dto.defaultDeliveryFee !== undefined) {
      update.defaultDeliveryFee = dto.defaultDeliveryFee;
    }
    if (dto.codGlobalEnabled !== undefined) {
      update.codGlobalEnabled = dto.codGlobalEnabled;
    }
    if (dto.taxRatePercent !== undefined) update.taxRatePercent = dto.taxRatePercent;
    if (dto.reservationTimeoutMinutes !== undefined) {
      update.reservationTimeoutMinutes = dto.reservationTimeoutMinutes;
    }
    if (dto.banners !== undefined) {
      update.banners = dto.banners.map((b) => ({
        id: b.id,
        title: b.title,
        titleAr: b.titleAr ?? '',
        subtitle: b.subtitle ?? '',
        imageUrl: b.imageUrl ?? '',
        href: b.href ?? '/medicines',
        isActive: b.isActive ?? true,
      }));
    }
    if (dto.serviceAreas !== undefined) {
      update.serviceAreas = dto.serviceAreas.map((s) => ({
        governorate: s.governorate,
        city: s.city,
        deliveryFee: s.deliveryFee,
        isActive: s.isActive ?? true,
      }));
    }

    return this.settingRepo.findOneAndUpdate({
      filter: { key: 'platform' },
      update,
    });
  }
}
