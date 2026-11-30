import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SellersModule } from '../sellers/sellers.module';
import { SalesOrdersController } from './sales-orders.controller';
import { SalesOrdersService } from './sales-orders.service';

@Module({
  imports: [AuditModule, SellersModule],
  controllers: [SalesOrdersController],
  providers: [SalesOrdersService],
  exports: [SalesOrdersService],
})
export class SalesOrdersModule {}
