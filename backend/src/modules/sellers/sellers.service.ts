
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UsersService } from '../users/users.service';
import {
  PHASE2_AUDIT_ACTIONS,
  ENTITY_TYPES,
} from '../../common/constants/metadata.constants';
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
  statusLabel,
  type ExcelExportResult,
} from '../../common/excel/excel-export.util';
import type {
  CreateSellerDto,
  SellerQueryDto,
  UpdateSellerDto,
} from './dto/seller.dto';

const sellerInclude = {
  user: {
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      status: true,
    },
  },
  employee: {
    select: {
      id: true,
      code: true,
      firstName: true,
      lastName: true,
    },
  },
  branches: {
    include: {
      branch: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  },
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
} satisfies Prisma.SellerInclude;

type SellerRow = Prisma.SellerGetPayload<{
  include: typeof sellerInclude;
}>;

/**
 * Datos necesarios para crear un vendedor dentro de una transacción existente.
 *
 * Este método es reutilizable desde EmployeesService y SellersService.
 * La validación de permisos y sucursales corresponde al servicio que inicia
 * la operación.
 */
export interface CreateSellerInTransactionInput {
  userId: string;
  employeeId?: string | null;
  branchIds?: string[];
  isActive?: boolean;
  assignedQrAccountId?: string | null;
}

