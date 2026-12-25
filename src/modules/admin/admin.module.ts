import { Module } from '@nestjs/common';
import { PharmacyRequestsModule } from '../pharmacy-requests/pharmacy-requests.module';
import { PrescriptionsModule } from '../prescriptions/prescriptions.module';
import { ReportsModule } from '../reports/reports.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  imports: [ReportsModule, PharmacyRequestsModule, PrescriptionsModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
