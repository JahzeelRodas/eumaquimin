import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrderStatus,
  PayoutPeriodType,
  PaymentMethod,
  Prisma,
  SellerCommissionStatus,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  createExcelExport,
  exportSubtitle,
  type ExcelExportResult,
} from '../../common/excel/excel-export.util';
import {
  CreateSellerPayoutDto,
  ListSellerPayoutsQueryDto,
  PreviewSellerPayoutQueryDto,
} from './dto/seller-payout.dto';

function periodTypeLabel(periodType: PayoutPeriodType): string {
  const labels: Record<PayoutPeriodType, string> = {
    DAY: 'Diario',
    WEEK: 'Semanal',
    MONTH: 'Mensual',
    CUSTOM: 'Personalizado',
  };
  return labels[periodType] ?? periodType;
}

function paymentMethodLabel(method: PaymentMethod): string {
  const labels: Record<PaymentMethod, string> = {
    CASH: 'Efectivo',
    QR: 'QR',
    TRANSFER: 'Transferencia',
  };
  return labels[method] ?? method;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function getPeriodBounds(
  periodType: PayoutPeriodType,
  anchorDateStr?: string,
): { periodStart: Date; periodEnd: Date } {
  const base = anchorDateStr ? new Date(anchorDateStr) : new Date();
  if (Number.isNaN(base.getTime())) {
    throw new BadRequestException('Fecha de referencia inválida.');
  }

  const year = base.getFullYear();
  const month = base.getMonth();
  const date = base.getDate();

  if (periodType === PayoutPeriodType.DAY) {
    const periodStart = new Date(year, month, date, 0, 0, 0, 0);
    const periodEnd = new Date(year, month, date, 23, 59, 59, 999);
    return { periodStart, periodEnd };
  }

  if (periodType === PayoutPeriodType.WEEK) {
    const dayOfWeek = base.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(year, month, date + diffToMonday, 0, 0, 0, 0);
    const sunday = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + 6,
      23,
      59,
      59,
      999,
    );
    return { periodStart: monday, periodEnd: sunday };
  }

  const periodStart = new Date(year, month, 1, 0, 0, 0, 0);
  const periodEnd = new Date(year, month + 1, 0, 23, 59, 59, 999);
  return { periodStart, periodEnd };
}

@Injectable()
export class SellerPayoutsService {
  constructor(private readonly prisma: PrismaService) {}

  async preview(query: PreviewSellerPayoutQueryDto) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: query.sellerId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    if (!seller) {
      throw new NotFoundException('Vendedor no encontrado.');
    }

    const commissionPct = roundMoney(query.commissionPct ?? 0);
    const { periodStart, periodEnd } = getPeriodBounds(
      query.periodType,
      query.anchorDate,
    );

    const orders = await this.prisma.salesOrder.findMany({
      where: {
        sellerId: query.sellerId,
        status: OrderStatus.CONFIRMED,
        confirmedAt: {
          gte: periodStart,
          lte: periodEnd,
        },
      },
      orderBy: { confirmedAt: 'asc' },
      include: {
        customer: {
          select: { id: true, legalName: true, tradeName: true, taxId: true },
        },
        warehouse: {
          select: { id: true, code: true, name: true },
        },
        sellerPayout: {
          select: { id: true, code: true, createdAt: true, commissionPct: true },
        },
      },
    });

    const pendingOrders = orders.filter(
      (o) => o.sellerCommissionStatus === SellerCommissionStatus.PENDING,
    );
    const paidOrders = orders.filter(
      (o) => o.sellerCommissionStatus === SellerCommissionStatus.PAID,
    );

    const pendingSalesTotal = roundMoney(
      pendingOrders.reduce((acc, o) => acc + Number(o.total), 0),
    );
    const estimatedCommissionTotal = roundMoney(
      (pendingSalesTotal * commissionPct) / 100,
    );

    const paidSalesTotal = roundMoney(
      paidOrders.reduce((acc, o) => acc + Number(o.total), 0),
    );
    const alreadyPaidCommissionTotal = roundMoney(
      paidOrders.reduce((acc, o) => acc + Number(o.sellerCommissionAmount ?? 0), 0),
    );