@Injectable()
export class SellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly usersService: UsersService,
  ) {}

  async findAll(
    user: AuthenticatedUser,
    query: SellerQueryDto,
  ): Promise<PaginatedResult<unknown>> {
    const scope = allowedBranchIds(user);

    const where: Prisma.SellerWhereInput = {
      ...(query.isActive === undefined
        ? {}
        : { isActive: query.isActive }),
      ...(query.branchId
        ? {
            branches: {
              some: {
                branchId: query.branchId,
              },
            },
          }
        : {}),
      AND: [
        ...(query.search
          ? [
              {
                OR: [
                  {
                    code: {
                      contains: query.search,
                      mode: 'insensitive' as const,
                    },
                  },
                  {
                    user: {
                      firstName: {
                        contains: query.search,
                        mode: 'insensitive' as const,
                      },
                    },
                  },
                  {
                    user: {
                      lastName: {
                        contains: query.search,
                        mode: 'insensitive' as const,
                      },
                    },
                  },
                  {
                    user: {
                      email: {
                        contains: query.search,
                        mode: 'insensitive' as const,
                      },
                    },
                  },
                ],
              },
            ]
          : []),
        ...(scope
          ? [
              {
                OR: [
                  {
                    branches: {
                      some: {
                        branchId: {
                          in: scope,
                        },
                      },
                    },
                  },
                  {
                    userId: user.id,
                  },
                ],
              },
            ]
          : []),
      ],
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.seller.findMany({
        where,
        include: sellerInclude,
        orderBy: {
          code: 'asc',
        },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.seller.count({
        where,
      }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async exportSellers(
    user: AuthenticatedUser,
    query: { search?: string; branchId?: string; isActive?: boolean },
  ): Promise<ExcelExportResult> {
    const scope = allowedBranchIds(user);
    const where: Prisma.SellerWhereInput = {
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.branchId
        ? { branches: { some: { branchId: query.branchId } } }
        : {}),
      AND: [
        ...(query.search
          ? [
              {
                OR: [
                  { code: { contains: query.search, mode: 'insensitive' as const } },
                  {
                    user: {
                      firstName: { contains: query.search, mode: 'insensitive' as const },
                    },
                  },
                  {
                    user: {
                      lastName: { contains: query.search, mode: 'insensitive' as const },
                    },
                  },
                  {
                    user: {
                      email: { contains: query.search, mode: 'insensitive' as const },
                    },
                  },
                ],
              },
            ]
          : []),
        ...(scope
          ? [
              {
                OR: [
                  { branches: { some: { branchId: { in: scope } } } },
                  { userId: user.id },
                ],
              },
            ]
          : []),
      ],
    };

    const rows = await this.prisma.seller.findMany({
      where,
      include: sellerInclude,
      orderBy: { code: 'asc' },
    });
    const items = rows.map((row) => this.toView(row));
    const filters = [
      query.search ? `Búsqueda: "${query.search}"` : '',
      query.isActive === undefined ? '' : `Estado: ${statusLabel(query.isActive)}`,
    ]
      .filter(Boolean)
      .join(' · ');

    return createExcelExport('vendedores', {
      worksheetName: 'Vendedores',
      title: 'Reporte de vendedores',
      subtitle: exportSubtitle(filters || undefined),
      totalLabel: `TOTAL (${items.length} vendedores)`,
      columns: [
        { header: 'Código', value: (row) => row.code, width: 14 },
        {
          header: 'Usuario',
          value: (row) =>
            `${row.user.firstName ?? ''} ${row.user.lastName ?? ''}`.trim(),
          width: 28,
        },
        { header: 'Correo', value: (row) => row.user.email ?? '', width: 30 },
        {
          header: 'Estado usuario',
          value: (row) => statusLabel(row.user.status),
          width: 14,
        },
        {
          header: 'Código empleado',
          value: (row) => row.employee?.code ?? '',
          width: 16,
        },
        {
          header: 'Empleado',
          value: (row) =>
            row.employee
              ? `${row.employee.firstName} ${row.employee.lastName}`.trim()
              : '',
          width: 28,
        },
        {
          header: 'Sucursales',
          value: (row) =>
            row.branches.map((item) => `${item.code} - ${item.name}`).join(', '),
          width: 40,
        },
        {
          header: 'Estado vendedor',
          value: (row) => statusLabel(row.isActive),
          width: 14,
        },
        {
          header: 'Registrado',
          value: (row) => new Date(row.createdAt),
          format: 'datetime',
          width: 20,
        },
      ],
      rows: items,
    });
  }

  async findById(user: AuthenticatedUser, id: string) {
    const row = await this.findRow(id);
    this.assertReadScope(user, row);

    return this.toView(row);
  }

  /**
   * Crea un vendedor desde el endpoint de vendedores.
   *
   * Las comprobaciones de usuario, sucursales y permisos se realizan antes
   * de abrir la transacción. La creación del vendedor, asociación del
   * empleado y asignación del rol se realizan dentro de una única transacción.
   */
  async create(
    actor: AuthenticatedUser,
    dto: CreateSellerDto,
    meta: RequestMeta,
  ) {
    const sellerByUser = await this.prisma.seller.findUnique({
      where: {
        userId: dto.userId,
      },
    });

    if (sellerByUser) {
      throw new ConflictError(
        'SELLER_USER_ALREADY_LINKED',
        'El usuario ya tiene un perfil de vendedor.',
      );
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: dto.userId,
        deletedAt: null,
        status: 'ACTIVE',
      },
      include: {
        branchAccess: true,
      },
    });

    if (!user) {
      throw new BusinessRuleError(
        'SELLER_USER_INVALID',
        'El vendedor requiere un usuario activo.',
      );
    }

    const branchIds = Array.from(new Set(dto.branchIds ?? []));

    await this.validateBranches(actor, branchIds);

    this.assertBranchesWithinUserAccess(
      user.branchAccess.map((item) => item.branchId),
      branchIds,
    );

    if (dto.employeeId) {
      await this.assertEmployeeAvailable(
        dto.employeeId,
        undefined,
        dto.userId,
      );
    }

    if (dto.qrAccountId) {
      await this.assertQrAccountAssignable(dto.qrAccountId);
    }

    const row = await this.prisma.$transaction((transaction) =>
      this.createInTransaction(transaction, {
        userId: dto.userId,
        employeeId: dto.employeeId,
        branchIds,
        isActive: dto.isActive,
        assignedQrAccountId: dto.qrAccountId ?? null,
      }),
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.sellerCreated,
      entityType: ENTITY_TYPES.seller,
      entityId: row.id,
      afterData: this.toView(row),
      ...meta,
    });

    return this.toView(row);
  }

  /**
   * Crea un perfil de vendedor dentro de una transacción Prisma existente.
   *
   * Se utiliza tanto desde:
   * - SellersService.create()
   * - EmployeesService.create(), cuando isSeller = true.
   *
   * No inicia una transacción propia.
   */
  async createInTransaction(
    transaction: Prisma.TransactionClient,
    input: CreateSellerInTransactionInput,
  ): Promise<SellerRow> {
    const branchIds = Array.from(new Set(input.branchIds ?? []));

    if (input.employeeId) {
      const employee = await transaction.employee.findFirst({
        where: {
          id: input.employeeId,
          deletedAt: null,
        },
        include: {
          seller: true,
        },
      });

      if (!employee) {
        throw new BusinessRuleError(
          'SELLER_EMPLOYEE_INVALID',
          'El empleado no existe.',
        );
      }

      if (employee.seller) {
        throw new ConflictError(
          'SELLER_EMPLOYEE_ALREADY_LINKED',
          'El empleado ya está vinculado a otro vendedor.',
        );
      }

      if (
        employee.userId &&
        employee.userId !== input.userId
      ) {
        throw new ConflictError(
          'SELLER_EMPLOYEE_USER_MISMATCH',
          'El empleado ya está vinculado a otro usuario. No se puede asociar a este vendedor.',
        );
      }
    }

    const existingSeller = await transaction.seller.findUnique({
      where: {
        userId: input.userId,
      },
    });

    if (existingSeller) {
      throw new ConflictError(
        'SELLER_USER_ALREADY_LINKED',
        'El usuario ya tiene un perfil de vendedor.',
      );
    }

    const code = await this.generateSellerCode(transaction);

    const seller = await transaction.seller.create({
      data: {
        code,
        userId: input.userId,
        employeeId: input.employeeId || null,
        assignedQrAccountId: input.assignedQrAccountId || null,
        isActive: input.isActive ?? true,
        branches: {
          create: branchIds.map((branchId) => ({
            branchId,
          })),
        },
      },
      include: sellerInclude,
    });

    if (input.employeeId) {
      const linkedEmployee = await transaction.employee.updateMany({
        where: {
          id: input.employeeId,
          userId: null,
          deletedAt: null,
        },
        data: {
          userId: input.userId,
        },
      });

      /*
       * Si el empleado ya estaba vinculado al mismo usuario, el updateMany
       * no modifica filas. Esto es correcto porque la asociación ya existe.
       *
       * Si estaba vinculado a otro usuario, la validación anterior lo rechaza.
       */
      if (linkedEmployee.count === 0) {
        const currentEmployee = await transaction.employee.findFirst({
          where: {
            id: input.employeeId,
            deletedAt: null,
          },
          select: {
            userId: true,
          },
        });

        if (
          !currentEmployee ||
          currentEmployee.userId !== input.userId
        ) {
          throw new ConflictError(
            'SELLER_EMPLOYEE_USER_MISMATCH',
            'No fue posible vincular el empleado al usuario del vendedor.',
          );
        }
      }
    }

    await this.usersService.assignRoleInTransaction(
      transaction,
      input.userId,
      'VENDEDOR',
    );

    return seller;
  }

  /**
   * Genera el siguiente código de vendedor.
   *
   * Convención:
   * VEN-0001
   * VEN-0002
   * VEN-0003
   *
   * El advisory lock transaccional serializa la generación del código
   * entre solicitudes concurrentes.
   *
   * No requiere modificar el esquema ni crear una migración.
   */

private async generateSellerCode(
  transaction: Prisma.TransactionClient,
): Promise<string> {
  // Bloqueo transaccional para evitar códigos duplicados
  // cuando dos operaciones crean vendedores simultáneamente.
  await transaction.$queryRaw`
    SELECT 1
    FROM pg_advisory_xact_lock(
      hashtext('eumaquimin:seller-code')::bigint
    )
  `;

  const sellers = await transaction.seller.findMany({
    where: {
      code: {
        startsWith: 'VEN-',
      },
    },
    select: {
      code: true,
    },
  });

  let maxNumber = 0;

  for (const seller of sellers) {
    const match = seller.code.match(/^VEN-(\d+)$/);

    if (match) {
      maxNumber = Math.max(
        maxNumber,
        Number(match[1]),
      );
    }
  }

  return `VEN-${String(maxNumber + 1).padStart(4, '0')}`;
}


  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateSellerDto,
    meta: RequestMeta,
  ) {
    const before = await this.findRow(id);

    this.assertWriteScope(actor, before);

    if (dto.employeeId) {
      await this.assertEmployeeAvailable(
        dto.employeeId,
        id,
        before.userId,
      );
    }

    if (dto.qrAccountId) {
      await this.assertQrAccountAssignable(dto.qrAccountId);
    }

    const row = await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.seller.update({
        where: {
          id,
        },
        data: {
          ...(dto.employeeId === undefined
            ? {}
            : {
                employeeId: dto.employeeId || null,
              }),
          ...(dto.isActive === undefined
            ? {}
            : {
                isActive: dto.isActive,
              }),
          ...(dto.qrAccountId === undefined
            ? {}
            : {
                assignedQrAccountId: dto.qrAccountId || null,
              }),
        },
        include: sellerInclude,
      });

      if (dto.employeeId) {
        await transaction.employee.updateMany({
          where: {
            id: dto.employeeId,
            userId: null,
            deletedAt: null,
          },
          data: {
            userId: before.userId,
          },
        });
      }

      return updated;
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.sellerUpdated,
      entityType: ENTITY_TYPES.seller,
      entityId: id,
      beforeData: this.toView(before),
      afterData: this.toView(row),
      ...meta,
    });

    return this.toView(row);
  }

  async updateBranches(
    actor: AuthenticatedUser,
    id: string,
    branchIds: string[],
    meta: RequestMeta,
  ) {
    const before = await this.findRow(id);

    this.assertWriteScope(actor, before);

    const unique = Array.from(new Set(branchIds));

    await this.validateBranches(actor, unique);

    const user = await this.prisma.user.findUnique({
      where: {
        id: before.userId,
      },
      include: {
        branchAccess: true,
      },
    });

    if (!user) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario del vendedor no existe.',
      );
    }

    this.assertBranchesWithinUserAccess(
      user.branchAccess.map((item) => item.branchId),
      unique,
    );

    const row = await this.prisma.$transaction(async (transaction) => {
      await transaction.sellerBranch.deleteMany({
        where: {
          sellerId: id,
        },
      });

      if (unique.length > 0) {
        await transaction.sellerBranch.createMany({
          data: unique.map((branchId) => ({
            sellerId: id,
            branchId,
          })),
        });
      }

      return transaction.seller.findUniqueOrThrow({
        where: {
          id,
        },
        include: sellerInclude,
      });
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.sellerBranchesUpdated,
      entityType: ENTITY_TYPES.seller,
      entityId: id,
      beforeData: {
        branchIds: before.branches.map((item) => item.branchId),
      },
      afterData: {
        branchIds: unique,
      },
      ...meta,
    });

    return this.toView(row);
  }

  private async findRow(id: string): Promise<SellerRow> {
    const row = await this.prisma.seller.findUnique({
      where: {
        id,
      },
      include: sellerInclude,
    });

    if (!row) {
      throw new NotFoundError(
        'SELLER_NOT_FOUND',
        'El vendedor no existe.',
      );
    }

    return row;
  }

  private assertReadScope(
    user: AuthenticatedUser,
    row: SellerRow,
  ): void {
    if (user.isSuperAdmin || row.userId === user.id) {
      return;
    }

    const branchIds = row.branches.map((item) => item.branchId);

    if (
      !branchIds.some((branchId) =>
        user.branches.some((branch) => branch.id === branchId),
      )
    ) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'El vendedor no pertenece a su alcance autorizado.',
      );
    }
  }

  private assertWriteScope(
    user: AuthenticatedUser,
    row: SellerRow,
  ): void {
    this.assertReadScope(user, row);
  }

  private async validateBranches(
    actor: AuthenticatedUser,
    branchIds: string[],
  ): Promise<void> {
    if (branchIds.length === 0) {
      return;
    }

    const branches = await this.prisma.branch.findMany({
      where: {
        id: {
          in: branchIds,
        },
      },
      select: {
        id: true,
      },
    });

    if (branches.length !== branchIds.length) {
      throw new BusinessRuleError(
        'SELLER_BRANCH_UNKNOWN',
        'La lista contiene sucursales desconocidas.',
      );
    }

    if (
      !actor.isSuperAdmin &&
      branchIds.some(
        (branchId) =>
          !actor.branches.some((branch) => branch.id === branchId),
      )
    ) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'Una sucursal no pertenece a su alcance autorizado.',
      );
    }
  }

  private assertBranchesWithinUserAccess(
    userBranchIds: string[],
    sellerBranchIds: string[],
  ): void {
    if (userBranchIds.length === 0) {
      return;
    }

    const allowed = new Set(userBranchIds);

    const invalid = sellerBranchIds.filter(
      (branchId) => !allowed.has(branchId),
    );

    if (invalid.length > 0) {
      throw new BusinessRuleError(
        'SELLER_BRANCH_OUTSIDE_USER_SCOPE',
        'Las sucursales del vendedor deben estar dentro del alcance de su usuario.',
        { invalid },
      );
    }
  }

  private async assertEmployeeAvailable(
    employeeId: string,
    currentSellerId?: string,
    targetUserId?: string,
  ): Promise<void> {
    const employee = await this.prisma.employee.findFirst({
      where: {
        id: employeeId,
        deletedAt: null,
      },
      include: {
        seller: true,
      },
    });

    if (!employee) {
      throw new BusinessRuleError(
        'SELLER_EMPLOYEE_INVALID',
        'El empleado no existe.',
      );
    }

    if (
      employee.seller &&
      employee.seller.id !== currentSellerId
    ) {
      throw new ConflictError(
        'SELLER_EMPLOYEE_ALREADY_LINKED',
        'El empleado ya está vinculado a otro vendedor.',
      );
    }

    if (
      targetUserId &&
      employee.userId &&
      employee.userId !== targetUserId
    ) {
      throw new ConflictError(
        'SELLER_EMPLOYEE_USER_MISMATCH',
        'El empleado ya está vinculado a otro usuario. No se puede asociar a este vendedor.',
      );
    }
  }

  private async assertQrAccountAssignable(qrAccountId: string) {
    const account = await this.prisma.paymentQrAccount.findUnique({
      where: { id: qrAccountId },
      select: { id: true, code: true, isActive: true },
    });
    if (!account) {
      throw new BusinessRuleError(
        'QR_ACCOUNT_NOT_FOUND',
        'La cuenta QR asignada al vendedor no existe.',
      );
    }
    if (!account.isActive) {
      throw new BusinessRuleError(
        'QR_ACCOUNT_INACTIVE',
        `La cuenta QR ${account.code} está inactiva y no puede asignarse a un vendedor.`,
      );
    }
  }

  private toView(row: SellerRow) {
    return {
      id: row.id,
      code: row.code,
      isActive: row.isActive,
      user: row.user,
      employee: row.employee,
      branches: row.branches.map((item) => item.branch),
      assignedQrAccountId: row.assignedQrAccountId,
      assignedQrAccount: row.assignedQrAccount,
      monthlySalary: row.monthlySalary,
      targetWorkingDays: row.targetWorkingDays,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
