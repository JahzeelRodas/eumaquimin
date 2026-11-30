
import { Injectable } from '@nestjs/common';
import { Prisma, type PartnerStatus } from '@prisma/client';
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
import { redactFinancialFields } from '../../common/utils/financial-redaction.util';
import type {
  CreatePartnerDto,
  UpdateParticipationsDto,
  UpdatePartnerDto,
} from './dto/partner.dto';

export interface ParticipationView {
  id: string;
  participationPct: number | string;
  validFrom: Date;
  validTo: Date | null;
  supportDocumentReference: string | null;
  notes: string | null;
  approvedByUserId: string | null;
  createdAt: Date;
}

export interface PartnerView {
  id: string;
  fullName: string;
  documentType: string | null;
  documentNumber: string | null;
  email: string | null;
  phone: string | null;
  joinedAt: Date | null;
  committedCapital: number | string;
  status: PartnerStatus;
  notes: string | null;
  currentParticipationPct: number | string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PartnerCapitalSummary {
  partnerId: string;
  committedCapital: number | string;
  contributedCapital: number | string;
  pendingCapital: number | string;
  currentParticipationPct: number | string | null;
  movementsCount: number;
}

@Injectable()
export class PartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(
    query: { page: number; pageSize: number; search?: string; status?: PartnerStatus },
    options: { redactFinancial: boolean },
  ): Promise<PaginatedResult<PartnerView>> {
    const where: Prisma.PartnerWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { documentNumber: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const now = new Date();
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.partner.findMany({
        where,
        orderBy: { fullName: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          participationHistory: {
            where: { validTo: null, validFrom: { lte: now } },
            orderBy: { validFrom: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.partner.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row, options.redactFinancial)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findById(id: string, options: { redactFinancial: boolean }): Promise<PartnerView> {
    const row = await this.findRow(id);
    return this.toView(row, options.redactFinancial);
  }

  async create(
    actor: AuthenticatedUser,
    dto: CreatePartnerDto,
    meta: RequestMeta,
  ): Promise<PartnerView> {
    if (dto.documentNumber) {
      const existing = await this.prisma.partner.findUnique({
        where: { documentNumber: dto.documentNumber },
      });
      if (existing) {
        throw new ConflictError(
          'PARTNER_DOCUMENT_EXISTS',
          'El número de documento ya está registrado.',
        );
      }
    }

    const partner = await this.prisma.partner.create({
      data: {
        fullName: dto.fullName,
        documentType: dto.documentType || null,
        documentNumber: dto.documentNumber || null,
        email: dto.email?.toLowerCase() || null,
        phone: dto.phone || null,
        joinedAt: dto.joinedAt ? new Date(dto.joinedAt) : null,
        committedCapital: new Prisma.Decimal(dto.committedCapital ?? 0),
        notes: dto.notes || null,
      },
      include: { participationHistory: { where: { validTo: null } } },
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.partnerCreated,
      entityType: ENTITY_TYPES.partner,
      entityId: partner.id,
      afterData: this.toView(partner, false),
      ...meta,
    });

    return this.toView(partner, false);
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdatePartnerDto,
    meta: RequestMeta,
  ): Promise<PartnerView> {
    const before = await this.findRow(id);
    if (dto.documentNumber && dto.documentNumber !== before.documentNumber) {
      const existing = await this.prisma.partner.findUnique({
        where: { documentNumber: dto.documentNumber },
      });
      if (existing) {
        throw new ConflictError(
          'PARTNER_DOCUMENT_EXISTS',
          'El número de documento ya está registrado.',
        );
      }
    }

    const partner = await this.prisma.partner.update({
      where: { id },
      data: {
        ...(dto.fullName === undefined ? {} : { fullName: dto.fullName }),
        ...(dto.documentType === undefined
          ? {}
          : { documentType: dto.documentType || null }),
        ...(dto.documentNumber === undefined
          ? {}
          : { documentNumber: dto.documentNumber || null }),
        ...(dto.email === undefined ? {} : { email: dto.email?.toLowerCase() || null }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone || null }),
        ...(dto.joinedAt === undefined
          ? {}
          : { joinedAt: dto.joinedAt ? new Date(dto.joinedAt) : null }),
        ...(dto.committedCapital === undefined
          ? {}
          : { committedCapital: new Prisma.Decimal(dto.committedCapital) }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes || null }),
      },
      include: {
        participationHistory: {
          where: { validTo: null, validFrom: { lte: new Date() } },
          orderBy: { validFrom: 'desc' },
          take: 1,
        },
      },
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.partnerUpdated,
      entityType: ENTITY_TYPES.partner,
      entityId: id,
      beforeData: this.toView(before, false),
      afterData: this.toView(partner, false),
      ...meta,
    });

    return this.toView(partner, false);
  }

  async changeStatus(
    actor: AuthenticatedUser,
    id: string,
    status: PartnerStatus,
    meta: RequestMeta,
  ): Promise<PartnerView> {
    const before = await this.findRow(id);
    if (status === 'INACTIVE' && before.participationHistory.length > 0) {
      const others = await this.prisma.partner.count({
        where: { id: { not: id }, status: 'ACTIVE', deletedAt: null },
      });
      if (others > 0) {
        throw new BusinessRuleError(
          'PARTNER_DEACTIVATION_BREAKS_PARTICIPATION',
          'Reasigne las participaciones antes de desactivar al socio para mantener el 100 %.',
        );
      }
    }

    const partner = await this.prisma.partner.update({
      where: { id },
      data: { status },
      include: {
        participationHistory: {
          where: { validTo: null, validFrom: { lte: new Date() } },
          orderBy: { validFrom: 'desc' },
          take: 1,
        },
      },
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.partnerStatusChanged,
      entityType: ENTITY_TYPES.partner,
      entityId: id,
      beforeData: { status: before.status },
      afterData: { status },
      ...meta,
    });

    return this.toView(partner, false);
  }

  async listParticipations(id: string): Promise<ParticipationView[]> {
    await this.findRow(id);
    const rows = await this.prisma.partnerParticipationHistory.findMany({
      where: { partnerId: id },
      orderBy: { validFrom: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      participationPct: Number(row.participationPct),
      validFrom: row.validFrom,
      validTo: row.validTo,
      supportDocumentReference: row.supportDocumentReference,
      notes: row.notes,
      approvedByUserId: row.approvedByUserId,
      createdAt: row.createdAt,
    }));
  }

  async updateParticipations(
    actor: AuthenticatedUser,
    dto: UpdateParticipationsDto,
    meta: RequestMeta,
  ): Promise<{ effectiveFrom: Date; entries: ParticipationView[] }> {
    const validFrom = new Date(`${dto.validFrom.slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(validFrom.getTime())) {
      throw new BusinessRuleError('PARTICIPATION_DATE_INVALID', 'La fecha no es válida.');
    }

    const activePartners = await this.prisma.partner.findMany({
      where: { status: 'ACTIVE', deletedAt: null },
      select: { id: true },
    });
    const activeIds = new Set(activePartners.map((partner) => partner.id));
    const entryIds = new Set(dto.entries.map((entry) => entry.partnerId));

    if (activeIds.size === 0) {
      throw new BusinessRuleError(
        'PARTICIPATION_NO_ACTIVE_PARTNERS',
        'No hay socios activos para distribuir participaciones.',
      );
    }
    const missing = [...activeIds].filter((id) => !entryIds.has(id));
    const unknown = [...entryIds].filter((id) => !activeIds.has(id));
    if (missing.length > 0 || unknown.length > 0) {
      throw new BusinessRuleError(
        'PARTICIPATION_SET_MISMATCH',
        'La distribución debe incluir exactamente a todos los socios activos.',
        { missing, unknown },
      );
    }

    const total = dto.entries.reduce((sum, entry) => sum + entry.participationPct, 0);
    if (Math.abs(total - 100) > 0.0001) {
      throw new BusinessRuleError(
        'PARTICIPATION_SUM_INVALID',
        'La suma de participaciones de socios activos debe ser exactamente 100 %.',
        { total },
      );
    }

    if (!dto.supportDocumentReference) {
      throw new BusinessRuleError(
        'PARTICIPATION_SUPPORT_REQUIRED',
        'El cambio de participación requiere documento de respaldo (DP-42).',
      );
    }

    const openRows = await this.prisma.partnerParticipationHistory.findMany({
      where: { partnerId: { in: [...activeIds] }, validTo: null },
    });
    for (const row of openRows) {
      if (row.validFrom >= validFrom) {
        throw new BusinessRuleError(
          'PARTICIPATION_DATE_ORDER',
          'La nueva vigencia debe ser posterior a la participación vigente.',
          { partnerId: row.partnerId, currentValidFrom: row.validFrom },
        );
      }
    }

    const closeDate = new Date(validFrom);
    closeDate.setUTCDate(closeDate.getUTCDate() - 1);

    const created = await this.prisma.$transaction(async (transaction) => {
      await transaction.partnerParticipationHistory.updateMany({
        where: { partnerId: { in: [...activeIds] }, validTo: null },
        data: { validTo: closeDate },
      });
      const rows: ParticipationView[] = [];
      for (const entry of dto.entries) {
        const row = await transaction.partnerParticipationHistory.create({
          data: {
            partnerId: entry.partnerId,
            participationPct: new Prisma.Decimal(entry.participationPct),
            validFrom,
            approvedByUserId: actor.id,
            supportDocumentReference: dto.supportDocumentReference ?? null,
            notes: dto.notes || null,
          },
        });
        rows.push({
          id: row.id,
          participationPct: Number(row.participationPct),
          validFrom: row.validFrom,
          validTo: row.validTo,
          supportDocumentReference: row.supportDocumentReference,
          notes: row.notes,
          approvedByUserId: row.approvedByUserId,
          createdAt: row.createdAt,
        });
      }
      return rows;
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.participationUpdated,
      entityType: ENTITY_TYPES.participation,
      entityId: null,
      beforeData: {
        open: openRows.map((row) => ({
          partnerId: row.partnerId,
          participationPct: Number(row.participationPct),
          validFrom: row.validFrom,
        })),
      },
      afterData: {
        validFrom,
        entries: dto.entries,
        supportDocumentReference: dto.supportDocumentReference,
      },
      ...meta,
    });

    return { effectiveFrom: validFrom, entries: created };
  }

  async capitalSummary(
    id: string,
    options: { redactFinancial: boolean },
  ): Promise<PartnerCapitalSummary> {
    const partner = await this.findRow(id);
    const [grouped, movementsCount] = await Promise.all([
      this.prisma.capitalMovement.groupBy({
        by: ['direction'],
        where: { partnerId: id, status: 'CONFIRMED' },
        _sum: { amount: true },
      }),
      this.prisma.capitalMovement.count({
        where: { partnerId: id, status: 'CONFIRMED' },
      }),
    ]);
    const increase = Number(
      grouped.find((row) => row.direction === 'INCREASE')?._sum.amount ?? 0,
    );
    const decrease = Number(
      grouped.find((row) => row.direction === 'DECREASE')?._sum.amount ?? 0,
    );
    const contributed = increase - decrease;
    const committed = Number(partner.committedCapital);

    const summary: PartnerCapitalSummary = {
      partnerId: id,
      committedCapital: committed,
      contributedCapital: contributed,
      pendingCapital: committed - contributed,
      currentParticipationPct:
        partner.participationHistory[0]
          ? Number(partner.participationHistory[0].participationPct)
          : null,
      movementsCount,
    };

    return options.redactFinancial ? redactFinancialFields(summary) : summary;
  }

  private async findRow(id: string) {
    const row = await this.prisma.partner.findFirst({
      where: { id, deletedAt: null },
      include: {
        participationHistory: {
          where: { validTo: null, validFrom: { lte: new Date() } },
          orderBy: { validFrom: 'desc' },
          take: 1,
        },
      },
    });
    if (!row) throw new NotFoundError('PARTNER_NOT_FOUND', 'El socio no existe.');
    return row;
  }

  private toView(
    row: {
      id: string;
      fullName: string;
      documentType: string | null;
      documentNumber: string | null;
      email: string | null;
      phone: string | null;
      joinedAt: Date | null;
      committedCapital: Prisma.Decimal;
      status: PartnerStatus;
      notes: string | null;
      createdAt: Date;
      updatedAt: Date;
      participationHistory: Array<{ participationPct: Prisma.Decimal }>;
    },
    redactFinancial: boolean,
  ): PartnerView {
    const view: PartnerView = {
      id: row.id,
      fullName: row.fullName,
      documentType: row.documentType,
      documentNumber: row.documentNumber,
      email: row.email,
      phone: row.phone,
      joinedAt: row.joinedAt,
      committedCapital: Number(row.committedCapital),
      status: row.status,
      notes: row.notes,
      currentParticipationPct:
        row.participationHistory[0]
          ? Number(row.participationHistory[0].participationPct)
          : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
    return redactFinancial ? redactFinancialFields(view) : view;
  }
}
