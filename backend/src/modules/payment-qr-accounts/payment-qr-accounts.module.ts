import { Module } from '@nestjs/common';

import { AuditModule } from '../audit/audit.module';
import { PaymentQrAccountsController } from './payment-qr-accounts.controller';
import { PaymentQrAccountsService } from './payment-qr-accounts.service';

@Module({
  imports: [AuditModule],
  controllers: [PaymentQrAccountsController],
  providers: [PaymentQrAccountsService],
  exports: [PaymentQrAccountsService],
})
export class PaymentQrAccountsModule {}
