import { Injectable } from '@nestjs/common';
import {
  InventoryMovementStatus,
  InventoryMovementType,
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
import {
  createExcelExport,
  exportSubtitle,
  type ExcelExportResult,
} from '../../common/excel/excel-export.util';
import {
  AdjustStockDto,
  InventoryStockQueryDto,
} from './dto/inventory.dto';

const stockInclude = {
  warehouse: {
    select: {
      id: true,
      code: true,
      name: true,
      branchId: true,
      branch: { select: { id: true, code: true, name: true } },
    },
  },
  variant: {
    select: {
      id: true,
      sku: true,
      name: true,
      product: { select: { id: true, code: true, name: true } },
      unitOfMeasure: { select: { id: true, code: true, name: true, symbol: true } },
    },
  },
} satisfies Prisma.WarehouseStockInclude;

type StockRow = Prisma.WarehouseStockGetPayload<{ include: typeof stockInclude }>;

export interface StockView {
  id: string;
  warehouse: StockRow['warehouse'];
  variant: StockRow['variant'];
  quantity: string;
  reservedQuantity: string;
  available: string;
  minStockLevel: string | null;
  maxStockLevel: string | null;
  updatedAt: Date;
}

export interface LowStockSummary {
  threshold: number;
  count: number;
  items: StockView[];
}

const LOW_STOCK_THRESHOLD = 5;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findStock(
    user: AuthenticatedUser,
    query: InventoryStockQueryDto,
  ): Promise<PaginatedResult<StockView>> {
    const where = this.buildStockWhere(user, query);
    if (!where) {
      return buildPaginatedResult([], 0, query.page, query.pageSize);
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.warehouseStock.findMany({
        where,
        include: stockInclude,
        orderBy: [
          { warehouse: { code: 'asc' } },
          { variant: { sku: 'asc' } },
        ],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.warehouseStock.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async exportStock(
    user: AuthenticatedUser,
    query: InventoryStockQueryDto,
  ): Promise<ExcelExportResult> {
    const where = this.buildStockWhere(user, query);
    const rows = where
      ? await this.prisma.warehouseStock.findMany({
          where,
          include: stockInclude,
          orderBy: [
            { warehouse: { code: 'asc' } },
            { variant: { sku: 'asc' } },
          ],
        })
      : [];

    const items = rows.map((row) => this.toView(row));
    const filters: string[] = [];
    if (query.search) filters.push(`Búsqueda: "${query.search}"`);
    if (query.warehouseId) filters.push('Filtrado por almacén');

    return createExcelExport('inventario-stock', {
      worksheetName: 'Inventario',
      title: 'Reporte de inventario por almacén',
      subtitle: exportSubtitle(filters.join(' · ') || undefined),
      totalLabel: `TOTAL (${items.length} registros)`,
      columns: [
        {
          header: 'Sucursal',
          value: (row) =>
            row.warehouse.branch
              ? `${row.warehouse.branch.code} - ${row.warehouse.branch.name}`
              : '',
          width: 26,
        },
        {
          header: 'Almacén',
          value: (row) => `${row.warehouse.code} - ${row.warehouse.name}`,
          width: 28,
        },
        {
          header: 'Código producto',
          value: (row) => row.variant.product.code,
          width: 18,
        },
        {
          header: 'Producto',
          value: (row) => row.variant.product.name,
          width: 34,
        },
        { header: 'SKU', value: (row) => row.variant.sku, width: 20 },
        { header: 'Variante', value: (row) => row.variant.name, width: 26 },
        {
          header: 'Unidad',
          value: (row) =>
            row.variant.unitOfMeasure
              ? `${row.variant.unitOfMeasure.name} (${row.variant.unitOfMeasure.symbol})`
              : '',
          width: 18,
        },
        {
          header: 'Cantidad',
          value: (row) => Number(row.quantity),
          format: 'number',
          total: true,
        },
        {
          header: 'Reservado',
          value: (row) => Number(row.reservedQuantity),
          format: 'number',
          total: true,
        },
        {
          header: 'Disponible',
          value: (row) => Number(row.available),
          format: 'number',
          total: true,
        },
        {
          header: 'Mínimo',
          value: (row) => (row.minStockLevel === null ? null : Number(row.minStockLevel)),
          format: 'number',
        },
        {
          header: 'Máximo',
          value: (row) => (row.maxStockLevel === null ? null : Number(row.maxStockLevel)),
          format: 'number',
        },
        {
          header: 'Actualizado',
          value: (row) => new Date(row.updatedAt),
          format: 'datetime',
          width: 20,
        },
      ],
      rows: items,
    });
  }

  async findLowStock(
    user: AuthenticatedUser,
    query: InventoryStockQueryDto,
  ): Promise<LowStockSummary> {
    const where = this.buildStockWhere(user, query);
    if (!where) {
      return { threshold: LOW_STOCK_THRESHOLD, count: 0, items: [] };
    }

    const rows = await this.prisma.warehouseStock.findMany({
      where,
      include: stockInclude,
    });

    const items = rows
      .map((row) => this.toView(row))
      .filter((row) => Number(row.available) < LOW_STOCK_THRESHOLD)
      .sort((a, b) => Number(a.available) - Number(b.available));

    return {
      threshold: LOW_STOCK_THRESHOLD,
      count: items.length,
      items: items.slice(0, 25),
    };
  }

  private buildStockWhere(
    user: AuthenticatedUser,
    query: InventoryStockQueryDto,
  ): Prisma.WarehouseStockWhereInput | null {
    const scope = allowedBranchIds(user);
    if (!user.isSuperAdmin && (!scope || scope.length === 0)) {
      return null;
    }

    const warehouseFilter: Prisma.WarehouseWhereInput = {
      isSystem: false,
      ...(scope ? { branchId: { in: scope } } : {}),
      ...(query.warehouseId ? { id: query.warehouseId } : {}),
    };

    return {
      warehouse: warehouseFilter,
      ...(query.variantId ? { variantId: query.variantId } : {}),
      ...(query.productId ? { variant: { productId: query.productId } } : {}),
      ...(query.search
        ? {
            OR: [
              { variant: { sku: { contains: query.search, mode: 'insensitive' } } },
              { variant: { name: { contains: query.search, mode: 'insensitive' } } },
              {
                variant: {
                  product: { name: { contains: query.search, mode: 'insensitive' } },
                },
              },
              {
                variant: {
                  product: { code: { contains: query.search, mode: 'insensitive' } },
                },
              },
              { warehouse: { code: { contains: query.search, mode: 'insensitive' } } },
              { warehouse: { name: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
  }

  private async resolveTargetVariant(
    dto: AdjustStockDto,
    tx: Prisma.TransactionClient,
  ): Promise<{ id: string; sku: string; name: string }> {
    if (dto.variantId) {
      const variant = await tx.productVariant.findFirst({
        where: {
          id: dto.variantId,
          isActive: true,
          deletedAt: null,
          product: { isActive: true, deletedAt: null },
        },
        select: { id: true, sku: true, name: true },
      });
      if (!variant) {
        throw new BusinessRuleError(
          'INVENTORY_VARIANT_INVALID',
          'La variante no existe o no está disponible.',
        );
      }
      return variant;
    }

    if (!dto.productId) {
      throw new BusinessRuleError(
        'INVENTORY_TARGET_REQUIRED',
        'Debe indicar una variante o un producto.',
      );
    }

    const product = await tx.product.findFirst({
      where: {
        id: dto.productId,
        isActive: true,
        deletedAt: null,
      },
      include: {
        variants: {
          where: { deletedAt: null, isActive: true },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        },
      },
    });

    if (!product) {
      throw new BusinessRuleError(
        'INVENTORY_PRODUCT_INVALID',
        'El producto no existe o no está disponible.',
      );
    }

    if (product.variants.length > 0) {
      return {
        id: product.variants[0]!.id,
        sku: product.variants[0]!.sku,
        name: product.variants[0]!.name,
      };
    }

    const baseSku = `${product.code}-DEF`.toUpperCase().slice(0, 80);
    let candidateSku = baseSku;
    let suffix = 1;

    while (
      await tx.productVariant.findUnique({
        where: { sku: candidateSku },
        select: { id: true },
      })
    ) {
      const tag = `-DEF${suffix}`;
      candidateSku = `${product.code.slice(0, 80 - tag.length)}${tag}`.toUpperCase();
      suffix += 1;
    }

    const createdVariant = await tx.productVariant.create({
      data: {
        productId: product.id,
        sku: candidateSku,
        name: product.name.slice(0, 160),
        attributes: {},
        unitOfMeasureId: product.unitOfMeasureId,
        ...(product.purchasePrice === null || product.purchasePrice === undefined
          ? {}
          : { purchasePrice: product.purchasePrice }),
        ...(product.profitMarginPct === null || product.profitMarginPct === undefined
          ? {}
          : { profitMarginPct: product.profitMarginPct }),
        ...(product.profitAmount === null || product.profitAmount === undefined
          ? {}
          : { profitAmount: product.profitAmount }),
        ...(product.salePrice === null || product.salePrice === undefined
          ? {}
          : { salePrice: product.salePrice }),
        ...(product.minSalePrice === null || product.minSalePrice === undefined
          ? {}
          : { minSalePrice: product.minSalePrice }),
        isDefault: true,
        isActive: true,
      },
      select: { id: true, sku: true, name: true },
    });

    return createdVariant;
  }

  async adjustStock(
    user: AuthenticatedUser,
    dto: AdjustStockDto,
    meta: RequestMeta,
  ): Promise<StockView> {
    const quantity = new Prisma.Decimal(dto.quantity);
    if (quantity.isZero()) {
      throw new BusinessRuleError(
        'INVENTORY_ADJUSTMENT_ZERO',
        'La cantidad del ajuste no puede ser cero.',
      );
    }

    const warehouse = await this.prisma.warehouse.findUnique({
      where: { id: dto.warehouseId },
      select: {
        id: true,
        code: true,
        name: true,
        branchId: true,
        isActive: true,
        allowOperations: true,
        isSystem: true,
      },
    });
    if (!warehouse) {
      throw new NotFoundError('WAREHOUSE_NOT_FOUND', 'El almacén indicado no existe.');
    }
    if (warehouse.isSystem || !warehouse.allowOperations || !warehouse.isActive) {
      throw new BusinessRuleError(
        'INVENTORY_WAREHOUSE_NOT_OPERATIONAL',
        'El almacén está inactivo o no permite ajustes de inventario.',
      );
    }
    if (!warehouse.branchId) {
      throw new BusinessRuleError(
        'INVENTORY_WAREHOUSE_WITHOUT_BRANCH',
        'El almacén debe pertenecer a una sucursal.',
      );
    }
    this.assertBranchAccess(user, warehouse.branchId);

    const movement = await this.prisma.$transaction(
      async (tx) => {
        const variant = await this.resolveTargetVariant(dto, tx);

        const stock = await tx.warehouseStock.findUnique({
          where: {
            warehouseId_variantId: {
              warehouseId: dto.warehouseId,
              variantId: variant.id,
            },
          },
        });

        const previousBalance = stock?.quantity ?? new Prisma.Decimal(0);
        const newBalance = previousBalance.plus(quantity);
        if (newBalance.isNegative()) {
          throw new BusinessRuleError(
            'INVENTORY_INSUFFICIENT_STOCK',
            'El ajuste dejaría existencias negativas en el almacén.',
          );
        }

        let stockId: string;

        if (stock) {
          stockId = stock.id;
          const changed = await tx.warehouseStock.updateMany({
            where: {
              id: stock.id,
              quantity: stock.quantity,
              reservedQuantity: stock.reservedQuantity,
            },
            data: { quantity: newBalance },
          });
          if (changed.count !== 1) {
            throw new ConflictError(
              'INVENTORY_STOCK_CONCURRENT_CHANGE',
              'El stock cambió durante el ajuste. Vuelva a intentar la operación.',
            );
          }
        } else {
          const created = await tx.warehouseStock.create({
            data: {
              warehouseId: dto.warehouseId,
              variantId: variant.id,
              quantity: newBalance,
            },
          });
          stockId = created.id;
        }

        const createdMovement = await tx.inventoryMovement.create({
          data: {
            code: this.generateMovementCode(),
            type: quantity.isNegative()
              ? InventoryMovementType.ADJUSTMENT_OUT
              : InventoryMovementType.ADJUSTMENT_IN,
            status: InventoryMovementStatus.CONFIRMED,
            warehouseId: dto.warehouseId,
            variantId: variant.id,
            quantity: quantity.abs(),
            previousBalance,
            newBalance,
            reason: dto.reason,
            reference: dto.reference ?? null,
            notes: 'Ajuste de inventario registrado desde el módulo de inventario.',
            createdByUserId: user.id,
            approvedByUserId: user.id,
            confirmedAt: new Date(),
          },
        });

        const row = await tx.warehouseStock.findUniqueOrThrow({
          where: { id: stockId },
          include: stockInclude,
        });

        return {
          view: this.toView(row),
          variantId: variant.id,
          movementId: createdMovement.id,
          previousBalance,
          newBalance,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.audit.record({
      actorUserId: user.id,
      action: 'INVENTORY_STOCK_ADJUSTED',
      entityType: 'warehouseStock',
      entityId: movement.view.id,
      beforeData: {
        warehouseId: dto.warehouseId,
        variantId: movement.variantId,
        quantity: movement.previousBalance.toString(),
      },
      afterData: {
        warehouseId: dto.warehouseId,
        variantId: movement.variantId,
        quantity: movement.newBalance.toString(),
        reason: dto.reason,
        movementId: movement.movementId,
      },
      ...meta,
    });

    return movement.view;
  }

  private assertBranchAccess(user: AuthenticatedUser, branchId: string): void {
    if (user.isSuperAdmin) return;
    const branchIds = allowedBranchIds(user) ?? [];
    if (!branchIds.includes(branchId)) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'No tiene acceso a la sucursal del almacén seleccionado.',
      );
    }
  }

  private generateMovementCode(): string {
    const stamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).slice(2, 8).toUpperCase();
    return `AJU-${stamp}-${random}`;
  }

  private toView(row: StockRow): StockView {
    return {
      id: row.id,
      warehouse: row.warehouse,
      variant: row.variant,
      quantity: row.quantity.toString(),
      reservedQuantity: row.reservedQuantity.toString(),
      available: row.quantity.minus(row.reservedQuantity).toString(),
      minStockLevel: row.minStockLevel?.toString() ?? null,
      maxStockLevel: row.maxStockLevel?.toString() ?? null,
      updatedAt: row.updatedAt,
    };
  }
}