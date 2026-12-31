import { Injectable } from '@nestjs/common';
import {
  CustomerType,
  OrderStatus,
  PartyStatus,
  PaymentMethod,
  Prisma,
  ProductStatus,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';

const MONTH_LABELS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  QR: 'QR',
  TRANSFER:'Transferencia',
};

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  DRAFT: 'Borradores',
  CONFIRMED: 'Confirmadas',
  CANCELLED: 'Canceladas',
};

const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  PERSON: 'Personas',
  COMPANY: 'Empresas',
};

export interface TrendBucket {
  key: string;
  label: string;
  total: number;
  count: number;
}

function toNumber(value: Prisma.Decimal | null | undefined): number {
  return value ? Number(value.toString()) : 0;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(date: Date): string {
  return `${MONTH_LABELS[date.getMonth()]} ${String(date.getFullYear()).slice(2)}`;
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private canManageOtherSellers(user: AuthenticatedUser): boolean {
    return user.isSuperAdmin || user.permissions.includes('sales.sale.authorize');
  }

  async summary(user: AuthenticatedUser, months = 12) {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1, 0, 0, 0, 0);
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    const canManageOtherSellers = this.canManageOtherSellers(user);

    const scopeWhere: Prisma.SalesOrderWhereInput = {
      ...(!canManageOtherSellers ? { seller: { userId: user.id } } : {}),
    };

    const confirmedWhere: Prisma.SalesOrderWhereInput = {
      ...scopeWhere,
      status: OrderStatus.CONFIRMED,
      orderDate: { gte: start, lte: now },
    };

    const [
      rangeAggregate,
      todayAggregate,
      activeCustomers,
      newCustomersThisMonth,
      activeSellers,
      activeProducts,
      totalVariants,
      ordersInRange,
      paymentsByMethod,
      paymentsByQrAccountPeriod,
      paymentsByQrAccountToday,
      paymentsByQrAccountAllTime,
      qrAccountsAll,
      ordersByStatus,
      sellersByRevenue,
      customersByRevenue,
      customerRowsInRange,
      customersByType,
      productsByRevenue,
      productsByCategory,
    ] = await Promise.all([
      this.prisma.salesOrder.aggregate({
        where: confirmedWhere,
        _sum: { total: true, paidAmount: true, balanceDue: true },
        _count: { _all: true },
      }),
      this.prisma.salesOrder.aggregate({
        where: {
          ...scopeWhere,
          status: OrderStatus.CONFIRMED,
          orderDate: { gte: todayStart, lte: now },
        },
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.prisma.customer.count({
        where: { status: PartyStatus.ACTIVE, deletedAt: null },
      }),
      this.prisma.customer.count({
        where: { deletedAt: null, createdAt: { gte: monthStart, lte: now } },
      }),
      this.prisma.seller.count({
        where: {
          isActive: true,
        },
      }),
      this.prisma.product.count({
        where: {
          status: ProductStatus.ACTIVE,
          isActive: true,
          deletedAt: null,
        },
      }),
      this.prisma.productVariant.count({
        where: { isActive: true, deletedAt: null },
      }),
      this.prisma.salesOrder.findMany({
        where: confirmedWhere,
        select: { total: true, orderDate: true },
      }),
      this.prisma.salesOrderPayment.groupBy({
        by: ['paymentMethod'],
        where: { salesOrder: confirmedWhere },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      // Saldos esperados por cuenta QR de Banca Móvil: cuánto debe haber
      // en cada cuenta = suma de pagos QR registrados contra esa cuenta.
      this.prisma.salesOrderPayment.groupBy({
        by: ['qrAccountId'],
        where: { paymentMethod: PaymentMethod.QR, salesOrder: confirmedWhere },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.salesOrderPayment.groupBy({
        by: ['qrAccountId'],
        where: {
          paymentMethod: PaymentMethod.QR,
          createdAt: { gte: todayStart, lte: now },
          salesOrder: { ...scopeWhere, status: OrderStatus.CONFIRMED },
        },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.salesOrderPayment.groupBy({
        by: ['qrAccountId'],
        where: {
          paymentMethod: PaymentMethod.QR,
          salesOrder: { ...scopeWhere, status: OrderStatus.CONFIRMED },
        },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.paymentQrAccount.findMany({
        select: {
          id: true,
          code: true,
          label: true,
          holderName: true,
          bankName: true,
          accountNumber: true,
          isActive: true,
        },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.salesOrder.groupBy({
        by: ['status'],
        where: { ...scopeWhere, orderDate: { gte: start, lte: now } },
        _count: { _all: true },
      }),
      this.prisma.salesOrder.groupBy({
        by: ['sellerId'],
        where: confirmedWhere,
        _sum: { total: true },
        _count: { _all: true },
        orderBy: { _sum: { total: 'desc' } },
        take: 6,
      }),
      this.prisma.salesOrder.groupBy({
        by: ['customerId'],
        where: { ...confirmedWhere, customerId: { not: null } },
        _sum: { total: true },
        _count: { _all: true },
        orderBy: { _sum: { total: 'desc' } },
        take: 6,
      }),
      this.prisma.customer.findMany({
        where: { deletedAt: null, createdAt: { gte: start, lte: now } },
        select: { createdAt: true },
      }),
      this.prisma.customer.groupBy({
        by: ['type'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.salesOrderItem.groupBy({
        by: ['variantId'],
        where: { salesOrder: confirmedWhere },
        _sum: { total: true, quantity: true },
        _count: { _all: true },
        orderBy: { _sum: { total: 'desc' } },
        take: 8,
      }),
      this.prisma.product.groupBy({
        by: ['categoryId'],
        where: {
          status: ProductStatus.ACTIVE,
          isActive: true,
          deletedAt: null,
        },
        _count: { _all: true },
      }),
    ]);

    const trendBuckets = new Map<string, TrendBucket>();
    const newCustomerBuckets = new Map<string, TrendBucket>();

    for (let index = 0; index < months; index += 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - (months - 1) + index, 1);
      const key = monthKey(date);
      const label = monthLabel(date);
      trendBuckets.set(key, { key, label, total: 0, count: 0 });
      newCustomerBuckets.set(key, { key, label, total: 0, count: 0 });
    }

    for (const order of ordersInRange) {
      const bucket = trendBuckets.get(monthKey(order.orderDate));
      if (!bucket) continue;
      bucket.total = round2(bucket.total + toNumber(order.total));
      bucket.count += 1;
    }

    for (const customer of customerRowsInRange) {
      const bucket = newCustomerBuckets.get(monthKey(customer.createdAt));
      if (!bucket) continue;
      bucket.total += 1;
      bucket.count += 1;
    }

    const sellerIds = sellersByRevenue.map((row) => row.sellerId);
    const customerIds = customersByRevenue
      .map((row) => row.customerId)
      .filter((id): id is string => Boolean(id));
    const variantIds = productsByRevenue.map((row) => row.variantId);
    const categoryIds = productsByCategory.map((row) => row.categoryId);

    const [sellers, customers, variants, categories] = await Promise.all([
      sellerIds.length
        ? this.prisma.seller.findMany({
            where: { id: { in: sellerIds } },
            select: {
              id: true,
              code: true,
              user: { select: { firstName: true, lastName: true } },
            },
          })
        : Promise.resolve([]),
      customerIds.length
        ? this.prisma.customer.findMany({
            where: { id: { in: customerIds } },
            select: { id: true, legalName: true, tradeName: true },
          })
        : Promise.resolve([]),
      variantIds.length
        ? this.prisma.productVariant.findMany({
            where: { id: { in: variantIds } },
            select: {
              id: true,
              sku: true,
              name: true,
              product: { select: { code: true, name: true } },
            },
          })
        : Promise.resolve([]),
      categoryIds.length
        ? this.prisma.category.findMany({
            where: { id: { in: categoryIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const sellerMap = new Map(sellers.map((seller) => [seller.id, seller]));
    const customerMap = new Map(customers.map((customer) => [customer.id, customer]));
    const variantMap = new Map(variants.map((variant) => [variant.id, variant]));
    const categoryMap = new Map(categories.map((category) => [category.id, category]));

    const totalSold = toNumber(rangeAggregate._sum.total);
    const confirmedSales = rangeAggregate._count._all;
    const totalPaid = toNumber(rangeAggregate._sum.paidAmount);
    const pendingBalance = toNumber(rangeAggregate._sum.balanceDue);

    const qrTotals = (
      rows: Array<{ qrAccountId: string | null; _sum: { amount: Prisma.Decimal | null }; _count: { _all: number } }>,
    ) => {
      const byAccount = new Map<string, { total: number; count: number }>();
      let unassigned = { total: 0, count: 0 };
      for (const row of rows) {
        const entry = {
          total: round2(toNumber(row._sum.amount)),
          count: row._count._all,
        };
        if (row.qrAccountId) byAccount.set(row.qrAccountId, entry);
        else unassigned = entry;
      }
      return { byAccount, unassigned };
    };
    const qrPeriod = qrTotals(paymentsByQrAccountPeriod);
    const qrToday = qrTotals(paymentsByQrAccountToday);
    const qrAllTime = qrTotals(paymentsByQrAccountAllTime);

    return {
      generatedAt: now.toISOString(),
      range: {
        months,
        from: start.toISOString(),
        to: now.toISOString(),
      },
      kpis: {
        totalSold: round2(totalSold),
        confirmedSales,
        averageTicket: round2(confirmedSales > 0 ? totalSold / confirmedSales : 0),
        totalPaid: round2(totalPaid),
        pendingBalance: round2(pendingBalance),
        todayTotal: round2(toNumber(todayAggregate._sum.total)),
        todaySales: todayAggregate._count._all,
        activeCustomers,
        newCustomersThisMonth,
        activeSellers,
        activeProducts,
        totalVariants,
      },
      salesTrend: Array.from(trendBuckets.values()),
      salesByPaymentMethod: paymentsByMethod
        .map((row) => ({
          method: row.paymentMethod,
          label: PAYMENT_METHOD_LABELS[row.paymentMethod] ?? row.paymentMethod,
          total: round2(toNumber(row._sum.amount)),
          count: row._count._all,
        }))
        .sort((a, b) => b.total - a.total),
      qrAccounts: {
        accounts: qrAccountsAll.map((account) => ({
          id: account.id,
          code: account.code,
          label: account.label,
          holderName: account.holderName,
          bankName: account.bankName,
          accountNumber: account.accountNumber,
          isActive: account.isActive,
          totalPeriod: qrPeriod.byAccount.get(account.id)?.total ?? 0,
          countPeriod: qrPeriod.byAccount.get(account.id)?.count ?? 0,
          totalToday: qrToday.byAccount.get(account.id)?.total ?? 0,
          countToday: qrToday.byAccount.get(account.id)?.count ?? 0,
          totalAllTime: qrAllTime.byAccount.get(account.id)?.total ?? 0,
          countAllTime: qrAllTime.byAccount.get(account.id)?.count ?? 0,
        })),
        unassigned: {
          totalPeriod: qrPeriod.unassigned.total,
          countPeriod: qrPeriod.unassigned.count,
          totalToday: qrToday.unassigned.total,
          countToday: qrToday.unassigned.count,
          totalAllTime: qrAllTime.unassigned.total,
          countAllTime: qrAllTime.unassigned.count,
        },
      },
      salesByStatus: (['CONFIRMED', 'DRAFT', 'CANCELLED'] as OrderStatus[]).map((status) => {
        const row = ordersByStatus.find((item) => item.status === status);
        return {
          status,
          label: ORDER_STATUS_LABELS[status],
          count: row?._count._all ?? 0,
        };
      }),
      sellers: {
        top: sellersByRevenue.map((row) => {
          const seller = sellerMap.get(row.sellerId);
          const name = seller
            ? `${seller.user.firstName} ${seller.user.lastName}`.trim()
            : 'Vendedor';
          return {
            id: row.sellerId,
            code: seller?.code ?? null,
            name,
            total: round2(toNumber(row._sum.total)),
            count: row._count._all,
          };
        }),
      },
      customers: {
        top: customersByRevenue.map((row) => {
          const customer = row.customerId ? customerMap.get(row.customerId) : undefined;
          return {
            id: row.customerId,
            name: customer?.tradeName || customer?.legalName || 'Cliente',
            total: round2(toNumber(row._sum.total)),
            count: row._count._all,
          };
        }),
        newTrend: Array.from(newCustomerBuckets.values()),
        byType: customersByType
          .map((row) => ({
            type: row.type,
            label: CUSTOMER_TYPE_LABELS[row.type] ?? row.type,
            count: row._count._all,
          }))
          .sort((a, b) => b.count - a.count),
      },
      products: {
        top: productsByRevenue.map((row) => {
          const variant = variantMap.get(row.variantId);
          return {
            id: row.variantId,
            sku: variant?.sku ?? null,
            name: variant?.name ?? 'Producto',
            productCode: variant?.product.code ?? null,
            productName: variant?.product.name ?? null,
            total: round2(toNumber(row._sum.total)),
            quantity: round2(toNumber(row._sum.quantity)),
            count: row._count._all,
          };
        }),
        byCategory: productsByCategory
          .map((row) => ({
            id: row.categoryId,
            name: categoryMap.get(row.categoryId)?.name ?? 'Sin categoría',
            count: row._count._all,
          }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 8),
      },
    };
  }
}
