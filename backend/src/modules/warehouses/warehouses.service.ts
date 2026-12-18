import { Injectable } from '@nestjs/common';
import { Prisma, type Warehouse, WarehouseType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PHASE2_AUDIT_ACTIONS, ENTITY_TYPES } from '../../common/constants/metadata.constants';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import { buildPaginatedResult, type PaginatedResult } from '../../common/dto/pagination-query.dto';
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
  CreateWarehouseDto,
  UpdateWarehouseDto,
  WarehouseQueryDto,
} from './dto/warehouse.dto';

function warehouseTypeLabel(type: WarehouseType): string {
  const labels: Record<WarehouseType, string> = {
    CENTRAL: 'Central',
    BRANCH: 'Sucursal',
    SECONDARY: 'Secundario',
    SHOWROOM: 'Showroom',
    WORKSHOP: 'Taller',
    TRANSIT: 'Tránsito',
    OTHER: 'Otro',
  };
  return labels[type] ?? type;
}

type WarehouseRow = Warehouse & {
  branch: { id: string; code: string; name: string } | null;
  responsible: { id: string; firstName: string; lastName: string; email: string } | null;
};

export interface WarehouseView {
  id: string;
  code: string;
  name: string;
  type: WarehouseType;
  branch: { id: string; code: string; name: string } | null;
  address: string | null;
  phone: string | null;
  responsible: { id: string; firstName: string; lastName: string; email: string } | null;
  isActive: boolean;
  isDefault: boolean;
  isSystem: boolean;
  allowOperations: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class WarehousesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private buildListWhere(
    user: AuthenticatedUser,
    query: WarehouseQueryDto,
  ): Prisma.WarehouseWhereInput {
    const scope = allowedBranchIds(user);
    return {
      ...(scope
        ? { OR: [{ branchId: { in: scope } }, { branchId: null }] }
        : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.search
        ? {
            AND: [
              {
                OR: [
                  { code: { contains: query.search, mode: 'insensitive' } },
                  { name: { contains: query.search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };
  }

  async findAll(
    user: AuthenticatedUser,
    query: WarehouseQueryDto,
  ): Promise<PaginatedResult<WarehouseView>> {
    const where = this.buildListWhere(user, query);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.warehouse.findMany({
        where,
        orderBy: [{ isDefault: 'desc' }, { code: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          branch: { select: { id: true, code: true, name: true } },
          responsible: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      }),
      this.prisma.warehouse.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async exportWarehouses(
    user: AuthenticatedUser,
    query: WarehouseQueryDto,
  ): Promise<ExcelExportResult> {
    const where = this.buildListWhere(user, query);
    const rows = await this.prisma.warehouse.findMany({
      where,
      orderBy: [{ isDefault: 'desc' }, { code: 'asc' }],
      include: {
        branch: { select: { id: true, code: true, name: true } },
        responsible: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });
    const items = rows.map((row) => this.toView(row));

    const filters = [
      query.search ? `Búsqueda: "${query.search}"` : '',
      query.type ? `Tipo: ${warehouseTypeLabel(query.type)}` : '',
      query.isActive === undefined
        ? ''
        : `Estado: ${statusLabel(query.isActive)}`,
      query.branchId ? 'Filtrado por sucursal' : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return createExcelExport('almacenes', {
      worksheetName: 'Almacenes',
      title: 'Reporte de almacenes',
      subtitle: exportSubtitle(filters || undefined),
      totalLabel: `TOTAL (${items.length} almacenes)`,
      columns: [
        { header: 'Código', value: (row) => row.code, width: 14 },
        { header: 'Nombre', value: (row) => row.name, width: 30 },
        { header: 'Tipo', value: (row) => warehouseTypeLabel(row.type), width: 14 },
        {
          header: 'Sucursal',
          value: (row) =>
            row.branch ? `${row.branch.code} - ${row.branch.name}` : '',
          width: 26,
        },
        { header: 'Dirección', value: (row) => row.address ?? '', width: 34 },
        { header: 'Teléfono', value: (row) => row.phone ?? '', width: 16 },
        {
          header: 'Responsable',
          value: (row) =>
            row.responsible
              ? `${row.responsible.firstName} ${row.responsible.lastName}`.trim()
              : '',
          width: 26,
        },
        {
          header: 'Correo responsable',
          value: (row) => row.responsible?.email ?? '',
          width: 28,
        },
        {
          header: 'Estado',
          value: (row) => statusLabel(row.isActive),
          width: 12,
        },
        {
          header: 'Por defecto',
          value: (row) => (row.isDefault ? 'Sí' : 'No'),
          width: 12,
          align: 'center',
        },
        {
          header: 'Permite operaciones',
          value: (row) => (row.allowOperations ? 'Sí' : 'No'),
          width: 14,
          align: 'center',
        },
        {
          header: 'Sistema',
          value: (row) => (row.isSystem ? 'Sí' : 'No'),
          width: 10,
          align: 'center',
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

  async findById(user: AuthenticatedUser, id: string): Promise<WarehouseView> {
    const row = await this.findRow(id);
    this.assertReadScope(user, row);
    return this.toView(row);
  }

  private async generateNextWarehouseCode(
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const prefix = 'ALM-';

    const existingWarehouses = await tx.warehouse.findMany({
      where: {
        code: {
          startsWith: prefix,
          mode: 'insensitive',
        },
      },
      select: {
        code: true,
      },
    });

    let maxNumber = 0;
    for (const item of existingWarehouses) {
      const match = /^ALM-(\d+)$/i.exec(item.code.trim());
      if (match) {
        const parsed = Number(match[1]);
        if (Number.isSafeInteger(parsed) && parsed > maxNumber) {
          maxNumber = parsed;
        }
      }
    }

    const nextNumber = maxNumber + 1;
    return `${prefix}${String(nextNumber).padStart(3, '0')}`;
  }

  async create(
    user: AuthenticatedUser,
    dto: CreateWarehouseDto,
    meta: RequestMeta,
  ): Promise<WarehouseView> {
    const type = dto.type ?? WarehouseType.BRANCH;
    const isSystem = type === WarehouseType.TRANSIT;
    if (isSystem && !user.isSuperAdmin) {
      throw new ForbiddenError(
        'WAREHOUSE_SYSTEM_FORBIDDEN',
        'Solo un superadministrador puede crear ubicaciones de sistema.',
      );
    }
    if (isSystem && dto.branchId) {
      throw new BusinessRuleError(
        'WAREHOUSE_TRANSIT_BRANCH',
        'La ubicación en tránsito no pertenece a una sucursal.',
      );
    }
    if (!isSystem && !dto.branchId) {
      throw new BusinessRuleError(
        'WAREHOUSE_BRANCH_REQUIRED',
        'El almacén debe pertenecer a una sucursal.',
      );
    }
    if (dto.branchId) await this.assertBranch(user, dto.branchId);
    if (dto.responsibleId) await this.assertResponsible(dto.responsibleId);

    const warehouse = await this.prisma.$transaction(async (transaction) => {
      const requestedCode = dto.code?.trim().toUpperCase();
      let code = requestedCode || (await this.generateNextWarehouseCode(transaction));

      if (requestedCode) {
        const existing = await transaction.warehouse.findUnique({ where: { code } });
        if (existing) {
          throw new ConflictError(
            'WAREHOUSE_CODE_EXISTS',
            'El código de almacén ya está en uso.',
          );
        }
      } else {
        while (await transaction.warehouse.findUnique({ where: { code }, select: { id: true } })) {
          const match = /^ALM-(\d+)$/i.exec(code);
          const currentNum = match ? Number(match[1]) : 0;
          code = `ALM-${String(currentNum + 1).padStart(3, '0')}`;
        }
      }

      if (dto.isDefault) {
        await transaction.warehouse.updateMany({
          where: { branchId: dto.branchId ?? null, isDefault: true },
          data: { isDefault: false },
        });
      }

      return transaction.warehouse.create({
        data: {
          code,
          name: dto.name,
          type,
          branchId: isSystem ? null : dto.branchId,
          address: dto.address || null,
          phone: dto.phone || null,
          responsibleId: dto.responsibleId || null,
          isActive: dto.isActive ?? true,
          isDefault: dto.isDefault ?? false,
          isSystem,
          allowOperations: !isSystem,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          responsible: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      });
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.warehouseCreated,
      entityType: ENTITY_TYPES.warehouse,
      entityId: warehouse.id,
      afterData: this.toView(warehouse),
      ...meta,
    });

    return this.toView(warehouse);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateWarehouseDto,
    meta: RequestMeta,
  ): Promise<WarehouseView> {
    const before = await this.findRow(id);
    this.assertWriteScope(user, before);
    if (before.isSystem && !user.isSuperAdmin) {
      throw new ForbiddenError(
        'WAREHOUSE_SYSTEM_FORBIDDEN',
        'Solo un superadministrador puede modificar ubicaciones de sistema.',
      );
    }

    const type = dto.type ?? before.type;
    const branchId = dto.branchId === undefined ? before.branchId : dto.branchId;
    if (type === WarehouseType.TRANSIT && branchId) {
      throw new BusinessRuleError(
        'WAREHOUSE_TRANSIT_BRANCH',
        'La ubicación en tránsito no pertenece a una sucursal.',
      );
    }
    if (type !== WarehouseType.TRANSIT && !branchId) {
      throw new BusinessRuleError(
        'WAREHOUSE_BRANCH_REQUIRED',
        'El almacén debe pertenecer a una sucursal.',
      );
    }
    if (dto.branchId && dto.branchId !== before.branchId) {
      await this.assertBranch(user, dto.branchId);
    }
    if (dto.responsibleId) await this.assertResponsible(dto.responsibleId);

    const warehouse = await this.prisma.$transaction(async (transaction) => {
      if (dto.isDefault === true) {
        await transaction.warehouse.updateMany({
          where: {
            branchId: branchId ?? null,
            isDefault: true,
            id: { not: id },
          },
          data: { isDefault: false },
        });
      }
      return transaction.warehouse.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.type === undefined ? {} : { type: dto.type }),
          ...(dto.branchId === undefined ? {} : { branchId: dto.branchId || null }),
          ...(dto.address === undefined ? {} : { address: dto.address || null }),
          ...(dto.phone === undefined ? {} : { phone: dto.phone || null }),
          ...(dto.responsibleId === undefined
            ? {}
            : { responsibleId: dto.responsibleId || null }),
          ...(dto.isDefault === undefined ? {} : { isDefault: dto.isDefault }),
          isSystem: type === WarehouseType.TRANSIT,
          allowOperations: type !== WarehouseType.TRANSIT,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          responsible: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      });
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.warehouseUpdated,
      entityType: ENTITY_TYPES.warehouse,
      entityId: id,
      beforeData: this.toView(before),
      afterData: this.toView(warehouse),
      ...meta,
    });

    return this.toView(warehouse);
  }

  async changeStatus(
    user: AuthenticatedUser,
    id: string,
    isActive: boolean,
    meta: RequestMeta,
  ): Promise<WarehouseView> {
    const before = await this.findRow(id);
    this.assertWriteScope(user, before);
    if (!isActive && before.isSystem) {
      throw new ConflictError(
        'WAREHOUSE_SYSTEM_ACTIVE',
        'No se puede desactivar una ubicación de sistema.',
      );
    }
    if (!isActive && before.isDefault) {
      throw new ConflictError(
        'WAREHOUSE_DEFAULT_ACTIVE',
        'No se puede desactivar el almacén por defecto de la sucursal.',
      );
    }

    const warehouse = await this.prisma.warehouse.update({
      where: { id },
      data: { isActive },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        responsible: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.warehouseStatusChanged,
      entityType: ENTITY_TYPES.warehouse,
      entityId: id,
      beforeData: { isActive: before.isActive },
      afterData: { isActive },
      ...meta,
    });

    return this.toView(warehouse);
  }

  private async findRow(id: string): Promise<WarehouseRow> {
    const row = await this.prisma.warehouse.findUnique({
      where: { id },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        responsible: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });
    if (!row) throw new NotFoundError('WAREHOUSE_NOT_FOUND', 'El almacén no existe.');
    return row;
  }

  private assertReadScope(user: AuthenticatedUser, row: WarehouseRow): void {
    if (user.isSuperAdmin || row.branchId === null) return;
    if (!user.branches.some((branch) => branch.id === row.branchId)) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'El almacén no pertenece a su alcance autorizado.',
      );
    }
  }

  private assertWriteScope(user: AuthenticatedUser, row: WarehouseRow): void {
    if (user.isSuperAdmin) return;
    if (!row.branchId || !user.branches.some((branch) => branch.id === row.branchId)) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'El almacén no pertenece a su alcance autorizado.',
      );
    }
  }

  private async assertBranch(user: AuthenticatedUser, branchId: string): Promise<void> {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundError('BRANCH_NOT_FOUND', 'La sucursal no existe.');
    if (!branch.isActive) {
      throw new BusinessRuleError(
        'BRANCH_INACTIVE',
        'No se pueden asignar almacenes a una sucursal inactiva.',
      );
    }
    if (!user.isSuperAdmin && !user.branches.some((item) => item.id === branchId)) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'La sucursal no pertenece a su alcance autorizado.',
      );
    }
  }

  private async assertResponsible(userId: string): Promise<void> {
    const responsible = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, status: 'ACTIVE' },
    });
    if (!responsible) {
      throw new BusinessRuleError(
        'WAREHOUSE_RESPONSIBLE_INVALID',
        'El responsable debe ser un usuario activo.',
      );
    }
  }

  private toView(row: WarehouseRow): WarehouseView {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      type: row.type,
      branch: row.branch,
      address: row.address,
      phone: row.phone,
      responsible: row.responsible,
      isActive: row.isActive,
      isDefault: row.isDefault,
      isSystem: row.isSystem,
      allowOperations: row.allowOperations,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}