import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { SellerPayoutsController } from './seller-payouts.controller';
import { SellerPayoutsService } from './seller-payouts.service';

@Module({
  imports: [PrismaModule],
  controllers: [SellerPayoutsController],
  providers: [SellerPayoutsService],
  exports: [SellerPayoutsService],
})
export class SellerPayoutsModule {}