import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { IdempotencyCleanupService } from './idempotency-cleanup.service';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { IdempotencyService } from './idempotency.service';

@Module({
  imports: [AuditModule],
  providers: [IdempotencyService, IdempotencyInterceptor, IdempotencyCleanupService],
  exports: [IdempotencyService, IdempotencyInterceptor],
})
export class IdempotencyModule {}
