import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SellerAttendanceController } from './seller-attendance.controller';
import { SellerAttendanceService } from './seller-attendance.service';

@Module({
  imports: [AuditModule],
  controllers: [SellerAttendanceController],
  providers: [SellerAttendanceService],
  exports: [SellerAttendanceService],
})
export class SellerAttendanceModule {}
