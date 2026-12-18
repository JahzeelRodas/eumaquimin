import { Injectable } from '@nestjs/common';
import { Prisma, type EmployeeStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UsersService } from '../users/users.service';
import { SellersService } from '../sellers/sellers.service';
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
  CreateEmployeeDto,
  EmployeeQueryDto,
  UpdateEmployeeDto,
} from './dto/employee.dto';

const employeeInclude = {
  branch: { select: { id: true, code: true, name: true } },
  user: { select: { id: true, email: true, firstName: true, lastName: true } },
  seller: { select: { id: true, code: true, isActive: true } },
} satisfies Prisma.EmployeeInclude;

type EmployeeRow = Prisma.EmployeeGetPayload<{
  include: typeof employeeInclude;
}>;

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly usersService: UsersService,
    private readonly sellersService: SellersService,
  ) {}

  private buildListWhere(
    user: AuthenticatedUser,
    query: EmployeeQueryDto,
  ): Prisma.EmployeeWhereInput {
    const scope = allowedBranchIds(user);

    return {
      deletedAt: null,
      ...(scope ? { branchId: { in: scope } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.availableForSeller
        ? {
            seller: {
              is: null,
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' } },
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { documentNumber: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
  }

  async findAll(
    user: AuthenticatedUser,
    query: EmployeeQueryDto,
  ): Promise<PaginatedResult<unknown>> {
    const where = this.buildListWhere(user, query);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.employee.findMany({
        where,
        include: employeeInclude,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.employee.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async exportEmployees(
    user: AuthenticatedUser,
    query: EmployeeQueryDto,
  ): Promise<ExcelExportResult> {
    const where = this.buildListWhere(user, query);
    const rows = await this.prisma.employee.findMany({
      where,
      include: employeeInclude,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    const items = rows.map((row) => this.toView(row));

    const filters = [
      query.search ? `Búsqueda: "${query.search}"` : '',
      query.status ? `Estado: ${statusLabel(query.status)}` : '',
      query.branchId ? 'Filtrado por sucursal' : '',
      query.availableForSeller ? 'Disponibles para vendedor' : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return createExcelExport('empleados', {
      worksheetName: 'Empleados',
      title: 'Reporte de empleados',
      subtitle: exportSubtitle(filters || undefined),
      totalLabel: `TOTAL (${items.length} empleados)`,
      columns: [
        { header: 'Código', value: (row) => row.code, width: 14 },
        { header: 'Nombres', value: (row) => row.firstName, width: 22 },
        { header: 'Apellidos', value: (row) => row.lastName, width: 22 },
        {
          header: 'Documento',
          value: (row) =>
            [row.documentType, row.documentNumber].filter(Boolean).join(' '),
          width: 20,
        },
        { header: 'Cargo', value: (row) => row.position, width: 24 },
        { header: 'Departamento', value: (row) => row.department ?? '', width: 22 },
        { header: 'Teléfono', value: (row) => row.phone ?? '', width: 16 },
        { header: 'Correo', value: (row) => row.email ?? '', width: 30 },
        {
          header: 'Sucursal',
          value: (row) =>
            row.branch ? `${row.branch.code} - ${row.branch.name}` : '',
          width: 26,
        },
        {
          header: 'Usuario',
          value: (row) =>
            row.user
              ? `${row.user.firstName ?? ''} ${row.user.lastName ?? ''}`.trim() ||
                row.user.email
              : '',
          width: 26,
        },
        {
          header: 'Vendedor',
          value: (row) => (row.seller ? row.seller.code : 'No'),
          width: 14,
        },
        {
          header: 'Fecha ingreso',
          value: (row) => (row.hireDate ? new Date(row.hireDate) : null),
          format: 'date',
          width: 14,
        },
        {
          header: 'Estado',
          value: (row) => statusLabel(row.status),
          width: 12,
        },
        { header: 'Notas', value: (row) => row.notes ?? '', width: 36 },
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

  private async generateEmployeeCode(
    transaction: Prisma.TransactionClient,
    isSeller: boolean,
  ): Promise<string> {
    const prefix = isSeller ? 'VEN' : 'USU';
    const rows = await transaction.employee.findMany({
      where: {
        code: { startsWith: `${prefix}-`, mode: 'insensitive' },
      },
      select: { code: true },
    });

    let maxNumber = 0;
    const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');

    for (const row of rows) {
      const match = row.code.trim().match(regex);
      if (match?.[1]) {
        const num = Number.parseInt(match[1], 10);
        if (Number.isFinite(num) && num > maxNumber) {
          maxNumber = num;
        }
      }
    }

    return `${prefix}-${String(maxNumber + 1).padStart(3, '0')}`;
  }

  async create(
    actor: AuthenticatedUser,
    dto: CreateEmployeeDto,
    meta: RequestMeta,
  ) {
    const isSeller = dto.isSeller === true;
    const email = dto.email?.trim();

    if (isSeller && dto.userId) {
      throw new BusinessRuleError(
        'EMPLOYEE_SELLER_USER_CONFLICT',
        'No puede asociar un usuario existente cuando registra al empleado como vendedor. El sistema creará el usuario automáticamente.',
      );
    }

    if (!email) {
      throw new BusinessRuleError(
        'EMPLOYEE_EMAIL_REQUIRED',
        'El correo electrónico es obligatorio para crear la cuenta de acceso del empleado.',
      );
    }

    if (dto.documentNumber) {
      const document = await this.prisma.employee.findUnique({
        where: { documentNumber: dto.documentNumber },
      });

      if (document) {
        throw new ConflictError(
          'EMPLOYEE_DOCUMENT_EXISTS',
          'El documento ya está registrado.',
        );
      }
    }

    if (dto.branchId) {
      await this.assertBranch(actor, dto.branchId);
    }

    if (dto.userId) {
      await this.assertUserAvailable(dto.userId);
    }

    const result = await this.prisma.$transaction(async (transaction) => {
      const code = dto.code
        ? dto.code.toUpperCase()
        : await this.generateEmployeeCode(transaction, isSeller);

      const existing = await transaction.employee.findUnique({
        where: { code },
      });

      if (existing) {
        throw new ConflictError(
          'EMPLOYEE_CODE_EXISTS',
          'El código de empleado ya está en uso.',
        );
      }

      let userId = dto.userId || null;
      let credentials: {
        username: string;
        email: string;
        temporaryPassword: string;
      } | null = null;

      if (!userId) {
        const createdUser =
          await this.usersService.createEmployeeUserInTransaction(
            transaction,
            {
              email,
              firstName: dto.firstName,
              lastName: dto.lastName,
              branchIds: dto.branchId ? [dto.branchId] : [],
              defaultBranchId: dto.branchId || null,
            },
          );

        userId = createdUser.user.id;

        if (!createdUser.user.username) {
          throw new BusinessRuleError(
            'EMPLOYEE_USERNAME_MISSING',
            'No se pudo generar el nombre de usuario del empleado.',
          );
        }

        credentials = {
          username: createdUser.user.username,
          email: createdUser.user.email,
          temporaryPassword: createdUser.temporaryPassword,
        };
      }

      const employee = await transaction.employee.create({
        data: {
          code,
          firstName: dto.firstName,
          lastName: dto.lastName,
          documentType: dto.documentType || null,
          documentNumber: dto.documentNumber || null,
          position: dto.position,
          department: dto.department || null,
          phone: dto.phone || null,
          email: email.toLowerCase(),
          branchId: dto.branchId || null,
          userId,
          hireDate: dto.hireDate ? new Date(dto.hireDate) : null,
          status: dto.status ?? 'ACTIVE',
          notes: dto.notes || null,
        },
      });

      if (isSeller && userId) {
        await this.sellersService.createInTransaction(transaction, {
          userId,
          employeeId: employee.id,
          branchIds: dto.branchId ? [dto.branchId] : [],
          isActive: true,
        });
      }

      const row = await transaction.employee.findUnique({
        where: { id: employee.id },
        include: employeeInclude,
      });

      if (!row) {
        throw new NotFoundError(
          'EMPLOYEE_NOT_FOUND',
          'No se pudo recuperar el empleado recién registrado.',
        );
      }

      return {
        row,
        credentials,
      };
    });

    const employeeView = this.toView(result.row);

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.employeeCreated,
      entityType: ENTITY_TYPES.employee,
      entityId: result.row.id,
      afterData: employeeView,
      ...meta,
    });

    if (result.credentials) {
      return {
        ...employeeView,
        credentials: result.credentials,
      };
    }

    return employeeView;
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateEmployeeDto,
    meta: RequestMeta,
  ) {
    const before = await this.findRow(id);

    this.assertWriteScope(actor, before);

    if (
      dto.documentNumber &&
      dto.documentNumber !== before.documentNumber
    ) {
      const document = await this.prisma.employee.findUnique({
        where: { documentNumber: dto.documentNumber },
      });

      if (document) {
        throw new ConflictError(
          'EMPLOYEE_DOCUMENT_EXISTS',
          'El documento ya está registrado.',
        );
      }
    }

    if (dto.branchId) {
      await this.assertBranch(actor, dto.branchId);
    }

    if (dto.userId && dto.userId !== before.userId) {
      await this.assertUserAvailable(dto.userId);
    }

    const row = await this.prisma.employee.update({
      where: { id },
      data: {
        ...(dto.firstName === undefined
          ? {}
          : { firstName: dto.firstName }),
        ...(dto.lastName === undefined
          ? {}
          : { lastName: dto.lastName }),
        ...(dto.position === undefined
          ? {}
          : { position: dto.position }),
        ...(dto.documentType === undefined
          ? {}
          : { documentType: dto.documentType || null }),
        ...(dto.documentNumber === undefined
          ? {}
          : { documentNumber: dto.documentNumber || null }),
        ...(dto.department === undefined
          ? {}
          : { department: dto.department || null }),
        ...(dto.phone === undefined
          ? {}
          : { phone: dto.phone || null }),
        ...(dto.email === undefined
          ? {}
          : { email: dto.email?.toLowerCase() || null }),
        ...(dto.branchId === undefined
          ? {}
          : { branchId: dto.branchId || null }),
        ...(dto.userId === undefined
          ? {}
          : { userId: dto.userId || null }),
        ...(dto.hireDate === undefined
          ? {}
          : {
              hireDate: dto.hireDate
                ? new Date(dto.hireDate)
                : null,
            }),
        ...(dto.notes === undefined
          ? {}
          : { notes: dto.notes || null }),
      },
      include: employeeInclude,
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.employeeUpdated,
      entityType: ENTITY_TYPES.employee,
      entityId: id,
      beforeData: this.toView(before),
      afterData: this.toView(row),
      ...meta,
    });

    return this.toView(row);
  }

  async changeStatus(
    actor: AuthenticatedUser,
    id: string,
    status: EmployeeStatus,
    meta: RequestMeta,
  ) {
    const before = await this.findRow(id);

    this.assertWriteScope(actor, before);

    if (status === 'INACTIVE' && before.seller?.isActive) {
      throw new BusinessRuleError(
        'EMPLOYEE_HAS_ACTIVE_SELLER',
        'Desactive el perfil de vendedor antes de desactivar al empleado.',
      );
    }

    const row = await this.prisma.employee.update({
      where: { id },
      data: { status },
      include: employeeInclude,
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.employeeStatusChanged,
      entityType: ENTITY_TYPES.employee,
      entityId: id,
      beforeData: { status: before.status },
      afterData: { status },
      ...meta,
    });

    return this.toView(row);
  }

  private async findRow(id: string): Promise<EmployeeRow> {
    const row = await this.prisma.employee.findFirst({
      where: { id, deletedAt: null },
      include: employeeInclude,
    });

    if (!row) {
      throw new NotFoundError(
        'EMPLOYEE_NOT_FOUND',
        'El empleado no existe.',
      );
    }

    return row;
  }

  private assertReadScope(
    user: AuthenticatedUser,
    row: EmployeeRow,
  ): void {
    if (user.isSuperAdmin) return;

    if (
      !row.branchId ||
      !user.branches.some((branch) => branch.id === row.branchId)
    ) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'El empleado no pertenece a su alcance autorizado.',
      );
    }
  }

  private assertWriteScope(
    user: AuthenticatedUser,
    row: EmployeeRow,
  ): void {
    this.assertReadScope(user, row);
  }

  private async assertBranch(
    user: AuthenticatedUser,
    branchId: string,
  ): Promise<void> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
    });

    if (!branch) {
      throw new NotFoundError(
        'BRANCH_NOT_FOUND',
        'La sucursal no existe.',
      );
    }

    if (
      !user.isSuperAdmin &&
      !user.branches.some((item) => item.id === branchId)
    ) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'La sucursal no pertenece a su alcance autorizado.',
      );
    }
  }

  private async assertUserAvailable(userId: string): Promise<void> {
    const [user, employee, seller] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: userId, deletedAt: null },
      }),
      this.prisma.employee.findUnique({
        where: { userId },
      }),
      this.prisma.seller.findUnique({
        where: { userId },
      }),
    ]);

    if (!user) {
      throw new BusinessRuleError(
        'EMPLOYEE_USER_INVALID',
        'El usuario no existe.',
      );
    }

    if (employee) {
      throw new ConflictError(
        'EMPLOYEE_USER_ALREADY_LINKED',
        'El usuario ya está vinculado a otro empleado.',
      );
    }

    if (seller) {
      throw new ConflictError(
        'EMPLOYEE_USER_IS_SELLER',
        'El usuario ya tiene un perfil de vendedor.',
      );
    }
  }

  private toView(row: EmployeeRow) {
    return {
      id: row.id,
      code: row.code,
      firstName: row.firstName,
      lastName: row.lastName,
      fullName: `${row.firstName} ${row.lastName}`.trim(),
      documentType: row.documentType,
      documentNumber: row.documentNumber,
      position: row.position,
      department: row.department,
      phone: row.phone,
      email: row.email,
      branch: row.branch,
      user: row.user,
      seller: row.seller,
      hireDate: row.hireDate,
      status: row.status,
      notes: row.notes,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}