import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import {
  CreateSellerPayoutDto,
  ListSellerPayoutsQueryDto,
  PreviewSellerPayoutQueryDto,
} from './dto/seller-payout.dto';
import { SellerPayoutsService } from './seller-payouts.service';

type RequestWithUser = Request & { user?: AuthenticatedUser };

@Controller('seller-payouts')
@RequirePermissions('sales.sale.authorize')
export class SellerPayoutsController {
  constructor(private readonly sellerPayoutsService: SellerPayoutsService) {}

  @Get('preview')
  preview(@Query() query: PreviewSellerPayoutQueryDto) {
    return this.sellerPayoutsService.preview(query);
  }

  @Post()
  create(
    @Body() dto: CreateSellerPayoutDto,
    @Req() req: RequestWithUser,
  ) {
    const actorUserId = req.user?.id ?? '';
    return this.sellerPayoutsService.createPayout(dto, actorUserId);
  }

  @Get()
  findAll(@Query() query: ListSellerPayoutsQueryDto) {
    return this.sellerPayoutsService.findAll(query);
  }

  @Get('export')
  async exportSellerPayouts(
    @Query() query: ListSellerPayoutsQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.sellerPayoutsService.exportSellerPayouts(query),
    );
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellerPayoutsService.findOne(id);
  }
}