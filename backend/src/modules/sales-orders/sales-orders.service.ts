import { Injectable } from '@nestjs/common';
import {
  InventoryMovementStatus,
  InventoryMovementType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { allowedBranchIds } from '../../common/utils/branch-scope.util';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import { ConfirmSalesOrderDto } from './dto/confirm-sales-order.dto';
import {
  CreateSalesOrderCustomerDto,
  CreateSalesOrderDto,
} from './dto/create-sales-order.dto';
import { RegisterSalesPaymentDto } from './dto/register-sales-payment.dto';
import { UpdateSalesOrderDto } from './dto/update-sales-order.dto';
import { SalesOrderQueryDto } from './dto/sales-order-query.dto';
import { CancelSalesOrderDto } from './dto/cancel-sales-order.dto';
import { ReassignSalesOrderDto } from './dto/reassign-sales-order.dto';

const salesOrderInclude = {
  customer: {
    select: {
      id: true,
      legalName: true,
      tradeName: true,
      taxId: true,
      phone: true,
      email: true,
      status: true,
    },
  },
  seller: {
    select: {
      id: true,
      code: true,
      isActive: true,
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
      branches: { select: { branchId: true, branch: { select: { id: true, code: true, name: true } } } },
    },
  },
  warehouse: {
    select: { id: true, code: true, name: true, branchId: true, isActive: true, allowOperations: true },
  },
  items: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      variant: {
        select: {
          id: true,
          sku: true,
          name: true,
          attributes: true,
          product: { select: { id: true, code: true, name: true } },
          unitOfMeasure: { select: { id: true } },
        },
      },
      movement: { select: { id: true, code: true, type: true, status: true, confirmedAt: true } },
    },
  },
  movements: {
    select: { id: true, code: true, type: true, status: true, variantId: true, quantity: true, confirmedAt: true },
  },
  payments: {
    orderBy: { createdAt: 'asc' as const },
    select: {
      id: true,
      paymentMethod: true,
      amount: true,
      amountReceived: true,
      changeReturned: true,
      reference: true,
      notes: true,
      createdAt: true,
      receivedBy: { select: { id: true, firstName: true, lastName: true } },
    },
  },
} satisfies Prisma.SalesOrderInclude;

type SalesOrderWithRelations = Prisma.SalesOrderGetPayload<{
  include: typeof salesOrderInclude;
}>;

