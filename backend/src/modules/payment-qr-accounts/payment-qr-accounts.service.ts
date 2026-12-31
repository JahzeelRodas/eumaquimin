import { Injectable } from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';

import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';

import {
  CreatePaymentQrAccountDto,
  ListPaymentQrAccountsQueryDto,
  UpdatePaymentQrAccountDto,
} from './dto/payment-qr-account.dto';

@Injectable()
export class PaymentQrAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private toView(
    row: Prisma.PaymentQrAccountGetPayload<Record<string, never>>,
    totals?: { totalAmount: number; paymentsCount: number },
    assignedSellersCount?: number,
  ) {
    return {
      id: row.id,
      code: row.code,
      label: row.label,
      holderName: row.holderName,
      bankName: row.bankName,
      accountNumber: row.accountNumber,
      phone: row.phone,
      qrImageUrl: row.qrImageUrl,
      qrPayload: row.qrPayload,
      isActive: row.isActive,
      sortOrder: row.sortOrder,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      totalAmount: totals?.totalAmount ?? 0,
      paymentsCount: totals?.paymentsCount ?? 0,
      assignedSellersCount: assignedSellersCount ?? 0,
    };
  }

  async list(query: ListPaymentQrAccountsQueryDto) {
    const where: Prisma.PaymentQrAccountWhereInput = query.includeInactive
      ? {}
      : { isActive: true };

    const [rows, totals, sellerCounts] = await Promise.all([
      this.prisma.paymentQrAccount.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.salesOrderPayment.groupBy({
        by: ['qrAccountId'],
        where: {
          paymentMethod: PaymentMethod.QR,
          qrAccountId: { not: null },
          salesOrder: { status: 'CONFIRMED' },
        },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.seller.groupBy({
        by: ['assignedQrAccountId'],
        where: { assignedQrAccountId: { not: null } },
        _count: { _all: true },
      }),
    ]);

    const totalByAccount = new Map(
      totals.map((row) => [
        row.qrAccountId as string,
        {
          totalAmount: Number(row._sum.amount ?? 0),
          paymentsCount: row._count._all,
        },
      ]),
    );
    const sellersByAccount = new Map(
      sellerCounts.map((row) => [row.assignedQrAccountId as string, row._count._all]),
    );

    return rows.map((row) =>
      this.toView(row, totalByAccount.get(row.id), sellersByAccount.get(row.id) ?? 0),
    );
  }

  private async assertCodeAvailable(code: string, excludeId?: string) {
    const existing = await this.prisma.paymentQrAccount.findFirst({
      where: {
        code: { equals: code.trim(), mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictError(
        'QR_ACCOUNT_CODE_DUPLICATE',
        `Ya existe una cuenta QR con el código ${code.trim()}.`,
      );
    }
  }

  async create(
    user: AuthenticatedUser,
    dto: CreatePaymentQrAccountDto,
    meta: RequestMeta,
  ) {
    await this.assertCodeAvailable(dto.code);

    const row = await this.prisma.paymentQrAccount.create({
      data: {
        code: dto.code.trim(),
        label: dto.label.trim(),
        holderName: dto.holderName.trim(),
        bankName: dto.bankName ?? null,
        accountNumber: dto.accountNumber ?? null,
        phone: dto.phone ?? null,
        qrImageUrl: dto.qrImageUrl ?? null,
        qrPayload: dto.qrPayload ?? null,
        isActive: dto.isActive ?? true,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'PAYMENT_QR_ACCOUNT_CREATED',
      entityType: 'payment_qr_account',
      entityId: row.id,
      afterData: this.toView(row),
      ...meta,
    });

    return this.toView(row);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdatePaymentQrAccountDto,
    meta: RequestMeta,
  ) {
    const before = await this.prisma.paymentQrAccount.findUnique({ where: { id } });
    if (!before) {
      throw new NotFoundError('QR_ACCOUNT_NOT_FOUND', 'La cuenta QR no existe.');
    }
    if (dto.code !== undefined) {
      await this.assertCodeAvailable(dto.code, id);
    }

    const row = await this.prisma.paymentQrAccount.update({
      where: { id },
      data: {
        ...(dto.code !== undefined ? { code: dto.code.trim() } : {}),
        ...(dto.label !== undefined ? { label: dto.label.trim() } : {}),
        ...(dto.holderName !== undefined ? { holderName: dto.holderName.trim() } : {}),
        ...(dto.bankName !== undefined ? { bankName: dto.bankName } : {}),
        ...(dto.accountNumber !== undefined ? { accountNumber: dto.accountNumber } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.qrImageUrl !== undefined ? { qrImageUrl: dto.qrImageUrl } : {}),
        ...(dto.qrPayload !== undefined ? { qrPayload: dto.qrPayload } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'PAYMENT_QR_ACCOUNT_UPDATED',
      entityType: 'payment_qr_account',
      entityId: id,
      beforeData: this.toView(before),
      afterData: this.toView(row),
      ...meta,
    });

    return this.toView(row);
  }

  /** Valida que una cuenta QR exista y esté activa (para asignarla/usarla al cobrar). */
  async assertUsableQrAccount(tx: Prisma.TransactionClient | PrismaService, qrAccountId: string) {
    const account = await tx.paymentQrAccount.findUnique({
      where: { id: qrAccountId },
    });
    if (!account) {
      throw new BusinessRuleError('QR_ACCOUNT_NOT_FOUND', 'La cuenta QR destino no existe.');
    }
    if (!account.isActive) {
      throw new BusinessRuleError(
        'QR_ACCOUNT_INACTIVE',
        `La cuenta QR ${account.code} está inactiva. Seleccione otra cuenta QR.`,
      );
    }
    return account;
  }
}
