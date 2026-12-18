import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import { AdjustStockDto, InventoryStockQueryDto } from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@ApiTags('inventario')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('stock')
  @RequirePermissions('inventory.stock.read')
  @ApiOperation({ summary: 'Lista existencias por almacén y variante.' })
  findStock(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: InventoryStockQueryDto,
  ) {
    return this.inventoryService.findStock(user, query);
  }

  @Get('stock/export')
  @RequirePermissions('inventory.stock.read')
  @ApiOperation({ summary: 'Exporta las existencias de inventario a Excel.' })
  async exportStock(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: InventoryStockQueryDto,
    @Res() response: Response,
  ) {
    const result = await this.inventoryService.exportStock(user, query);
    sendExcelResponse(response, result);
  }

  @Get('stock/low-stock')
  @RequirePermissions('inventory.stock.read')
  @ApiOperation({
    summary: 'Resumen de productos con stock disponible menor a 5 unidades.',
  })
  findLowStock(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: InventoryStockQueryDto,
  ) {
    return this.inventoryService.findLowStock(user, query);
  }

  @Post('stock/adjustments')
  @RequirePermissions('inventory.adjustment.create')
  @ApiOperation({
    summary: 'Registra una entrada o salida manual de inventario con auditoría.',
  })
  @ApiResponse({ status: 201, description: 'Stock ajustado y movimiento registrado.' })
  adjustStock(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AdjustStockDto,
    @Req() request: Request,
  ) {
    return this.inventoryService.adjustStock(user, dto, requestMeta(request));
  }
}
