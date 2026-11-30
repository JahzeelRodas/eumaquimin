import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PHASE2_AUDIT_ACTIONS, ENTITY_TYPES } from '../../common/constants/metadata.constants';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import { buildPaginatedResult, type PaginatedResult } from '../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import type { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';

export interface RoleView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  usersCount: number;
  permissionsCount: number;
  permissionCodes: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PermissionView {
  id: string;
  code: string;
  name: string;
  module: string;
  action: string;
}

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: {
    page: number;
    pageSize: number;
    search?: string;
  }): Promise<PaginatedResult<RoleView>> {
    const where: Prisma.RoleWhereInput = query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: 'insensitive' } },
            { name: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {};

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.role.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          _count: { select: { users: true, permissions: true } },
          permissions: { include: { permission: { select: { code: true } } } },
        },
      }),
      this.prisma.role.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findById(id: string): Promise<RoleView> {
    const row = await this.prisma.role.findUnique({
      where: { id },
      include: {
        _count: { select: { users: true, permissions: true } },
        permissions: { include: { permission: { select: { code: true } } } },
      },
    });
    if (!row) throw new NotFoundError('ROLE_NOT_FOUND', 'El rol no existe.');
    return this.toView(row);
  }

  async listPermissions(): Promise<PermissionView[]> {
    return this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
      select: { id: true, code: true, name: true, module: true, action: true },
    });
  }

  async create(
    user: AuthenticatedUser,
    dto: CreateRoleDto,
    meta: RequestMeta,
  ): Promise<RoleView> {
    const code = dto.code.toUpperCase();
    const existing = await this.prisma.role.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictError('ROLE_CODE_EXISTS', 'El código de rol ya está en uso.');
    }
    const permissionIds = await this.resolvePermissionIds(dto.permissionCodes ?? []);

    const role = await this.prisma.role.create({
      data: {
        code,
        name: dto.name,
        description: dto.description || null,
        isSystem: false,
        permissions: {
          create: permissionIds.map((permissionId) => ({ permissionId })),
        },
      },
      include: {
        _count: { select: { users: true, permissions: true } },
        permissions: { include: { permission: { select: { code: true } } } },
      },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.roleCreated,
      entityType: ENTITY_TYPES.role,
      entityId: role.id,
      afterData: this.toView(role),
      ...meta,
    });

    return this.toView(role);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateRoleDto,
    meta: RequestMeta,
  ): Promise<RoleView> {
    const before = await this.prisma.role.findUnique({ where: { id } });
    if (!before) throw new NotFoundError('ROLE_NOT_FOUND', 'El rol no existe.');

    const role = await this.prisma.role.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name }),
        ...(dto.description === undefined ? {} : { description: dto.description || null }),
      },
      include: {
        _count: { select: { users: true, permissions: true } },
        permissions: { include: { permission: { select: { code: true } } } },
      },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.roleUpdated,
      entityType: ENTITY_TYPES.role,
      entityId: id,
      beforeData: before,
      afterData: this.toView(role),
      ...meta,
    });

    return this.toView(role);
  }

  async updatePermissions(
    user: AuthenticatedUser,
    id: string,
    permissionCodes: string[],
    meta: RequestMeta,
  ): Promise<RoleView> {
    const before = await this.prisma.role.findUnique({
      where: { id },
      include: { permissions: { include: { permission: { select: { code: true } } } } },
    });
    if (!before) throw new NotFoundError('ROLE_NOT_FOUND', 'El rol no existe.');
    if (before.code === 'SUPER_ADMIN') {
      throw new BusinessRuleError(
        'ROLE_SUPER_ADMIN_LOCKED',
        'Los permisos del superadministrador no se pueden reducir.',
      );
    }

    const permissionIds = await this.resolvePermissionIds(permissionCodes);

    const role = await this.prisma.$transaction(async (transaction) => {
      await transaction.rolePermission.deleteMany({ where: { roleId: id } });
      if (permissionIds.length > 0) {
        await transaction.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId: id, permissionId })),
        });
      }
      return transaction.role.findUniqueOrThrow({
        where: { id },
        include: {
          _count: { select: { users: true, permissions: true } },
          permissions: { include: { permission: { select: { code: true } } } },
        },
      });
    });

    await this.audit.record({
      actorUserId: user.id,
      action: PHASE2_AUDIT_ACTIONS.rolePermissionsUpdated,
      entityType: ENTITY_TYPES.role,
      entityId: id,
      beforeData: {
        permissionCodes: before.permissions.map((item) => item.permission.code),
      },
      afterData: { permissionCodes },
      ...meta,
    });

    return this.toView(role);
  }

  private async resolvePermissionIds(codes: string[]): Promise<string[]> {
    const unique = Array.from(new Set(codes));
    if (unique.length === 0) return [];
    const permissions = await this.prisma.permission.findMany({
      where: { code: { in: unique } },
      select: { id: true, code: true },
    });
    if (permissions.length !== unique.length) {
      const found = new Set(permissions.map((permission) => permission.code));
      throw new BusinessRuleError(
        'ROLE_PERMISSION_UNKNOWN',
        'La lista contiene permisos desconocidos.',
        { unknown: unique.filter((code) => !found.has(code)) },
      );
    }
    return permissions.map((permission) => permission.id);
  }

  private toView(row: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    isSystem: boolean;
    createdAt: Date;
    updatedAt: Date;
    _count: { users: number; permissions: number };
    permissions: Array<{ permission: { code: string } }>;
  }): RoleView {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      isSystem: row.isSystem,
      usersCount: row._count.users,
      permissionsCount: row._count.permissions,
      permissionCodes: row.permissions
        .map((item) => item.permission.code)
        .sort((left, right) => left.localeCompare(right)),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
