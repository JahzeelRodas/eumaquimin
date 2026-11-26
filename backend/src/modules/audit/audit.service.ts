import { Injectable } from '@nestjs/common';
import { Prisma, type AuditLog } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AppLogger } from '../../common/logger/app-logger.service';
import { redactFinancialFields } from '../../common/utils/financial-redaction.util';
import type { PaginatedResult } from '../../common/dto/pagination-query.dto';
import { buildPaginatedResult } from '../../common/dto/pagination-query.dto';

export interface AuditRecordInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress?: string;
  userAgent?: string;
  traceId?: string;
}

export interface AuditQueryInput {
  page: number;
  pageSize: number;
  action?: string;
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  from?: string;
  to?: string;
}

export interface AuditLogView {
  id: string;
  actorUserId: string | null;
  actor: { id: string; email: string; firstName: string; lastName: string } | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: unknown;
  afterData: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  traceId: string | null;
  createdAt: Date;
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLogger,
  ) {}

  async record(input: AuditRecordInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: input.actorUserId ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          beforeData: input.beforeData as Prisma.InputJsonValue | undefined,
          afterData: input.afterData as Prisma.InputJsonValue | undefined,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          traceId: input.traceId,
        },
      });
    } catch (error) {
      // La auditoría nunca debe romper la operación de negocio, pero sí quedar visible.
      this.logger.error('No se pudo registrar la auditoría', error, {
        action: input.action,
        entityType: input.entityType,
      });
    }
  }

  async findMany(
    query: AuditQueryInput,
    options: { redactFinancial: boolean },
  ): Promise<PaginatedResult<AuditLogView>> {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          actor: { select: { id: true, email: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row, options.redactFinancial)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findById(
    id: string,
    options: { redactFinancial: boolean },
  ): Promise<AuditLogView | null> {
    const row = await this.prisma.auditLog.findUnique({
      where: { id },
      include: {
        actor: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
    return row ? this.toView(row, options.redactFinancial) : null;
  }

  private toView(
    row: AuditLog & {
      actor: { id: string; email: string; firstName: string; lastName: string } | null;
    },
    redactFinancial: boolean,
  ): AuditLogView {
    return {
      id: row.id,
      actorUserId: row.actorUserId,
      actor: row.actor,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      beforeData: redactFinancial ? redactFinancialFields(row.beforeData) : row.beforeData,
      afterData: redactFinancial ? redactFinancialFields(row.afterData) : row.afterData,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      traceId: row.traceId,
      createdAt: row.createdAt,
    };
  }
}
