import { Injectable } from '@nestjs/common';
import { Prisma, type CustomerType, type PartyStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PHASE2_AUDIT_ACTIONS, ENTITY_TYPES } from '../../common/constants/metadata.constants';
import {
  ConflictError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import { buildPaginatedResult, type PaginatedResult } from '../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import {
  createExcelExport,
  exportSubtitle,
  statusLabel,
  type ExcelExportResult,
} from '../../common/excel/excel-export.util';
import type {
  CreateCustomerDto,
  CustomerContactDto,
  CustomerQueryDto,
  UpdateCustomerContactDto,
  UpdateCustomerDto,
} from './dto/customer.dto';

const customerInclude = {
  contacts: { orderBy: [{ isPrimary: 'desc' as const }, { name: 'asc' as const }] },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.CustomerInclude;

type CustomerRow = Prisma.CustomerGetPayload<{ include: typeof customerInclude }>;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: CustomerQueryDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.CustomerWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.search
        ? {
            OR: [
              { legalName: { contains: query.search, mode: 'insensitive' } },
              { tradeName: { contains: query.search, mode: 'insensitive' } },
              { taxId: { contains: query.search, mode: 'insensitive' } },
              { documentNumber: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        include: customerInclude,
        orderBy: { legalName: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async exportCustomers(query: CustomerQueryDto): Promise<ExcelExportResult> {
    const where: Prisma.CustomerWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.search
        ? {
            OR: [
              { legalName: { contains: query.search, mode: 'insensitive' } },
              { tradeName: { contains: query.search, mode: 'insensitive' } },
              { taxId: { contains: query.search, mode: 'insensitive' } },
              { documentNumber: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.customer.findMany({
      where,
      include: customerInclude,
      orderBy: { legalName: 'asc' },
    });
    const items = rows.map((row) => this.toView(row));
    const filters = [
      query.search ? `Búsqueda: "${query.search}"` : '',
      query.status ? `Estado: ${statusLabel(query.status)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return createExcelExport('clientes', {
      worksheetName: 'Clientes',
      title: 'Reporte de clientes',
      subtitle: exportSubtitle(filters || undefined),
      totalLabel: `TOTAL (${items.length} clientes)`,
      columns: [
        { header: 'Razón social', value: (row) => row.legalName, width: 32 },
        { header: 'Nombre comercial', value: (row) => row.tradeName ?? '', width: 28 },
        { header: 'Tipo', value: (row) => row.type, width: 12 },
        { header: 'NIT', value: (row) => row.taxId ?? '', width: 16 },
        { header: 'Tipo documento', value: (row) => row.documentType ?? '', width: 14 },
        { header: 'Nro documento', value: (row) => row.documentNumber ?? '', width: 16 },
        { header: 'Teléfono', value: (row) => row.phone ?? '', width: 16 },
        { header: 'Correo', value: (row) => row.email ?? '', width: 28 },
        { header: 'Dirección', value: (row) => row.address ?? '', width: 34 },
        {
          header: 'Contacto principal',
          value: (row) => {
            const contact = row.contacts.find((item) => item.isPrimary) ?? row.contacts[0];
            return contact?.name ?? '';
          },
          width: 24,
        },
        {
          header: 'Teléfono contacto',
          value: (row) => {
            const contact = row.contacts.find((item) => item.isPrimary) ?? row.contacts[0];
            return contact?.phone ?? '';
          },
          width: 16,
        },
        {
          header: 'Correo contacto',
          value: (row) => {
            const contact = row.contacts.find((item) => item.isPrimary) ?? row.contacts[0];
            return contact?.email ?? '';
          },
          width: 26,
        },
        { header: 'Estado', value: (row) => statusLabel(row.status), width: 12 },
        { header: 'Notas', value: (row) => row.notes ?? '', width: 34 },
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

  async findById(id: string) {
    return this.toView(await this.findRow(id));
  }

  async create(
    actor: AuthenticatedUser,
    dto: CreateCustomerDto,
    meta: RequestMeta,
  ) {
    await this.assertTaxIdAvailable(dto.taxId);
    const row = await this.prisma.customer.create({
      data: {
        type: dto.type ?? 'COMPANY',
        legalName: dto.legalName,
        tradeName: dto.tradeName || null,
        taxId: dto.taxId || null,
        documentType: dto.documentType || null,
        documentNumber: dto.documentNumber || null,
        phone: dto.phone || null,
        email: dto.email?.toLowerCase() || null,
        address: dto.address || null,
        status: dto.status ?? 'ACTIVE',
        notes: dto.notes || null,
        createdByUserId: actor.id,
      },
      include: customerInclude,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.customerCreated,
      entityType: ENTITY_TYPES.customer,
      entityId: row.id,
      afterData: this.toView(row),
      ...meta,
    });
    return this.toView(row);
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateCustomerDto,
    meta: RequestMeta,
  ) {
    const before = await this.findRow(id);
    if (dto.taxId && dto.taxId !== before.taxId) {
      await this.assertTaxIdAvailable(dto.taxId);
    }
    const row = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.type === undefined ? {} : { type: dto.type }),
        ...(dto.legalName === undefined ? {} : { legalName: dto.legalName }),
        ...(dto.tradeName === undefined ? {} : { tradeName: dto.tradeName || null }),
        ...(dto.taxId === undefined ? {} : { taxId: dto.taxId || null }),
        ...(dto.documentType === undefined
          ? {}
          : { documentType: dto.documentType || null }),
        ...(dto.documentNumber === undefined
          ? {}
          : { documentNumber: dto.documentNumber || null }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone || null }),
        ...(dto.email === undefined ? {} : { email: dto.email?.toLowerCase() || null }),
        ...(dto.address === undefined ? {} : { address: dto.address || null }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes || null }),
      },
      include: customerInclude,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.customerUpdated,
      entityType: ENTITY_TYPES.customer,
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
    const row = await this.prisma.customer.update({
      where: { id },
      data: { status },
      include: customerInclude,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.customerStatusChanged,
      entityType: ENTITY_TYPES.customer,
      entityId: id,
      beforeData: { status: before.status },
      afterData: { status },
      ...meta,
    });
    return this.toView(row);
  }

  async listContacts(customerId: string) {
    await this.findRow(customerId);
    const contacts = await this.prisma.customerContact.findMany({
      where: { customerId },
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }],
    });
    return { data: contacts };
  }

  async createContact(
    actor: AuthenticatedUser,
    customerId: string,
    dto: CustomerContactDto,
    meta: RequestMeta,
  ) {
    await this.findRow(customerId);
    const row = await this.prisma.$transaction(async (transaction) => {
      if (dto.isPrimary) {
        await transaction.customerContact.updateMany({
          where: { customerId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      return transaction.customerContact.create({
        data: {
          customerId,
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
      action: PHASE2_AUDIT_ACTIONS.customerContactCreated,
      entityType: ENTITY_TYPES.customerContact,
      entityId: row.id,
      afterData: row,
      ...meta,
    });
    return row;
  }

  async updateContact(
    actor: AuthenticatedUser,
    customerId: string,
    contactId: string,
    dto: UpdateCustomerContactDto,
    meta: RequestMeta,
  ) {
    const before = await this.prisma.customerContact.findFirst({
      where: { id: contactId, customerId },
    });
    if (!before) {
      throw new NotFoundError('CUSTOMER_CONTACT_NOT_FOUND', 'El contacto no existe.');
    }
    const row = await this.prisma.$transaction(async (transaction) => {
      if (dto.isPrimary === true) {
        await transaction.customerContact.updateMany({
          where: { customerId, isPrimary: true, id: { not: contactId } },
          data: { isPrimary: false },
        });
      }
      return transaction.customerContact.update({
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
      action: PHASE2_AUDIT_ACTIONS.customerContactUpdated,
      entityType: ENTITY_TYPES.customerContact,
      entityId: contactId,
      beforeData: before,
      afterData: row,
      ...meta,
    });
    return row;
  }

  async deleteContact(
    actor: AuthenticatedUser,
    customerId: string,
    contactId: string,
    meta: RequestMeta,
  ) {
    const before = await this.prisma.customerContact.findFirst({
      where: { id: contactId, customerId },
    });
    if (!before) {
      throw new NotFoundError('CUSTOMER_CONTACT_NOT_FOUND', 'El contacto no existe.');
    }
    await this.prisma.customerContact.delete({ where: { id: contactId } });
    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.customerContactDeleted,
      entityType: ENTITY_TYPES.customerContact,
      entityId: contactId,
      beforeData: before,
      ...meta,
    });
    return { deleted: true };
  }

  async history(customerId: string) {
    const customer = await this.findRow(customerId);
    const contactIds = customer.contacts.map((contact) => contact.id);
    const audit = await this.prisma.auditLog.findMany({
      where: {
        OR: [
          { entityType: ENTITY_TYPES.customer, entityId: customerId },
          ...(contactIds.length > 0
            ? [{ entityType: ENTITY_TYPES.customerContact, entityId: { in: contactIds } }]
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
      customer: this.toView(customer),
      // El historial documental se completa en la Fase 5 (cotizaciones/ventas).
      documents: [] as Array<{ id: string; type: string; date: string; total: number }>,
      audit,
    };
  }

  private async findRow(id: string): Promise<CustomerRow> {
    const row = await this.prisma.customer.findFirst({
      where: { id, deletedAt: null },
      include: customerInclude,
    });
    if (!row) throw new NotFoundError('CUSTOMER_NOT_FOUND', 'El cliente no existe.');
    return row;
  }

  private async assertTaxIdAvailable(taxId: string | undefined): Promise<void> {
    if (!taxId) return;
    const existing = await this.prisma.customer.findUnique({ where: { taxId } });
    if (existing) {
      throw new ConflictError('CUSTOMER_TAX_ID_EXISTS', 'El NIT ya está registrado.');
    }
  }

  private toView(row: CustomerRow) {
    return {
      id: row.id,
      type: row.type as CustomerType,
      legalName: row.legalName,
      tradeName: row.tradeName,
      taxId: row.taxId,
      documentType: row.documentType,
      documentNumber: row.documentNumber,
      phone: row.phone,
      email: row.email,
      address: row.address,
      status: row.status,
      notes: row.notes,
      createdBy: row.createdBy,
      contacts: row.contacts,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
