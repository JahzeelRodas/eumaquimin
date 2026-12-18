import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import { SellersService } from './sellers.service';
import {
  CreateSellerDto,
  SellerQueryDto,
  UpdateSellerBranchesDto,
  UpdateSellerDto,
} from './dto/seller.dto';

@ApiTags('vendedores')
@ApiBearerAuth()
@Controller('sellers')
export class SellersController {
  constructor(private readonly sellersService: SellersService) {}

  @Get()
  @RequirePermissions('sellers.seller.read')
  @ApiOperation({ summary: 'Lista vendedores y sus sucursales' })
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: SellerQueryDto) {
    return this.sellersService.findAll(user, query);
  }

  @Get('export')
  @RequirePermissions('sellers.seller.read')
  @ApiOperation({ summary: 'Exporta el listado de vendedores a Excel' })
  async exportSellers(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SellerQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.sellersService.exportSellers(user, {
        search: query.search,
        branchId: query.branchId,
        isActive: query.isActive,
      }),
    );
  }

  @Get(':id')
  @RequirePermissions('sellers.seller.read')
  @ApiOperation({ summary: 'Obtiene un vendedor por id' })
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.sellersService.findById(user, id);
  }

  @Post()
  @RequirePermissions('sellers.seller.create')
  @ApiOperation({ summary: 'Crea el perfil de vendedor de un usuario' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSellerDto,
    @Req() request: Request,
  ) {
    return this.sellersService.create(user, dto, requestMeta(request));
  }

  @Patch(':id')
  @RequirePermissions('sellers.seller.update')
  @ApiOperation({ summary: 'Actualiza un vendedor' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateSellerDto,
    @Req() request: Request,
  ) {
    return this.sellersService.update(user, id, dto, requestMeta(request));
  }

  @Put(':id/branches')
  @RequirePermissions('sellers.seller.update')
  @ApiOperation({ summary: 'Reemplaza las sucursales asignadas al vendedor' })
  updateBranches(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateSellerBranchesDto,
    @Req() request: Request,
  ) {
    return this.sellersService.updateBranches(
      user,
      id,
      dto.branchIds,
      requestMeta(request),
    );
  }
}
