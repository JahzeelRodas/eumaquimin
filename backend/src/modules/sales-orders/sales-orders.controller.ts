import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import {
  RequireAnyPermissions,
  RequirePermissions,
} from '../../common/decorators/require-permissions.decorator';
import { Idempotent } from '../../common/decorators/idempotent.decorator';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import { CancelSalesOrderDto } from './dto/cancel-sales-order.dto';
import { ConfirmSalesOrderDto } from './dto/confirm-sales-order.dto';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { ReassignSalesOrderDto } from './dto/reassign-sales-order.dto';
import { RegisterSalesPaymentDto } from './dto/register-sales-payment.dto';
import { SalesOrderQueryDto } from './dto/sales-order-query.dto';
import { UpdateSalesOrderDto } from './dto/update-sales-order.dto';
import { SalesOrdersService } from './sales-orders.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@ApiTags('sales-orders')
@ApiBearerAuth()
@Controller('sales-orders')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
export class SalesOrdersController {
  constructor(private readonly salesOrdersService: SalesOrdersService) {}

  @Get()
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Listar ventas con filtros y paginación.' })
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query() query: SalesOrderQueryDto,
  ) {
    return this.salesOrdersService.findAll(req.user, query);
  }

  @Get('export')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Exportar ventas a Excel con los filtros del listado.' })
  async exportOrders(
    @Req() req: AuthenticatedRequest,
    @Query() query: SalesOrderQueryDto,
    @Res() response: Response,
  ) {
    const result = await this.salesOrdersService.exportSalesOrders(req.user, query);
    sendExcelResponse(response, result);
  }

  @Get('context')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({
    summary: 'Obtiene el contexto de venta: vendedor, almacenes operativos y estadísticas.',
  })
  getContext(@Req() req: AuthenticatedRequest) {
    return this.salesOrdersService.getContext(req.user);
  }

  @Get('payment-methods-summary')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({
    summary: 'Obtiene el resumen de cobros por método de pago y desglose por cuenta QR.',
  })
  getPaymentMethodsSummary(
    @Req() req: AuthenticatedRequest,
    @Query() query: SalesOrderQueryDto,
  ) {
    return this.salesOrdersService.getPaymentMethodsSummary(req.user, query);
  }

  @Get('receivables')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({
    summary: 'Consulta ventas confirmadas con saldo pendiente (cuentas por cobrar / deudores).',
  })
  getReceivables(@Req() req: AuthenticatedRequest) {
    return this.salesOrdersService.getReceivables(req.user);
  }

  @Get('stock')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({
    summary: 'Consulta stock disponible por almacén para la pantalla de ventas.',
  })
  getWarehouseStock(
    @Query('warehouseId') warehouseId?: string,
  ) {
    return this.salesOrdersService.getWarehouseStock(warehouseId);
  }

  @Get('variants/:variantId/availability')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({
    summary: 'Consulta en qué sucursales/almacenes hay stock disponible para una variante.',
  })
  getVariantAvailability(
    @Req() req: AuthenticatedRequest,
    @Param('variantId', new ParseUUIDPipe()) variantId: string,
    @Query('excludeWarehouseId') excludeWarehouseId?: string,
  ) {
    return this.salesOrdersService.getVariantAvailability(
      req.user,
      variantId,
      excludeWarehouseId,
    );
  }

  // Las rutas seller deben declararse antes de :id para evitar colisiones.
  @Get('seller/:sellerId/stats')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Consultar estadísticas de ventas de un vendedor.' })
  getSellerStats(
    @Req() req: AuthenticatedRequest,
    @Param('sellerId', new ParseUUIDPipe()) sellerId: string,
  ) {
    return this.salesOrdersService.getSellerStats(req.user, sellerId);
  }

  @Get('seller/:sellerId')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Consultar ventas de un vendedor.' })
  findBySeller(
    @Req() req: AuthenticatedRequest,
    @Param('sellerId', new ParseUUIDPipe()) sellerId: string,
    @Query() query: SalesOrderQueryDto,
  ) {
    return this.salesOrdersService.findBySeller(req.user, sellerId, query);
  }

  @Post()
  @RequirePermissions('sales.sale.create')
  @ApiOperation({
    summary: 'Registrar una venta como borrador (opcionalmente creando un cliente nuevo). No descuenta inventario.',
  })
  @ApiResponse({ status: 201, description: 'Venta creada en estado DRAFT.' })
  create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateSalesOrderDto,
  ) {
    return this.salesOrdersService.create(req.user, dto, requestMeta(req));
  }

  @Post(':id/confirm')
  @RequireAnyPermissions('sales.sale.pay', 'sales.sale.authorize')
  @Idempotent('sales.order.confirm')
  @ApiOperation({
    summary: 'Confirmar venta, registrar pago total o a cuenta (Efectivo/QR) y descontar inventario.',
  })
  @ApiResponse({ status: 200, description: 'Venta confirmada. Requiere header Idempotency-Key.' })
  confirm(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ConfirmSalesOrderDto,
  ) {
    return this.salesOrdersService.confirm(req.user, id, dto, requestMeta(req));
  }

  @Post(':id/payments')
  @RequireAnyPermissions('sales.sale.pay', 'sales.sale.authorize')
  @Idempotent('sales.order.payment')
  @ApiOperation({
    summary: 'Registrar un abono o pago completo sobre una venta confirmada con saldo pendiente.',
  })
  @ApiResponse({ status: 200, description: 'Abono registrado y saldo actualizado.' })
  registerPayment(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RegisterSalesPaymentDto,
  ) {
    return this.salesOrdersService.registerPayment(req.user, id, dto, requestMeta(req));
  }

  @Post(':id/cancel')
  @RequirePermissions('sales.sale.cancel')
  @ApiOperation({ summary: 'Cancelar una venta que todavía esté en borrador.' })
  cancel(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelSalesOrderDto,
  ) {
    return this.salesOrdersService.cancel(req.user, id, dto, requestMeta(req));
  }

  @Put(':id/reassign-seller')
  @RequirePermissions('sales.sale.authorize')
  @ApiOperation({ summary: 'Reasignar una venta a otro vendedor autorizado.' })
  reassignSeller(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReassignSalesOrderDto,
  ) {
    return this.salesOrdersService.reassignSeller(req.user, id, dto, requestMeta(req));
  }

  @Get(':id')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Consultar una venta por ID.' })
  @ApiResponse({ status: 404, description: 'Venta no encontrada.' })
  findOne(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.salesOrdersService.findOne(req.user, id);
  }

  @Put(':id')
  @RequirePermissions('sales.sale.update')
  @ApiOperation({ summary: 'Actualizar una venta en borrador.' })
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSalesOrderDto,
  ) {
    return this.salesOrdersService.update(req.user, id, dto, requestMeta(req));
  }
}