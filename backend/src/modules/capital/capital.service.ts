import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
import type { RequestMeta } from '../../common/utils/request-meta.util';
import { redactFinancialFields } from '../../common/utils/financial-redaction.util';
import type {
  CapitalMovementQueryDto,
  ConfirmCapitalMovementDto,
  CreateCapitalMovementDto,
  CreateCapitalTypeDto,
  UpdateCapitalTypeDto,
} from './dto/capital.dto';

type CapitalDirection = 'INCREASE' | 'DECREASE' | 'NEUTRAL';
type CapitalMovementStatus = 'DRAFT' | 'CONFIRMED' | 'CANCELLED';

const movementInclude = {
  partner: { select: { id: true, fullName: true } },
  movementType: { select: { id: true, code: true, name: true, direction: true } },
  createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
  confirmedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
  reversalOf: { select: { id: true } },
} satisfies Prisma.CapitalMovementInclude;

type MovementRow = Prisma.CapitalMovementGetPayload<{ include: typeof movementInclude }>;

export interface CapitalMovementView {
  id: string;
  partner: { id: string; fullName: string };
  movementType: { id: string; code: string; name: string; direction: CapitalDirection  };
  direction: CapitalDirection ;
  amount: number | string;
  currency: string;
  movementDate: Date;
  description: string;
  status: CapitalMovementStatus;
  supportDocumentReference: string | null;
  cancellationReason: string | null;
  reversalOfId: string | null;
  createdBy: { id: string; firstName: string; lastName: string; email: string };
  confirmedBy: { id: string; firstName: string; lastName: string; email: string } | null;
  confirmedAt: Date | null;
  createdAt: Date;
}

export interface CapitalSummaryRow {
  partnerId: string;
  fullName: string;
  committedCapital: number | string;
  contributedCapital: number | string;
  pendingCapital: number | string;
  participationPct: number | string | null;
}

export interface CapitalSummaryView {
  totals: {
    committedCapital: number | string;
    contributedCapital: number | string;
    pendingCapital: number | string;
  };
  partners: CapitalSummaryRow[];
}

