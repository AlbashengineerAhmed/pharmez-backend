import { Module } from '@nestjs/common';
import { PharmacyStaffController } from './pharmacy-staff.controller';
import { PharmacyStaffService } from './pharmacy-staff.service';

@Module({
  controllers: [PharmacyStaffController],
  providers: [PharmacyStaffService],
  exports: [PharmacyStaffService],
})
export class PharmacyStaffModule {}