@Injectable()
export class SalesOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private canManageOtherSellers(user: AuthenticatedUser): boolean {
    return user.isSuperAdmin || user.permissions.includes('sales.sale.authorize');
  }

  private assertBranchAccess(user: AuthenticatedUser, branchId: string): void {
    if (user.isSuperAdmin) return;
    const branchIds = allowedBranchIds(user) ?? [];
    if (!branchIds.includes(branchId)) {
      throw new ForbiddenError('BRANCH_SCOPE_DENIED', 'No tiene acceso a la sucursal de esta operación.');
    }
  }

  private async resolveSeller(
    user: AuthenticatedUser,
    requestedSellerId?: string,
    transaction: Prisma.TransactionClient = this.prisma,
  ) {
    let seller;
    if (requestedSellerId) {
      if (!this.canManageOtherSellers(user)) {
        const own = await transaction.seller.findUnique({ where: { userId: user.id } });
        if (!own || own.id !== requestedSellerId) {
          throw new ForbiddenError('SALES_SELLER_SCOPE_DENIED', 'Solo puede registrar ventas a su propio nombre.');
        }
      }
      seller = await transaction.seller.findUnique({
        where: { id: requestedSellerId },
        include: { branches: true },
      });
    } else {
      seller = await transaction.seller.findUnique({
        where: { userId: user.id },
        include: { branches: true },
      });
    }

    if (!seller || !seller.isActive) {
      throw new BusinessRuleError('SALES_SELLER_INVALID', 'El vendedor no existe o está inactivo.');
    }

    if (!seller.branches.length) {
      throw new BusinessRuleError('SALES_SELLER_WITHOUT_BRANCH', 'El vendedor no tiene sucursales asignadas.');
    }

    if (!user.isSuperAdmin) {
      const accessible = allowedBranchIds(user) ?? [];
      if (!seller.branches.some((relation) => accessible.includes(relation.branchId))) {
        throw new ForbiddenError('SALES_SELLER_SCOPE_DENIED', 'El vendedor no pertenece a ninguna sucursal a la que tenga acceso.');
      }
    }
    return seller;
  }

  private async validateWarehouse(
    user: AuthenticatedUser,
    warehouseId: string,
    sellerBranchIds: string[],
    transaction: Prisma.TransactionClient = this.prisma,
  ) {
    const warehouse = await transaction.warehouse.findUnique({ where: { id: warehouseId } });
    if (!warehouse) throw new NotFoundError('WAREHOUSE_NOT_FOUND', 'El almacén indicado no existe.');
    if (!warehouse.isActive || !warehouse.allowOperations || warehouse.isSystem) {
      throw new BusinessRuleError('SALES_WAREHOUSE_NOT_OPERATIONAL', 'El almacén está inactivo o no permite operaciones de venta.');
    }
    if (!warehouse.branchId) {
      throw new BusinessRuleError('SALES_WAREHOUSE_WITHOUT_BRANCH', 'Las ventas deben registrarse en un almacén asociado a una sucursal.');
    }
    this.assertBranchAccess(user, warehouse.branchId);
    if (!sellerBranchIds.includes(warehouse.branchId)) {
      throw new ForbiddenError('SALES_SELLER_WAREHOUSE_BRANCH_MISMATCH', 'El vendedor no está asignado a la sucursal del almacén seleccionado.');
    }
    return warehouse;
  }

  private async validateCustomer(
    customerId: string | null | undefined,
    transaction: Prisma.TransactionClient = this.prisma,
  ) {
    if (!customerId) return null;
    const customer = await transaction.customer.findFirst({
      where: { id: customerId, status: 'ACTIVE', deletedAt: null },
      select: { id: true, legalName: true },
    });
    if (!customer) throw new BusinessRuleError('SALES_CUSTOMER_INVALID', 'El cliente no existe, está inactivo o fue eliminado.');
    return customer;
  }

  private async createCustomerInTransaction(
    input: CreateSalesOrderCustomerDto,
    transaction: Prisma.TransactionClient,
  ) {
    const legalName = input.legalName.trim();
    if (!legalName) {
      throw new BusinessRuleError('SALES_CUSTOMER_NAME_REQUIRED', 'La razón social o nombre del cliente es obligatorio.');
    }

    const taxId = input.taxId?.trim() || null;
    if (taxId) {
      const existingByTaxId = await transaction.customer.findFirst({
        where: { taxId, deletedAt: null },
        select: { id: true, legalName: true, status: true },
      });
      if (existingByTaxId) {
        if (existingByTaxId.status !== 'ACTIVE') {
          throw new BusinessRuleError(
            'SALES_CUSTOMER_INACTIVE_TAX_ID',
            `Ya existe un cliente inactivo con el NIT/documento "${taxId}" (${existingByTaxId.legalName}).`,
          );
        }
        throw new ConflictError(
          'SALES_CUSTOMER_DUPLICATE_TAX_ID',
          `Ya existe un cliente registrado con el NIT/documento "${taxId}" (${existingByTaxId.legalName}). Selecciónelo desde la lista.`,
        );
      }
    }

    return transaction.customer.create({
      data: {
        legalName,
        tradeName: input.tradeName?.trim() || null,
        taxId,
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        status: 'ACTIVE',
      },
      select: { id: true, legalName: true, tradeName: true, taxId: true },
    });
  }

  private async resolveCustomerForOrder(
    dto: Pick<CreateSalesOrderDto, 'customerId' | 'newCustomer'>,
    transaction: Prisma.TransactionClient,
  ): Promise<{
    customerId: string | null;
    createdCustomer: { id: string; legalName: string; tradeName: string | null; taxId: string | null } | null;
  }> {
    if (dto.newCustomer) {
      const createdCustomer = await this.createCustomerInTransaction(dto.newCustomer, transaction);
      return { customerId: createdCustomer.id, createdCustomer };
    }

    const customer = await this.validateCustomer(dto.customerId, transaction);
    return { customerId: customer?.id ?? null, createdCustomer: null };
  }

  private async validateVariants(
    items: Array<{ variantId: string }>,
    transaction: Prisma.TransactionClient = this.prisma,
  ) {
    const ids = items.map((item) => item.variantId);
    const variants = await transaction.productVariant.findMany({
      where: {
        id: { in: ids },
        isActive: true,
        deletedAt: null,
        product: { isActive: true, status: 'ACTIVE', deletedAt: null },
      },
      select: {
        id: true,
        sku: true,
        name: true,
        salePrice: true,
        minSalePrice: true,
      },
    });
    if (variants.length !== ids.length) {
      throw new BusinessRuleError('SALES_VARIANT_INVALID', 'Una o más variantes no existen, están inactivas o pertenecen a productos no disponibles.');
    }

    return variants;
  }

  private assertMinimumSalePrices(
    items: CreateSalesOrderDto['items'],
    variants: Array<{
      id: string;
      sku: string;
      minSalePrice: Prisma.Decimal | null;
    }>,
  ): void {
    const byId = new Map(variants.map((variant) => [variant.id, variant]));

    for (const item of items) {
      const variant = byId.get(item.variantId);
      if (!variant?.minSalePrice) continue;

      const unitPrice = new Prisma.Decimal(item.unitPrice);
      const discountPct = new Prisma.Decimal(item.discountPct ?? 0);
      const factor = new Prisma.Decimal(100).minus(discountPct).div(100);
      const effectivePrice = unitPrice.mul(factor).toDecimalPlaces(2);

      if (effectivePrice.lessThan(variant.minSalePrice)) {
        throw new BusinessRuleError(
          'SALES_PRICE_BELOW_MINIMUM',
          `El precio de venta de "${variant.sku}" no puede ser inferior al mínimo permitido.`,
          {
            variantId: variant.id,
            sku: variant.sku,
            minSalePrice: variant.minSalePrice.toString(),
            effectivePrice: effectivePrice.toString(),
          },
        );
      }
    }
  }

  private calculateItems(items: CreateSalesOrderDto['items']) {
    const decimalItems = items.map((item) => {
      const quantity = new Prisma.Decimal(item.quantity);
      const unitPrice = new Prisma.Decimal(item.unitPrice);
      const discountPct = new Prisma.Decimal(item.discountPct ?? 0);
      const factor = new Prisma.Decimal(100).minus(discountPct).div(100);
      const total = quantity.mul(unitPrice).mul(factor).toDecimalPlaces(2);
      return { variantId: item.variantId, quantity, unitPrice, discountPct, total };
    });
    const subtotal = decimalItems.reduce(
      (sum, item) => sum.plus(item.total),
      new Prisma.Decimal(0),
    ).toDecimalPlaces(2);
    return { items: decimalItems, subtotal, tax: new Prisma.Decimal(0), total: subtotal };
  }

  private computePaymentTotals(
    orderTotal: Prisma.Decimal,
    currentPaidAmount: Prisma.Decimal,
    paymentMethod: PaymentMethod,
    rawAmount: number,
    rawAmountReceived?: number,
  ) {
    const remainingBalance = orderTotal.minus(currentPaidAmount).toDecimalPlaces(2);
    if (remainingBalance.lessThanOrEqualTo(0)) {
      throw new BusinessRuleError('SALES_ALREADY_PAID', 'Esta venta ya no tiene saldo pendiente.');
    }

    const amount = new Prisma.Decimal(rawAmount).toDecimalPlaces(2);
    if (amount.lessThanOrEqualTo(0)) {
      throw new BusinessRuleError('SALES_PAYMENT_INVALID', 'El monto del pago debe ser mayor a cero.');
    }
    if (amount.greaterThan(remainingBalance)) {
      throw new BusinessRuleError(
        'SALES_PAYMENT_EXCEEDS_BALANCE',
        `El pago (${amount.toFixed(2)}) no puede superar el saldo pendiente (${remainingBalance.toFixed(2)}).`,
      );
    }

    let amountReceived: Prisma.Decimal;
    let changeReturned: Prisma.Decimal;

    if (paymentMethod === PaymentMethod.CASH) {
      const receivedValue =
        rawAmountReceived !== undefined && !Number.isNaN(rawAmountReceived)
          ? rawAmountReceived
          : amount.toNumber();
      amountReceived = new Prisma.Decimal(receivedValue).toDecimalPlaces(2);
      if (amountReceived.lessThan(amount)) {
        throw new BusinessRuleError(
          'SALES_PAYMENT_INSUFFICIENT',
          `El efectivo recibido (${amountReceived.toFixed(2)}) es menor al monto a pagar (${amount.toFixed(2)}).`,
        );
      }
      changeReturned = amountReceived.minus(amount).toDecimalPlaces(2);
    } else {
      amountReceived = amount;
      changeReturned = new Prisma.Decimal(0).toDecimalPlaces(2);
    }

    const nextPaidAmount = currentPaidAmount.plus(amount).toDecimalPlaces(2);
    const rawBalanceDue = orderTotal.minus(nextPaidAmount).toDecimalPlaces(2);
    const nextBalanceDue = rawBalanceDue.lessThan(0) ? new Prisma.Decimal(0) : rawBalanceDue;
    const paymentStatus =
      nextBalanceDue.lessThanOrEqualTo(0)
        ? PaymentStatus.PAID
        : nextPaidAmount.greaterThan(0)
          ? PaymentStatus.PARTIAL
          : PaymentStatus.UNPAID;

    return {
      amount,
      amountReceived,
      changeReturned,
      nextPaidAmount,
      nextBalanceDue,
      paymentStatus,
    };
  }

  private async generateSalesOrderCode(
    transaction: Prisma.TransactionClient,
  ): Promise<string> {
    await transaction.$queryRaw<Array<{ locked: boolean }>>`
      SELECT
        pg_advisory_xact_lock(
          hashtext('eumaquimin:sales-order-code')::bigint
        ) IS NULL AS locked
    `;

    const rows = await transaction.salesOrder.findMany({
      where: {
        code: { startsWith: 'VTA-' },
      },
      select: {
        code: true,
      },
    });

    let maximum = 0;

    for (const row of rows) {
      const match = /^VTA-(\d+)$/.exec(row.code);

      if (match) {
        maximum = Math.max(maximum, Number(match[1]));
      }
    }

    return `VTA-${String(maximum + 1).padStart(6, '0')}`;
  }

  private async findOrderOrThrow(id: string, transaction: Prisma.TransactionClient = this.prisma): Promise<SalesOrderWithRelations> {
    const order = await transaction.salesOrder.findUnique({ where: { id }, include: salesOrderInclude });
    if (!order) throw new NotFoundError('SALES_ORDER_NOT_FOUND', 'La venta solicitada no existe.');
    return order;
  }

  private assertOrderScope(user: AuthenticatedUser, order: SalesOrderWithRelations): void {
    if (!order.warehouse.branchId) {
      throw new ForbiddenError('SALES_ORDER_BRANCH_MISSING', 'La venta no está asociada a una sucursal válida.');
    }
    this.assertBranchAccess(user, order.warehouse.branchId);
    if (!this.canManageOtherSellers(user) && order.seller.user.id !== user.id) {
      throw new ForbiddenError('SALES_SELLER_SCOPE_DENIED', 'No tiene autorización para acceder a ventas de otro vendedor.');
    }
  }

  async getWarehouseStock(warehouseId?: string) {
    if (!warehouseId) {
      return { data: [] };
    }

    const rows = await this.prisma.warehouseStock.findMany({
      where: {
        warehouseId,
        warehouse: {
          isActive: true,
          allowOperations: true,
          isSystem: false,
        },
      },
      select: {
        id: true,
        warehouseId: true,
        variantId: true,
        quantity: true,
        reservedQuantity: true,
      },
    });

    return {
      data: rows.map((row) => ({
        id: row.id,
        warehouseId: row.warehouseId,
        variantId: row.variantId,
        quantity: row.quantity.toString(),
        reservedQuantity: row.reservedQuantity.toString(),
        available: Math.max(0, row.quantity.minus(row.reservedQuantity).toNumber()),
      })),
    };
  }

  async getVariantAvailability(
    _user: AuthenticatedUser,
    variantId: string,
    excludeWarehouseId?: string,
  ) {
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        isActive: true,
        deletedAt: null,
        product: { isActive: true, status: 'ACTIVE', deletedAt: null },
      },
      select: { id: true },
    });

    if (!variant) {
      throw new NotFoundError('VARIANT_NOT_FOUND', 'La variante no existe o está inactiva.');
    }

    const rows = await this.prisma.warehouseStock.findMany({
      where: {
        variantId,
        ...(excludeWarehouseId ? { warehouseId: { not: excludeWarehouseId } } : {}),
        warehouse: {
          isActive: true,
          allowOperations: true,
          isSystem: false,
          branchId: { not: null },
        },
      },
      include: {
        warehouse: {
          select: {
            id: true,
            code: true,
            name: true,
            branchId: true,
            branch: {
              select: { id: true, code: true, name: true },
            },
          },
        },
      },
      orderBy: [{ warehouse: { code: 'asc' } }],
    });

    const locations = rows
      .map((row) => {
        const available = row.quantity.minus(row.reservedQuantity);
        return {
          warehouseId: row.warehouse.id,
          warehouseCode: row.warehouse.code,
          warehouseName: row.warehouse.name,
          branchId: row.warehouse.branch?.id ?? row.warehouse.branchId,
          branchCode: row.warehouse.branch?.code ?? null,
          branchName: row.warehouse.branch?.name ?? 'Sucursal',
          available: available.toNumber(),
        };
      })
      .filter((item) => item.available > 0);

    return {
      variantId,
      hasStockElsewhere: locations.length > 0,
      locations,
    };
  }

  async getContext(user: AuthenticatedUser) {
    const seller = await this.prisma.seller.findUnique({
      where: { userId: user.id },
      include: {
        branches: {
          include: {
            branch: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });

    const isManager = this.canManageOtherSellers(user);
    if (!isManager && (!seller || !seller.isActive)) {
      throw new BusinessRuleError(
        'SALES_SELLER_PROFILE_MISSING',
        'Su usuario no tiene un perfil de vendedor activo. Solicite al administrador que lo configure.',
      );
    }
    if (seller && !seller.branches.length && !isManager) {
      throw new BusinessRuleError(
        'SALES_SELLER_WITHOUT_BRANCH',
        'Su perfil de vendedor no tiene sucursales asignadas.',
      );
    }

    const scope = allowedBranchIds(user);
    const sellerBranchIds = seller?.branches.map((item) => item.branchId) ?? [];
    const warehouseBranchIds = seller ? sellerBranchIds : scope;

    const warehouses = await this.prisma.warehouse.findMany({
      where: {
        isActive: true,
        allowOperations: true,
        isSystem: false,
        ...(warehouseBranchIds
          ? { branchId: { in: warehouseBranchIds } }
          : {}),
      },
      select: {
        id: true,
        code: true,
        name: true,
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: { code: 'asc' },
    });

    const statsWhere: Prisma.SalesOrderWhereInput = {
      status: OrderStatus.CONFIRMED,
      ...(seller ? { sellerId: seller.id } : {}),
      ...(scope ? { warehouse: { branchId: { in: scope } } } : {}),
    };
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [allTime, today] = await this.prisma.$transaction([
      this.prisma.salesOrder.aggregate({
        where: statsWhere,
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.prisma.salesOrder.aggregate({
        where: { ...statsWhere, orderDate: { gte: todayStart } },
        _sum: { total: true },
        _count: { _all: true },
      }),
    ]);

    const amount = (value: Prisma.Decimal | null): string =>
      (value ?? new Prisma.Decimal(0)).toDecimalPlaces(2).toString();

    return {
      seller: seller
        ? {
            id: seller.id,
            code: seller.code,
            branches: seller.branches.map((item) => item.branch),
          }
        : null,
      warehouses,
      stats: {
        confirmedSales: allTime._count._all,
        totalSold: amount(allTime._sum.total),
        todaySales: today._count._all,
        todayTotal: amount(today._sum.total),
      },
    };
  }

  async getReceivables(user: AuthenticatedUser) {
    const branchIds = allowedBranchIds(user);
    if (!user.isSuperAdmin && (!branchIds || branchIds.length === 0)) {
      return {
        data: [],
        summary: { totalPending: '0.00', ordersCount: 0, debtorsCount: 0 },
      };
    }

    const orders = await this.prisma.salesOrder.findMany({
      where: {
        status: OrderStatus.CONFIRMED,
        balanceDue: { gt: 0 },
        ...(!user.isSuperAdmin ? { warehouse: { branchId: { in: branchIds ?? [] } } } : {}),
        ...(!this.canManageOtherSellers(user) ? { seller: { userId: user.id } } : {}),
      },
      include: salesOrderInclude,
      orderBy: { orderDate: 'desc' },
    });

    const totalPending = orders.reduce(
      (sum, row) => sum.plus(row.balanceDue),
      new Prisma.Decimal(0),
    );

    const uniqueCustomerIds = new Set(
      orders.map((row) => row.customerId).filter((id): id is string => Boolean(id)),
    );

    return {
      data: orders,
      summary: {
        totalPending: totalPending.toDecimalPlaces(2).toFixed(2),
        ordersCount: orders.length,
        debtorsCount: uniqueCustomerIds.size,
      },
    };
  }

  async findAll(user: AuthenticatedUser, query: SalesOrderQueryDto): Promise<PaginatedResult<SalesOrderWithRelations>> {
    const branchIds = allowedBranchIds(user);
    if (!user.isSuperAdmin && (!branchIds || branchIds.length === 0)) {
      return buildPaginatedResult([], 0, query.page, query.pageSize);
    }
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
      throw new BusinessRuleError('SALES_DATE_FILTER_INVALID', 'El rango de fechas no es válido.');
    }
    if (from && to && from > to) {
      throw new BusinessRuleError('SALES_DATE_RANGE_INVALID', 'La fecha inicial no puede ser posterior a la fecha final.');
    }

    const where: Prisma.SalesOrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.sellerId ? { sellerId: query.sellerId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
      ...(query.search ? { OR: [
        { code: { contains: query.search, mode: 'insensitive' } },
        { notes: { contains: query.search, mode: 'insensitive' } },
        { customer: { is: { legalName: { contains: query.search, mode: 'insensitive' } } } },
      ] } : {}),
      ...(from || to ? { orderDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(!user.isSuperAdmin ? { warehouse: { branchId: { in: branchIds ?? [] } } } : {}),
      ...(!this.canManageOtherSellers(user) ? { seller: { userId: user.id } } : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.salesOrder.findMany({
        where,
        include: salesOrderInclude,
        orderBy: { orderDate: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.salesOrder.count({ where }),
    ]);
    return buildPaginatedResult(rows, total, query.page, query.pageSize);
  }

  async findOne(user: AuthenticatedUser, id: string): Promise<SalesOrderWithRelations> {
    const order = await this.findOrderOrThrow(id);
    this.assertOrderScope(user, order);
    return order;
  }

  async create(user: AuthenticatedUser, dto: CreateSalesOrderDto, meta: RequestMeta) {
    const seller = await this.resolveSeller(user, dto.sellerId);
    const sellerBranchIds = seller.branches.map((branch) => branch.branchId);
    await this.validateWarehouse(user, dto.warehouseId, sellerBranchIds);
    if (!dto.newCustomer) {
      await this.validateCustomer(dto.customerId);
    }
    const variants = await this.validateVariants(dto.items);
    this.assertMinimumSalePrices(dto.items, variants);
    const totals = this.calculateItems(dto.items);

    const { order: created, createdCustomer } = await this.prisma.$transaction(async (tx) => {
      const { customerId, createdCustomer: newCustomerRecord } =
        await this.resolveCustomerForOrder(dto, tx);
      const code = await this.generateSalesOrderCode(tx);
      const order = await tx.salesOrder.create({
        data: {
          code,
          customerId,
          sellerId: seller.id,
          warehouseId: dto.warehouseId,
          createdByUserId: user.id,
          status: OrderStatus.DRAFT,
          paymentStatus: PaymentStatus.UNPAID,
          subtotal: totals.subtotal,
          tax: totals.tax,
          total: totals.total,
          paidAmount: new Prisma.Decimal(0),
          balanceDue: totals.total,
          notes: dto.notes ?? null,
          items: {
            create: totals.items.map((item) => ({
              variantId: item.variantId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              discountPct: item.discountPct,
              total: item.total,
            })),
          },
        },
        include: salesOrderInclude,
      });

      return { order, createdCustomer: newCustomerRecord };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (createdCustomer) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'CUSTOMER_CREATED',
        entityType: 'customer',
        entityId: createdCustomer.id,
        afterData: {
          legalName: createdCustomer.legalName,
          tradeName: createdCustomer.tradeName,
          taxId: createdCustomer.taxId,
          source: 'salesOrder',
          salesOrderId: created.id,
        },
        ...meta,
      });
    }

    await this.audit.record({
      actorUserId: user.id,
      action: 'SALES_ORDER_CREATED',
      entityType: 'salesOrder',
      entityId: created.id,
      afterData: {
        code: created.code,
        status: created.status,
        total: created.total.toString(),
        sellerId: created.sellerId,
        warehouseId: created.warehouseId,
        customerId: created.customerId,
      },
      ...meta,
    });
    return created;
  }

  async update(user: AuthenticatedUser, id: string, dto: UpdateSalesOrderDto, meta: RequestMeta) {
    const before = await this.findOrderOrThrow(id);
    this.assertOrderScope(user, before);
    if (before.status !== OrderStatus.DRAFT) {
      throw new BusinessRuleError('SALES_ORDER_NOT_EDITABLE', 'Solo se pueden modificar ventas en estado DRAFT.');
    }

    const nextWarehouseId = dto.warehouseId ?? before.warehouseId;
    const seller = await this.resolveSeller(user, before.sellerId);
    await this.validateWarehouse(user, nextWarehouseId, seller.branches.map((branch) => branch.branchId));
    if (dto.customerId !== undefined) await this.validateCustomer(dto.customerId);
    if (dto.items) {
      const variants = await this.validateVariants(dto.items);
      this.assertMinimumSalePrices(dto.items, variants);
    }
    const totals = dto.items ? this.calculateItems(dto.items) : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.salesOrder.findUnique({ where: { id }, select: { status: true } });
      if (!current) throw new NotFoundError('SALES_ORDER_NOT_FOUND', 'La venta solicitada no existe.');
      if (current.status !== OrderStatus.DRAFT) {
        throw new BusinessRuleError('SALES_ORDER_NOT_EDITABLE', 'La venta dejó de estar en borrador y no puede modificarse.');
      }
      if (dto.items && totals) await tx.salesOrderItem.deleteMany({ where: { salesOrderId: id } });
      return tx.salesOrder.update({
        where: { id },
        data: {
          ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
          ...(dto.warehouseId ? { warehouseId: dto.warehouseId } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(totals ? {
            subtotal: totals.subtotal,
            tax: totals.tax,
            total: totals.total,
            paidAmount: new Prisma.Decimal(0),
            balanceDue: totals.total,
            items: { create: totals.items.map((item) => ({
              variantId: item.variantId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              discountPct: item.discountPct,
              total: item.total,
            })) },
          } : {}),
        },
        include: salesOrderInclude,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    await this.audit.record({
      actorUserId: user.id,
      action: 'SALES_ORDER_UPDATED',
      entityType: 'salesOrder',
      entityId: id,
      beforeData: { code: before.code, status: before.status, total: before.total.toString() },
      afterData: { code: updated.code, status: updated.status, total: updated.total.toString() },
      ...meta,
    });
    return updated;
  }

  async confirm(
    user: AuthenticatedUser,
    id: string,
    dto: ConfirmSalesOrderDto,
    meta: RequestMeta,
  ) {
    let paymentSummary: {
      paymentMethod: PaymentMethod;
      total: string;
      amountPaid: string;
      amountReceived: string;
      changeReturned: string;
      balanceDue: string;
      paymentStatus: PaymentStatus;
      paymentReference: string | null;
    } | null = null;

    const result = await this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({
        where: { id },
        include: {
          items: { orderBy: { createdAt: 'asc' } },
          warehouse: true,
          seller: { include: { branches: true } },
        },
      });
      if (!order) throw new NotFoundError('SALES_ORDER_NOT_FOUND', 'La venta solicitada no existe.');
      if (!order.warehouse.branchId) throw new BusinessRuleError('SALES_WAREHOUSE_WITHOUT_BRANCH', 'El almacén no pertenece a una sucursal.');
      this.assertBranchAccess(user, order.warehouse.branchId);
      if (!this.canManageOtherSellers(user) && order.seller.userId !== user.id) {
        throw new ForbiddenError('SALES_SELLER_SCOPE_DENIED', 'No puede confirmar ventas de otro vendedor.');
      }
      if (order.status === OrderStatus.CONFIRMED) {
        return tx.salesOrder.findUnique({ where: { id }, include: salesOrderInclude });
      }
      if (order.status !== OrderStatus.DRAFT) {
        throw new BusinessRuleError('SALES_ORDER_NOT_CONFIRMABLE', 'Solo se pueden confirmar ventas en estado DRAFT.');
      }
      if (!order.warehouse.isActive || !order.warehouse.allowOperations || order.warehouse.isSystem) {
        throw new BusinessRuleError('SALES_WAREHOUSE_NOT_OPERATIONAL', 'El almacén no permite operaciones de venta.');
      }
      if (!order.items.length) throw new BusinessRuleError('SALES_ORDER_EMPTY', 'No se puede confirmar una venta sin detalles.');

      const orderTotal = new Prisma.Decimal(order.total).toDecimalPlaces(2);
      const currentPaid = new Prisma.Decimal(order.paidAmount).toDecimalPlaces(2);
      const paymentMethod = dto.paymentMethod as PaymentMethod;
      const paymentReference = dto.paymentReference?.trim() || null;

      const amountToApply =
        dto.amount !== undefined && !Number.isNaN(dto.amount)
          ? dto.amount
          : orderTotal.minus(currentPaid).toNumber();

      const calc = this.computePaymentTotals(
        orderTotal,
        currentPaid,
        paymentMethod,
        amountToApply,
        dto.amountReceived,
      );

      if (calc.nextBalanceDue.greaterThan(0) && !order.customerId) {
        throw new BusinessRuleError(
          'SALES_CREDIT_CUSTOMER_REQUIRED',
          'Para dejar un pago a cuenta con saldo pendiente debe asociar un cliente a la venta.',
        );
      }

      paymentSummary = {
        paymentMethod,
        total: orderTotal.toFixed(2),
        amountPaid: calc.amount.toFixed(2),
        amountReceived: calc.amountReceived.toFixed(2),
        changeReturned: calc.changeReturned.toFixed(2),
        balanceDue: calc.nextBalanceDue.toFixed(2),
        paymentStatus: calc.paymentStatus,
        paymentReference,
      };

      const movementRows: Array<{
        variantId: string;
        quantity: Prisma.Decimal;
        previousBalance: Prisma.Decimal;
        newBalance: Prisma.Decimal;
        itemId: string;
      }> = [];

      for (const item of order.items) {
        const stock = await tx.warehouseStock.findUnique({
          where: { warehouseId_variantId: { warehouseId: order.warehouseId, variantId: item.variantId } },
        });
        if (!stock) {
          throw new BusinessRuleError('SALES_INSUFFICIENT_STOCK', `No existe stock registrado para la variante ${item.variantId}.`);
        }
        const available = stock.quantity.minus(stock.reservedQuantity);
        if (available.lessThan(item.quantity)) {
          throw new BusinessRuleError(
            'SALES_INSUFFICIENT_STOCK',
            `Stock insuficiente para la variante ${item.variantId}. Disponible: ${available.toString()}, solicitado: ${item.quantity.toString()}.`,
          );
        }
        const changed = await tx.warehouseStock.updateMany({
          where: { id: stock.id, quantity: stock.quantity, reservedQuantity: stock.reservedQuantity },
          data: { quantity: { decrement: item.quantity } },
        });
        if (changed.count !== 1) {
          throw new ConflictError('SALES_STOCK_CONCURRENT_CHANGE', 'El stock cambió durante la confirmación. Vuelva a intentar la operación.');
        }
        movementRows.push({
          variantId: item.variantId,
          quantity: item.quantity,
          previousBalance: stock.quantity,
          newBalance: stock.quantity.minus(item.quantity),
          itemId: item.id,
        });
      }

      for (const [index, movement] of movementRows.entries()) {
        const movementCode = `MOV-${order.code}-${String(index + 1).padStart(2, '0')}`;
        await tx.inventoryMovement.create({
          data: {
            code: movementCode,
            type: InventoryMovementType.EXIT,
            status: InventoryMovementStatus.CONFIRMED,
            warehouseId: order.warehouseId,
            variantId: movement.variantId,
            salesOrderId: order.id,
            salesOrderItemId: movement.itemId,
            quantity: movement.quantity,
            previousBalance: movement.previousBalance,
            newBalance: movement.newBalance,
            reason: 'Salida por confirmación de venta',
            reference: order.code,
            notes: `Movimiento generado al confirmar la venta ${order.code}.`,
            createdByUserId: user.id,
            approvedByUserId: user.id,
            confirmedAt: new Date(),
          },
        });
      }

      await tx.salesOrderPayment.create({
        data: {
          salesOrderId: order.id,
          paymentMethod,
          amount: calc.amount,
          amountReceived: calc.amountReceived,
          changeReturned: calc.changeReturned,
          reference: paymentReference,
          notes: dto.notes?.trim() || (calc.nextBalanceDue.greaterThan(0) ? 'Pago inicial a cuenta' : 'Pago completo al confirmar'),
          receivedByUserId: user.id,
        },
      });

      await tx.salesOrder.update({
        where: { id },
        data: {
          status: OrderStatus.CONFIRMED,
          paymentStatus: calc.paymentStatus,
          paidAmount: calc.nextPaidAmount,
          balanceDue: calc.nextBalanceDue,
          confirmedAt: new Date(),
        },
      });

      return tx.salesOrder.findUnique({ where: { id }, include: salesOrderInclude });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'SALES_ORDER_CONFIRMED',
        entityType: 'salesOrder',
        entityId: id,
        afterData: {
          code: result.code,
          status: result.status,
          paymentStatus: result.paymentStatus,
          total: result.total.toString(),
          paidAmount: result.paidAmount.toString(),
          balanceDue: result.balanceDue.toString(),
          payment: paymentSummary,
          movementIds: result.movements.map((movement) => movement.id),
        },
        ...meta,
      });
    }
    return result;
  }

  async registerPayment(
    user: AuthenticatedUser,
    orderId: string,
    dto: RegisterSalesPaymentDto,
    meta: RequestMeta,
  ) {
    let paymentSummary: {
      paymentMethod: PaymentMethod;
      amountPaid: string;
      amountReceived: string;
      changeReturned: string;
      paidAmount: string;
      balanceDue: string;
      paymentStatus: PaymentStatus;
      reference: string | null;
    } | null = null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({
        where: { id: orderId },
        include: { warehouse: true, seller: true },
      });
      if (!order) throw new NotFoundError('SALES_ORDER_NOT_FOUND', 'La venta solicitada no existe.');
      if (!order.warehouse.branchId) {
        throw new BusinessRuleError('SALES_WAREHOUSE_WITHOUT_BRANCH', 'El almacén no pertenece a una sucursal.');
      }
      this.assertBranchAccess(user, order.warehouse.branchId);
      if (!this.canManageOtherSellers(user) && order.seller.userId !== user.id) {
        throw new ForbiddenError('SALES_SELLER_SCOPE_DENIED', 'No puede registrar abonos de ventas de otro vendedor.');
      }
      if (order.status !== OrderStatus.CONFIRMED) {
        throw new BusinessRuleError('SALES_ORDER_NOT_CONFIRMED', 'Solo se pueden registrar abonos en ventas confirmadas.');
      }

      const paymentMethod = dto.paymentMethod as PaymentMethod;
      const reference = dto.reference?.trim() || null;

      const calc = this.computePaymentTotals(
        new Prisma.Decimal(order.total),
        new Prisma.Decimal(order.paidAmount),
        paymentMethod,
        dto.amount,
        dto.amountReceived,
      );

      paymentSummary = {
        paymentMethod,
        amountPaid: calc.amount.toFixed(2),
        amountReceived: calc.amountReceived.toFixed(2),
        changeReturned: calc.changeReturned.toFixed(2),
        paidAmount: calc.nextPaidAmount.toFixed(2),
        balanceDue: calc.nextBalanceDue.toFixed(2),
        paymentStatus: calc.paymentStatus,
        reference,
      };

      await tx.salesOrderPayment.create({
        data: {
          salesOrderId: order.id,
          paymentMethod,
          amount: calc.amount,
          amountReceived: calc.amountReceived,
          changeReturned: calc.changeReturned,
          reference,
          notes: dto.notes?.trim() || (calc.nextBalanceDue.lessThanOrEqualTo(0) ? 'Saldo cancelado por completo' : 'Abono a cuenta'),
          receivedByUserId: user.id,
        },
      });

      return tx.salesOrder.update({
        where: { id: order.id },
        data: {
          paidAmount: calc.nextPaidAmount,
          balanceDue: calc.nextBalanceDue,
          paymentStatus: calc.paymentStatus,
        },
        include: salesOrderInclude,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    await this.audit.record({
      actorUserId: user.id,
      action: 'SALES_ORDER_PAYMENT_REGISTERED',
      entityType: 'salesOrder',
      entityId: orderId,
      afterData: {
        code: updated.code,
        total: updated.total.toString(),
        paidAmount: updated.paidAmount.toString(),
        balanceDue: updated.balanceDue.toString(),
        paymentStatus: updated.paymentStatus,
        payment: paymentSummary,
      },
      ...meta,
    });

    return updated;
  }

  async cancel(user: AuthenticatedUser, id: string, dto: CancelSalesOrderDto, meta: RequestMeta) {
    const before = await this.findOrderOrThrow(id);
    this.assertOrderScope(user, before);
    if (before.status !== OrderStatus.DRAFT) {
      throw new BusinessRuleError('SALES_ORDER_NOT_CANCELLABLE', 'Solo se pueden cancelar ventas en estado DRAFT. Una venta confirmada no puede cancelarse por este procedimiento.');
    }
    const cancelled = await this.prisma.salesOrder.updateMany({
      where: { id, status: OrderStatus.DRAFT },
      data: { status: OrderStatus.CANCELLED, cancelledAt: new Date(), cancellationReason: dto.reason },
    });
    if (cancelled.count !== 1) throw new ConflictError('SALES_ORDER_STATE_CHANGED', 'El estado de la venta cambió. Actualice la información e intente nuevamente.');
    const result = await this.findOrderOrThrow(id);
    await this.audit.record({
      actorUserId: user.id,
      action: 'SALES_ORDER_CANCELLED',
      entityType: 'salesOrder',
      entityId: id,
      beforeData: { status: before.status },
      afterData: { status: result.status, cancellationReason: dto.reason },
      ...meta,
    });
    return result;
  }

  async reassignSeller(user: AuthenticatedUser, id: string, dto: ReassignSalesOrderDto, meta: RequestMeta) {
    const before = await this.findOrderOrThrow(id);
    this.assertOrderScope(user, before);
    if (!this.canManageOtherSellers(user)) {
      throw new ForbiddenError('SALES_REASSIGN_FORBIDDEN', 'No tiene permiso para reasignar ventas.');
    }
    if (before.status !== OrderStatus.DRAFT) {
      throw new BusinessRuleError('SALES_ORDER_NOT_REASSIGNABLE', 'Solo se pueden reasignar ventas en estado DRAFT.');
    }
    const seller = await this.resolveSeller(user, dto.sellerId);
    const targetBranchIds = seller.branches.map((branch) => branch.branchId);
    if (!before.warehouse.branchId || !targetBranchIds.includes(before.warehouse.branchId)) {
      throw new BusinessRuleError('SALES_REASSIGN_BRANCH_MISMATCH', 'El nuevo vendedor debe estar asignado a la sucursal del almacén de la venta.');
    }
    const changed = await this.prisma.salesOrder.updateMany({
      where: { id, status: OrderStatus.DRAFT },
      data: { sellerId: seller.id },
    });
    if (changed.count !== 1) throw new ConflictError('SALES_ORDER_STATE_CHANGED', 'La venta cambió de estado y no pudo reasignarse.');
    const result = await this.findOrderOrThrow(id);
    await this.audit.record({
      actorUserId: user.id,
      action: 'SALES_ORDER_SELLER_REASSIGNED',
      entityType: 'salesOrder',
      entityId: id,
      beforeData: { sellerId: before.sellerId },
      afterData: { sellerId: result.sellerId },
      ...meta,
    });
    return result;
  }

  async findBySeller(user: AuthenticatedUser, sellerId: string, query: SalesOrderQueryDto) {
    const seller = await this.resolveSeller(user, sellerId);
    const userBranchIds = allowedBranchIds(user);
    const branchIds = seller.branches
      .map((branch) => branch.branchId)
      .filter((branchId) => user.isSuperAdmin || (userBranchIds ?? []).includes(branchId));
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.SalesOrderWhereInput = {
      sellerId: seller.id,
      warehouse: { branchId: { in: branchIds } },
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { OR: [
        { code: { contains: query.search, mode: 'insensitive' } },
        { notes: { contains: query.search, mode: 'insensitive' } },
      ] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.salesOrder.findMany({ where, include: salesOrderInclude, orderBy: { orderDate: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.salesOrder.count({ where }),
    ]);
    return buildPaginatedResult(rows, total, page, pageSize);
  }

  async getSellerStats(user: AuthenticatedUser, sellerId: string) {
    const seller = await this.resolveSeller(user, sellerId);
    const userBranchIds = allowedBranchIds(user);
    const branchIds = seller.branches
      .map((branch) => branch.branchId)
      .filter((branchId) => user.isSuperAdmin || (userBranchIds ?? []).includes(branchId));
    const orders = await this.prisma.salesOrder.findMany({
      where: {
        sellerId: seller.id,
        status: OrderStatus.CONFIRMED,
        warehouse: { branchId: { in: branchIds } },
      },
      select: { total: true, orderDate: true },
    });
    const salesByDay: Record<string, number> = {};
    let totalSold = new Prisma.Decimal(0);
    for (const order of orders) {
      totalSold = totalSold.plus(order.total);
      const day = order.orderDate.toISOString().slice(0, 10);
      salesByDay[day] = (salesByDay[day] ?? 0) + 1;
    }
    return {
      sellerId: seller.id,
      totalSold: totalSold.toDecimalPlaces(2).toString(),
      confirmedSales: orders.length,
      salesByDay,
    };
  }
}