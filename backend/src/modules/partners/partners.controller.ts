import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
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
import {
  CreatePartnerSettlementDto,
  CreatePartnerWithdrawalDto,
  PartnerPeriodQueryDto,
  PartnerWithdrawalQueryDto,
} from './dto/partner-operations.dto';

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

  @Get('export')
  @RequirePermissions('partners.partner.read')
  @ApiOperation({ summary: 'Exporta el listado de socios a Excel' })
  async exportPartners(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PartnerQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.partnersService.exportPartners(
        { search: query.search, status: query.status },
        { redactFinancial: !user.hasFinancialAccess },
      ),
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

  @Get(':id/product-sales')
  @RequirePermissions('partners.partner.read')
  @ApiOperation({
    summary:
      'Consulta ventas de productos asignados al socio y cálculo de pago por período',
  })
  getPeriodProductSales(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query() query: PartnerPeriodQueryDto,
  ) {
    return this.partnersService.getPeriodProductSales(id, query, {
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Get(':id/withdrawals')
  @RequirePermissions('partners.partner.read')
  @ApiOperation({ summary: 'Lista retiros o solicitudes de dinero del socio' })
  listWithdrawals(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query() query: PartnerWithdrawalQueryDto,
  ) {
    return this.partnersService.listWithdrawals(id, query, {
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Post(':id/withdrawals')
  @RequirePermissions('partners.partner.update')
  @ApiOperation({ summary: 'Registra un retiro o solicitud de dinero del socio' })
  createWithdrawal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreatePartnerWithdrawalDto,
    @Req() request: Request,
  ) {
    return this.partnersService.createWithdrawal(user, id, dto, requestMeta(request));
  }

  @Get(':id/settlements')
  @RequirePermissions('partners.partner.read')
  @ApiOperation({ summary: 'Lista liquidaciones o pagos periódicos del socio' })
  listSettlements(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.partnersService.listSettlements(id, query, {
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Post(':id/settlements')
  @RequirePermissions('partners.partner.authorize')
  @ApiOperation({
    summary:
      'Registra un pago o liquidación periódica sobre ventas de productos del socio',
  })
  createSettlement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreatePartnerSettlementDto,
    @Req() request: Request,
  ) {
    return this.partnersService.createSettlement(user, id, dto, requestMeta(request));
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
