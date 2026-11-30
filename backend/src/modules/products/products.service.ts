import {
  ConflictError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import { buildPaginatedResult } from '../../common/dto/pagination-query.dto';
import type { PaginatedResult } from '../../common/dto/pagination-query.dto';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Injectable } from '@nestjs/common';
import { Prisma, ProductStatus } from '@prisma/client';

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

  // ===========================================================================
  // CATEGORÍAS
  // ===========================================================================

  async findCategories(query: CatalogQueryDto) {
    const where: Prisma.CategoryWhereInput = {
      // Las categorías dadas de baja permanecen en la tabla para trazabilidad.
      // Solo se excluyen aquellas que tengan deletedAt.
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

    /*
     * Una categoría solo puede pasar a inactiva si no tiene
     * subcategorías ni productos activos asociados.
     *
     * La desactivación NO modifica deletedAt.
     * Esto permite que continúe apareciendo en:
     *   - Inactivas
     *   - Mostrar todas
     */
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

    /*
     * "Dar de baja" una categoría NO debe establecer deletedAt.
     *
     * deletedAt se reserva para eliminación lógica real.
     *
     * Al conservar deletedAt = null y cambiar solamente isActive
     * a false, la categoría continuará disponible en:
     *
     *   - filtro "Inactivas"
     *   - filtro "Mostrar todas"
     *
     * Además, se conserva el registro para trazabilidad y auditoría.
     */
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

    /*
     * IMPORTANTE:
     * Antes:
     *   deletedAt: new Date()
     *
     * Eso hacía que findCategories() la excluyera
     * permanentemente de los filtros.
     *
     * Ahora:
     *   isActive: false
     *
     * La categoría queda inactiva pero visible.
     */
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

  async createProduct(
    user: AuthenticatedUser,
    dto: CreateProductDto,
    meta: RequestMeta,
  ) {
    const code = dto.code.toUpperCase();

    const exists =
      await this.prisma.product.findUnique({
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

    const row =
      await this.prisma.product.create({
        data: {
          code,
          name: dto.name,
          description:
            dto.description || null,
          categoryId:
            dto.categoryId,
          brandId:
            dto.brandId ?? null,
          unitOfMeasureId:
            dto.unitOfMeasureId,
          status:
            dto.isActive === false
              ? ProductStatus.INACTIVE
              : ProductStatus.ACTIVE,
          isActive:
            dto.isActive ?? true,
          createdByUserId:
            user.id,
        },
        include: {
          category: true,
          brand: true,
          unitOfMeasure: true,
        },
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

          ...(dto.unitOfMeasureId === undefined
            ? {}
            : {
                unitOfMeasureId:
                  dto.unitOfMeasureId,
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
          unitOfMeasure: true,
        },
      });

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

          return tx.productVariant.create({
            data: {
              productId,
              sku,
              name: dto.name,
              attributes:
                (dto.attributes ??
                  {}) as Prisma.InputJsonValue,
              unitOfMeasureId:
                dto.unitOfMeasureId,
              isDefault:
                dto.isDefault ?? false,
              isActive:
                dto.isActive ?? true,
            },
            include: {
              unitOfMeasure: true,
              barcodes: true,
            },
          });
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

          return tx.productVariant.update({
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