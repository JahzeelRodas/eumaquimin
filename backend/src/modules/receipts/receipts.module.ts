import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ReceiptsController } from './receipt.controller';
import { ReceiptService } from './receipt.service';

@Module({
  imports: [PrismaModule],
  controllers: [ReceiptsController],
  providers: [ReceiptService],
  exports: [ReceiptService],
})
export class ReceiptsModule {}