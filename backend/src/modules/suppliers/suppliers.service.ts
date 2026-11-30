import { Injectable } from '@nestjs/common';
import { Prisma, type PartyStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PHASE2_AUDIT_ACTIONS, ENTITY_TYPES } from '../../common/constants/metadata.constants';
import { ConflictError, NotFoundError } from '../../common/exceptions/app-error';
import { buildPaginatedResult, type PaginatedResult } from '../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import type {
  CreateSupplierDto,
  SupplierContactDto,
  SupplierQueryDto,
  UpdateSupplierContactDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';

const supplierInclude = {
  contacts: { orderBy: [{ isPrimary: 'desc' as const }, { name: 'asc' as const }] },
} satisfies Prisma.SupplierInclude;

type SupplierRow = Prisma.SupplierGetPayload<{ include: typeof supplierInclude }>;

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: SupplierQueryDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.SupplierWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { legalName: { contains: query.search, mode: 'insensitive' } },
              { taxId: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        include: supplierInclude,
        orderBy: { legalName: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.supplier.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findById(id: string) {
    return this.toView(await this.findRow(id));
  }

  async create(actor: AuthenticatedUser, dto: CreateSupplierDto, meta: RequestMeta) {
    await this.assertTaxIdAvailable(dto.taxId);
    const row = await this.prisma.supplier.create({
      data: {
        legalName: dto.legalName,
        taxId: dto.taxId || null,
        country: dto.country || null,
        address: dto.address || null,
        phone: dto.phone || null,
        email: dto.email?.toLowerCase() || null,
        website: dto.website || null,
        status: dto.status ?? 'ACTIVE',
        notes: dto.notes || null,
      },
      include: supplierInclude,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.supplierCreated,
      entityType: ENTITY_TYPES.supplier,
      entityId: row.id,
      afterData: this.toView(row),
      ...meta,
    });
    return this.toView(row);
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateSupplierDto,
    meta: RequestMeta,
  ) {
    const before = await this.findRow(id);
    if (dto.taxId && dto.taxId !== before.taxId) {
      await this.assertTaxIdAvailable(dto.taxId);
    }
    const row = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.legalName === undefined ? {} : { legalName: dto.legalName }),
        ...(dto.taxId === undefined ? {} : { taxId: dto.taxId || null }),
        ...(dto.country === undefined ? {} : { country: dto.country || null }),
        ...(dto.address === undefined ? {} : { address: dto.address || null }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone || null }),
        ...(dto.email === undefined ? {} : { email: dto.email?.toLowerCase() || null }),
        ...(dto.website === undefined ? {} : { website: dto.website || null }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes || null }),
      },
      include: supplierInclude,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.supplierUpdated,
      entityType: ENTITY_TYPES.supplier,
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
    status: PartyStatus,
    meta: RequestMeta,
  ) {
    const before = await this.findRow(id);
    const row = await this.prisma.supplier.update({
      where: { id },
      data: { status },
      include: supplierInclude,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.supplierStatusChanged,
      entityType: ENTITY_TYPES.supplier,
      entityId: id,
      beforeData: { status: before.status },
      afterData: { status },
      ...meta,
    });
    return this.toView(row);
  }

  async listContacts(supplierId: string) {
    await this.findRow(supplierId);
    const contacts = await this.prisma.supplierContact.findMany({
      where: { supplierId },
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }],
    });
    return { data: contacts };
  }

  async createContact(
    actor: AuthenticatedUser,
    supplierId: string,
    dto: SupplierContactDto,
    meta: RequestMeta,
  ) {
    await this.findRow(supplierId);
    const row = await this.prisma.$transaction(async (transaction) => {
      if (dto.isPrimary) {
        await transaction.supplierContact.updateMany({
          where: { supplierId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      return transaction.supplierContact.create({
        data: {
          supplierId,
          name: dto.name,
          position: dto.position || null,
          phone: dto.phone || null,
          email: dto.email?.toLowerCase() || null,
          isPrimary: dto.isPrimary ?? false,
        },
      });
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.supplierContactCreated,
      entityType: ENTITY_TYPES.supplierContact,
      entityId: row.id,
      afterData: row,
      ...meta,
    });
    return row;
  }

  async updateContact(
    actor: AuthenticatedUser,
    supplierId: string,
    contactId: string,
    dto: UpdateSupplierContactDto,
    meta: RequestMeta,
  ) {
    const before = await this.prisma.supplierContact.findFirst({
      where: { id: contactId, supplierId },
    });
    if (!before) {
      throw new NotFoundError('SUPPLIER_CONTACT_NOT_FOUND', 'El contacto no existe.');
    }
    const row = await this.prisma.$transaction(async (transaction) => {
      if (dto.isPrimary === true) {
        await transaction.supplierContact.updateMany({
          where: { supplierId, isPrimary: true, id: { not: contactId } },
          data: { isPrimary: false },
        });
      }
      return transaction.supplierContact.update({
        where: { id: contactId },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.position === undefined ? {} : { position: dto.position || null }),
          ...(dto.phone === undefined ? {} : { phone: dto.phone || null }),
          ...(dto.email === undefined ? {} : { email: dto.email?.toLowerCase() || null }),
          ...(dto.isPrimary === undefined ? {} : { isPrimary: dto.isPrimary }),
        },
      });
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.supplierContactUpdated,
      entityType: ENTITY_TYPES.supplierContact,
      entityId: contactId,
      beforeData: before,
      afterData: row,
      ...meta,
    });
    return row;
  }

  async deleteContact(
    actor: AuthenticatedUser,
    supplierId: string,
    contactId: string,
    meta: RequestMeta,
  ) {
    const before = await this.prisma.supplierContact.findFirst({
      where: { id: contactId, supplierId },
    });
    if (!before) {
      throw new NotFoundError('SUPPLIER_CONTACT_NOT_FOUND', 'El contacto no existe.');
    }
    await this.prisma.supplierContact.delete({ where: { id: contactId } });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.supplierContactDeleted,
      entityType: ENTITY_TYPES.supplierContact,
      entityId: contactId,
      beforeData: before,
      ...meta,
    });
    return { deleted: true };
  }

  async history(supplierId: string) {
    const supplier = await this.findRow(supplierId);
    const contactIds = supplier.contacts.map((contact) => contact.id);
    const audit = await this.prisma.auditLog.findMany({
      where: {
        OR: [
          { entityType: ENTITY_TYPES.supplier, entityId: supplierId },
          ...(contactIds.length > 0
            ? [{ entityType: ENTITY_TYPES.supplierContact, entityId: { in: contactIds } }]
            : []),
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        actor: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    return {
      supplier: this.toView(supplier),
      // El historial documental se completa en la Fase 4 (compras).
      documents: [] as Array<{ id: string; type: string; date: string; total: number }>,
      audit,
    };
  }

  private async findRow(id: string): Promise<SupplierRow> {
    const row = await this.prisma.supplier.findFirst({
      where: { id, deletedAt: null },
      include: supplierInclude,
    });
    if (!row) throw new NotFoundError('SUPPLIER_NOT_FOUND', 'El proveedor no existe.');
    return row;
  }

  private async assertTaxIdAvailable(taxId: string | undefined): Promise<void> {
    if (!taxId) return;
    const existing = await this.prisma.supplier.findUnique({ where: { taxId } });
    if (existing) {
      throw new ConflictError('SUPPLIER_TAX_ID_EXISTS', 'El NIT ya está registrado.');
    }
  }

  private toView(row: SupplierRow) {
    return {
      id: row.id,
      legalName: row.legalName,
      taxId: row.taxId,
      country: row.country,
      address: row.address,
      phone: row.phone,
      email: row.email,
      website: row.website,
      status: row.status,
      notes: row.notes,
      contacts: row.contacts,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
