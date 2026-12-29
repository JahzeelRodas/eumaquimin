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
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import {
  CreateSellerPayoutDto,
  ListSellerPayoutsQueryDto,
  PreviewSellerPayoutQueryDto,
} from './dto/seller-payout.dto';
import { SellerPayoutsService } from './seller-payouts.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@ApiTags('seller-payouts')
@ApiBearerAuth()
@Controller('seller-payouts')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
export class SellerPayoutsController {
  constructor(private readonly sellerPayoutsService: SellerPayoutsService) {}

  @Get('preview')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Previsualizar liquidación de comisiones a vendedor por período.' })
  preview(@Query() query: PreviewSellerPayoutQueryDto) {
    return this.sellerPayoutsService.preview(query);
  }

  @Get('export')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Exportar liquidaciones a vendedores a Excel.' })
  async exportPayouts(
    @Query() query: ListSellerPayoutsQueryDto,
    @Res() response: Response,
  ) {
    const result = await this.sellerPayoutsService.exportSellerPayouts(query);
    sendExcelResponse(response, result);
  }

  @Get()
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Listar liquidaciones a vendedores.' })
  findAll(@Query() query: ListSellerPayoutsQueryDto) {
    return this.sellerPayoutsService.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Consultar una liquidación a vendedor por ID.' })
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.sellerPayoutsService.findOne(id);
  }

  @Post()
  @RequirePermissions('sales.sale.authorize')
  @ApiOperation({ summary: 'Registrar y liquidar comisiones de ventas confirmadas a un vendedor.' })
  create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateSellerPayoutDto,
  ) {
    return this.sellerPayoutsService.createPayout(dto, req.user.id);
  }
}
