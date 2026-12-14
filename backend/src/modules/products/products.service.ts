import {
  ConflictError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import { buildPaginatedResult } from '../../common/dto/pagination-query.dto';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Injectable } from '@nestjs/common';
import {
  InventoryMovementStatus,
  InventoryMovementType,
  Prisma,
  ProductStatus,
} from '@prisma/client';

import {
  CatalogQueryDto,
  CreateBarcodeDto,
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductDto,
  CreateUnitDto,
  CreateVariantDto,
  UpdateBrandDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateUnitDto,
  UpdateVariantDto,
} from './dto/products.dto';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  /**
   * Resuelve los precios de un producto o variante a partir de la ganancia
   * en bolivianos. Se conserva `profitMarginPct` (calculado) por
   * compatibilidad con integraciones y datos históricos.
   */
  private resolvePricing(params: {
    purchasePrice?: number;
    profitAmount?: number;
    profitMarginPct?: number;
    current?: {
      purchasePrice?: Prisma.Decimal | null;
      profitAmount?: Prisma.Decimal | null;
      profitMarginPct?: Prisma.Decimal | null;
    };
  }): {
    purchasePrice?: number;
    profitAmount?: number;
    profitMarginPct?: number;
    salePrice?: number;
  } {
    const current = params.current ?? {};
    const priceTouched =
      params.purchasePrice !== undefined ||
      params.profitAmount !== undefined ||
      params.profitMarginPct !== undefined;

    if (!priceTouched) return {};

    const purchasePrice =
      params.purchasePrice !== undefined
        ? params.purchasePrice
        : current.purchasePrice !== null && current.purchasePrice !== undefined
          ? Number(current.purchasePrice)
          : undefined;

    let profitAmount: number | undefined;
    let profitMarginPct: number | undefined;

    if (params.profitAmount !== undefined) {
      profitAmount = this.roundMoney(params.profitAmount);
      profitMarginPct =
        purchasePrice !== undefined && purchasePrice > 0
          ? this.roundMoney((profitAmount / purchasePrice) * 100)
          : current.profitMarginPct !== null &&
              current.profitMarginPct !== undefined
            ? Number(current.profitMarginPct)
            : undefined;
    } else if (params.profitMarginPct !== undefined) {
      profitMarginPct = params.profitMarginPct;
      profitAmount =
        purchasePrice !== undefined
          ? this.roundMoney((purchasePrice * profitMarginPct) / 100)
          : undefined;
    } else if (
      current.profitAmount !== null &&
      current.profitAmount !== undefined
    ) {
      profitAmount = Number(current.profitAmount);
      profitMarginPct =
        purchasePrice !== undefined && purchasePrice > 0
          ? this.roundMoney((profitAmount / purchasePrice) * 100)
          : undefined;
    } else if (
      current.profitMarginPct !== null &&
      current.profitMarginPct !== undefined
    ) {
      profitMarginPct = Number(current.profitMarginPct);
      profitAmount =
        purchasePrice !== undefined
          ? this.roundMoney((purchasePrice * profitMarginPct) / 100)
          : undefined;
    }

    const salePrice =
      purchasePrice !== undefined
        ? this.roundMoney(purchasePrice + (profitAmount ?? 0))
        : undefined;

    return {
      ...(params.purchasePrice !== undefined ? { purchasePrice } : {}),
      ...(profitAmount !== undefined ? { profitAmount } : {}),
      ...(profitMarginPct !== undefined ? { profitMarginPct } : {}),
      ...(salePrice !== undefined ? { salePrice } : {}),
    };
  }

  // ===========================================================================
  // CATEGORÍAS
  // ===========================================================================

  async findCategories(query: CatalogQueryDto) {
    const where: Prisma.CategoryWhereInput = {
      deletedAt: null,

      ...(query.isActive === undefined
        ? {}
        : { isActive: query.isActive }),

      ...(query.search
        ? {
            OR: [
              {
                code: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                name: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.category.findMany({
        where,
        include: {
          parent: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
          _count: {
            select: {
              children: true,
              products: true,
            },
          },
        },
        orderBy: {
          name: 'asc',
        },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),

      this.prisma.category.count({
        where,
      }),
    ]);

    return buildPaginatedResult(
      rows,
      total,
      query.page,
      query.pageSize,
    );
  }

  async findCategoryById(id: string) {
    const row = await this.prisma.category.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        parent: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        children: {
          where: {
            deletedAt: null,
          },
          select: {
            id: true,
            code: true,
            name: true,
            isActive: true,
          },
        },
        _count: {
          select: {
            products: true,
          },
        },
      },
    });

    if (!row) {
      throw new NotFoundError(
        'CATEGORY_NOT_FOUND',
        'La categoría no existe.',
      );
    }

    return row;
  }

  async createCategory(
    user: AuthenticatedUser,
    dto: CreateCategoryDto,
    meta: RequestMeta,
  ) {
    const code = dto.code.toUpperCase();

    const existing = await this.prisma.category.findUnique({
      where: {
        code,
      },
    });

    if (existing) {
      throw new ConflictError(
        'CATEGORY_CODE_EXISTS',
        'El código de categoría ya está registrado.',
      );
    }

    if (dto.parentId) {
      const parent = await this.prisma.category.findFirst({
        where: {
          id: dto.parentId,
          deletedAt: null,
          isActive: true,
        },
      });

      if (!parent) {
        throw new NotFoundError(
          'CATEGORY_PARENT_NOT_FOUND',
          'La categoría padre no existe o está inactiva.',
        );
      }
    }

    const row = await this.prisma.category.create({
      data: {
        code,
        name: dto.name,
        description: dto.description || null,
        parentId: dto.parentId ?? null,
        isActive: dto.isActive ?? true,
      },
    });

    await this.recordAudit(
      user,
      'CATEGORY_CREATED',
      'category',
      row.id,
      null,
      row,
      meta,
    );

    return row;
  }

  async updateCategory(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateCategoryDto,
    meta: RequestMeta,
  ) {
    const before = await this.findCategoryById(id);

    if (
      dto.parentId !== undefined &&
      dto.parentId !== null
    ) {
      if (dto.parentId === id) {
        throw new ConflictError(
          'CATEGORY_PARENT_INVALID',
          'Una categoría no puede ser su propia categoría padre.',
        );
      }

      const parent = await this.prisma.category.findFirst({
        where: {
          id: dto.parentId,
          deletedAt: null,
          isActive: true,
        },
      });

      if (!parent) {
        throw new NotFoundError(
          'CATEGORY_PARENT_NOT_FOUND',
          'La categoría padre no existe o está inactiva.',
        );
      }

      await this.assertNotDescendant(
        id,
        dto.parentId,
      );
    }

    if (dto.isActive === false) {
      const [children, products] =
        await this.prisma.$transaction([
          this.prisma.category.count({
            where: {
              parentId: id,
              deletedAt: null,
              isActive: true,
            },
          }),

          this.prisma.product.count({
            where: {
              categoryId: id,
              deletedAt: null,
              isActive: true,
            },
          }),
        ]);

      if (children > 0 || products > 0) {
        throw new ConflictError(
          'CATEGORY_HAS_ACTIVE_DEPENDENCIES',
          'No se puede desactivar una categoría que tiene subcategorías o productos activos.',
          {
            activeChildren: children,
            activeProducts: products,
          },
        );
      }
    }

    const row = await this.prisma.category.update({
      where: {
        id,
      },
      data: {
        ...(dto.name === undefined
          ? {}
          : {
              name: dto.name,
            }),

        ...(dto.description === undefined
          ? {}
          : {
              description: dto.description,
            }),

        ...(dto.parentId === undefined
          ? {}
          : {
              parentId: dto.parentId,
            }),

        ...(dto.isActive === undefined
          ? {}
          : {
              isActive: dto.isActive,
            }),
      },
    });

    await this.recordAudit(
      user,
      'CATEGORY_UPDATED',
      'category',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  async deleteCategory(
    user: AuthenticatedUser,
    id: string,
    meta: RequestMeta,
  ) {
    const before = await this.findCategoryById(id);

    const [children, products] =
      await this.prisma.$transaction([
        this.prisma.category.count({
          where: {
            parentId: id,
            deletedAt: null,
          },
        }),

        this.prisma.product.count({
          where: {
            categoryId: id,
            deletedAt: null,
          },
        }),
      ]);

    if (children > 0 || products > 0) {
      throw new ConflictError(
        'CATEGORY_HAS_DEPENDENCIES',
        'No se puede dar de baja una categoría que tiene subcategorías o productos asociados.',
        {
          children,
          products,
        },
      );
    }

    const row = await this.prisma.category.update({
      where: {
        id,
      },
      data: {
        isActive: false,
      },
    });

    await this.recordAudit(
      user,
      'CATEGORY_DELETED',
      'category',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  private async assertNotDescendant(
    categoryId: string,
    proposedParentId: string,
  ) {
    let currentId: string | null = proposedParentId;
    const visited = new Set<string>();

    while (currentId) {
      if (currentId === categoryId) {
        throw new ConflictError(
          'CATEGORY_HIERARCHY_CYCLE',
          'La operación produciría un ciclo en la jerarquía de categorías.',
        );
      }

      if (visited.has(currentId)) {
        throw new ConflictError(
          'CATEGORY_HIERARCHY_INVALID',
          'Se detectó una jerarquía de categorías inválida.',
        );
      }

      visited.add(currentId);

      const parent: {
        parentId: string | null;
      } | null = await this.prisma.category.findUnique({
        where: {
          id: currentId,
        },
        select: {
          parentId: true,
        },
      });

      currentId = parent?.parentId ?? null;
    }
  }

  // ===========================================================================
  // MARCAS
  // ===========================================================================

  async findBrands(query: CatalogQueryDto) {
    const where: Prisma.BrandWhereInput = {
      deletedAt: null,

      ...(query.isActive === undefined
        ? {}
        : {
            isActive: query.isActive,
          }),

      ...(query.search
        ? {
            OR: [
              {
                code: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                name: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [rows, total] =
      await this.prisma.$transaction([
        this.prisma.brand.findMany({
          where,
          include: {
            _count: {
              select: {
                products: true,
              },
            },
          },
          orderBy: {
            name: 'asc',
          },
          skip:
            (query.page - 1) *
            query.pageSize,
          take: query.pageSize,
        }),

        this.prisma.brand.count({
          where,
        }),
      ]);

    return buildPaginatedResult(
      rows,
      total,
      query.page,
      query.pageSize,
    );
  }

  async findBrandById(id: string) {
    const row = await this.prisma.brand.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        _count: {
          select: {
            products: true,
          },
        },
      },
    });

    if (!row) {
      throw new NotFoundError(
        'BRAND_NOT_FOUND',
        'La marca no existe.',
      );
    }

    return row;
  }

  async createBrand(
    user: AuthenticatedUser,
    dto: CreateBrandDto,
    meta: RequestMeta,
  ) {
    const code = dto.code.toUpperCase();

    const [codeExists, nameExists] =
      await Promise.all([
        this.prisma.brand.findUnique({
          where: { code },
        }),

        this.prisma.brand.findUnique({
          where: { name: dto.name },
        }),
      ]);

    if (codeExists) {
      throw new ConflictError(
        'BRAND_CODE_EXISTS',
        'El código de marca ya está registrado.',
      );
    }

    if (nameExists) {
      throw new ConflictError(
        'BRAND_NAME_EXISTS',
        'El nombre de marca ya está registrado.',
      );
    }

    const row = await this.prisma.brand.create({
      data: {
        code,
        name: dto.name,
        description: dto.description || null,
        isActive: dto.isActive ?? true,
      },
    });

    await this.recordAudit(
      user,
      'BRAND_CREATED',
      'brand',
      row.id,
      null,
      row,
      meta,
    );

    return row;
  }

  async updateBrand(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateBrandDto,
    meta: RequestMeta,
  ) {
    const before = await this.findBrandById(id);

    if (dto.isActive === false) {
      const activeProducts =
        await this.prisma.product.count({
          where: {
            brandId: id,
            deletedAt: null,
            isActive: true,
          },
        });

      if (activeProducts > 0) {
        throw new ConflictError(
          'BRAND_HAS_ACTIVE_PRODUCTS',
          'No se puede desactivar una marca que tiene productos activos.',
          {
            activeProducts,
          },
        );
      }
    }

    if (
      dto.name &&
      dto.name !== before.name
    ) {
      const exists =
        await this.prisma.brand.findUnique({
          where: {
            name: dto.name,
          },
        });

      if (exists) {
        throw new ConflictError(
          'BRAND_NAME_EXISTS',
          'El nombre de marca ya está registrado.',
        );
      }
    }

    const row = await this.prisma.brand.update({
      where: {
        id,
      },
      data: {
        ...(dto.name === undefined
          ? {}
          : {
              name: dto.name,
            }),

        ...(dto.description === undefined
          ? {}
          : {
              description: dto.description,
            }),

        ...(dto.isActive === undefined
          ? {}
          : {
              isActive: dto.isActive,
            }),
      },
    });

    await this.recordAudit(
      user,
      'BRAND_UPDATED',
      'brand',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  async deleteBrand(
    user: AuthenticatedUser,
    id: string,
    meta: RequestMeta,
  ) {
    const before = await this.findBrandById(id);

    const products =
      await this.prisma.product.count({
        where: {
          brandId: id,
          deletedAt: null,
        },
      });

    if (products > 0) {
      throw new ConflictError(
        'BRAND_HAS_PRODUCTS',
        'No se puede eliminar una marca que tiene productos asociados.',
        {
          products,
        },
      );
    }

    const row =
      await this.prisma.brand.update({
        where: {
          id,
        },
        data: {
          deletedAt: new Date(),
          isActive: false,
        },
      });

    await this.recordAudit(
      user,
      'BRAND_DELETED',
      'brand',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  // ===========================================================================
  // UNIDADES DE MEDIDA
  // ===========================================================================

  async findUnits(query: CatalogQueryDto) {
    const where: Prisma.UnitOfMeasureWhereInput = {
      ...(query.isActive === undefined
        ? {}
        : {
            isActive: query.isActive,
          }),

      ...(query.search
        ? {
            OR: [
              {
                code: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                name: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                symbol: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [rows, total] =
      await this.prisma.$transaction([
        this.prisma.unitOfMeasure.findMany({
          where,
          include: {
            _count: {
              select: {
                products: true,
                variants: true,
              },
            },
          },
          orderBy: {
            name: 'asc',
          },
          skip:
            (query.page - 1) *
            query.pageSize,
          take: query.pageSize,
        }),

        this.prisma.unitOfMeasure.count({
          where,
        }),
      ]);

    return buildPaginatedResult(
      rows,
      total,
      query.page,
      query.pageSize,
    );
  }

  async findUnitById(id: string) {
    const row =
      await this.prisma.unitOfMeasure.findUnique({
        where: {
          id,
        },
        include: {
          _count: {
            select: {
              products: true,
              variants: true,
            },
          },
        },
      });

    if (!row) {
      throw new NotFoundError(
        'UNIT_NOT_FOUND',
        'La unidad de medida no existe.',
      );
    }

    return row;
  }

  async createUnit(
    user: AuthenticatedUser,
    dto: CreateUnitDto,
    meta: RequestMeta,
  ) {
    const code = dto.code.toUpperCase();

    const exists =
      await this.prisma.unitOfMeasure.findUnique({
        where: {
          code,
        },
      });

    if (exists) {
      throw new ConflictError(
        'UNIT_CODE_EXISTS',
        'El código de unidad ya está registrado.',
      );
    }

    const row =
      await this.prisma.unitOfMeasure.create({
        data: {
          code,
          name: dto.name,
          symbol: dto.symbol,
          decimalPlaces:
            dto.decimalPlaces ?? 2,
          description:
            dto.description || null,
          isActive:
            dto.isActive ?? true,
        },
      });

    await this.recordAudit(
      user,
      'UNIT_CREATED',
      'unit_of_measure',
      row.id,
      null,
      row,
      meta,
    );

    return row;
  }

  async updateUnit(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateUnitDto,
    meta: RequestMeta,
  ) {
    const before =
      await this.findUnitById(id);

    if (dto.isActive === false) {
      const [products, variants] =
        await this.prisma.$transaction([
          this.prisma.product.count({
            where: {
              unitOfMeasureId: id,
              deletedAt: null,
            },
          }),

          this.prisma.productVariant.count({
            where: {
              unitOfMeasureId: id,
              deletedAt: null,
            },
          }),
        ]);

      if (products + variants > 0) {
        throw new ConflictError(
          'UNIT_HAS_PRODUCTS',
          'No se puede desactivar una unidad que está siendo utilizada por productos o variantes.',
          {
            products,
            variants,
          },
        );
      }
    }

    const row =
      await this.prisma.unitOfMeasure.update({
        where: {
          id,
        },
        data: {
          ...(dto.name === undefined
            ? {}
            : {
                name: dto.name,
              }),

          ...(dto.symbol === undefined
            ? {}
            : {
                symbol: dto.symbol,
              }),

          ...(dto.decimalPlaces === undefined
            ? {}
            : {
                decimalPlaces:
                  dto.decimalPlaces,
              }),

          ...(dto.description === undefined
            ? {}
            : {
                description:
                  dto.description,
              }),

          ...(dto.isActive === undefined
            ? {}
            : {
                isActive:
                  dto.isActive,
              }),
        },
      });

    await this.recordAudit(
      user,
      'UNIT_UPDATED',
      'unit_of_measure',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  // ===========================================================================
  // PRODUCTOS
  // ===========================================================================

  private async generateNextProductCode(
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const prefix = 'PROD-';

    const lastProduct = await tx.product.findFirst({
      where: {
        code: {
          startsWith: prefix,
          mode: 'insensitive',
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      select: {
        code: true,
      },
    });

    const match = lastProduct?.code
      ? /^PROD-(\d+)$/i.exec(lastProduct.code.trim())
      : null;

    const lastNumber = match ? Number(match[1]) : 0;
    const nextNumber =
      Number.isSafeInteger(lastNumber) && lastNumber >= 0
        ? lastNumber + 1
        : 1;

    return `${prefix}${String(nextNumber).padStart(3, '0')}`;
  }

  private async initializeVariantStockEntries(
    tx: Prisma.TransactionClient,
    variantId: string,
    options?: {
      warehouseId?: string | null;
      branchId?: string | null;
      initialQuantity?: Prisma.Decimal;
    },
  ) {
    const warehouses = options?.warehouseId
      ? await tx.warehouse.findMany({
          where: {
            id: options.warehouseId,
            isActive: true,
            isSystem: false,
          },
          select: { id: true },
        })
      : await tx.warehouse.findMany({
          where: {
            isActive: true,
            isSystem: false,
            allowOperations: true,
            ...(options?.branchId ? { branchId: options.branchId } : {}),
          },
          select: { id: true },
        });

    for (const wh of warehouses) {
      const qty =
        options?.warehouseId && options.initialQuantity !== undefined
          ? options.initialQuantity
          : new Prisma.Decimal(0);

      await tx.warehouseStock.upsert({
        where: {
          warehouseId_variantId: {
            warehouseId: wh.id,
            variantId,
          },
        },
        update: {},
        create: {
          warehouseId: wh.id,
          variantId,
          quantity: qty,
          reservedQuantity: new Prisma.Decimal(0),
        },
      });
    }

    return warehouses;
  }

  async findProducts(query: CatalogQueryDto) {
    const where: Prisma.ProductWhereInput = {
      deletedAt: null,

      ...(query.isActive === undefined
        ? {}
        : {
            isActive: query.isActive,
          }),

      ...(query.search
        ? {
            OR: [
              {
                code: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                name: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                variants: {
                  some: {
                    deletedAt: null,
                    OR: [
                      {
                        sku: {
                          contains:
                            query.search,
                          mode: 'insensitive',
                        },
                      },
                      {
                        name: {
                          contains:
                            query.search,
                          mode: 'insensitive',
                        },
                      },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [rows, total] =
      await this.prisma.$transaction([
        this.prisma.product.findMany({
          where,
          include: {
            category: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
            brand: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
            supplier: {
              select: {
                id: true,
                legalName: true,
                taxId: true,
                status: true,
              },
            },
            unitOfMeasure: {
              select: {
                id: true,
                code: true,
                name: true,
                symbol: true,
              },
            },
            variants: {
              where: {
                deletedAt: null,
              },
              include: {
                unitOfMeasure: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    symbol: true,
                  },
                },
                barcodes: true,
                ...(query.includeStock
                  ? {
                      stocks: {
                        where: {
                          warehouse: {
                            isActive: true,
                            allowOperations: true,
                            isSystem: false,
                            branchId: { not: null },
                          },
                        },
                        select: {
                          warehouseId: true,
                          quantity: true,
                          reservedQuantity: true,
                          warehouse: {
                            select: {
                              id: true,
                              code: true,
                              name: true,
                              branchId: true,
                              branch: {
                                select: {
                                  id: true,
                                  code: true,
                                  name: true,
                                },
                              },
                            },
                          },
                        },
                      },
                    }
                  : {}),
              },
              orderBy: [
                {
                  isDefault: 'desc',
                },
                {
                  sku: 'asc',
                },
              ],
            },
          },
          orderBy: {
            name: 'asc',
          },
          skip:
            (query.page - 1) *
            query.pageSize,
          take: query.pageSize,
        }),

        this.prisma.product.count({
          where,
        }),
      ]);

    return buildPaginatedResult(
      rows,
      total,
      query.page,
      query.pageSize,
    );
  }

  async findProductById(id: string) {
    const row =
      await this.prisma.product.findFirst({
        where: {
          id,
          deletedAt: null,
        },
        include: {
          category: true,
          brand: true,
          supplier: true,
          unitOfMeasure: true,
          variants: {
            where: {
              deletedAt: null,
            },
            include: {
              unitOfMeasure: true,
              barcodes: true,
            },
            orderBy: [
              {
                isDefault: 'desc',
              },
              {
                sku: 'asc',
              },
            ],
          },
        },
      });

    if (!row) {
      throw new NotFoundError(
        'PRODUCT_NOT_FOUND',
        'El producto no existe.',
      );
    }

    return row;
  }

  async ensureDefaultVariantForProduct(
    productId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const product = await tx.product.findFirst({
      where: {
        id: productId,
        deletedAt: null,
      },
      include: {
        variants: {
          where: {
            deletedAt: null,
          },
          orderBy: [
            { isDefault: 'desc' },
            { createdAt: 'asc' },
          ],
        },
      },
    });

    if (!product) {
      throw new NotFoundError(
        'PRODUCT_NOT_FOUND',
        'El producto no existe.',
      );
    }

    if (product.variants.length > 0) {
      return product.variants[0]!;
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

    return tx.productVariant.create({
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
    });
  }

  async createProduct(
    user: AuthenticatedUser,
    dto: CreateProductDto,
    meta: RequestMeta,
  ) {
    await this.assertCategoryActive(
      dto.categoryId,
    );

    await this.assertUnitActive(
      dto.unitOfMeasureId,
    );

    if (dto.brandId) {
      await this.assertBrandActive(
        dto.brandId,
      );
    }

    if (dto.supplierId) {
      await this.assertSupplierActive(
        dto.supplierId,
      );
    }

    const hasVariants = Boolean(dto.hasVariants);
    const initialStockValue =
      !hasVariants &&
      dto.initialStock !== undefined &&
      dto.initialStock !== null
        ? Number(dto.initialStock)
        : 0;

    const pricing = this.resolvePricing({
      purchasePrice: dto.purchasePrice,
      profitAmount: dto.profitAmount,
      profitMarginPct: dto.profitMarginPct,
    });

    const row = await this.prisma.$transaction(async (tx) => {
      const requestedCode = dto.code?.trim().toUpperCase();
      const code =
        requestedCode || (await this.generateNextProductCode(tx));

      if (requestedCode) {
        const exists = await tx.product.findUnique({
          where: {
            code,
          },
        });

        if (exists) {
          throw new ConflictError(
            'PRODUCT_CODE_EXISTS',
            'El código de producto ya está registrado.',
          );
        }
      }

      const createdProduct = await tx.product.create({
        data: {
          code,
          name: dto.name,
          description:
            dto.description || null,
          categoryId:
            dto.categoryId,
          brandId:
            dto.brandId ?? null,
          supplierId:
            dto.supplierId ?? null,
          unitOfMeasureId:
            dto.unitOfMeasureId,
          branchId:
            dto.branchId ?? null,
          warehouseId:
            dto.warehouseId ?? null,
          imageUrl:
            dto.imageUrl ?? null,
          ...(pricing.purchasePrice === undefined
            ? {}
            : {
                purchasePrice: new Prisma.Decimal(pricing.purchasePrice),
              }),
          ...(pricing.profitMarginPct === undefined
            ? {}
            : {
                profitMarginPct: new Prisma.Decimal(pricing.profitMarginPct),
              }),
          ...(pricing.profitAmount === undefined
            ? {}
            : {
                profitAmount: new Prisma.Decimal(pricing.profitAmount),
              }),
          ...(pricing.salePrice === undefined
            ? {}
            : {
                salePrice: new Prisma.Decimal(pricing.salePrice),
              }),
          ...(dto.minSalePrice === undefined
            ? {}
            : {
                minSalePrice: new Prisma.Decimal(dto.minSalePrice),
              }),
          status:
            dto.isActive === false
              ? ProductStatus.INACTIVE
              : ProductStatus.ACTIVE,
          isActive:
            dto.isActive ?? true,
          createdByUserId:
            user.id,
        },
      });

      const targetVariants: { id: string }[] = [];

      if (!hasVariants) {
        const defaultVariant = await this.ensureDefaultVariantForProduct(
          createdProduct.id,
          tx,
        );
        targetVariants.push({ id: defaultVariant.id });
      } else {
        const activeVariants = await tx.productVariant.findMany({
          where: {
            productId: createdProduct.id,
            deletedAt: null,
            isActive: true,
          },
          select: { id: true },
        });
        targetVariants.push(...activeVariants);
      }

      const qtyDecimal = new Prisma.Decimal(
        !hasVariants && dto.warehouseId ? initialStockValue : 0,
      );

      for (const variant of targetVariants) {
        await this.initializeVariantStockEntries(tx, variant.id, {
          warehouseId: !hasVariants ? dto.warehouseId : null,
          branchId: dto.branchId,
          initialQuantity: qtyDecimal,
        });
      }

      if (!hasVariants && dto.warehouseId && initialStockValue > 0 && targetVariants[0]) {
        const defaultVariantId = targetVariants[0].id;
        const movCode = `INI-${Date.now().toString().slice(-8)}-${Math.floor(
          Math.random() * 90 + 10,
        )}`;

        await tx.inventoryMovement.create({
          data: {
            code: movCode.slice(0, 50),
            type: InventoryMovementType.INITIAL_STOCK,
            status: InventoryMovementStatus.CONFIRMED,
            warehouseId: dto.warehouseId,
            variantId: defaultVariantId,
            quantity: qtyDecimal,
            previousBalance: new Prisma.Decimal(0),
            newBalance: qtyDecimal,
            reason: 'Stock inicial al registrar producto',
            reference: code,
            createdByUserId: user.id,
            confirmedAt: new Date(),
          },
        });
      }

      return tx.product.findUniqueOrThrow({
        where: {
          id: createdProduct.id,
        },
        include: {
          category: true,
          brand: true,
          supplier: true,
          unitOfMeasure: true,
          variants: {
            where: {
              deletedAt: null,
            },
            include: {
              unitOfMeasure: true,
              barcodes: true,
            },
          },
        },
      });
    });

    await this.recordAudit(
      user,
      'PRODUCT_CREATED',
      'product',
      row.id,
      null,
      row,
      meta,
    );

    return row;
  }

  async updateProduct(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateProductDto,
    meta: RequestMeta,
  ) {
    const before =
      await this.findProductById(id);

    if (dto.categoryId) {
      await this.assertCategoryActive(
        dto.categoryId,
      );
    }

    if (dto.unitOfMeasureId) {
      await this.assertUnitActive(
        dto.unitOfMeasureId,
      );
    }

    if (dto.brandId) {
      await this.assertBrandActive(
        dto.brandId,
      );
    }

    if (dto.supplierId) {
      await this.assertSupplierActive(
        dto.supplierId,
      );
    }

    const pricing = this.resolvePricing({
      purchasePrice: dto.purchasePrice,
      profitAmount: dto.profitAmount,
      profitMarginPct: dto.profitMarginPct,
      current: before,
    });

    const row =
      await this.prisma.product.update({
        where: {
          id,
        },
        data: {
          ...(dto.name === undefined
            ? {}
            : {
                name: dto.name,
              }),

          ...(dto.description === undefined
            ? {}
            : {
                description:
                  dto.description,
              }),

          ...(dto.categoryId === undefined
            ? {}
            : {
                categoryId:
                  dto.categoryId,
              }),

          ...(dto.brandId === undefined
            ? {}
            : {
                brandId:
                  dto.brandId,
              }),

          ...(dto.supplierId === undefined
            ? {}
            : {
                supplierId:
                  dto.supplierId,
              }),

          ...(dto.unitOfMeasureId === undefined
            ? {}
            : {
                unitOfMeasureId:
                  dto.unitOfMeasureId,
              }),

          ...(pricing.purchasePrice === undefined
            ? {}
            : {
                purchasePrice: new Prisma.Decimal(pricing.purchasePrice),
              }),

          ...(pricing.profitMarginPct === undefined
            ? {}
            : {
                profitMarginPct: new Prisma.Decimal(pricing.profitMarginPct),
              }),

          ...(pricing.profitAmount === undefined
            ? {}
            : {
                profitAmount: new Prisma.Decimal(pricing.profitAmount),
              }),

          ...(pricing.salePrice === undefined
            ? {}
            : {
                salePrice: new Prisma.Decimal(pricing.salePrice),
              }),

          ...(dto.minSalePrice === undefined
            ? {}
            : {
                minSalePrice: new Prisma.Decimal(dto.minSalePrice),
              }),

          ...(dto.isActive === undefined
            ? {}
            : {
                isActive:
                  dto.isActive,

                status:
                  dto.isActive
                    ? ProductStatus.ACTIVE
                    : ProductStatus.INACTIVE,
              }),
        },
        include: {
          category: true,
          brand: true,
          supplier: true,
          unitOfMeasure: true,
        },
      });

    const pricingTouched =
      dto.purchasePrice !== undefined ||
      dto.profitAmount !== undefined ||
      dto.profitMarginPct !== undefined ||
      dto.minSalePrice !== undefined;

    if (pricingTouched) {
      const otherVariants = await this.prisma.productVariant.count({
        where: {
          productId: id,
          deletedAt: null,
          isDefault: false,
        },
      });

      // En productos sin variantes los precios se editan a nivel de producto;
      // se replica en la variante predeterminada para que el POS use los
      // mismos valores.
      if (otherVariants === 0) {
        await this.prisma.productVariant.updateMany({
          where: {
            productId: id,
            deletedAt: null,
            isDefault: true,
          },
          data: {
            ...(pricing.purchasePrice === undefined
              ? {}
              : {
                  purchasePrice: new Prisma.Decimal(pricing.purchasePrice),
                }),
            ...(pricing.profitMarginPct === undefined
              ? {}
              : {
                  profitMarginPct: new Prisma.Decimal(
                    pricing.profitMarginPct,
                  ),
                }),
            ...(pricing.profitAmount === undefined
              ? {}
              : {
                  profitAmount: new Prisma.Decimal(pricing.profitAmount),
                }),
            ...(pricing.salePrice === undefined
              ? {}
              : {
                  salePrice: new Prisma.Decimal(pricing.salePrice),
                }),
            ...(dto.minSalePrice === undefined
              ? {}
              : {
                  minSalePrice: new Prisma.Decimal(dto.minSalePrice),
                }),
          },
        });
      }
    }

    await this.recordAudit(
      user,
      'PRODUCT_UPDATED',
      'product',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  async changeProductStatus(
    user: AuthenticatedUser,
    id: string,
    isActive: boolean,
    meta: RequestMeta,
  ) {
    const before =
      await this.findProductById(id);

    if (!isActive) {
      const activeVariants =
        await this.prisma.productVariant.count({
          where: {
            productId: id,
            deletedAt: null,
            isActive: true,
          },
        });

      if (activeVariants > 0) {
        throw new ConflictError(
          'PRODUCT_HAS_ACTIVE_VARIANTS',
          'Desactive primero las variantes activas del producto.',
          {
            activeVariants,
          },
        );
      }
    }

    const row =
      await this.prisma.product.update({
        where: {
          id,
        },
        data: {
          isActive,
          status: isActive
            ? ProductStatus.ACTIVE
            : ProductStatus.INACTIVE,
        },
      });

    await this.recordAudit(
      user,
      'PRODUCT_STATUS_CHANGED',
      'product',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  // ===========================================================================
  // VARIANTES
  // ===========================================================================

  async findVariants(
    productId: string,
    query: CatalogQueryDto,
  ) {
    await this.findProductById(
      productId,
    );

    const where: Prisma.ProductVariantWhereInput =
      {
        productId,
        deletedAt: null,

        ...(query.isActive === undefined
          ? {}
          : {
              isActive:
                query.isActive,
            }),

        ...(query.search
          ? {
              OR: [
                {
                  sku: {
                    contains:
                      query.search,
                    mode: 'insensitive',
                  },
                },
                {
                  name: {
                    contains:
                      query.search,
                    mode: 'insensitive',
                  },
                },
              ],
            }
          : {}),
      };

    const [rows, total] =
      await this.prisma.$transaction([
        this.prisma.productVariant.findMany({
          where,
          include: {
            unitOfMeasure: true,
            barcodes: true,
          },
          orderBy: [
            {
              isDefault: 'desc',
            },
            {
              sku: 'asc',
            },
          ],
          skip:
            (query.page - 1) *
            query.pageSize,
          take: query.pageSize,
        }),

        this.prisma.productVariant.count({
          where,
        }),
      ]);

    return buildPaginatedResult(
      rows,
      total,
      query.page,
      query.pageSize,
    );
  }

  async createVariant(
    user: AuthenticatedUser,
    productId: string,
    dto: CreateVariantDto,
    meta: RequestMeta,
  ) {
    const product =
      await this.findProductById(
        productId,
      );

    if (!product.isActive) {
      throw new ConflictError(
        'PRODUCT_INACTIVE',
        'No se pueden crear variantes para un producto inactivo.',
      );
    }

    const sku =
      dto.sku.toUpperCase();

    const exists =
      await this.prisma.productVariant.findUnique({
        where: {
          sku,
        },
      });

    if (exists) {
      throw new ConflictError(
        'VARIANT_SKU_EXISTS',
        'El SKU ya está registrado.',
      );
    }

    await this.assertUnitActive(
      dto.unitOfMeasureId,
    );

    const pricing = this.resolvePricing({
      purchasePrice: dto.purchasePrice,
      profitAmount: dto.profitAmount,
      profitMarginPct: dto.profitMarginPct,
    });

    const isVariantActive = dto.isActive ?? true;

    const row =
      await this.prisma.$transaction(
        async (tx) => {
          if (dto.isDefault) {
            await tx.productVariant.updateMany({
              where: {
                productId,
                deletedAt: null,
              },
              data: {
                isDefault: false,
              },
            });
          }

          const createdVariant = await tx.productVariant.create({
            data: {
              productId,
              sku,
              name: dto.name,
              attributes:
                (dto.attributes ??
                  {}) as Prisma.InputJsonValue,
              unitOfMeasureId:
                dto.unitOfMeasureId,
              ...(pricing.purchasePrice === undefined
                ? {}
                : {
                    purchasePrice: new Prisma.Decimal(pricing.purchasePrice),
                  }),
              ...(pricing.profitMarginPct === undefined
                ? {}
                : {
                    profitMarginPct: new Prisma.Decimal(pricing.profitMarginPct),
                  }),
              ...(pricing.profitAmount === undefined
                ? {}
                : {
                    profitAmount: new Prisma.Decimal(pricing.profitAmount),
                  }),
              ...(pricing.salePrice === undefined
                ? {}
                : {
                    salePrice: new Prisma.Decimal(pricing.salePrice),
                  }),
              ...(dto.minSalePrice === undefined
                ? {}
                : {
                    minSalePrice: new Prisma.Decimal(dto.minSalePrice),
                  }),
              isDefault:
                dto.isDefault ?? false,
              isActive:
                isVariantActive,
            },
            include: {
              unitOfMeasure: true,
              barcodes: true,
            },
          });

          if (isVariantActive) {
            await this.initializeVariantStockEntries(tx, createdVariant.id, {
              branchId: product.branchId,
            });
          }

          return createdVariant;
        },
      );

    await this.recordAudit(
      user,
      'VARIANT_CREATED',
      'product_variant',
      row.id,
      null,
      row,
      meta,
    );

    return row;
  }

  async updateVariant(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateVariantDto,
    meta: RequestMeta,
  ) {
    const before =
      await this.prisma.productVariant.findFirst({
        where: {
          id,
          deletedAt: null,
        },
        include: {
          product: true,
          unitOfMeasure: true,
          barcodes: true,
        },
      });

    if (!before) {
      throw new NotFoundError(
        'VARIANT_NOT_FOUND',
        'La variante no existe.',
      );
    }

    if (dto.unitOfMeasureId) {
      await this.assertUnitActive(
        dto.unitOfMeasureId,
      );
    }

    const pricing = this.resolvePricing({
      purchasePrice: dto.purchasePrice,
      profitAmount: dto.profitAmount,
      profitMarginPct: dto.profitMarginPct,
      current: before,
    });

    const row =
      await this.prisma.$transaction(
        async (tx) => {
          if (dto.isDefault) {
            await tx.productVariant.updateMany({
              where: {
                productId:
                  before.productId,
                deletedAt: null,
              },
              data: {
                isDefault: false,
              },
            });
          }

          const updatedVariant = await tx.productVariant.update({
            where: {
              id,
            },
            data: {
              ...(dto.name === undefined
                ? {}
                : {
                    name: dto.name,
                  }),

              ...(dto.attributes === undefined
                ? {}
                : {
                    attributes:
                      dto.attributes as Prisma.InputJsonValue,
                  }),

              ...(dto.unitOfMeasureId === undefined
                ? {}
                : {
                    unitOfMeasureId:
                      dto.unitOfMeasureId,
                  }),

              ...(pricing.purchasePrice === undefined
                ? {}
                : {
                    purchasePrice: new Prisma.Decimal(pricing.purchasePrice),
                  }),

              ...(pricing.profitMarginPct === undefined
                ? {}
                : {
                    profitMarginPct: new Prisma.Decimal(pricing.profitMarginPct),
                  }),

              ...(pricing.profitAmount === undefined
                ? {}
                : {
                    profitAmount: new Prisma.Decimal(pricing.profitAmount),
                  }),

              ...(pricing.salePrice === undefined
                ? {}
                : {
                    salePrice: new Prisma.Decimal(pricing.salePrice),
                  }),

              ...(dto.minSalePrice === undefined
                ? {}
                : {
                    minSalePrice: new Prisma.Decimal(dto.minSalePrice),
                  }),

              ...(dto.isDefault === undefined
                ? {}
                : {
                    isDefault:
                      dto.isDefault,
                  }),

              ...(dto.isActive === undefined
                ? {}
                : {
                    isActive:
                      dto.isActive,
                  }),
            },
            include: {
              unitOfMeasure: true,
              barcodes: true,
            },
          });

          if (updatedVariant.isActive) {
            await this.initializeVariantStockEntries(tx, updatedVariant.id, {
              branchId: before.product.branchId,
            });
          }

          return updatedVariant;
        },
      );

    await this.recordAudit(
      user,
      'VARIANT_UPDATED',
      'product_variant',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  async deleteVariant(
    user: AuthenticatedUser,
    id: string,
    meta: RequestMeta,
  ) {
    const before =
      await this.prisma.productVariant.findFirst({
        where: {
          id,
          deletedAt: null,
        },
        include: {
          stocks: true,
          inventoryMovements: true,
          transferItems: true,
          countItems: true,
        },
      });

    if (!before) {
      throw new NotFoundError(
        'VARIANT_NOT_FOUND',
        'La variante no existe.',
      );
    }

    const hasHistory =
      before.stocks.length > 0 ||
      before.inventoryMovements.length > 0 ||
      before.transferItems.length > 0 ||
      before.countItems.length > 0;

    if (hasHistory) {
      throw new ConflictError(
        'VARIANT_HAS_INVENTORY_HISTORY',
        'La variante tiene registros de inventario y no puede eliminarse. Desactívela.',
      );
    }

    const row =
      await this.prisma.productVariant.update({
        where: {
          id,
        },
        data: {
          deletedAt:
            new Date(),
          isActive: false,
          isDefault: false,
        },
      });

    await this.recordAudit(
      user,
      'VARIANT_DELETED',
      'product_variant',
      id,
      before,
      row,
      meta,
    );

    return row;
  }

  // ===========================================================================
  // CÓDIGOS DE BARRAS
  // ===========================================================================

  async createBarcode(
    user: AuthenticatedUser,
    variantId: string,
    dto: CreateBarcodeDto,
    meta: RequestMeta,
  ) {
    const variant =
      await this.prisma.productVariant.findFirst({
        where: {
          id: variantId,
          deletedAt: null,
          isActive: true,
        },
      });

    if (!variant) {
      throw new NotFoundError(
        'VARIANT_NOT_FOUND',
        'La variante no existe o está inactiva.',
      );
    }

    const exists =
      await this.prisma.productBarcode.findUnique({
        where: {
          barcode: dto.barcode,
        },
      });

    if (exists) {
      throw new ConflictError(
        'BARCODE_EXISTS',
        'El código de barras ya está asociado a otra variante.',
      );
    }

    const row =
      await this.prisma.$transaction(
        async (tx) => {
          if (dto.isPrimary) {
            await tx.productBarcode.updateMany({
              where: {
                variantId,
              },
              data: {
                isPrimary: false,
              },
            });
          }

          return tx.productBarcode.create({
            data: {
              variantId,
              barcode:
                dto.barcode,
              type:
                dto.type ||
                null,
              isPrimary:
                dto.isPrimary ??
                false,
            },
          });
        },
      );

    await this.recordAudit(
      user,
      'BARCODE_CREATED',
      'product_barcode',
      row.id,
      null,
      row,
      meta,
    );

    return row;
  }

  async deleteBarcode(
    user: AuthenticatedUser,
    id: string,
    meta: RequestMeta,
  ) {
    const before =
      await this.prisma.productBarcode.findUnique({
        where: {
          id,
        },
      });

    if (!before) {
      throw new NotFoundError(
        'BARCODE_NOT_FOUND',
        'El código de barras no existe.',
      );
    }

    const row =
      await this.prisma.productBarcode.delete({
        where: {
          id,
        },
      });

    await this.recordAudit(
      user,
      'BARCODE_DELETED',
      'product_barcode',
      id,
      before,
      null,
      meta,
    );

    return {
      id: row.id,
      deleted: true,
    };
  }

  // ===========================================================================
  // VALIDACIONES COMPARTIDAS
  // ===========================================================================

  private async assertCategoryActive(
    id: string,
  ) {
    const row =
      await this.prisma.category.findFirst({
        where: {
          id,
          deletedAt: null,
          isActive: true,
        },
      });

    if (!row) {
      throw new NotFoundError(
        'CATEGORY_NOT_FOUND',
        'La categoría no existe o está inactiva.',
      );
    }
  }

  private async assertBrandActive(
    id: string,
  ) {
    const row =
      await this.prisma.brand.findFirst({
        where: {
          id,
          deletedAt: null,
          isActive: true,
        },
      });

    if (!row) {
      throw new NotFoundError(
        'BRAND_NOT_FOUND',
        'La marca no existe o está inactiva.',
      );
    }
  }

  private async assertSupplierActive(
    id: string,
  ) {
    const row =
      await this.prisma.supplier.findFirst({
        where: {
          id,
          deletedAt: null,
          status: 'ACTIVE',
        },
      });

    if (!row) {
      throw new NotFoundError(
        'SUPPLIER_NOT_FOUND',
        'El proveedor no existe o está inactivo.',
      );
    }
  }

  private async assertUnitActive(
    id: string,
  ) {
    const row =
      await this.prisma.unitOfMeasure.findFirst({
        where: {
          id,
          isActive: true,
        },
      });

    if (!row) {
      throw new NotFoundError(
        'UNIT_NOT_FOUND',
        'La unidad de medida no existe o está inactiva.',
      );
    }
  }

  private async recordAudit(
    user: AuthenticatedUser,
    action: string,
    entityType: string,
    entityId: string,
    beforeData: unknown,
    afterData: unknown,
    meta: RequestMeta,
  ) {
    await this.audit.record({
      actorUserId: user.id,
      action,
      entityType,
      entityId,
      beforeData:
        beforeData as
          | Prisma.InputJsonValue
          | undefined,
      afterData:
        afterData as
          | Prisma.InputJsonValue
          | undefined,
      ...meta,
    });
  }
}