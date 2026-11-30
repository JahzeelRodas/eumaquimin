import { Controller, Get, Post, Put, Delete, Param, Body, Query, UsePipes, ValidationPipe, UseGuards, Request } from '@nestjs/common';
import { SalesOrdersService } from './sales-orders.service';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { UpdateSalesOrderDto } from './dto/update-sales-order.dto';
import { SalesOrderQueryDto } from './dto/sales-order-query.dto';
import { AuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/permissions.guard';
import { Roles } from '../..//common/roles.decorator';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('sales-orders')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Controller('sales-orders')
export class SalesOrdersController {
  constructor(private readonly salesOrdersService: SalesOrdersService) {}

  @Get()
  @ApiOperation({ summary: 'Listar órdenes de venta con filtros' })
  @ApiQuery({ name: 'page', required: false, type: Number, default: 1 })
  @ApiQuery({ name: 'pageSize', required: false, type: Number, default: 20 })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'isActive', required: false, type: Boolean })
  @ApiQuery({ name: 'customerId', required: false, type: String })
  @ApiQuery({ name: 'sellerId', required: false, type: String })
  @ApiQuery({ name: 'warehouseId', required: false, type: String })
  async findAll(
    @Query(new ValidationPipe({ transform: true })) query: SalesOrderQueryDto,
  ) {
    return this.salesOrdersService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener orden de venta por ID' })
  @ApiResponse({ status: 200, description: 'Orden encontrada' })
  @ApiResponse({ status: 404, description: 'Orden no encontrada' })
  async findOne(@Param('id') id: string, @Request() req: any) {
    return this.salesOrdersService.findOne(id, req.user?.isSuperAdmin ? undefined : req.user?.id);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'USER')
  @ApiOperation({ summary: 'Crear orden de venta' })
  @ApiResponse({ status: 201, description: 'Orden creada' })
  @ApiResponse({ status: 403, description: 'Sin permiso' })
  async create(
    @Request() req: any,
    @Body(new ValidationPipe({ transform: true })) dto: CreateSalesOrderDto,
  ) {
    const userId = req.user?.id || '';
    return this.salesOrdersService.create(dto, userId);
  }

  @Put(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'USER')
  @ApiOperation({ summary: 'Actualizar orden de venta' })
  @ApiResponse({ status: 200, description: 'Orden actualizada' })
  @ApiResponse({ status: 404, description: 'Orden no encontrada' })
  async update(
    @Request() req: any,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true })) dto: UpdateSalesOrderDto,
  ) {
    return this.salesOrdersService.update(id, dto);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({ summary: 'Cancelar orden de venta' })
  @ApiResponse({ status: 204, description: 'Orden cancelada' })
  @ApiResponse({ status: 404, description: 'Orden no encontrada' })
  async remove(@Param('id') id: string, @Request() req: any) {
    return this.salesOrdersService.remove(id);
  }

  // Endpoint para consultar ventas por vendedor
  @Get('seller/:sellerId')
  @ApiOperation({ summary: 'Consultar órdenes de un vendedor' })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, description: 'Órdenes del vendedor' })
  async findBySeller(
    @Param('sellerId') sellerId: string,
    @Query('search') search?: string,
    @Request() req: any,
  ) {
    // Admin puede ver todos, vendedor solo los suyos
    const effectiveSellerId = req.user?.isSuperAdmin ? sellerId : req.user?.id;
    return this.salesOrdersService.findBySeller(effectiveSellerId, search);
  }

  // Endpoint para obtener estadísticas de un vendedor
  @Get('seller/:sellerId/stats')
  @ApiOperation({ summary: 'Obtener estadísticas de un vendedor' })
  @ApiResponse({ status: 200, description: 'Estadísticas del vendedor' })
  async getSellerStats(
    @Param('sellerId') sellerId: string,
    @Request() req: any,
  ) {
    const effectiveSellerId = req.user?.isSuperAdmin ? sellerId : req.user?.id;
    return this.salesOrdersService.getSellerStats(effectiveSellerId);
  }

  // Endpoint para reasignar una orden a otro vendedor (solo admin)
  @Put('seller/reassign')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Reasignar orden de vendedor (solo admin)' })
  @ApiResponse({ status: 200, description: 'Orden reasignada' })
  @ApiResponse({ status: 403, description: 'Solo SUPER_ADMIN puede reasignar' })
  async reassignSeller(
    @Body() body: { id: string; newSellerId: string },
    @Request() req: any,
  ) {
    return this.salesOrdersService.reassignSeller(body.id, body.newSellerId);
  }
}