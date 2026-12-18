import { Injectable } from '@nestjs/common';
import { OrderStatus, Prisma, type PartnerStatus } from '@prisma/client';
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
import { redactFinancialFields, REDACTED_VALUE } from '../../common/utils/financial-redaction.util';
import {
  createExcelExport,
  exportSubtitle,
  statusLabel,
  type ExcelExportResult,
} from '../../common/excel/excel-export.util';
import type {
  CreatePartnerDto,
  UpdateParticipationsDto,
  UpdatePartnerDto,
} from './dto/partner.dto';
import type {
  CreatePartnerProductPurchaseDto,
  PartnerProductPurchaseQueryDto,
  UpdatePartnerProductPurchaseDto,
} from './dto/partner-product-purchase.dto';
import type {
  CreatePartnerSettlementDto,
  CreatePartnerWithdrawalDto,
  PartnerPaymentMethod,
  PartnerPeriodQueryDto,
  PartnerPeriodType,
  PartnerWithdrawalQueryDto,
} from './dto/partner-operations.dto';

const purchaseSummarySelect = {
  productId: true,
  quantity: true,
  totalCost: true,
  expectedSalePrice: true,
  product: { select: { salePrice: true } },
  variant: { select: { salePrice: true } },
} satisfies Prisma.PartnerProductPurchaseSelect;

const purchaseInclude = {
  product: {
    select: {
      id: true,
      code: true,
      name: true,
      salePrice: true,
      unitOfMeasure: { select: { id: true, code: true, name: true, symbol: true } },
    },
  },
  variant: {
    select: {
      id: true,
      sku: true,
      name: true,
      salePrice: true,
      unitOfMeasure: { select: { id: true, code: true, name: true, symbol: true } },
    },
  },
  supplier: { select: { id: true, legalName: true, taxId: true } },
} satisfies Prisma.PartnerProductPurchaseInclude;

type PurchaseSummaryRow = Prisma.PartnerProductPurchaseGetPayload<{
  select: typeof purchaseSummarySelect;
}>;

type PurchaseRow = Prisma.PartnerProductPurchaseGetPayload<{
  include: typeof purchaseInclude;
}>;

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
  purchaseSummary: PartnerPurchaseSummary;
  createdAt: Date;
  updatedAt: Date;
}

export interface PartnerPurchaseSummary {
  linesCount: number;
  productCount: number;
  quantity: number;
  totalInvested: number | string;
  estimatedRevenue: number | string;
  estimatedProfit: number | string;
}

export interface PartnerProductPurchaseView {
  id: string;
  partnerId: string;
  productId: string;
  variantId: string | null;
  supplierId: string | null;
  quantity: number;
  unitCost: number | string;
  totalCost: number | string;
  expectedSalePrice: number | string | null;
  estimatedRevenue: number | string;
  estimatedProfit: number | string;
  purchaseDate: Date;
  reference: string | null;
  notes: string | null;
  product: PurchaseRow['product'];
  variant: PurchaseRow['variant'];
  supplier: PurchaseRow['supplier'];
  createdAt: Date;
  updatedAt: Date;
}

export interface PartnerProductPurchaseList extends PaginatedResult<PartnerProductPurchaseView> {
  summary: PartnerPurchaseSummary;
}

export interface PartnerGlobalSummary {
  totalPartners: number;
  activePartners: number;
  totalCommittedCapital: number | string;
  totalInvested: number | string;
  estimatedRevenue: number | string;
  estimatedProfit: number | string;
}

export interface PartnerCapitalSummary {
  partnerId: string;
  committedCapital: number | string;
  contributedCapital: number | string;
  pendingCapital: number | string;
  currentParticipationPct: number | string | null;
  movementsCount: number;
}

export interface PartnerProductSaleRow {
  saleOrderItemId: string;
  salesOrderId: string;
  orderCode: string;
  soldAt: Date;
  productId: string;
  productCode: string;
  productName: string;
  variantId: string;
  sku: string;
  quantitySold: number;
  unitPrice: number | string;
  discountPct: number | string;
  discountAmount: number | string;
  lineTotal: number | string;
  partnerAmount: number | string;
}

export interface PartnerPeriodSalesReport {
  partnerId: string;
  partnerName: string;
  periodType: PartnerPeriodType;
  periodStart: Date;
  periodEnd: Date;
  sharePct: number;
  assignedProductsCount: number;
  summary: {
    unitsSold: number;
    grossSalesTotal: number | string;
    payoutAmount: number | string;
    settledAmount: number | string;
    remainingPayout: number | string;
    withdrawalsTotal: number | string;
    netAfterWithdrawals: number | string;
  };
  items: PartnerProductSaleRow[];
  withdrawals: PartnerWithdrawalView[];
}

export interface PartnerWithdrawalView {
  id: string;
  partnerId: string;
  amount: number | string;
  withdrawalDate: Date;
  reason: string;
  paymentMethod: PartnerPaymentMethod | string;
  reference: string | null;
  notes: string | null;
  createdByUserId: string | null;
  createdAt: Date;
}

export interface PartnerSettlementView {
  id: string;
  code: string;
  partnerId: string;
  periodType: PartnerPeriodType | string;
  periodStart: Date;
  periodEnd: Date;
  grossSalesTotal: number | string;
  payoutAmount: number | string;
  withdrawalsInPeriod: number | string;
  paymentMethod: PartnerPaymentMethod | string;
  reference: string | null;
  notes: string | null;
  createdByUserId: string | null;
  createdAt: Date;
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
          productPurchases: {
            where: { deletedAt: null },
            select: purchaseSummarySelect,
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

  async exportPartners(
    query: { search?: string; status?: PartnerStatus },
    options: { redactFinancial: boolean },
  ): Promise<ExcelExportResult> {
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
    const rows = await this.prisma.partner.findMany({
      where,
      orderBy: { fullName: 'asc' },
      include: {
        participationHistory: {
          where: { validTo: null, validFrom: { lte: now } },
          orderBy: { validFrom: 'desc' },
          take: 1,
        },
        productPurchases: {
          where: { deletedAt: null },
          select: purchaseSummarySelect,
        },
      },
    });
    const items = rows.map((row) => this.toView(row, options.redactFinancial));
    const filters = [
      query.search ? `Búsqueda: "${query.search}"` : '',
      query.status ? `Estado: ${statusLabel(query.status)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return createExcelExport('socios', {
      worksheetName: 'Socios',
      title: 'Reporte de socios',
      subtitle: exportSubtitle(filters || undefined),
      totalLabel: `TOTAL (${items.length} socios)`,
      columns: [
        { header: 'Socio', value: (row) => row.fullName, width: 30 },
        { header: 'Tipo documento', value: (row) => row.documentType ?? '', width: 16 },
        { header: 'Documento', value: (row) => row.documentNumber ?? '', width: 18 },
        { header: 'Correo', value: (row) => row.email ?? '', width: 28 },
        { header: 'Teléfono', value: (row) => row.phone ?? '', width: 16 },
        {
          header: 'Participación %',
          value: (row) =>
            row.currentParticipationPct !== null && row.currentParticipationPct !== undefined
              ? Number(row.currentParticipationPct)
              : null,
          format: 'percent',
          align: 'right',
        },
        {
          header: 'Capital comprometido',
          value: (row) =>
            typeof row.committedCapital === 'number'
              ? row.committedCapital
              : String(row.committedCapital ?? ''),
          format: 'currency',
          total: true,
        },
        {
          header: 'Productos asignados',
          value: (row) => row.purchaseSummary.productCount,
          format: 'integer',
        },
        {
          header: 'Compras registradas',
          value: (row) => row.purchaseSummary.linesCount,
          format: 'integer',
          total: true,
        },
        {
          header: 'Cantidad comprada',
          value: (row) => row.purchaseSummary.quantity,
          format: 'number',
          total: true,
        },
        {
          header: 'Invertido en productos',
          value: (row) =>
            typeof row.purchaseSummary.totalInvested === 'number'
              ? row.purchaseSummary.totalInvested
              : String(row.purchaseSummary.totalInvested ?? ''),
          format: 'currency',
          total: true,
        },
        {
          header: 'Venta estimada',
          value: (row) =>
            typeof row.purchaseSummary.estimatedRevenue === 'number'
              ? row.purchaseSummary.estimatedRevenue
              : String(row.purchaseSummary.estimatedRevenue ?? ''),
          format: 'currency',
          total: true,
        },
        {
          header: 'Ganancia estimada',
          value: (row) =>
            typeof row.purchaseSummary.estimatedProfit === 'number'
              ? row.purchaseSummary.estimatedProfit
              : String(row.purchaseSummary.estimatedProfit ?? ''),
          format: 'currency',
          total: true,
        },
        { header: 'Estado', value: (row) => statusLabel(row.status), width: 12 },
        {
          header: 'Fecha ingreso',
          value: (row) => (row.joinedAt ? new Date(row.joinedAt) : null),
          format: 'date',
          width: 14,
        },
        {
          header: 'Registrado',
          value: (row) => new Date(row.createdAt),
          format: 'datetime',
          width: 20,
        },
        { header: 'Notas', value: (row) => row.notes ?? '', width: 36 },
      ],
      rows: items,
    });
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
        productPurchases: {
          where: { deletedAt: null },
          select: purchaseSummarySelect,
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
        productPurchases: {
          where: { deletedAt: null },
          select: purchaseSummarySelect,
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

  async findGlobalSummary(options: { redactFinancial: boolean }): Promise<PartnerGlobalSummary> {
    const [totalPartners, activePartners, capital] = await this.prisma.$transaction([
      this.prisma.partner.count({ where: { deletedAt: null } }),
      this.prisma.partner.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.partner.aggregate({
        where: { deletedAt: null },
        _sum: { committedCapital: true },
      }),
    ]);

    const purchases = await this.prisma.partnerProductPurchase.findMany({
      where: { deletedAt: null },
      select: purchaseSummarySelect,
    });
    const purchaseSummary = this.summarizePurchases(purchases);

    const summary: PartnerGlobalSummary = {
      totalPartners,
      activePartners,
      totalCommittedCapital: Number(capital._sum.committedCapital ?? 0),
      totalInvested: purchaseSummary.totalInvested,
      estimatedRevenue: purchaseSummary.estimatedRevenue,
      estimatedProfit: purchaseSummary.estimatedProfit,
    };

    if (!options.redactFinancial) return summary;

    return {
      ...summary,
      totalCommittedCapital: REDACTED_VALUE,
      totalInvested: REDACTED_VALUE,
      estimatedRevenue: REDACTED_VALUE,
      estimatedProfit: REDACTED_VALUE,
    };
  }

  private async getSettledAmountInRange(
    partnerId: string,
    periodType: PartnerPeriodType,
    periodStart: Date,
    periodEnd: Date,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<Prisma.Decimal> {
    const rows = await db.partnerSettlement.findMany({
      where: {
        partnerId,
        periodType,
        periodStart: { lte: periodEnd },
        periodEnd: { gte: periodStart },
      },
      select: { payoutAmount: true },
    });

    const total = rows.reduce(
      (acc, row) => acc.plus(row.payoutAmount),
      new Prisma.Decimal(0),
    );
    return total.toDecimalPlaces(2);
  }

  private async generateNextSettlementCode(
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const latest = await tx.partnerSettlement.findFirst({
      where: { code: { startsWith: 'LIQ-SOC-' } },
      orderBy: { code: 'desc' },
      select: { code: true },
    });

    let nextNumber = 1;
    if (latest?.code) {
      const match = /^LIQ-SOC-(\d+)$/.exec(latest.code);
      if (match) {
        nextNumber = Number(match[1]) + 1;
      }
    }

    return `LIQ-SOC-${String(nextNumber).padStart(6, '0')}`;
  }

  async getPeriodProductSales(
    partnerId: string,
    query: PartnerPeriodQueryDto,
    options: { redactFinancial: boolean },
  ): Promise<PartnerPeriodSalesReport> {
    const partner = await this.findRow(partnerId);
    const { periodStart, periodEnd } = this.resolvePeriodRange(query);
    const sharePct = query.sharePct !== undefined ? this.round(query.sharePct, 2) : 100;

    const assignedProducts = await this.prisma.product.findMany({
      where: { partnerId, deletedAt: null },
      select: { id: true },
    });
    const productIds = assignedProducts.map((item) => item.id);

    const [saleItems, withdrawalsRows, settledDecimal] = await Promise.all([
      productIds.length > 0
        ? this.prisma.salesOrderItem.findMany({
            where: {
              variant: {
                productId: { in: productIds },
              },
              salesOrder: {
                status: OrderStatus.CONFIRMED,
                confirmedAt: {
                  gte: periodStart,
                  lte: periodEnd,
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              quantity: true,
              unitPrice: true,
              discountPct: true,
              discountAmount: true,
              total: true,
              salesOrder: {
                select: {
                  id: true,
                  code: true,
                  confirmedAt: true,
                  orderDate: true,
                },
              },
              variant: {
                select: {
                  id: true,
                  sku: true,
                  product: {
                    select: {
                      id: true,
                      code: true,
                      name: true,
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.prisma.partnerWithdrawal.findMany({
        where: {
          partnerId,
          withdrawalDate: {
            gte: periodStart,
            lte: periodEnd,
          },
        },
        orderBy: [{ withdrawalDate: 'desc' }, { createdAt: 'desc' }],
      }),
      this.getSettledAmountInRange(partnerId, query.periodType, periodStart, periodEnd),
    ]);

    let unitsSold = 0;
    let grossSalesTotal = 0;
    let payoutAmount = 0;

    const items: PartnerProductSaleRow[] = saleItems.map((row) => {
      const qty = Number(row.quantity);
      const itemDiscountAmount = Number(row.discountAmount);
      // row.total ya contempla el descuento aplicado por el vendedor en el ítem del producto.
      const netLineTotal = Number(row.total);
      const partnerRowAmount = this.round((netLineTotal * sharePct) / 100, 2);

      unitsSold += qty;
      grossSalesTotal += netLineTotal;
      payoutAmount += partnerRowAmount;

      return {
        saleOrderItemId: row.id,
        salesOrderId: row.salesOrder.id,
        orderCode: row.salesOrder.code,
        soldAt: row.salesOrder.confirmedAt ?? row.salesOrder.orderDate,
        productId: row.variant.product.id,
        productCode: row.variant.product.code,
        productName: row.variant.product.name,
        variantId: row.variant.id,
        sku: row.variant.sku,
        quantitySold: this.round(qty, 4),
        unitPrice: options.redactFinancial ? REDACTED_VALUE : Number(row.unitPrice),
        discountPct: Number(row.discountPct),
        discountAmount: options.redactFinancial
          ? REDACTED_VALUE
          : this.round(itemDiscountAmount, 2),
        lineTotal: options.redactFinancial ? REDACTED_VALUE : this.round(netLineTotal, 2),
        partnerAmount: options.redactFinancial ? REDACTED_VALUE : partnerRowAmount,
      };
    });

    const withdrawalsTotal = withdrawalsRows.reduce(
      (sum, w) => sum + Number(w.amount),
      0,
    );
    const roundedGross = this.round(grossSalesTotal, 2);
    const roundedPayout = this.round(payoutAmount, 2);
    const roundedSettled = this.round(Number(settledDecimal), 2);
    const roundedRemaining = this.round(Math.max(0, roundedPayout - roundedSettled), 2);
    const roundedWithdrawals = this.round(withdrawalsTotal, 2);
    const netAfterWithdrawals = this.round(roundedPayout - roundedWithdrawals, 2);

    return {
      partnerId: partner.id,
      partnerName: partner.fullName,
      periodType: query.periodType,
      periodStart,
      periodEnd,
      sharePct,
      assignedProductsCount: productIds.length,
      summary: {
        unitsSold: this.round(unitsSold, 4),
        grossSalesTotal: options.redactFinancial ? REDACTED_VALUE : roundedGross,
        payoutAmount: options.redactFinancial ? REDACTED_VALUE : roundedPayout,
        settledAmount: options.redactFinancial ? REDACTED_VALUE : roundedSettled,
        remainingPayout: options.redactFinancial ? REDACTED_VALUE : roundedRemaining,
        withdrawalsTotal: options.redactFinancial ? REDACTED_VALUE : roundedWithdrawals,
        netAfterWithdrawals: options.redactFinancial ? REDACTED_VALUE : netAfterWithdrawals,
      },
      items,
      withdrawals: withdrawalsRows.map((w) => this.toWithdrawalView(w, options.redactFinancial)),
    };
  }

  async listWithdrawals(
    partnerId: string,
    query: PartnerWithdrawalQueryDto,
    options: { redactFinancial: boolean },
  ): Promise<PaginatedResult<PartnerWithdrawalView>> {
    await this.findRow(partnerId);

    const from = query.from ? new Date(`${query.from.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const to = query.to ? new Date(`${query.to.slice(0, 10)}T23:59:59.999Z`) : undefined;

    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
      throw new BusinessRuleError(
        'PARTNER_WITHDRAWAL_DATE_INVALID',
        'El rango de fechas no es válido.',
      );
    }

    const where: Prisma.PartnerWithdrawalWhereInput = {
      partnerId,
      ...(from || to
        ? {
            withdrawalDate: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.partnerWithdrawal.findMany({
        where,
        orderBy: [{ withdrawalDate: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.partnerWithdrawal.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toWithdrawalView(row, options.redactFinancial)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async createWithdrawal(
    actor: AuthenticatedUser,
    partnerId: string,
    dto: CreatePartnerWithdrawalDto,
    meta: RequestMeta,
  ): Promise<PartnerWithdrawalView> {
    await this.findRow(partnerId);

    const withdrawalDate = dto.withdrawalDate
      ? new Date(`${dto.withdrawalDate.slice(0, 10)}T00:00:00.000Z`)
      : new Date();
    if (Number.isNaN(withdrawalDate.getTime())) {
      throw new BusinessRuleError(
        'PARTNER_WITHDRAWAL_DATE_INVALID',
        'La fecha del retiro no es válida.',
      );
    }

    const created = await this.prisma.partnerWithdrawal.create({
      data: {
        partnerId,
        amount: new Prisma.Decimal(dto.amount).toDecimalPlaces(2),
        withdrawalDate,
        reason: dto.reason,
        paymentMethod: dto.paymentMethod ?? 'CASH',
        reference: dto.reference || null,
        notes: dto.notes || null,
        createdByUserId: actor.id,
      },
    });

    const view = this.toWithdrawalView(created, false);

    await this.audit.record({
      actorUserId: actor.id,
      action: 'PARTNER_WITHDRAWAL_CREATED',
      entityType: ENTITY_TYPES.partner,
      entityId: partnerId,
      afterData: view,
      ...meta,
    });

    return view;
  }

  async listSettlements(
    partnerId: string,
    query: { page: number; pageSize: number },
    options: { redactFinancial: boolean },
  ): Promise<PaginatedResult<PartnerSettlementView>> {
    await this.findRow(partnerId);

    const where: Prisma.PartnerSettlementWhereInput = { partnerId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.partnerSettlement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.partnerSettlement.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toSettlementView(row, options.redactFinancial)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async createSettlement(
    actor: AuthenticatedUser,
    partnerId: string,
    dto: CreatePartnerSettlementDto,
    meta: RequestMeta,
  ): Promise<PartnerSettlementView> {
    await this.findRow(partnerId);
    const report = await this.getPeriodProductSales(partnerId, dto, {
      redactFinancial: false,
    });

    const grossSalesTotal = new Prisma.Decimal(
      Number(report.summary.grossSalesTotal) || 0,
    ).toDecimalPlaces(2);
    const totalPeriodPayout = new Prisma.Decimal(
      Number(report.summary.payoutAmount) || 0,
    ).toDecimalPlaces(2);
    const withdrawalsInPeriod = new Prisma.Decimal(
      Number(report.summary.withdrawalsTotal) || 0,
    ).toDecimalPlaces(2);

    if (totalPeriodPayout.lessThanOrEqualTo(0)) {
      throw new BusinessRuleError(
        'PARTNER_SETTLEMENT_ZERO',
        'No hay monto a pagar sobre ventas de productos asignados en el período seleccionado.',
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const alreadySettled = await this.getSettledAmountInRange(
        partnerId,
        dto.periodType,
        report.periodStart,
        report.periodEnd,
        tx,
      );
      const remainingPayout = totalPeriodPayout.minus(alreadySettled).toDecimalPlaces(2);

      if (remainingPayout.lessThanOrEqualTo(0)) {
        throw new BusinessRuleError(
          'PARTNER_SETTLEMENT_ALREADY_SETTLED',
          'El monto correspondiente a este período ya fue liquidado en su totalidad.',
        );
      }

      const code = await this.generateNextSettlementCode(tx);

      return tx.partnerSettlement.create({
        data: {
          code,
          partnerId,
          periodType: dto.periodType,
          periodStart: report.periodStart,
          periodEnd: report.periodEnd,
          grossSalesTotal,
          payoutAmount: remainingPayout,
          withdrawalsInPeriod,
          paymentMethod: dto.paymentMethod,
          reference: dto.reference || null,
          notes: dto.notes || null,
          createdByUserId: actor.id,
        },
      });
    });

    const view = this.toSettlementView(created, false);

    await this.audit.record({
      actorUserId: actor.id,
      action: 'PARTNER_SETTLEMENT_CREATED',
      entityType: ENTITY_TYPES.partner,
      entityId: partnerId,
      afterData: view,
      ...meta,
    });

    return view;
  }

  async listProductPurchases(
    partnerId: string,
    query: PartnerProductPurchaseQueryDto,
    options: { redactFinancial: boolean },
  ): Promise<PartnerProductPurchaseList> {
    await this.findRow(partnerId);

    const where: Prisma.PartnerProductPurchaseWhereInput = {
      partnerId,
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { product: { name: { contains: query.search, mode: 'insensitive' } } },
              { product: { code: { contains: query.search, mode: 'insensitive' } } },
              { variant: { name: { contains: query.search, mode: 'insensitive' } } },
              { variant: { sku: { contains: query.search, mode: 'insensitive' } } },
              { supplier: { legalName: { contains: query.search, mode: 'insensitive' } } },
              { reference: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total, summaryRows] = await this.prisma.$transaction([
      this.prisma.partnerProductPurchase.findMany({
        where,
        include: purchaseInclude,
        orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.partnerProductPurchase.count({ where }),
      this.prisma.partnerProductPurchase.findMany({
        where: { partnerId, deletedAt: null },
        select: purchaseSummarySelect,
      }),
    ]);

    const summary = this.summarizePurchases(summaryRows);

    return {
      ...buildPaginatedResult(
        rows.map((row) => this.toPurchaseView(row, options.redactFinancial)),
        total,
        query.page,
        query.pageSize,
      ),
      summary: options.redactFinancial ? this.redactPurchaseSummary(summary) : summary,
    };
  }

  async createProductPurchase(
    actor: AuthenticatedUser,
    partnerId: string,
    dto: CreatePartnerProductPurchaseDto,
    meta: RequestMeta,
  ): Promise<PartnerProductPurchaseView> {
    await this.findRow(partnerId);
    const context = await this.resolvePurchaseContext(
      dto.productId,
      dto.variantId ?? undefined,
      dto.supplierId ?? undefined,
      true,
    );

    const quantity = new Prisma.Decimal(dto.quantity);
    const unitCost = new Prisma.Decimal(dto.unitCost);
    const expectedSalePrice =
      dto.expectedSalePrice !== undefined
        ? new Prisma.Decimal(dto.expectedSalePrice)
        : this.defaultSalePrice(context.product, context.variant);
    const purchaseDate = dto.purchaseDate
      ? new Date(`${dto.purchaseDate.slice(0, 10)}T00:00:00.000Z`)
      : new Date();

    const row = await this.prisma.partnerProductPurchase.create({
      data: {
        partnerId,
        productId: context.product.id,
        variantId: context.variant?.id ?? null,
        supplierId: context.supplier?.id ?? null,
        quantity,
        unitCost,
        totalCost: new Prisma.Decimal(
          this.round(Number(quantity) * Number(unitCost), 2),
        ),
        expectedSalePrice,
        purchaseDate,
        reference: dto.reference || null,
        notes: dto.notes || null,
        createdByUserId: actor.id,
      },
      include: purchaseInclude,
    });

    const view = this.toPurchaseView(row, false);

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.partnerProductPurchaseCreated,
      entityType: ENTITY_TYPES.partnerProductPurchase,
      entityId: row.id,
      afterData: view,
      ...meta,
    });

    return view;
  }

  async updateProductPurchase(
    actor: AuthenticatedUser,
    partnerId: string,
    purchaseId: string,
    dto: UpdatePartnerProductPurchaseDto,
    meta: RequestMeta,
  ): Promise<PartnerProductPurchaseView> {
    await this.findRow(partnerId);
    const before = await this.prisma.partnerProductPurchase.findFirst({
      where: { id: purchaseId, partnerId, deletedAt: null },
      include: purchaseInclude,
    });

    if (!before) {
      throw new NotFoundError(
        'PARTNER_PRODUCT_PURCHASE_NOT_FOUND',
        'La compra de producto del socio no existe.',
      );
    }

    const productId = dto.productId ?? before.productId;
    const productChanged = dto.productId !== undefined && dto.productId !== before.productId;
    const variantChanged = dto.variantId !== undefined;
    const variantId = variantChanged
      ? (dto.variantId ?? undefined)
      : productChanged
        ? undefined
        : (before.variantId ?? undefined);
    const supplierId =
      dto.supplierId !== undefined ? (dto.supplierId ?? undefined) : (before.supplierId ?? undefined);

    const context = await this.resolvePurchaseContext(
      productId,
      variantId,
      supplierId,
      dto.variantId === undefined && productChanged,
    );

    const quantity = dto.quantity !== undefined ? new Prisma.Decimal(dto.quantity) : before.quantity;
    const unitCost = dto.unitCost !== undefined ? new Prisma.Decimal(dto.unitCost) : before.unitCost;
    const expectedSalePrice =
      dto.expectedSalePrice !== undefined
        ? new Prisma.Decimal(dto.expectedSalePrice)
        : productChanged || variantChanged
          ? this.defaultSalePrice(context.product, context.variant)
          : before.expectedSalePrice;
    const purchaseDate = dto.purchaseDate
      ? new Date(`${dto.purchaseDate.slice(0, 10)}T00:00:00.000Z`)
      : before.purchaseDate;

    const row = await this.prisma.partnerProductPurchase.update({
      where: { id: purchaseId },
      data: {
        productId: context.product.id,
        variantId: context.variant?.id ?? null,
        supplierId: context.supplier?.id ?? null,
        quantity,
        unitCost,
        totalCost: new Prisma.Decimal(
          this.round(Number(quantity) * Number(unitCost), 2),
        ),
        expectedSalePrice,
        purchaseDate,
        ...(dto.reference === undefined ? {} : { reference: dto.reference || null }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes || null }),
      },
      include: purchaseInclude,
    });

    const view = this.toPurchaseView(row, false);

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.partnerProductPurchaseUpdated,
      entityType: ENTITY_TYPES.partnerProductPurchase,
      entityId: row.id,
      beforeData: this.toPurchaseView(before, false),
      afterData: view,
      ...meta,
    });

    return view;
  }

  async deleteProductPurchase(
    actor: AuthenticatedUser,
    partnerId: string,
    purchaseId: string,
    meta: RequestMeta,
  ): Promise<{ id: string; deleted: true }> {
    await this.findRow(partnerId);
    const before = await this.prisma.partnerProductPurchase.findFirst({
      where: { id: purchaseId, partnerId, deletedAt: null },
      include: purchaseInclude,
    });

    if (!before) {
      throw new NotFoundError(
        'PARTNER_PRODUCT_PURCHASE_NOT_FOUND',
        'La compra de producto del socio no existe.',
      );
    }

    await this.prisma.partnerProductPurchase.update({
      where: { id: purchaseId },
      data: { deletedAt: new Date() },
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.partnerProductPurchaseDeleted,
      entityType: ENTITY_TYPES.partnerProductPurchase,
      entityId: purchaseId,
      beforeData: this.toPurchaseView(before, false),
      ...meta,
    });

    return { id: purchaseId, deleted: true };
  }

  async deletePartner(
    actor: AuthenticatedUser,
    id: string,
    meta: RequestMeta,
  ): Promise<{ id: string; deleted: true }> {
    const before = await this.findRow(id);

    await this.prisma.partner.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'INACTIVE' },
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.partnerDeleted,
      entityType: ENTITY_TYPES.partner,
      entityId: id,
      beforeData: this.toView(before, false),
      ...meta,
    });

    return { id, deleted: true };
  }

  private resolvePeriodRange(query: PartnerPeriodQueryDto): {
    periodStart: Date;
    periodEnd: Date;
  } {
    if (query.periodType === 'CUSTOM') {
      if (!query.from || !query.to) {
        throw new BusinessRuleError(
          'PARTNER_PERIOD_RANGE_REQUIRED',
          'Las fechas "from" y "to" son obligatorias para el período personalizado.',
        );
      }
      const periodStart = new Date(`${query.from.slice(0, 10)}T00:00:00.000Z`);
      const periodEnd = new Date(`${query.to.slice(0, 10)}T23:59:59.999Z`);
      if (
        Number.isNaN(periodStart.getTime()) ||
        Number.isNaN(periodEnd.getTime()) ||
        periodStart > periodEnd
      ) {
        throw new BusinessRuleError(
          'PARTNER_PERIOD_RANGE_INVALID',
          'El rango de fechas personalizado no es válido.',
        );
      }
      return { periodStart, periodEnd };
    }

    const baseDate = query.anchorDate
      ? new Date(`${query.anchorDate.slice(0, 10)}T12:00:00.000Z`)
      : new Date();
    if (Number.isNaN(baseDate.getTime())) {
      throw new BusinessRuleError(
        'PARTNER_PERIOD_ANCHOR_INVALID',
        'La fecha de referencia no es válida.',
      );
    }

    const year = baseDate.getUTCFullYear();
    const month = baseDate.getUTCMonth();
    const day = baseDate.getUTCDate();

    if (query.periodType === 'DAY') {
      return {
        periodStart: new Date(Date.UTC(year, month, day, 0, 0, 0, 0)),
        periodEnd: new Date(Date.UTC(year, month, day, 23, 59, 59, 999)),
      };
    }

    if (query.periodType === 'WEEK') {
      const weekday = baseDate.getUTCDay();
      const diffToMonday = weekday === 0 ? -6 : 1 - weekday;
      const monday = day + diffToMonday;
      return {
        periodStart: new Date(Date.UTC(year, month, monday, 0, 0, 0, 0)),
        periodEnd: new Date(Date.UTC(year, month, monday + 6, 23, 59, 59, 999)),
      };
    }

    const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return {
      periodStart: new Date(Date.UTC(year, month, 1, 0, 0, 0, 0)),
      periodEnd: new Date(Date.UTC(year, month, lastDayOfMonth, 23, 59, 59, 999)),
    };
  }

  private toWithdrawalView(
    row: {
      id: string;
      partnerId: string;
      amount: Prisma.Decimal;
      withdrawalDate: Date;
      reason: string;
      paymentMethod: string;
      reference: string | null;
      notes: string | null;
      createdByUserId: string | null;
      createdAt: Date;
    },
    redactFinancial: boolean,
  ): PartnerWithdrawalView {
    return {
      id: row.id,
      partnerId: row.partnerId,
      amount: redactFinancial ? REDACTED_VALUE : Number(row.amount),
      withdrawalDate: row.withdrawalDate,
      reason: row.reason,
      paymentMethod: row.paymentMethod,
      reference: row.reference,
      notes: row.notes,
      createdByUserId: row.createdByUserId,
      createdAt: row.createdAt,
    };
  }

  private toSettlementView(
    row: {
      id: string;
      code: string;
      partnerId: string;
      periodType: string;
      periodStart: Date;
      periodEnd: Date;
      grossSalesTotal: Prisma.Decimal;
      payoutAmount: Prisma.Decimal;
      withdrawalsInPeriod: Prisma.Decimal;
      paymentMethod: string;
      reference: string | null;
      notes: string | null;
      createdByUserId: string | null;
      createdAt: Date;
    },
    redactFinancial: boolean,
  ): PartnerSettlementView {
    return {
      id: row.id,
      code: row.code,
      partnerId: row.partnerId,
      periodType: row.periodType,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      grossSalesTotal: redactFinancial ? REDACTED_VALUE : Number(row.grossSalesTotal),
      payoutAmount: redactFinancial ? REDACTED_VALUE : Number(row.payoutAmount),
      withdrawalsInPeriod: redactFinancial ? REDACTED_VALUE : Number(row.withdrawalsInPeriod),
      paymentMethod: row.paymentMethod,
      reference: row.reference,
      notes: row.notes,
      createdByUserId: row.createdByUserId,
      createdAt: row.createdAt,
    };
  }

  private async resolvePurchaseContext(
    productId: string,
    variantId: string | undefined,
    supplierId: string | undefined,
    autoSelectVariant: boolean,
  ) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: {
        id: true,
        salePrice: true,
        variants: {
          where: { deletedAt: null, isActive: true },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
          select: { id: true, sku: true, name: true, salePrice: true },
        },
      },
    });

    if (!product) {
      throw new NotFoundError(
        'PRODUCT_NOT_FOUND',
        'El producto no existe o fue eliminado.',
      );
    }

    let variant = null as (typeof product.variants)[number] | null;
    if (variantId) {
      variant = product.variants.find((item) => item.id === variantId) ?? null;
      if (!variant) {
        throw new BusinessRuleError(
          'PARTNER_PURCHASE_VARIANT_INVALID',
          'La variante seleccionada no pertenece al producto o está inactiva.',
        );
      }
    } else if (autoSelectVariant) {
      variant = product.variants[0] ?? null;
    }

    let supplier = null;
    if (supplierId) {
      supplier = await this.prisma.supplier.findFirst({
        where: { id: supplierId, deletedAt: null },
        select: { id: true, legalName: true, taxId: true },
      });
      if (!supplier) {
        throw new NotFoundError(
          'SUPPLIER_NOT_FOUND',
          'El proveedor no existe o fue eliminado.',
        );
      }
    }

    return { product, variant, supplier };
  }

  private defaultSalePrice(
    product: { salePrice: Prisma.Decimal | null },
    variant: { salePrice: Prisma.Decimal | null } | null,
  ): Prisma.Decimal | null {
    return variant?.salePrice ?? product.salePrice ?? null;
  }

  private purchaseUnitSalePrice(row: PurchaseSummaryRow): number {
    const value = row.expectedSalePrice ?? row.variant?.salePrice ?? row.product.salePrice;
    return value === null || value === undefined ? 0 : Number(value);
  }

  private summarizePurchases(rows: PurchaseSummaryRow[]): PartnerPurchaseSummary {
    let totalInvested = 0;
    let estimatedRevenue = 0;
    let quantity = 0;
    const productIds = new Set<string>();

    for (const row of rows) {
      const rowQuantity = Number(row.quantity);
      quantity += rowQuantity;
      totalInvested += Number(row.totalCost);
      estimatedRevenue += this.purchaseUnitSalePrice(row) * rowQuantity;
      productIds.add(row.productId);
    }

    return {
      linesCount: rows.length,
      productCount: productIds.size,
      quantity: this.round(quantity, 4),
      totalInvested: this.round(totalInvested, 2),
      estimatedRevenue: this.round(estimatedRevenue, 2),
      estimatedProfit: this.round(estimatedRevenue - totalInvested, 2),
    };
  }

  private redactPurchaseSummary(summary: PartnerPurchaseSummary): PartnerPurchaseSummary {
    return {
      ...summary,
      totalInvested: REDACTED_VALUE,
      estimatedRevenue: REDACTED_VALUE,
      estimatedProfit: REDACTED_VALUE,
    };
  }

  private toPurchaseView(
    row: PurchaseRow,
    redactFinancial: boolean,
  ): PartnerProductPurchaseView {
    const quantity = Number(row.quantity);
    const unitCost = Number(row.unitCost);
    const totalCost = Number(row.totalCost);
    const estimatedRevenue = this.round(this.purchaseUnitSalePrice(row) * quantity, 2);
    const estimatedProfit = this.round(estimatedRevenue - totalCost, 2);

    return {
      id: row.id,
      partnerId: row.partnerId,
      productId: row.productId,
      variantId: row.variantId,
      supplierId: row.supplierId,
      quantity,
      unitCost: redactFinancial ? REDACTED_VALUE : unitCost,
      totalCost: redactFinancial ? REDACTED_VALUE : totalCost,
      expectedSalePrice:
        row.expectedSalePrice === null
          ? null
          : redactFinancial
            ? REDACTED_VALUE
            : Number(row.expectedSalePrice),
      estimatedRevenue: redactFinancial ? REDACTED_VALUE : estimatedRevenue,
      estimatedProfit: redactFinancial ? REDACTED_VALUE : estimatedProfit,
      purchaseDate: row.purchaseDate,
      reference: row.reference,
      notes: row.notes,
      product: row.product,
      variant: row.variant,
      supplier: row.supplier,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private round(value: number, decimals: number): number {
    const factor = 10 ** decimals;
    return Math.round((value + Number.EPSILON) * factor) / factor;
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
        productPurchases: {
          where: { deletedAt: null },
          select: purchaseSummarySelect,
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
      productPurchases?: PurchaseSummaryRow[];
    },
    redactFinancial: boolean,
  ): PartnerView {
    const purchaseSummary = this.summarizePurchases(row.productPurchases ?? []);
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
      purchaseSummary: redactFinancial
        ? this.redactPurchaseSummary(purchaseSummary)
        : purchaseSummary,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
    return redactFinancial ? redactFinancialFields(view) : view;
  }
}
