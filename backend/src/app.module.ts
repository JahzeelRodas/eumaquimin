import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { APP_CONFIG_KEYS } from './config/app.config';
import { validateEnvironment } from './config/env.validation';

import { LoggerModule } from './common/logger/logger.module';
import { PrismaModule } from './database/prisma.module';

import { BranchScopeGuard } from './common/guards/branch-scope.guard';
import { CsrfGuard } from './common/guards/csrf.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { OriginGuard } from './common/guards/origin.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { SegregationOfDutiesGuard } from './common/guards/segregation-of-duties.guard';

import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { BranchesModule } from './modules/branches/branches.module';
import { CapitalModule } from './modules/capital/capital.module';
import { ConfigurationModule } from './modules/configuration/configuration.module';
import { CustomersModule } from './modules/customers/customers.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { HealthModule } from './modules/health/health.module';
import { IdempotencyInterceptor } from './modules/idempotency/idempotency.interceptor';
import { IdempotencyModule } from './modules/idempotency/idempotency.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { PartnersModule } from './modules/partners/partners.module';
import { ProductsModule } from './modules/products/products.module';
import { RolesModule } from './modules/roles/roles.module';
import { ReceiptsModule } from './modules/receipts/receipts.module';
import { SalesOrdersModule } from './modules/sales-orders/sales-orders.module';
import { PaymentQrAccountsModule } from './modules/payment-qr-accounts/payment-qr-accounts.module';
import { SellerPayoutsModule } from './modules/seller-payouts/seller-payouts.module';
import { SellerAttendanceModule } from './modules/sellers-attendance/seller-attendance.module';
import { SellersModule } from './modules/sellers/sellers.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { UsersModule } from './modules/users/users.module';
import { WarehousesModule } from './modules/warehouses/warehouses.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env.local', '.env'],
      validate: validateEnvironment,
    }),
    LoggerModule,
    PrismaModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: config.get<number>(APP_CONFIG_KEYS.rateLimitTtlMs) ?? 60_000,
            limit: config.get<number>(APP_CONFIG_KEYS.rateLimitLimit) ?? 300,
          },
        ],
      }),
    }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>(APP_CONFIG_KEYS.jwtSecret),
        signOptions: {
          algorithm: 'HS256',
          issuer: config.getOrThrow<string>(APP_CONFIG_KEYS.jwtIssuer),
          audience: config.getOrThrow<string>(APP_CONFIG_KEYS.jwtAudience),
        },
      }),
    }),
    AuditModule,
    BranchesModule,
    WarehousesModule,
    ProductsModule,
    InventoryModule,
    SellersModule,
    SellerAttendanceModule,
    PaymentQrAccountsModule,
    SellerPayoutsModule,
    ReceiptsModule,
    SalesOrdersModule,
    CustomersModule,
    DashboardModule,
    SuppliersModule,
    PartnersModule,
    CapitalModule,
    ConfigurationModule,
    RolesModule,
    UsersModule,
    EmployeesModule,
    AuthModule,
    IdempotencyModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: BranchScopeGuard },
    { provide: APP_GUARD, useClass: SegregationOfDutiesGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
  ],
})
export class AppModule {}