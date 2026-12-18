import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import { WarehousesService } from './warehouses.service';
import {
  CreateWarehouseDto,
  UpdateWarehouseDto,
  UpdateWarehouseStatusDto,
  WarehouseQueryDto,
} from './dto/warehouse.dto';

@ApiTags('almacenes')
@ApiBearerAuth()
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Get()
  @RequirePermissions('warehouses.warehouse.read')
  @ApiOperation({ summary: 'Lista almacenes dentro del alcance del usuario' })
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: WarehouseQueryDto) {
    return this.warehousesService.findAll(user, query);
  }

  @Get('export')
  @RequirePermissions('warehouses.warehouse.read')
  @ApiOperation({ summary: 'Exporta el listado de almacenes a Excel' })
  async exportWarehouses(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: WarehouseQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.warehousesService.exportWarehouses(user, query),
    );
  }

  @Get(':id')
  @RequirePermissions('warehouses.warehouse.read')
  @ApiOperation({ summary: 'Obtiene un almacén por id' })
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.warehousesService.findById(user, id);
  }

  @Post()
  @RequirePermissions('warehouses.warehouse.create')
  @ApiOperation({ summary: 'Crea un almacén' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateWarehouseDto,
    @Req() request: Request,
  ) {
    return this.warehousesService.create(user, dto, requestMeta(request));
  }

  @Patch(':id')
  @RequirePermissions('warehouses.warehouse.update')
  @ApiOperation({ summary: 'Actualiza un almacén' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateWarehouseDto,
    @Req() request: Request,
  ) {
    return this.warehousesService.update(user, id, dto, requestMeta(request));
  }

  @Patch(':id/status')
  @RequirePermissions('warehouses.warehouse.update')
  @ApiOperation({ summary: 'Activa o desactiva un almacén' })
  changeStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateWarehouseStatusDto,
    @Req() request: Request,
  ) {
    return this.warehousesService.changeStatus(user, id, dto.isActive, requestMeta(request));
  }
}
