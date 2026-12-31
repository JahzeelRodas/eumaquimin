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
import type { RequestMeta } from '../../common/utils/request-meta.util';
import {
  createExcelExport,
  exportSubtitle,
  statusLabel,
  type ExcelExportResult,
} from '../../common/excel/excel-export.util';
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
      assignedQrAccountId: true,
      assignedQrAccount: {
        select: { id: true, code: true, label: true, holderName: true, bankName: true, isActive: true },
      },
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
      qrAccountId: true,
      qrAccount: {
        select: { id: true, code: true, label: true, holderName: true, bankName: true },
      },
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

  private async resolveSeller(
    user: AuthenticatedUser,
    requestedSellerId?: string,
    transaction: Prisma.TransactionClient = this.prisma,
  ) {
    if (requestedSellerId) {
      if (!this.canManageOtherSellers(user)) {
        const own = await transaction.seller.findUnique({ where: { userId: user.id } });
        if (!own || own.id !== requestedSellerId) {
          throw new ForbiddenError('SALES_SELLER_SCOPE_DENIED', 'Solo puede registrar ventas a su propio nombre.');
        }
      }
      const seller = await transaction.seller.findUnique({
        where: { id: requestedSellerId },
        include: { branches: true },
      });

      if (!seller || !seller.isActive) {
        throw new BusinessRuleError('SALES_SELLER_INVALID', 'El vendedor no existe o está inactivo.');
      }

      return seller;
    }

    let seller = await transaction.seller.findUnique({
      where: { userId: user.id },
      include: { branches: true },
    });

    if (!seller && this.canManageOtherSellers(user)) {
      const code = `ADM-${user.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'ADMIN'}`;
      seller = await transaction.seller.create({
        data: {
          userId: user.id,
          code,
          isActive: true,
        },
        include: { branches: true },
      });
    }

    if (!seller || !seller.isActive) {
      throw new BusinessRuleError('SALES_SELLER_INVALID', 'El vendedor no existe o está inactivo.');
    }

    return seller;
  }

  private async validateWarehouse(
    warehouseId: string,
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

  private calculateItem(item: CreateSalesOrderDto['items'][number]) {
    const quantity = new Prisma.Decimal(item.quantity);
    const unitPrice = new Prisma.Decimal(item.unitPrice);
    const grossExact = quantity.mul(unitPrice);
    const gross = grossExact.toDecimalPlaces(2);

    if (gross.lessThan(0)) {
      throw new BusinessRuleError(
        'SALES_ITEM_SUBTOTAL_INVALID',
        'El subtotal de la línea no puede ser negativo.',
        { variantId: item.variantId },
      );
    }

    let discountAmount: Prisma.Decimal;
    let total: Prisma.Decimal;

    if (item.discountAmount !== undefined) {
      discountAmount = new Prisma.Decimal(item.discountAmount).toDecimalPlaces(2);
      if (discountAmount.lessThan(0)) {
        throw new BusinessRuleError(
          'SALES_DISCOUNT_INVALID',
          'El descuento no puede ser negativo.',
          { variantId: item.variantId },
        );
      }
      if (discountAmount.greaterThan(gross)) {
        throw new BusinessRuleError(
          'SALES_DISCOUNT_EXCEEDS_LINE',
          'El descuento no puede superar el subtotal de la línea.',
          {
            variantId: item.variantId,
            lineSubtotal: gross.toFixed(2),
            discountAmount: discountAmount.toFixed(2),
          },
        );
      }
      total = gross.minus(discountAmount).toDecimalPlaces(2);
    } else {
      const legacyDiscountPct = new Prisma.Decimal(item.discountPct ?? 0);
      if (legacyDiscountPct.lessThan(0) || legacyDiscountPct.greaterThan(100)) {
        throw new BusinessRuleError(
          'SALES_DISCOUNT_PCT_INVALID',
          'El porcentaje de descuento debe estar entre 0 y 100.',
          { variantId: item.variantId },
        );
      }
      const factor = new Prisma.Decimal(100).minus(legacyDiscountPct).div(100);
      const rawTotal = grossExact.mul(factor).toDecimalPlaces(2);
      total = rawTotal.lessThan(0) ? new Prisma.Decimal(0) : rawTotal;
      discountAmount = gross.minus(total).toDecimalPlaces(2);
      if (discountAmount.greaterThan(gross)) {
        discountAmount = gross;
        total = new Prisma.Decimal(0);
      }
    }

    const discountPct = gross.greaterThan(0)
      ? discountAmount.div(gross).mul(100).toDecimalPlaces(2)
      : new Prisma.Decimal(0);

    return {
      variantId: item.variantId,
      quantity,
      unitPrice,
      discountAmount,
      discountPct,
      total,
    };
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

      const line = this.calculateItem(item);
      const effectivePrice = line.quantity.greaterThan(0)
        ? line.total.div(line.quantity).toDecimalPlaces(2)
        : line.unitPrice;

      if (effectivePrice.lessThan(0)) {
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
      const line = this.calculateItem(item);
      return {
        variantId: line.variantId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountAmount: line.discountAmount,
        discountPct: line.discountPct,
        total: line.total,
      };
    });
    const subtotal = decimalItems
      .reduce((sum, item) => sum.plus(item.total), new Prisma.Decimal(0))
      .toDecimalPlaces(2);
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

  /**
   * Cuenta QR destino de un pago QR: la seleccionada al cobrar o, si no se
   * envió ninguna, la asignada por defecto al vendedor de la venta.
   * Para pagos en efectivo no aplica (null). Lanza error de negocio si el
   * pago es QR y no se puede determinar una cuenta activa.
   */
  private async resolveQrAccount(
    tx: Prisma.TransactionClient,
    seller: { assignedQrAccountId: string | null },
    paymentMethod: PaymentMethod,
    requestedQrAccountId?: string,
  ): Promise<{ id: string; code: string; label: string; holderName: string } | null> {
    if (paymentMethod !== PaymentMethod.QR) return null;

    const qrAccountId = requestedQrAccountId ?? seller.assignedQrAccountId ?? undefined;
    if (!qrAccountId) {
      throw new BusinessRuleError(
        'SALES_QR_ACCOUNT_REQUIRED',
        'Para cobrar por QR debe seleccionar la cuenta QR de Banca Móvil destino (o asignar una cuenta QR por defecto al vendedor).',
      );
    }

    const account = await tx.paymentQrAccount.findUnique({
      where: { id: qrAccountId },
      select: { id: true, code: true, label: true, holderName: true, isActive: true },
    });
    if (!account) {
      throw new BusinessRuleError('QR_ACCOUNT_NOT_FOUND', 'La cuenta QR destino no existe.');
    }
    if (!account.isActive) {
      throw new BusinessRuleError(
        'QR_ACCOUNT_INACTIVE',
        `La cuenta QR ${account.code} está inactiva. Seleccione otra cuenta QR para cobrar.`,
      );
    }
    return account;
  }

  private async generateSalesOrderCode(
    transaction: Prisma.TransactionClient,
    sellerId: string,
  ): Promise<string> {
    await transaction.$queryRaw<Array<{ locked: boolean }>>`
      SELECT
        pg_advisory_xact_lock(
          hashtext(${`eumaquimin:sales-order-code:${sellerId}`})::bigint
        ) IS NULL AS locked
    `;

    const seller = await transaction.seller.findUnique({
      where: { id: sellerId },
      select: { id: true, code: true },
    });

    const rawTag = seller?.code
      ? seller.code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
      : sellerId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
    const sellerTag = rawTag || 'VND';

    const rows = await transaction.salesOrder.findMany({
      where: {
        sellerId,
      },
      select: {
        code: true,
      },
    });

    const scopedPattern = new RegExp(`^VTA-${sellerTag}-(\\d+)$`, 'i');
    const legacyPattern = /^VTA-(\d+)$/i;
    let maximum = 0;

    for (const row of rows) {
      const scopedMatch = scopedPattern.exec(row.code);
      if (scopedMatch) {
        maximum = Math.max(maximum, Number(scopedMatch[1]));
        continue;
      }

      const legacyMatch = legacyPattern.exec(row.code);
      if (legacyMatch) {
        maximum = Math.max(maximum, Number(legacyMatch[1]));
      }
    }

    return `VTA-${sellerTag}-${String(maximum + 1).padStart(6, '0')}`;
  }

  private async findOrderOrThrow(
    id: string,
    transaction: Prisma.TransactionClient = this.prisma,
  ): Promise<SalesOrderWithRelations> {
    const order = await transaction.salesOrder.findUnique({ where: { id }, include: salesOrderInclude });
    if (!order) throw new NotFoundError('SALES_ORDER_NOT_FOUND', 'La venta solicitada no existe.');
    return order;
  }

  private assertOrderScope(user: AuthenticatedUser, order: SalesOrderWithRelations): void {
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
        assignedQrAccount: {
          select: {
            id: true,
            code: true,
            label: true,
            holderName: true,
            bankName: true,
            accountNumber: true,
            qrImageUrl: true,
            qrPayload: true,
            isActive: true,
          },
        },
      },
    });

    const qrAccounts = await this.prisma.paymentQrAccount.findMany({
      where: { isActive: true },
      select: {
        id: true,
        code: true,
        label: true,
        holderName: true,
        bankName: true,
        accountNumber: true,
        phone: true,
        qrImageUrl: true,
        qrPayload: true,
        isActive: true,
        sortOrder: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });

    const isManager = this.canManageOtherSellers(user);
    if (!isManager && (!seller || !seller.isActive)) {
      throw new BusinessRuleError(
        'SALES_SELLER_PROFILE_MISSING',
        'Su usuario no tiene un perfil de vendedor activo. Solicite al administrador que lo configure.',
      );
    }

    const warehouses = await this.prisma.warehouse.findMany({
      where: {
        isActive: true,
        allowOperations: true,
        isSystem: false,
        branchId: { not: null },
      },
      select: {
        id: true,
        code: true,
        name: true,
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ branch: { name: 'asc' } }, { code: 'asc' }],
    });

    const statsWhere: Prisma.SalesOrderWhereInput = {
      status: OrderStatus.CONFIRMED,
      ...(!isManager
        ? seller
          ? { sellerId: seller.id }
          : { seller: { userId: user.id } }
        : {}),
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
            assignedQrAccountId: seller.assignedQrAccountId,
            assignedQrAccount: seller.assignedQrAccount,
          }
        : null,
      qrAccounts,
      warehouses,
      stats: {
        confirmedSales: allTime._count._all,
        totalSold: amount(allTime._sum.total),
        todaySales: today._count._all,
        todayTotal: amount(today._sum.total),
      },
    };
  }

  private formatQrAccountLabel(
    qrAccount: { label?: string | null; holderName?: string | null; code?: string | null } | null | undefined,
  ): string {
    const rawLabel = qrAccount?.label?.trim();
    if (rawLabel) {
      return /^qr\b/i.test(rawLabel) ? rawLabel : `QR ${rawLabel}`;
    }
    const holder = qrAccount?.holderName?.trim();
    if (holder) {
      return `QR ${holder}`;
    }
    const code = qrAccount?.code?.trim();
    return code ? `QR ${code}` : 'QR';
  }

  async getPaymentMethodsSummary(user: AuthenticatedUser, query: SalesOrderQueryDto) {
    const orderWhere = this.buildListWhere(user, query);

    const payments = await this.prisma.salesOrderPayment.findMany({
      where: {
        salesOrder: {
          ...orderWhere,
          status: query.status ?? OrderStatus.CONFIRMED,
        },
      },
      select: {
        amount: true,
        paymentMethod: true,
        qrAccountId: true,
        qrAccount: {
          select: {
            id: true,
            code: true,
            label: true,
            holderName: true,
            bankName: true,
            isActive: true,
          },
        },
        salesOrder: {
          select: {
            id: true,
            seller: {
              select: {
                id: true,
                code: true,
                assignedQrAccount: {
                  select: {
                    id: true,
                    code: true,
                    label: true,
                    holderName: true,
                    bankName: true,
                    isActive: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    type BreakdownEntry = {
      key: string;
      method: PaymentMethod;
      label: string;
      qrAccountId: string | null;
      qrCode: string | null;
      holderName: string | null;
      bankName: string | null;
      amountDecimal: Prisma.Decimal;
      paymentsCount: number;
      orderIds: Set<string>;
    };

    const grouped = new Map<string, BreakdownEntry>();
    let totalCollected = new Prisma.Decimal(0);
    let cashTotal = new Prisma.Decimal(0);
    let qrTotal = new Prisma.Decimal(0);
    const countedOrders = new Set<string>();

    for (const payment of payments) {
      const amt = new Prisma.Decimal(payment.amount).toDecimalPlaces(2);
      totalCollected = totalCollected.plus(amt);
      countedOrders.add(payment.salesOrder.id);

      if (payment.paymentMethod === PaymentMethod.CASH) {
        cashTotal = cashTotal.plus(amt);
        const key = 'CASH';
        const existing = grouped.get(key) ?? {
          key,
          method: PaymentMethod.CASH,
          label: 'Efectivo',
          qrAccountId: null,
          qrCode: null,
          holderName: null,
          bankName: null,
          amountDecimal: new Prisma.Decimal(0),
          paymentsCount: 0,
          orderIds: new Set<string>(),
        };
        existing.amountDecimal = existing.amountDecimal.plus(amt);
        existing.paymentsCount += 1;
        existing.orderIds.add(payment.salesOrder.id);
        grouped.set(key, existing);
        continue;
      }

      if (payment.paymentMethod === PaymentMethod.QR) {
        qrTotal = qrTotal.plus(amt);
        const effectiveQr = payment.qrAccount ?? payment.salesOrder.seller?.assignedQrAccount ?? null;
        const label = this.formatQrAccountLabel(effectiveQr);
        const key = effectiveQr?.id ? `QR:${effectiveQr.id}` : `QR_LABEL:${label}`;

        const existing = grouped.get(key) ?? {
          key,
          method: PaymentMethod.QR,
          label,
          qrAccountId: effectiveQr?.id ?? null,
          qrCode: effectiveQr?.code ?? null,
          holderName: effectiveQr?.holderName ?? null,
          bankName: effectiveQr?.bankName ?? null,
          amountDecimal: new Prisma.Decimal(0),
          paymentsCount: 0,
          orderIds: new Set<string>(),
        };
        existing.amountDecimal = existing.amountDecimal.plus(amt);
        existing.paymentsCount += 1;
        existing.orderIds.add(payment.salesOrder.id);
        grouped.set(key, existing);
      }
    }

    const breakdown = Array.from(grouped.values())
      .map((item) => ({
        key: item.key,
        method: item.method,
        label: item.label,
        qrAccountId: item.qrAccountId,
        qrCode: item.qrCode,
        holderName: item.holderName,
        bankName: item.bankName,
        amount: item.amountDecimal.toDecimalPlaces(2).toFixed(2),
        paymentsCount: item.paymentsCount,
        ordersCount: item.orderIds.size,
      }))
      .sort((a, b) => Number(b.amount) - Number(a.amount));

    const qrByAccount = breakdown.filter((item) => item.method === PaymentMethod.QR);

    return {
      totalCollected: totalCollected.toDecimalPlaces(2).toFixed(2),
      cashTotal: cashTotal.toDecimalPlaces(2).toFixed(2),
      qrTotal: qrTotal.toDecimalPlaces(2).toFixed(2),
      paymentsCount: payments.length,
      ordersCount: countedOrders.size,
      breakdown,
      qrByAccount,
    };
  }

  async getReceivables(user: AuthenticatedUser) {
    const orders = await this.prisma.salesOrder.findMany({
      where: {
        status: OrderStatus.CONFIRMED,
        balanceDue: { gt: 0 },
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

  private buildListWhere(
    user: AuthenticatedUser,
    query: SalesOrderQueryDto,
  ): Prisma.SalesOrderWhereInput {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
      throw new BusinessRuleError('SALES_DATE_FILTER_INVALID', 'El rango de fechas no es válido.');
    }
    if (from && to && from > to) {
      throw new BusinessRuleError('SALES_DATE_RANGE_INVALID', 'La fecha inicial no puede ser posterior a la fecha final.');
    }

    return {
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.sellerId ? { sellerId: query.sellerId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' } },
              { notes: { contains: query.search, mode: 'insensitive' } },
              { customer: { is: { legalName: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
      ...(from || to ? { orderDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(!this.canManageOtherSellers(user) ? { seller: { userId: user.id } } : {}),
    };
  }

  async findAll(
    user: AuthenticatedUser,
    query: SalesOrderQueryDto,
  ): Promise<PaginatedResult<SalesOrderWithRelations>> {
    const where = this.buildListWhere(user, query);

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

  async exportSalesOrders(
    user: AuthenticatedUser,
    query: SalesOrderQueryDto,
  ): Promise<ExcelExportResult> {
    const where = this.buildListWhere(user, query);
    const rows = await this.prisma.salesOrder.findMany({
      where,
      include: salesOrderInclude,
      orderBy: { orderDate: 'desc' },
    });

    const filters = [
      query.search ? `Búsqueda: "${query.search}"` : '',
      query.status ? `Estado: ${statusLabel(query.status)}` : '',
      query.from ? `Desde: ${query.from}` : '',
      query.to ? `Hasta: ${query.to}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return createExcelExport('ventas', {
      worksheetName: 'Ventas',
      title: 'Reporte de ventas',
      subtitle: exportSubtitle(filters || undefined),
      totalLabel: `TOTAL (${rows.length} ventas)`,
      columns: [
        { header: 'Código', value: (row) => row.code, width: 16 },
        {
          header: 'Fecha',
          value: (row) => new Date(row.orderDate),
          format: 'datetime',
          width: 20,
        },
        {
          header: 'Confirmada',
          value: (row) => (row.confirmedAt ? new Date(row.confirmedAt) : null),
          format: 'datetime',
          width: 20,
        },
        {
          header: 'Estado',
          value: (row) => statusLabel(row.status),
          width: 14,
        },
        {
          header: 'Estado pago',
          value: (row) => statusLabel(row.paymentStatus),
          width: 16,
        },
        {
          header: 'Vendedor',
          value: (row) =>
            `${row.seller.code} - ${row.seller.user.firstName} ${row.seller.user.lastName}`.trim(),
          width: 30,
        },
        {
          header: 'Almacén',
          value: (row) => `${row.warehouse.code} - ${row.warehouse.name}`,
          width: 26,
        },
        {
          header: 'Cliente',
          value: (row) =>
            row.customer
              ? row.customer.tradeName || row.customer.legalName
              : 'Sin cliente',
          width: 30,
        },
        { header: 'NIT', value: (row) => row.customer?.taxId ?? '', width: 16 },
        { header: 'Teléfono cliente', value: (row) => row.customer?.phone ?? '', width: 16 },
        { header: 'Correo cliente', value: (row) => row.customer?.email ?? '', width: 26 },
        {
          header: 'Productos',
          value: (row) =>
            row.items
              .map(
                (item) =>
                  `${item.variant.sku} ${item.variant.name} x ${Number(item.quantity)}`,
              )
              .join('; '),
          width: 50,
        },
        {
          header: 'Ítems',
          value: (row) => row.items.length,
          format: 'integer',
          width: 10,
        },
        {
          header: 'Subtotal',
          value: (row) => Number(row.subtotal),
          format: 'currency',
          total: true,
        },
        {
          header: 'Impuesto',
          value: (row) => Number(row.tax),
          format: 'currency',
          total: true,
        },
        {
          header: 'Descuento',
          value: (row) =>
            row.items.reduce((sum, item) => sum + Number(item.discountAmount), 0),
          format: 'currency',
          total: true,
        },
        {
          header: 'Total',
          value: (row) => Number(row.total),
          format: 'currency',
          total: true,
        },
        {
          header: 'Pagado',
          value: (row) => Number(row.paidAmount),
          format: 'currency',
          total: true,
        },
        {
          header: 'Saldo (Debe)',
          value: (row) => Number(row.balanceDue),
          format: 'currency',
          total: true,
        },
        {
          header: 'Métodos de pago',
          value: (row) =>
            Array.from(
              new Set(
                row.payments.map((payment) => {
                  if (payment.paymentMethod === PaymentMethod.QR) {
                    const effectiveQr = payment.qrAccount ?? row.seller?.assignedQrAccount ?? null;
                    return this.formatQrAccountLabel(effectiveQr);
                  }
                  if (payment.paymentMethod === PaymentMethod.CASH) {
                    return 'Efectivo';
                  }
                  return payment.paymentMethod;
                }),
              ),
            ).join(', '),
          width: 24,
        },
        {
          header: 'Referencias de pago',
          value: (row) =>
            row.payments
              .map((payment) => payment.reference)
              .filter((reference): reference is string => Boolean(reference))
              .join(', '),
          width: 26,
        },
        {
          header: 'Comisión vendedor',
          value: (row) =>
            row.sellerCommissionAmount !== null
              ? Number(row.sellerCommissionAmount)
              : null,
          format: 'currency',
        },
        {
          header: 'Estado comisión',
          value: (row) => statusLabel(row.sellerCommissionStatus),
          width: 14,
        },
        { header: 'Notas', value: (row) => row.notes ?? '', width: 34 },
        {
          header: 'Motivo cancelación',
          value: (row) => row.cancellationReason ?? '',
          width: 30,
        },
      ],
      rows,
    });
  }

  async findOne(user: AuthenticatedUser, id: string): Promise<SalesOrderWithRelations> {
    const order = await this.findOrderOrThrow(id);
    this.assertOrderScope(user, order);
    return order;
  }

  async create(user: AuthenticatedUser, dto: CreateSalesOrderDto, meta: RequestMeta) {
    const seller = await this.resolveSeller(user, dto.sellerId);
    await this.validateWarehouse(dto.warehouseId);
    if (!dto.newCustomer) {
      await this.validateCustomer(dto.customerId);
    }
    const variants = await this.validateVariants(dto.items);
    this.assertMinimumSalePrices(dto.items, variants);
    const totals = this.calculateItems(dto.items);

    const { order: created, createdCustomer } = await this.prisma.$transaction(async (tx) => {
      const { customerId, createdCustomer: newCustomerRecord } =
        await this.resolveCustomerForOrder(dto, tx);
      const code = await this.generateSalesOrderCode(tx, seller.id);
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
              discountAmount: item.discountAmount,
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
    if (before.status === OrderStatus.CANCELLED) {
      throw new BusinessRuleError(
        'SALES_ORDER_NOT_EDITABLE',
        'No se pueden modificar ventas canceladas.',
      );
    }

    const nextWarehouseId = dto.warehouseId ?? before.warehouseId;
    await this.resolveSeller(user, before.sellerId);
    await this.validateWarehouse(nextWarehouseId);
    if (dto.customerId !== undefined) await this.validateCustomer(dto.customerId);
    if (dto.items) {
      const variants = await this.validateVariants(dto.items);
      this.assertMinimumSalePrices(dto.items, variants);
    }
    const totals = dto.items ? this.calculateItems(dto.items) : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.salesOrder.findUnique({
        where: { id },
        include: { items: true, payments: true, movements: true },
      });
      if (!current) {
        throw new NotFoundError('SALES_ORDER_NOT_FOUND', 'La venta solicitada no existe.');
      }
      if (current.status === OrderStatus.CANCELLED) {
        throw new BusinessRuleError(
          'SALES_ORDER_NOT_EDITABLE',
          'La venta está cancelada y no puede modificarse.',
        );
      }

      if (dto.items && totals && current.status === OrderStatus.CONFIRMED) {
        const oldQtyByVariant = new Map<string, Prisma.Decimal>();
        for (const oldItem of current.items) {
          const prev = oldQtyByVariant.get(oldItem.variantId) ?? new Prisma.Decimal(0);
          oldQtyByVariant.set(oldItem.variantId, prev.plus(oldItem.quantity));
        }

        const newQtyByVariant = new Map<string, Prisma.Decimal>();
        for (const newItem of totals.items) {
          const prev = newQtyByVariant.get(newItem.variantId) ?? new Prisma.Decimal(0);
          newQtyByVariant.set(newItem.variantId, prev.plus(newItem.quantity));
        }

        const allVariantIds = new Set<string>([
          ...oldQtyByVariant.keys(),
          ...newQtyByVariant.keys(),
        ]);

        let movSeq = current.movements.length;
        for (const variantId of allVariantIds) {
          const oldQty = oldQtyByVariant.get(variantId) ?? new Prisma.Decimal(0);
          const newQty = newQtyByVariant.get(variantId) ?? new Prisma.Decimal(0);
          const delta = newQty.minus(oldQty);

          if (delta.greaterThan(0)) {
            const stock = await tx.warehouseStock.findUnique({
              where: { warehouseId_variantId: { warehouseId: nextWarehouseId, variantId } },
            });
            if (!stock) {
              throw new BusinessRuleError(
                'SALES_INSUFFICIENT_STOCK',
                `No existe stock registrado para la variante ${variantId}.`,
              );
            }
            const available = stock.quantity.minus(stock.reservedQuantity);
            if (available.lessThan(delta)) {
              throw new BusinessRuleError(
                'SALES_INSUFFICIENT_STOCK',
                `Stock insuficiente para la variante ${variantId}. Disponible: ${available.toString()}, adicional requerido: ${delta.toString()}.`,
              );
            }
            const previousBalance = stock.quantity;
            const newBalance = previousBalance.minus(delta);
            const changed = await tx.warehouseStock.updateMany({
              where: { id: stock.id, quantity: stock.quantity, reservedQuantity: stock.reservedQuantity },
              data: { quantity: { decrement: delta } },
            });
            if (changed.count !== 1) {
              throw new ConflictError(
                'SALES_STOCK_CONCURRENT_CHANGE',
                'El stock cambió durante la edición. Vuelva a intentar.',
              );
            }
            movSeq += 1;
            await tx.inventoryMovement.create({
              data: {
                code: `MOV-${current.code}-ED${String(movSeq).padStart(2, '0')}`,
                type: InventoryMovementType.EXIT,
                status: InventoryMovementStatus.CONFIRMED,
                warehouseId: nextWarehouseId,
                variantId,
                salesOrderId: current.id,
                quantity: delta,
                previousBalance,
                newBalance,
                reason: 'Ajuste por edición de venta confirmada',
                reference: current.code,
                notes: `Incremento/agregado en edición de venta ${current.code}.`,
                createdByUserId: user.id,
                approvedByUserId: user.id,
                confirmedAt: new Date(),
              },
            });
          } else if (delta.lessThan(0)) {
            const returnQty = delta.abs();
            const stock = await tx.warehouseStock.findUnique({
              where: { warehouseId_variantId: { warehouseId: nextWarehouseId, variantId } },
            });
            if (stock) {
              const previousBalance = stock.quantity;
              const newBalance = previousBalance.plus(returnQty);
              const changed = await tx.warehouseStock.updateMany({
                where: { id: stock.id, quantity: stock.quantity, reservedQuantity: stock.reservedQuantity },
                data: { quantity: { increment: returnQty } },
              });
              if (changed.count !== 1) {
                throw new ConflictError(
                  'SALES_STOCK_CONCURRENT_CHANGE',
                  'El stock cambió durante la edición. Vuelva a intentar.',
                );
              }
              movSeq += 1;
              await tx.inventoryMovement.create({
                data: {
                  code: `MOV-${current.code}-ED${String(movSeq).padStart(2, '0')}`,
                  type: InventoryMovementType.ENTRY,
                  status: InventoryMovementStatus.CONFIRMED,
                  warehouseId: nextWarehouseId,
                  variantId,
                  salesOrderId: current.id,
                  quantity: returnQty,
                  previousBalance,
                  newBalance,
                  reason: 'Devolución por edición de venta confirmada',
                  reference: current.code,
                  notes: `Reducción/retiro en edición de venta ${current.code}.`,
                  createdByUserId: user.id,
                  approvedByUserId: user.id,
                  confirmedAt: new Date(),
                },
              });
            }
          }
        }
      }

      if (dto.items && totals) {
        const oldItemIds = current.items.map((item) => item.id);
        if (oldItemIds.length > 0) {
          await tx.inventoryMovement.updateMany({
            where: {
              salesOrderItemId: { in: oldItemIds },
            },
            data: { salesOrderItemId: null },
          });
        }
        await tx.salesOrderItem.deleteMany({ where: { salesOrderId: id } });
      }

      const paidFromPayments = current.payments
        .reduce((sum, p) => sum.plus(p.amount), new Prisma.Decimal(0))
        .toDecimalPlaces(2);
      const effectivePaid =
        current.status === OrderStatus.CONFIRMED
          ? paidFromPayments.greaterThan(0)
            ? paidFromPayments
            : new Prisma.Decimal(current.paidAmount).toDecimalPlaces(2)
          : new Prisma.Decimal(0);

      const nextTotal = totals ? totals.total : new Prisma.Decimal(current.total).toDecimalPlaces(2);
      const rawBalance = nextTotal.minus(effectivePaid).toDecimalPlaces(2);
      const nextBalanceDue = rawBalance.lessThan(0) ? new Prisma.Decimal(0) : rawBalance;
      const nextPaymentStatus =
        current.status === OrderStatus.CONFIRMED
          ? nextBalanceDue.lessThanOrEqualTo(0.009)
            ? PaymentStatus.PAID
            : effectivePaid.greaterThan(0)
              ? PaymentStatus.PARTIAL
              : PaymentStatus.UNPAID
          : PaymentStatus.UNPAID;

      return tx.salesOrder.update({
        where: { id },
        data: {
          ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
          ...(dto.warehouseId ? { warehouseId: dto.warehouseId } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(totals
            ? {
                subtotal: totals.subtotal,
                tax: totals.tax,
                total: totals.total,
                paidAmount: effectivePaid,
                balanceDue: nextBalanceDue,
                paymentStatus: nextPaymentStatus,
                items: {
                  create: totals.items.map((item) => ({
                    variantId: item.variantId,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    discountPct: item.discountPct,
                    discountAmount: item.discountAmount,
                    total: item.total,
                  })),
                },
              }
            : {}),
        },
        include: salesOrderInclude,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    await this.audit.record({
      actorUserId: user.id,
      action: 'SALES_ORDER_UPDATED',
      entityType: 'salesOrder',
      entityId: id,
      beforeData: {
        code: before.code,
        status: before.status,
        total: before.total.toString(),
        balanceDue: before.balanceDue.toString(),
      },
      afterData: {
        code: updated.code,
        status: updated.status,
        total: updated.total.toString(),
        balanceDue: updated.balanceDue.toString(),
      },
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
      qrAccount: { id: string; code: string; label: string; holderName: string } | null;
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

      const qrAccount = await this.resolveQrAccount(
        tx,
        order.seller,
        paymentMethod,
        dto.qrAccountId,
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
        qrAccount,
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
          qrAccountId: qrAccount?.id ?? null,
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
      qrAccount: { id: string; code: string; label: string; holderName: string } | null;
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

      const qrAccount = await this.resolveQrAccount(
        tx,
        order.seller,
        paymentMethod,
        dto.qrAccountId,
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
        qrAccount,
      };

      await tx.salesOrderPayment.create({
        data: {
          salesOrderId: order.id,
          qrAccountId: qrAccount?.id ?? null,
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
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.SalesOrderWhereInput = {
      sellerId: seller.id,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' } },
              { notes: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.salesOrder.findMany({
        where,
        include: salesOrderInclude,
        orderBy: { orderDate: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.salesOrder.count({ where }),
    ]);
    return buildPaginatedResult(rows, total, page, pageSize);
  }

  async getSellerStats(user: AuthenticatedUser, sellerId: string) {
    const seller = await this.resolveSeller(user, sellerId);
    const orders = await this.prisma.salesOrder.findMany({
      where: {
        sellerId: seller.id,
        status: OrderStatus.CONFIRMED,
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