@Injectable()
export class CapitalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  listTypes() {
    return this.prisma.capitalMovementType.findMany({
      orderBy: [{ isActive: 'desc' }, { code: 'asc' }],
    });
  }

  async createType(
    actor: AuthenticatedUser,
    dto: CreateCapitalTypeDto,
    meta: RequestMeta,
  ) {
    const code = dto.code.toUpperCase();
    const existing = await this.prisma.capitalMovementType.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictError(
        'CAPITAL_TYPE_CODE_EXISTS',
        'El código de tipo de movimiento ya existe.',
      );
    }
    const row = await this.prisma.capitalMovementType.create({
      data: {
        code,
        name: dto.name,
        direction: dto.direction,
        isActive: dto.isActive ?? true,
      },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.capitalTypeCreated,
      entityType: ENTITY_TYPES.capitalType,
      entityId: row.id,
      afterData: row,
      ...meta,
    });
    return row;
  }

  async updateType(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateCapitalTypeDto,
    meta: RequestMeta,
  ) {
    const before = await this.prisma.capitalMovementType.findUnique({ where: { id } });
    if (!before) {
      throw new NotFoundError('CAPITAL_TYPE_NOT_FOUND', 'El tipo de movimiento no existe.');
    }
    if (before.isSystem && dto.direction && dto.direction !== before.direction) {
      throw new BusinessRuleError(
        'CAPITAL_TYPE_SYSTEM_DIRECTION',
        'No se puede cambiar la dirección de un tipo de sistema.',
      );
    }
    const row = await this.prisma.capitalMovementType.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name }),
        ...(dto.direction === undefined ? {} : { direction: dto.direction }),
        ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
      },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.capitalTypeUpdated,
      entityType: ENTITY_TYPES.capitalType,
      entityId: id,
      beforeData: before,
      afterData: row,
      ...meta,
    });
    return row;
  }

  async findMovements(
    query: CapitalMovementQueryDto,
    options: { redactFinancial: boolean },
  ): Promise<PaginatedResult<CapitalMovementView>> {
    const where: Prisma.CapitalMovementWhereInput = {
      ...(query.partnerId ? { partnerId: query.partnerId } : {}),
      ...(query.movementTypeId ? { movementTypeId: query.movementTypeId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            movementDate: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { description: { contains: query.search, mode: 'insensitive' } },
              { partner: { fullName: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.capitalMovement.findMany({
        where,
        include: movementInclude,
        orderBy: [{ movementDate: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.capitalMovement.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row, options.redactFinancial)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findMovement(
    id: string,
    options: { redactFinancial: boolean },
  ): Promise<CapitalMovementView> {
    const row = await this.prisma.capitalMovement.findUnique({
      where: { id },
      include: movementInclude,
    });
    if (!row) throw new NotFoundError('CAPITAL_MOVEMENT_NOT_FOUND', 'El movimiento no existe.');
    return this.toView(row, options.redactFinancial);
  }

  async createMovement(
    actor: AuthenticatedUser,
    dto: CreateCapitalMovementDto,
    meta: RequestMeta,
  ): Promise<CapitalMovementView> {
    const [partner, movementType] = await Promise.all([
      this.prisma.partner.findFirst({
        where: { id: dto.partnerId, deletedAt: null, status: 'ACTIVE' },
      }),
      this.prisma.capitalMovementType.findUnique({ where: { id: dto.movementTypeId } }),
    ]);
    if (!partner) {
      throw new BusinessRuleError(
        'CAPITAL_PARTNER_INVALID',
        'El socio no existe o no está activo.',
      );
    }
    if (!movementType) {
      throw new BusinessRuleError(
        'CAPITAL_TYPE_INVALID',
        'El tipo de movimiento no existe.',
      );
    }
    if (!movementType.isActive) {
      throw new BusinessRuleError(
        'CAPITAL_TYPE_INACTIVE',
        'El tipo de movimiento está inactivo.',
      );
    }

    const row = await this.prisma.capitalMovement.create({
      data: {
        partnerId: dto.partnerId,
        movementTypeId: dto.movementTypeId,
        direction: movementType.direction,
        amount: new Prisma.Decimal(dto.amount),
        currency: (dto.currency ?? 'BOB').toUpperCase(),
        movementDate: new Date(dto.movementDate),
        description: dto.description,
        status: 'DRAFT',
        createdByUserId: actor.id,
        supportDocumentReference: dto.supportDocumentReference || null,
      },
      include: movementInclude,
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.capitalMovementCreated,
      entityType: ENTITY_TYPES.capitalMovement,
      entityId: row.id,
      afterData: this.toView(row, false),
      ...meta,
    });

    return this.toView(row, !actor.hasFinancialAccess);
  }

  async confirmMovement(
    actor: AuthenticatedUser,
    id: string,
    dto: ConfirmCapitalMovementDto,
    meta: RequestMeta,
  ): Promise<CapitalMovementView> {
    const before = await this.prisma.capitalMovement.findUnique({
      where: { id },
      include: movementInclude,
    });
    if (!before) throw new NotFoundError('CAPITAL_MOVEMENT_NOT_FOUND', 'El movimiento no existe.');
    if (before.status !== 'DRAFT') {
      throw new ConflictError(
        'CAPITAL_MOVEMENT_NOT_DRAFT',
        'Solo los movimientos en borrador se pueden confirmar.',
      );
    }
    this.ensureIndependentApprover(actor, before.createdByUserId, dto);

    const result = await this.prisma.capitalMovement.updateMany({
      where: { id, status: 'DRAFT' },
      data: {
        status: 'CONFIRMED',
        confirmedByUserId: actor.id,
        confirmedAt: new Date(),
      },
    });
    if (result.count !== 1) {
      throw new ConflictError(
        'CAPITAL_MOVEMENT_ALREADY_CONFIRMED',
        'El movimiento ya fue confirmado por otra operación.',
      );
    }

    const row = await this.prisma.capitalMovement.findUniqueOrThrow({
      where: { id },
      include: movementInclude,
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.capitalMovementConfirmed,
      entityType: ENTITY_TYPES.capitalMovement,
      entityId: id,
      beforeData: { status: before.status },
      afterData: { status: row.status, forceApprove: dto.forceApprove === true },
      ...meta,
    });

    return this.toView(row, !actor.hasFinancialAccess);
  }

  async reverseMovement(
    actor: AuthenticatedUser,
    id: string,
    reason: string,
    meta: RequestMeta,
  ): Promise<CapitalMovementView> {
    const original = await this.prisma.capitalMovement.findUnique({
      where: { id },
      include: { reversedBy: true },
    });
    if (!original) {
      throw new NotFoundError('CAPITAL_MOVEMENT_NOT_FOUND', 'El movimiento no existe.');
    }
    if (original.status !== 'CONFIRMED') {
      throw new ConflictError(
        'CAPITAL_MOVEMENT_NOT_CONFIRMED',
        'Solo los movimientos confirmados se pueden revertir.',
      );
    }
    if (original.reversedBy) {
      throw new ConflictError(
        'CAPITAL_MOVEMENT_ALREADY_REVERSED',
        'El movimiento ya tiene un reverso registrado.',
      );
    }

    const reversalDirection: CapitalDirection  =
      original.direction === 'INCREASE'
        ? 'DECREASE'
        : original.direction === 'DECREASE'
          ? 'INCREASE'
          : 'NEUTRAL';

    const reversal = await this.prisma.capitalMovement.create({
      data: {
        partnerId: original.partnerId,
        movementTypeId: original.movementTypeId,
        direction: reversalDirection,
        amount: original.amount,
        currency: original.currency,
        movementDate: new Date(),
        description: `Reverso: ${original.description}`,
        status: 'CONFIRMED',
        createdByUserId: actor.id,
        confirmedByUserId: actor.id,
        confirmedAt: new Date(),
        reversalOfId: original.id,
        supportDocumentReference: original.supportDocumentReference,
      },
      include: movementInclude,
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.capitalMovementReversed,
      entityType: ENTITY_TYPES.capitalMovement,
      entityId: original.id,
      beforeData: { status: original.status },
      afterData: { reversalId: reversal.id, reason },
      ...meta,
    });

    return this.toView(reversal, !actor.hasFinancialAccess);
  }

  async cancelMovement(
    actor: AuthenticatedUser,
    id: string,
    reason: string,
    meta: RequestMeta,
  ): Promise<CapitalMovementView> {
    const before = await this.prisma.capitalMovement.findUnique({ where: { id } });
    if (!before) throw new NotFoundError('CAPITAL_MOVEMENT_NOT_FOUND', 'El movimiento no existe.');
    if (before.status !== 'DRAFT') {
      throw new ConflictError(
        'CAPITAL_MOVEMENT_NOT_DRAFT',
        'Solo los movimientos en borrador se pueden anular.',
      );
    }
    const row = await this.prisma.capitalMovement.update({
      where: { id },
      data: { status: 'CANCELLED', cancellationReason: reason },
      include: movementInclude,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.capitalMovementCancelled,
      entityType: ENTITY_TYPES.capitalMovement,
      entityId: id,
      beforeData: { status: before.status },
      afterData: { status: row.status, reason },
      ...meta,
    });
    return this.toView(row, !actor.hasFinancialAccess);
  }

  async summary(options: { redactFinancial: boolean }): Promise<CapitalSummaryView> {
    const partners = await this.prisma.partner.findMany({
      where: { status: 'ACTIVE', deletedAt: null },
      orderBy: { fullName: 'asc' },
      include: {
        participationHistory: {
          where: { validTo: null, validFrom: { lte: new Date() } },
          orderBy: { validFrom: 'desc' },
          take: 1,
        },
      },
    });
    const grouped = await this.prisma.capitalMovement.groupBy({
      by: ['partnerId', 'direction'],
      where: { status: 'CONFIRMED' },
      _sum: { amount: true },
    });

    const byPartner = new Map<string, { increase: number; decrease: number }>();
    for (const row of grouped) {
      const current = byPartner.get(row.partnerId) ?? { increase: 0, decrease: 0 };
      if (row.direction === 'INCREASE') current.increase += Number(row._sum.amount ?? 0);
      if (row.direction === 'DECREASE') current.decrease += Number(row._sum.amount ?? 0);
      byPartner.set(row.partnerId, current);
    }

    let totalCommitted = 0;
    let totalContributed = 0;
    const rows: CapitalSummaryRow[] = partners.map((partner) => {
      const committed = Number(partner.committedCapital);
      const movement = byPartner.get(partner.id) ?? { increase: 0, decrease: 0 };
      const contributed = movement.increase - movement.decrease;
      totalCommitted += committed;
      totalContributed += contributed;
      return {
        partnerId: partner.id,
        fullName: partner.fullName,
        committedCapital: committed,
        contributedCapital: contributed,
        pendingCapital: committed - contributed,
        participationPct:
        partner.participationHistory[0]
          ? Number(partner.participationHistory[0].participationPct)
          : null,
      };
    });

    const summary: CapitalSummaryView = {
      totals: {
        committedCapital: totalCommitted,
        contributedCapital: totalContributed,
        pendingCapital: totalCommitted - totalContributed,
      },
      partners: rows,
    };
    return options.redactFinancial ? redactFinancialFields(summary) : summary;
  }

  private ensureIndependentApprover(
    actor: AuthenticatedUser,
    creatorUserId: string,
    dto: ConfirmCapitalMovementDto,
  ): void {
    if (actor.id !== creatorUserId) return;
    const canForce =
      dto.forceApprove === true &&
      (actor.isSuperAdmin || actor.permissions.includes('security.approval.force_approve')) &&
      typeof dto.reason === 'string' &&
      dto.reason.trim().length > 0;
    if (!canForce) {
      throw new ForbiddenError(
        'SEGREGATION_OF_DUTIES',
        'El creador no puede aprobar su propia operación.',
      );
    }
  }

  private toView(row: MovementRow, redactFinancial: boolean): CapitalMovementView {
    const view: CapitalMovementView = {
      id: row.id,
      partner: row.partner,
      movementType: row.movementType,
      direction: row.direction,
      amount: Number(row.amount),
      currency: row.currency,
      movementDate: row.movementDate,
      description: row.description,
      status: row.status,
      supportDocumentReference: row.supportDocumentReference,
      cancellationReason: row.cancellationReason,
      reversalOfId: row.reversalOfId,
      createdBy: row.createdBy,
      confirmedBy: row.confirmedBy,
      confirmedAt: row.confirmedAt,
      createdAt: row.createdAt,
    };
    return redactFinancial ? redactFinancialFields(view) : view;
  }
}