    return {
      seller,
      periodType: query.periodType,
      periodStart,
      periodEnd,
      commissionPct,
      summary: {
        pendingCount: pendingOrders.length,
        pendingSalesTotal: pendingSalesTotal.toFixed(2),
        estimatedCommissionTotal: estimatedCommissionTotal.toFixed(2),
        paidCount: paidOrders.length,
        paidSalesTotal: paidSalesTotal.toFixed(2),
        alreadyPaidCommissionTotal: alreadyPaidCommissionTotal.toFixed(2),
      },
      pendingOrders: pendingOrders.map((o) => {
        const orderTotal = Number(o.total);
        const estimatedCommission = roundMoney((orderTotal * commissionPct) / 100);
        return {
          ...o,
          estimatedCommissionPct: commissionPct.toFixed(2),
          estimatedCommissionAmount: estimatedCommission.toFixed(2),
        };
      }),
      paidOrders,
    };
  }

  async createPayout(dto: CreateSellerPayoutDto, actorUserId: string) {
    const commissionPct = roundMoney(dto.commissionPct);
    const { periodStart, periodEnd } = getPeriodBounds(
      dto.periodType,
      dto.anchorDate,
    );

    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const seller = await tx.seller.findUnique({
          where: { id: dto.sellerId },
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        if (!seller) {
          throw new NotFoundException('Vendedor no encontrado.');
        }

        const pendingOrders = await tx.salesOrder.findMany({
          where: {
            sellerId: dto.sellerId,
            status: OrderStatus.CONFIRMED,
            sellerCommissionStatus: SellerCommissionStatus.PENDING,
            confirmedAt: {
              gte: periodStart,
              lte: periodEnd,
            },
          },
          orderBy: { confirmedAt: 'asc' },
        });

        if (pendingOrders.length === 0) {
          throw new BadRequestException(
            'No hay ventas confirmadas pendientes de pago al vendedor en el período seleccionado.',
          );
        }

        const salesTotal = roundMoney(
          pendingOrders.reduce((acc, o) => acc + Number(o.total), 0),
        );
        const commissionAmount = roundMoney((salesTotal * commissionPct) / 100);
        const paidAt = new Date();

        const countExisting = await tx.sellerPayout.count();
        const ym = `${paidAt.getFullYear()}${String(paidAt.getMonth() + 1).padStart(2, '0')}`;
        const code = `LIQ-${ym}-${String(countExisting + 1).padStart(4, '0')}`;

        const payout = await tx.sellerPayout.create({
          data: {
            code,
            sellerId: dto.sellerId,
            periodType: dto.periodType,
            periodStart,
            periodEnd,
            commissionPct: new Prisma.Decimal(commissionPct.toFixed(2)),
            salesTotal: new Prisma.Decimal(salesTotal.toFixed(2)),
            commissionAmount: new Prisma.Decimal(commissionAmount.toFixed(2)),
            paymentMethod: dto.paymentMethod,
            reference: dto.reference?.trim() || null,
            notes: dto.notes?.trim() || null,
            createdByUserId: actorUserId,
          },
        });

        for (const order of pendingOrders) {
          const orderCommission = roundMoney(
            (Number(order.total) * commissionPct) / 100,
          );
          await tx.salesOrder.update({
            where: { id: order.id },
            data: {
              sellerCommissionStatus: SellerCommissionStatus.PAID,
              sellerCommissionPct: new Prisma.Decimal(commissionPct.toFixed(2)),
              sellerCommissionAmount: new Prisma.Decimal(orderCommission.toFixed(2)),
              sellerPaidAt: paidAt,
              sellerPayoutId: payout.id,
            },
          });
        }

        return tx.sellerPayout.findUnique({
          where: { id: payout.id },
          include: {
            seller: {
              include: {
                user: { select: { id: true, firstName: true, lastName: true } },
              },
            },
            createdBy: {
              select: { id: true, firstName: true, lastName: true },
            },
            orders: {
              include: {
                customer: {
                  select: { id: true, legalName: true, tradeName: true },
                },
              },
              orderBy: { confirmedAt: 'asc' },
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async findAll(query: ListSellerPayoutsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 15;
    const skip = (page - 1) * pageSize;

    const where: Prisma.SellerPayoutWhereInput = {
      ...(query.sellerId ? { sellerId: query.sellerId } : {}),
      ...(query.periodType ? { periodType: query.periodType } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.sellerPayout.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          seller: {
            include: {
              user: { select: { id: true, firstName: true, lastName: true } },
            },
          },
          createdBy: {
            select: { id: true, firstName: true, lastName: true },
          },
          _count: { select: { orders: true } },
        },
      }),
      this.prisma.sellerPayout.count({ where }),
    ]);

    return {
      data,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  async exportSellerPayouts(
    query: ListSellerPayoutsQueryDto,
  ): Promise<ExcelExportResult> {
    const where: Prisma.SellerPayoutWhereInput = {
      ...(query.sellerId ? { sellerId: query.sellerId } : {}),
      ...(query.periodType ? { periodType: query.periodType } : {}),
    };

    const rows = await this.prisma.sellerPayout.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        seller: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        createdBy: {
          select: { id: true, firstName: true, lastName: true },
        },
        _count: { select: { orders: true } },
      },
    });

    const filters = [
      query.sellerId
        ? `Vendedor: ${
            rows[0]
              ? `${rows[0].seller.code} - ${rows[0].seller.user.firstName ?? ''} ${rows[0].seller.user.lastName ?? ''}`.trim()
              : query.sellerId
          }`
        : '',
      query.periodType
        ? `Período: ${periodTypeLabel(query.periodType)}`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return createExcelExport('liquidaciones-vendedores', {
      worksheetName: 'Liquidaciones',
      title: 'Reporte de liquidaciones a vendedores',
      subtitle: exportSubtitle(filters || undefined),
      totalLabel: `TOTAL (${rows.length} liquidaciones)`,
      columns: [
        { header: 'Código', value: (row) => row.code, width: 20 },
        {
          header: 'Vendedor',
          value: (row) =>
            `${row.seller.code} - ${row.seller.user.firstName ?? ''} ${row.seller.user.lastName ?? ''}`.trim(),
          width: 32,
        },
        {
          header: 'Período',
          value: (row) => periodTypeLabel(row.periodType),
          width: 14,
        },
        {
          header: 'Inicio período',
          value: (row) => new Date(row.periodStart),
          format: 'date',
          width: 14,
        },
        {
          header: 'Fin período',
          value: (row) => new Date(row.periodEnd),
          format: 'date',
          width: 14,
        },
        {
          header: '% Comisión',
          value: (row) => Number(row.commissionPct),
          format: 'percent',
          width: 14,
        },
        {
          header: 'Total ventas',
          value: (row) => Number(row.salesTotal),
          format: 'currency',
          total: true,
          width: 18,
        },
        {
          header: 'Comisión',
          value: (row) => Number(row.commissionAmount),
          format: 'currency',
          total: true,
          width: 16,
        },
        {
          header: 'Método de pago',
          value: (row) => paymentMethodLabel(row.paymentMethod),
          width: 16,
        },
        { header: 'Referencia', value: (row) => row.reference ?? '', width: 20 },
        {
          header: 'Ventas incluidas',
          value: (row) => row._count.orders,
          format: 'integer',
          total: true,
          width: 14,
        },
        {
          header: 'Registrado por',
          value: (row) =>
            `${row.createdBy.firstName ?? ''} ${row.createdBy.lastName ?? ''}`.trim(),
          width: 26,
        },
        { header: 'Notas', value: (row) => row.notes ?? '', width: 36 },
        {
          header: 'Registrado',
          value: (row) => new Date(row.createdAt),
          format: 'datetime',
          width: 20,
        },
      ],
      rows,
    });
  }

  async findOne(id: string) {
    const payout = await this.prisma.sellerPayout.findUnique({
      where: { id },
      include: {
        seller: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        createdBy: {
          select: { id: true, firstName: true, lastName: true },
        },
        orders: {
          include: {
            customer: {
              select: { id: true, legalName: true, tradeName: true },
            },
          },
          orderBy: { confirmedAt: 'asc' },
        },
      },
    });

    if (!payout) {
      throw new NotFoundException('Liquidación a vendedor no encontrada.');
    }

    return payout;
  }
}