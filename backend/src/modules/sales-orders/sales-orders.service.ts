import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { SalesOrder, SalesOrderItem } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';

@Injectable()
export class SalesOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll({
    search,
    isActive,
    customerId,
    sellerId,
    warehouseId,
  }: any) {
    const where: any = {
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { notes: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(customerId ? { customerId } : {}),
      ...(sellerId ? { sellerId } : {}),
      ...(warehouseId ? { warehouseId } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
    };

    // @ts-ignore - Prisma type inference bug: include+select produces 'never' type
    const rows = await this.prisma.salesOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true } },
        seller: { select: { id: true } },
        warehouse: { select: { id: true } },
        items: { include: { product: { select: { id: true } } } },
      },
    });

    const total = await this.prisma.salesOrder.count({ where });

    return { rows, total };
  }

  async findOne(id: string, sellerId?: string) {
    const where: any = { id };
    if (sellerId) {
      where.sellerId = sellerId;
    }
    // @ts-ignore - Prisma type inference bug: include+select produces 'never' type
    return await this.prisma.salesOrder.findUnique({
      where,
      include: {
        customer: { select: { id: true } },
        seller: { select: { id: true } },
        warehouse: { select: { id: true } },
        items: { include: { product: { select: { id: true } } } },
      },
    });
  }

  async create(dto: any, userId: string) {
    const { customerId, sellerId, warehouseId, items, ...rest } = dto;

    const salesOrder = await this.prisma.salesOrder.create({
      data: {
        code: rest.code,
        customerId,
        sellerId,
        warehouseId,
        status: rest.status || 'DRAFT',
        ...rest,
        items: {
          create: items.map((item: any) => ({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountPct: item.discountPct || 0,
            total: item.total,
          })),
        },
      },
      // @ts-ignore - Prisma type inference bug: include+select produces 'never' type
      include: {
        customer: { select: { id: true } },
        seller: { select: { id: true } },
        warehouse: { select: { id: true } },
        items: { include: { product: { select: { id: true } } } },
      },
    });

    // Registrar movimiento de inventario en auditoría (non-blocking)
    await this.prisma.auditLog.createMany({
      data: items.map((item: any) => ({
        action: 'INVENTORY_DECREMENT',
        entityType: 'SALES_ORDER',
        entityId: salesOrder.id,
        actorUserId: userId,
        beforeData: JSON.stringify({
          productId: item.productId,
          quantity: item.quantity,
          warehouseId: undefined,
        }),
        afterData: JSON.stringify({
          productId: item.productId,
          quantitySold: item.quantity,
          warehouseId: undefined,
          saleCode: undefined,
        }),
        traceId: undefined,
      })),
    }).catch(() => {
      // Error en auditoría no impide la creación de la venta
    });

    return salesOrder;
  }

  async logInventoryMovement(
    salesOrderId: string,
    userId: string,
    items: any[]
  ) {
    await this.prisma.auditLog.createMany({
      data: items.map((item: any) => ({
        action: 'INVENTORY_DECREMENT',
        entityType: 'SALES_ORDER',
        entityId: salesOrderId,
        actorUserId: userId,
        beforeData: JSON.stringify({
          productId: item.productId,
          quantity: item.quantity,
          warehouseId: undefined,
        }),
        afterData: JSON.stringify({
          productId: item.productId,
          quantitySold: item.quantity,
          warehouseId: undefined,
          saleCode: undefined,
        }),
        traceId: undefined,
      })),
    });
  }

  async update(id: string, dto: any) {
    const { customerId, sellerId, warehouseId, items, ...rest } = dto;

    // @ts-ignore - Prisma type inference bug: include+select produces 'never' type
    return await this.prisma.salesOrder.update({
      where: { id },
      data: {
        ...rest,
        customerId,
        sellerId,
        warehouseId,
        ...(items ? {
          items: {
            deleteMany: {},
            create: items.map((item: any) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              discountPct: item.discountPct || 0,
              total: item.total,
            })),
          },
        } : {}),
      },
      // @ts-ignore - Prisma type inference bug: include+select produces 'never' type
      include: {
        customer: { select: { id: true } },
        seller: { select: { id: true } },
        warehouse: { select: { id: true } },
        items: { include: { product: { select: { id: true } } } },
      },
    });
  }

  async remove(id: string) {
    // @ts-ignore - Prisma type inference bug: include+select produces 'never' type
    return await this.prisma.salesOrder.delete({
      where: { id },
      include: {
        customer: { select: { id: true } },
        seller: { select: { id: true } },
        warehouse: { select: { id: true } },
        items: { include: { product: { select: { id: true } } } },
      },
    });
  }

  async findBySeller(sellerId: string, search?: string) {
    const where: any = { sellerId };
    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { notes: { contains: search, mode: 'insensitive' } },
      ];
    }

    // @ts-ignore - Prisma type inference bug: include+select produces 'never' type
    const rows = await this.prisma.salesOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true } },
        seller: { select: { id: true } },
        warehouse: { select: { id: true } },
      },
    });

    const total = await this.prisma.salesOrder.count({ where });

    return { rows, total };
  }

  async getSellerStats(sellerId: string) {
    const orders = await this.prisma.salesOrder.findMany({
      where: { sellerId },
      select: { total: true, createdAt: true, status: true },
    });

    let totalVendido = 0;
    const ventasPorDia: Record<string, number> = {};

    orders.forEach((order) => {
      totalVendido += Number(order.total || 0);
      const dia = order.createdAt.toISOString().split('T')[0];
      ventasPorDia[dia as string] = (ventasPorDia[dia as string] || 0) + 1;
    });

    return {
      sellerId,
      totalVendido,
      totalPedidos: orders.length,
      ventasPorDia,
    };
  }

  async reassignSeller(id: string, newSellerId: string) {
    return this.prisma.salesOrder.update({
      where: { id },
      data: { sellerId: newSellerId },
    });
  }
}