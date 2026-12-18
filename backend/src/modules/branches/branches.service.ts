import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PHASE2_AUDIT_ACTIONS, ENTITY_TYPES } from '../../common/constants/metadata.constants';
import {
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
import type { CreateBranchDto, UpdateBranchDto } from './dto/branch.dto';

export interface BranchView {
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  warehousesCount: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private buildListWhere(
    user: AuthenticatedUser,
    query: { search?: string; isActive?: boolean },
  ): Prisma.BranchWhereInput {
    const scope = allowedBranchIds(user);
    return {
      ...(scope ? { id: { in: scope } } : {}),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' } },
              { name: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
  }

  async findAll(
    user: AuthenticatedUser,
    query: { page: number; pageSize: number; search?: string; isActive?: boolean },
  ): Promise<PaginatedResult<BranchView>> {
    const where = this.buildListWhere(user, query);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.branch.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { _count: { select: { warehouses: true } } },
      }),
      this.prisma.branch.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async exportBranches(
    user: AuthenticatedUser,
    query: { search?: string; isActive?: boolean },
  ): Promise<ExcelExportResult> {
    const where = this.buildListWhere(user, query);
    const rows = await this.prisma.branch.findMany({
      where,
      orderBy: { code: 'asc' },
      include: { _count: { select: { warehouses: true } } },
    });
    const items = rows.map((row) => this.toView(row));

    const filters = [
      query.search ? `Búsqueda: "${query.search}"` : '',
      query.isActive === undefined
        ? ''
        : `Estado: ${statusLabel(query.isActive)}`,
    ]
      .filter(Boolean)
      .join(' · ');

    return createExcelExport('sucursales', {
      worksheetName: 'Sucursales',
      title: 'Reporte de sucursales',
      subtitle: exportSubtitle(filters || undefined),
      totalLabel: `TOTAL (${items.length} sucursales)`,
      columns: [
        { header: 'Código', value: (row) => row.code, width: 14 },
        { header: 'Nombre', value: (row) => row.name, width: 30 },
        { header: 'Dirección', value: (row) => row.address ?? '', width: 34 },
        { header: 'Teléfono', value: (row) => row.phone ?? '', width: 16 },
        {
          header: 'Almacenes',
          value: (row) => row.warehousesCount,
          format: 'integer',
          total: true,
          width: 12,
        },
        {
          header: 'Estado',
          value: (row) => statusLabel(row.isActive),
          width: 12,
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

  async findById(user: AuthenticatedUser, id: string): Promise<BranchView> {
    this.assertScope(user, id);
    const row = await this.prisma.branch.findUnique({
      where: { id },
      include: { _count: { select: { warehouses: true } } },
    });
    if (!row) throw new NotFoundError('BRANCH_NOT_FOUND', 'La sucursal no existe.');
    return this.toView(row);
  }

  private async generateNextBranchCode(
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const prefix = 'SUC-';

    const existingBranches = await tx.branch.findMany({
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
    for (const item of existingBranches) {
      const match = /^SUC-(\d+)$/i.exec(item.code.trim());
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
    dto: CreateBranchDto,
    meta: RequestMeta,
  ): Promise<BranchView> {
    const branch = await this.prisma.$transaction(async (tx) => {
      const requestedCode = dto.code?.trim().toUpperCase();
      let code = requestedCode || (await this.generateNextBranchCode(tx));

      if (requestedCode) {
        const existing = await tx.branch.findUnique({ where: { code } });
        if (existing) {
          throw new ConflictError(
            'BRANCH_CODE_EXISTS',
            'El código de sucursal ya está en uso.',
          );
        }
      } else {
        while (await tx.branch.findUnique({ where: { code }, select: { id: true } })) {
          const match = /^SUC-(\d+)$/i.exec(code);
          const currentNum = match ? Number(match[1]) : 0;
          code = `SUC-${String(currentNum + 1).padStart(3, '0')}`;
        }
      }

      return tx.branch.create({
        data: {
          code,
          name: dto.name,
          address: dto.address || null,
          phone: dto.phone || null,
          isActive: dto.isActive ?? true,
        },
        include: { _count: { select: { warehouses: true } } },
      });
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.branchCreated,
      entityType: ENTITY_TYPES.branch,
      entityId: branch.id,
      afterData: this.toView(branch),
      ...meta,
    });

    return this.toView(branch);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateBranchDto,
    meta: RequestMeta,
  ): Promise<BranchView> {
    this.assertScope(user, id);
    const before = await this.prisma.branch.findUnique({ where: { id } });
    if (!before) throw new NotFoundError('BRANCH_NOT_FOUND', 'La sucursal no existe.');

    const branch = await this.prisma.branch.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name }),
        ...(dto.address === undefined ? {} : { address: dto.address || null }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone || null }),
      },
      include: { _count: { select: { warehouses: true } } },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.branchUpdated,
      entityType: ENTITY_TYPES.branch,
      entityId: id,
      beforeData: before,
      afterData: this.toView(branch),
      ...meta,
    });

    return this.toView(branch);
  }

  async changeStatus(
    user: AuthenticatedUser,
    id: string,
    isActive: boolean,
    meta: RequestMeta,
  ): Promise<BranchView> {
    this.assertScope(user, id);
    const before = await this.prisma.branch.findUnique({
      where: { id },
      include: { _count: { select: { warehouses: { where: { isActive: true } } } } },
    });
    if (!before) throw new NotFoundError('BRANCH_NOT_FOUND', 'La sucursal no existe.');

    if (!isActive && before._count.warehouses > 0) {
      throw new ConflictError(
        'BRANCH_HAS_ACTIVE_WAREHOUSES',
        'No se puede desactivar una sucursal con almacenes activos.',
        { activeWarehouses: before._count.warehouses },
      );
    }

    const branch = await this.prisma.branch.update({
      where: { id },
      data: { isActive },
      include: { _count: { select: { warehouses: true } } },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.branchStatusChanged,
      entityType: ENTITY_TYPES.branch,
      entityId: id,
      beforeData: { isActive: before.isActive },
      afterData: { isActive },
      ...meta,
    });

    return this.toView(branch);
  }

  private assertScope(user: AuthenticatedUser, branchId: string): void {
    if (user.isSuperAdmin) return;
    if (!user.branches.some((branch) => branch.id === branchId)) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'La sucursal no pertenece a su alcance autorizado.',
      );
    }
  }

  private toView(row: {
    id: string;
    code: string;
    name: string;
    address: string | null;
    phone: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    _count?: { warehouses: number };
  }): BranchView {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      address: row.address,
      phone: row.phone,
      isActive: row.isActive,
      warehousesCount: row._count?.warehouses ?? 0,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}