import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthGuard } from './guard/auth.guard';
import { RoleGuard } from './guard/role.guard';
import { PermissionGuard } from './guard/permission.guard';
import { PharmacyTenantGuard } from './guard/pharmacy-tenant.guard';
import { HashSecurity } from './security/hash.security';
import { TokenService } from './service/token.service';
import { StorageService } from './service/storage.service';
import { PaymentGatewayService } from './service/payment-gateway.service';
import { NotificationProviderService } from './service/notification-provider.service';
import { LoggingInterceptor } from './interceptors/logging.interceptor';
import { ResponseInterceptor } from './interceptors/response.interceptor';
import { AllExceptionsFilter } from './filters/all-exceptions.filter';

@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [
    HashSecurity,
    TokenService,
    StorageService,
    PaymentGatewayService,
    NotificationProviderService,
    AuthGuard,
    RoleGuard,
    PermissionGuard,
    PharmacyTenantGuard,
    LoggingInterceptor,
    ResponseInterceptor,
    AllExceptionsFilter,
  ],
  exports: [
    JwtModule,
    HashSecurity,
    TokenService,
    StorageService,
    PaymentGatewayService,
    NotificationProviderService,
    AuthGuard,
    RoleGuard,
    PermissionGuard,
    PharmacyTenantGuard,
    LoggingInterceptor,
    ResponseInterceptor,
    AllExceptionsFilter,
  ],
})
export class CommonModule {}
