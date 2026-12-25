import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { configuration } from './config/configuration';
import { DatabaseModule } from './DB/database.module';
import { CommonModule } from './common/common.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { PrivilegesModule } from './modules/privileges/privileges.module';
import { RolesModule } from './modules/roles/roles.module';
import { UsersModule } from './modules/users/users.module';
import { AuthModule } from './modules/auth/auth.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { PharmaciesModule } from './modules/pharmacies/pharmacies.module';
import { PharmacyRequestsModule } from './modules/pharmacy-requests/pharmacy-requests.module';
import { PharmacyStaffModule } from './modules/pharmacy-staff/pharmacy-staff.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { BrandsModule } from './modules/brands/brands.module';
import { MedicinesModule } from './modules/medicines/medicines.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { InventoryMovementsModule } from './modules/inventory-movements/inventory-movements.module';
import { CouponsModule } from './modules/coupons/coupons.module';
import { OffersModule } from './modules/offers/offers.module';
import { CartsModule } from './modules/carts/carts.module';
import { OrderStatusHistoryModule } from './modules/order-status-history/order-status-history.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PrescriptionsModule } from './modules/prescriptions/prescriptions.module';
import { MedicalModule } from './modules/medical/medical.module';
import { TestsModule } from './modules/tests/tests.module';
import { TestOrdersModule } from './modules/test-orders/test-orders.module';
import { ChatsModule } from './modules/chats/chats.module';
import { MessagesModule } from './modules/messages/messages.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { ComplaintsModule } from './modules/complaints/complaints.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { DeliveryModule } from './modules/delivery/delivery.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SettingsModule } from './modules/settings/settings.module';
import { AdminModule } from './modules/admin/admin.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { AiModule } from './ai/ai.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';

export function buildMongooseOptions(config: ConfigService) {
  return {
    uri:
      config.get<string>('mongodbUri') ||
      'mongodb://127.0.0.1:27017/pharmez_dev',
    maxPoolSize: 50,
    serverSelectionTimeoutMS: 5_000,
    socketTimeoutMS: 45_000,
    // Keep autoIndex enabled until a dedicated production index deployment step exists
  };
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildMongooseOptions,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 120,
      },
    ]),
    ScheduleModule.forRoot(),
    DatabaseModule,
    CommonModule,
    AuditLogsModule,
    PrivilegesModule,
    RolesModule,
    UsersModule,
    AuthModule,
    UploadsModule,
    PharmaciesModule,
    PharmacyRequestsModule,
    PharmacyStaffModule,
    CategoriesModule,
    BrandsModule,
    MedicinesModule,
    InventoryModule,
    InventoryMovementsModule,
    CouponsModule,
    OffersModule,
    CartsModule,
    OrderStatusHistoryModule,
    OrdersModule,
    PaymentsModule,
    PrescriptionsModule,
    MedicalModule,
    TestsModule,
    TestOrdersModule,
    ChatsModule,
    MessagesModule,
    NotificationsModule,
    ReviewsModule,
    ComplaintsModule,
    TicketsModule,
    DeliveryModule,
    ReportsModule,
    SettingsModule,
    AdminModule,
    JobsModule,
    AiModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule { }
