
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
import { redactFinancialFields, REDACTED_VALUE } from '../../common/utils/financial-redaction.util';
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
