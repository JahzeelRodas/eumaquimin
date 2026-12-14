import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { PartnersService } from './partners.service';
import { PartnerQueryDto } from './dto/partner-query.dto';
import {
  CreatePartnerDto,
  UpdateParticipationsDto,
  UpdatePartnerDto,
  UpdatePartnerStatusDto,
} from './dto/partner.dto';
import {
  CreatePartnerProductPurchaseDto,
  PartnerProductPurchaseQueryDto,
  UpdatePartnerProductPurchaseDto,
} from './dto/partner-product-purchase.dto';

@ApiTags('socios')
@ApiBearerAuth()
@Controller('partners')
export class PartnersController {
  constructor(private readonly partnersService: PartnersService) {}

  @Get()
  @RequirePermissions('partners.partner.read')
  @ApiOperation({ summary: 'Lista socios con su participación vigente' })
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: PartnerQueryDto) {
    return this.partnersService.findAll(
      {
        page: query.page,
        pageSize: query.pageSize,
        search: query.search,
        status: query.status,
      },
      { redactFinancial: !user.hasFinancialAccess },
    );
  }

  @Put('participations')
  @RequirePermissions('partners.partner.authorize')
  @ApiOperation({ summary: 'Reemplaza la distribución de participaciones (suma 100 %)' })
  updateParticipations(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateParticipationsDto,
    @Req() request: Request,
  ) {
    return this.partnersService.updateParticipations(user, dto, requestMeta(request));
  }

  @Get('summary')
  @RequirePermissions('partners.partner.read')
  @ApiOperation({ summary: 'Resumen global de socios, capital y ganancia estimada' })
  findSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.findGlobalSummary({
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Get(':id')
  @RequirePermissions('partners.partner.read')
  @ApiOperation({ summary: 'Obtiene un socio por id' })
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.partnersService.findById(id, {
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Get(':id/capital-summary')
  @RequirePermissions('capital.movement.view_financial')
  @ApiOperation({ summary: 'Resumen de capital comprometido, aportado y pendiente' })
  capitalSummary(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.partnersService.capitalSummary(id, {
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Get(':id/participations')
  @RequirePermissions('partners.partner.read')
  @ApiOperation({ summary: 'Historial de participaciones con vigencia' })
  async listParticipations(@Param('id') id: string) {
    return { data: await this.partnersService.listParticipations(id) };
  }

  @Get(':id/product-purchases')
  @RequirePermissions('partners.partner.read')
  @ApiOperation({ summary: 'Lista los productos adquiridos con capital del socio' })
  listProductPurchases(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query() query: PartnerProductPurchaseQueryDto,
  ) {
    return this.partnersService.listProductPurchases(id, query, {
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Post(':id/product-purchases')
  @RequirePermissions('partners.partner.create')
  @ApiOperation({ summary: 'Registra un producto adquirido con capital del socio' })
  createProductPurchase(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreatePartnerProductPurchaseDto,
    @Req() request: Request,
  ) {
    return this.partnersService.createProductPurchase(
      user,
      id,
      dto,
      requestMeta(request),
    );
  }

  @Patch(':id/product-purchases/:purchaseId')
  @RequirePermissions('partners.partner.update')
  @ApiOperation({ summary: 'Actualiza un producto adquirido con capital del socio' })
  updateProductPurchase(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('purchaseId') purchaseId: string,
    @Body() dto: UpdatePartnerProductPurchaseDto,
    @Req() request: Request,
  ) {
    return this.partnersService.updateProductPurchase(
      user,
      id,
      purchaseId,
      dto,
      requestMeta(request),
    );
  }

  @Delete(':id/product-purchases/:purchaseId')
  @RequirePermissions('partners.partner.delete')
  @ApiOperation({ summary: 'Elimina lógicamente una compra de producto del socio' })
  deleteProductPurchase(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('purchaseId') purchaseId: string,
    @Req() request: Request,
  ) {
    return this.partnersService.deleteProductPurchase(
      user,
      id,
      purchaseId,
      requestMeta(request),
    );
  }

  @Post()
  @RequirePermissions('partners.partner.create')
  @ApiOperation({ summary: 'Crea un socio' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePartnerDto,
    @Req() request: Request,
  ) {
    return this.partnersService.create(user, dto, requestMeta(request));
  }

  @Patch(':id')
  @RequirePermissions('partners.partner.update')
  @ApiOperation({ summary: 'Actualiza un socio' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdatePartnerDto,
    @Req() request: Request,
  ) {
    return this.partnersService.update(user, id, dto, requestMeta(request));
  }

  @Patch(':id/status')
  @RequirePermissions('partners.partner.update')
  @ApiOperation({ summary: 'Activa o desactiva un socio' })
  changeStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdatePartnerStatusDto,
    @Req() request: Request,
  ) {
    return this.partnersService.changeStatus(user, id, dto.status, requestMeta(request));
  }

  @Delete(':id')
  @RequirePermissions('partners.partner.delete')
  @ApiOperation({ summary: 'Elimina lógicamente un socio' })
  deletePartner(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() request: Request,
  ) {
    return this.partnersService.deletePartner(user, id, requestMeta(request));
  }
}
