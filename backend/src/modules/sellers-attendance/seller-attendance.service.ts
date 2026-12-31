import { createHmac, timingSafeEqual } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AttendanceMethod,
  AttendanceStatus,
  PaymentMethod,
  PayoutPeriodType,
  Prisma,
} from '@prisma/client';

import { APP_CONFIG_KEYS } from '../../config/app.config';
import { createExcelExport } from '../../common/excel/excel-export.util';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import { buildPaginatedResult } from '../../common/dto/pagination-query.dto';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';

import {
  AttendanceStatusDto,
  CreateSellerPayoutDto,
  PaymentMethodTypeDto,
  PayoutPeriodTypeDto,
  SaveSellerAttendanceDto,
  ScanSellerAttendanceDto,
  SellerAttendanceQueryDto,
  SellerPayoutsQueryDto,
} from './dto/seller-attendance.dto';

export const ATTENDANCE_QR_PREFIX = 'EUMATT1';

/** Fecha local (YYYY-MM-DD) de un instante en la zona horaria configurada. */
export function localDateString(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const credentialSellerInclude = {
  user: { select: { id: true, firstName: true, lastName: true, email: true } },
  employee: {
    select: {
      id: true,
      code: true,
      firstName: true,
      lastName: true,
      position: true,
      department: true,
      documentType: true,
      documentNumber: true,
      phone: true,
      branchId: true,
      branch: { select: { id: true, code: true, name: true } },
    },
  },
  branches: {
    include: { branch: { select: { id: true, code: true, name: true } } },
  },
} satisfies Prisma.SellerInclude;

type CredentialSellerRow = Prisma.SellerGetPayload<{
  include: typeof credentialSellerInclude;
}>;

@Injectable()
export class SellerAttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private timeZone(): string {
    return this.config.get<string>(APP_CONFIG_KEYS.timezone) ?? 'America/La_Paz';
  }

  private credentialSecret(): string {
    const secret = this.config.get<string>(APP_CONFIG_KEYS.jwtSecret);
    if (!secret) {
      throw new BusinessRuleError(
        'ATTENDANCE_QR_SECRET_MISSING',
        'No se pudo firmar la credencial QR: falta JWT_SECRET en el servidor.',
      );
    }
    return secret;
  }

  private signCredential(sellerId: string, code: string): string {
    const signature = createHmac('sha256', this.credentialSecret())
      .update(`${ATTENDANCE_QR_PREFIX}|${sellerId}|${code}`)
      .digest('base64url');
    return `${ATTENDANCE_QR_PREFIX}.${sellerId}.${code}.${signature}`;
  }

  private verifyCredential(payload: string): { sellerId: string; code: string } {
    const parts = payload.split('.');
    if (parts.length < 4 || parts[0] !== ATTENDANCE_QR_PREFIX) {
      throw new BusinessRuleError(
        'INVALID_ATTENDANCE_QR',
        'El código QR escaneado no es una credencial de asistencia válida.',
      );
    }
    const sellerId = parts[1] ?? '';
    const signature = parts[parts.length - 1] ?? '';
    const code = parts.slice(2, -1).join('.');
    const expected = createHmac('sha256', this.credentialSecret())
      .update(`${ATTENDANCE_QR_PREFIX}|${sellerId}|${code}`)
      .digest('base64url');
    const givenBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expected);
    if (
      givenBuf.length !== expectedBuf.length ||
      !timingSafeEqual(givenBuf, expectedBuf)
    ) {
      throw new BusinessRuleError(
        'INVALID_ATTENDANCE_QR_SIGNATURE',
        'La firma del QR no es válida. Solicite una nueva credencial al administrador.',
      );
    }
    return { sellerId, code };
  }

  private toCredential(row: CredentialSellerRow) {
    const fullName =
      [row.employee?.firstName ?? row.user.firstName, row.employee?.lastName ?? row.user.lastName]
        .filter(Boolean)
        .join(' ')
        .trim() || row.code;
    const branch =
      row.employee?.branch ??
      row.branches[0]?.branch ??
      null;
    return {
      sellerId: row.id,
      code: row.code,
      fullName,
      position: row.employee?.position ?? 'Vendedor',
      department: row.employee?.department ?? null,
      documentType: row.employee?.documentType ?? null,
      documentNumber: row.employee?.documentNumber ?? null,
      phone: row.employee?.phone ?? null,
      email: row.user.email ?? null,
      employeeCode: row.employee?.code ?? null,
      branch: branch ? { id: branch.id, code: branch.code, name: branch.name } : null,
      isActive: row.isActive,
      qrPayload: this.signCredential(row.id, row.code),
    };
  }

  async getCredential(sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      include: credentialSellerInclude,
    });
    if (!seller) {
      throw new NotFoundError('SELLER_NOT_FOUND', 'El vendedor no existe.');
    }
    return this.toCredential(seller);
  }

  async listCredentials() {
    const sellers = await this.prisma.seller.findMany({
      include: credentialSellerInclude,
      orderBy: { code: 'asc' },
    });
    return sellers.map((row) => this.toCredential(row));
  }

  async scanAttendance(
    user: AuthenticatedUser,
    dto: ScanSellerAttendanceDto,
    meta: RequestMeta,
    now: Date = new Date(),
  ) {
    const payload = dto.qrPayload.trim();
    let seller: CredentialSellerRow | null;

    if (payload.startsWith(`${ATTENDANCE_QR_PREFIX}.`)) {
      const { sellerId, code } = this.verifyCredential(payload);
      seller = await this.prisma.seller.findUnique({
        where: { id: sellerId },
        include: credentialSellerInclude,
      });
      if (seller && seller.code !== code) seller = null;
    } else {
      // Respaldo: el administrador escribe/pega el código del vendedor.
      seller = await this.prisma.seller.findFirst({
        where: { code: { equals: payload, mode: 'insensitive' } },
        include: credentialSellerInclude,
      });
    }

    if (!seller) {
      throw new NotFoundError(
        'SELLER_NOT_FOUND',
        'No se encontró al vendedor de la credencial escaneada.',
      );
    }
    if (!seller.isActive) {
      throw new BusinessRuleError(
        'SELLER_INACTIVE',
        `El vendedor ${seller.code} está inactivo y no puede registrar asistencia.`,
      );
    }

    const timeZone = this.timeZone();
    const date = localDateString(now, timeZone);
    const month = date.slice(0, 7);
    const weekday = new Intl.DateTimeFormat('es-BO', {
      timeZone,
      weekday: 'long',
    }).format(now);
    const dayLabel = `Hoy (${weekday.charAt(0).toUpperCase()}${weekday.slice(1)})`;
    const targetWorkingDays = seller.targetWorkingDays || 20;

    const existing = await this.prisma.sellerAttendanceRecord.findUnique({
      where: { sellerId_date: { sellerId: seller.id, date } },
    });

    const alreadyRegistered =
      existing?.status === AttendanceStatus.PRESENT &&
      existing.method === AttendanceMethod.QR;

    const record = alreadyRegistered
      ? existing
      : await this.prisma.sellerAttendanceRecord.upsert({
          where: { sellerId_date: { sellerId: seller.id, date } },
          update: {
            status: AttendanceStatus.PRESENT,
            workedWeight: new Prisma.Decimal(1),
            method: AttendanceMethod.QR,
            checkedInAt: existing?.checkedInAt ?? now,
            dayLabel,
            month,
            targetWorkingDays,
            createdByUserId: user.id,
          },
          create: {
            sellerId: seller.id,
            date,
            month,
            dayLabel,
            status: AttendanceStatus.PRESENT,
            workedWeight: new Prisma.Decimal(1),
            method: AttendanceMethod.QR,
            checkedInAt: now,
            notes: 'Registro por escaneo de QR',
            targetWorkingDays,
            createdByUserId: user.id,
          },
        });

    await this.recordAudit(
      user,
      alreadyRegistered
        ? 'SELLER_ATTENDANCE_QR_DUPLICATE_SCAN'
        : 'SELLER_ATTENDANCE_QR_RECORDED',
      'seller_attendance_record',
      record.id,
      null,
      {
        sellerId: seller.id,
        sellerCode: seller.code,
        date,
        checkedInAt: (record.checkedInAt ?? now).toISOString(),
        alreadyRegistered,
      },
      meta,
    );

    return {
      seller: {
        id: seller.id,
        code: seller.code,
        fullName: this.toCredential(seller).fullName,
        position: seller.employee?.position ?? 'Vendedor',
        isActive: seller.isActive,
      },
      record,
      date,
      month,
      timeZone,
      checkedInAt: record.checkedInAt ?? now,
      alreadyRegistered,
    };
  }

  private mapStatus(status: AttendanceStatusDto): AttendanceStatus {
    switch (status) {
      case AttendanceStatusDto.ABSENT:
        return AttendanceStatus.ABSENT;
      case AttendanceStatusDto.HALF_DAY:
        return AttendanceStatus.HALF_DAY;
      case AttendanceStatusDto.JUSTIFIED:
        return AttendanceStatus.JUSTIFIED;
      case AttendanceStatusDto.PRESENT:
      default:
        return AttendanceStatus.PRESENT;
    }
  }

  private mapPeriodType(periodType?: PayoutPeriodTypeDto): PayoutPeriodType {
    switch (periodType) {
      case PayoutPeriodTypeDto.DAY:
        return PayoutPeriodType.DAY;
      case PayoutPeriodTypeDto.WEEK:
        return PayoutPeriodType.WEEK;
      case PayoutPeriodTypeDto.CUSTOM:
        return PayoutPeriodType.CUSTOM;
      case PayoutPeriodTypeDto.MONTH:
      default:
        return PayoutPeriodType.MONTH;
    }
  }

  private mapPaymentMethod(paymentMethod: PaymentMethodTypeDto): PaymentMethod {
    switch (paymentMethod) {
      case PaymentMethodTypeDto.QR:
        return PaymentMethod.QR;
      case PaymentMethodTypeDto.TRANSFER:
        return PaymentMethod.TRANSFER;
      case PaymentMethodTypeDto.CASH:
      default:
        return PaymentMethod.CASH;
    }
  }

  private async assertSellerExists(sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: {
        id: true,
        code: true,
        monthlySalary: true,
        targetWorkingDays: true,
        isActive: true,
      },
    });

    if (!seller) {
      throw new NotFoundError(
        'SELLER_NOT_FOUND',
        'El vendedor no existe.',
      );
    }

    return seller;
  }

  async saveAttendance(
    user: AuthenticatedUser,
    dto: SaveSellerAttendanceDto,
    meta: RequestMeta,
  ) {
    const seller = await this.assertSellerExists(dto.sellerId);

    if (!dto.records || dto.records.length === 0) {
      throw new ConflictError(
        'ATTENDANCE_RECORDS_REQUIRED',
        'Debe enviar al menos un registro de asistencia.',
      );
    }

    const mismatched = dto.records.find((r) => !r.date.startsWith(dto.month));
    if (mismatched) {
      throw new ConflictError(
        'ATTENDANCE_MONTH_MISMATCH',
        `La fecha ${mismatched.date} no pertenece al mes ${dto.month}. Ajuste el período antes de guardar.`,
      );
    }

    const targetWorkingDays =
      dto.targetWorkingDays && dto.targetWorkingDays > 0
        ? dto.targetWorkingDays
        : seller.targetWorkingDays || 20;

    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.records) {
        const monthFromDate = item.date.slice(0, 7);
        const weight =
          item.status === AttendanceStatusDto.ABSENT
            ? 0
            : item.status === AttendanceStatusDto.HALF_DAY
              ? 0.5
              : 1;

        await tx.sellerAttendanceRecord.upsert({
          where: {
            sellerId_date: {
              sellerId: dto.sellerId,
              date: item.date,
            },
          },
          update: {
            month: monthFromDate || dto.month,
            dayLabel: item.dayLabel ?? null,
            status: this.mapStatus(item.status),
            workedWeight: new Prisma.Decimal(weight),
            method: AttendanceMethod.MANUAL,
            checkedInAt: item.status === AttendanceStatusDto.PRESENT ? (item.date === localDateString(new Date(), this.timeZone()) ? new Date() : null) : null,
            notes: item.notes ?? null,
            targetWorkingDays,
            createdByUserId: user.id,
          },
          create: {
            sellerId: dto.sellerId,
            date: item.date,
            month: monthFromDate || dto.month,
            dayLabel: item.dayLabel ?? null,
            status: this.mapStatus(item.status),
            workedWeight: new Prisma.Decimal(weight),
            method: AttendanceMethod.MANUAL,
            checkedInAt: item.status === AttendanceStatusDto.PRESENT ? (item.date === localDateString(new Date(), this.timeZone()) ? new Date() : null) : null,
            notes: item.notes ?? null,
            targetWorkingDays,
            createdByUserId: user.id,
          },
        });
      }
    });

    const summary = await this.getMonthlySummary(
      {
        sellerId: dto.sellerId,
        month: dto.month,
        targetWorkingDays,
      },
      Number(seller.monthlySalary ?? 0),
    );

    await this.recordAudit(
      user,
      'SELLER_ATTENDANCE_SAVED',
      'seller_attendance_record',
      `${dto.sellerId}:${dto.month}`,
      null,
      {
        sellerId: dto.sellerId,
        month: dto.month,
        targetWorkingDays,
        recordsCount: dto.records.length,
      },
      meta,
    );

    return summary;
  }

  async getMonthlySummary(
    query: SellerAttendanceQueryDto,
    monthlySalaryParam = 0,
  ) {
    const seller = await this.assertSellerExists(query.sellerId);

    const records = await this.prisma.sellerAttendanceRecord.findMany({
      where: {
        sellerId: query.sellerId,
        month: query.month,
      },
      orderBy: { date: 'asc' },
    });

    const targetWorkingDays =
      query.targetWorkingDays && query.targetWorkingDays > 0
        ? query.targetWorkingDays
        : records[0]?.targetWorkingDays ?? seller.targetWorkingDays ?? 20;

    const monthlySalary =
      monthlySalaryParam > 0
        ? monthlySalaryParam
        : Number(seller.monthlySalary ?? 0);

    const daysAbsent = records.filter(
      (r) => r.status === AttendanceStatus.ABSENT,
    ).length;
    const halfDays = records.filter(
      (r) => r.status === AttendanceStatus.HALF_DAY,
    ).length;
    const justifiedDays = records.filter(
      (r) => r.status === AttendanceStatus.JUSTIFIED,
    ).length;

    const deductedDays = Math.min(targetWorkingDays, daysAbsent + halfDays * 0.5);
    const daysWorked = Math.max(0, targetWorkingDays - deductedDays);
    const dailyRate = monthlySalary > 0 ? monthlySalary / targetWorkingDays : 0;
    const deductionAmount = this.roundMoney(deductedDays * dailyRate);
    const netSalaryAmount = Math.max(
      0,
      this.roundMoney(monthlySalary - deductionAmount),
    );

    return {
      sellerId: query.sellerId,
      month: query.month,
      targetWorkingDays,
      daysWorked,
      daysAbsent,
      halfDays,
      justifiedDays,
      dailyRate: this.roundMoney(dailyRate),
      deductionAmount,
      netSalaryAmount,
      records,
    };
  }

  async createPayout(
    user: AuthenticatedUser,
    dto: CreateSellerPayoutDto,
    meta: RequestMeta,
  ) {
    const seller = await this.assertSellerExists(dto.sellerId);

    const targetWorkingDays =
      dto.targetWorkingDays && dto.targetWorkingDays > 0
        ? dto.targetWorkingDays
        : seller.targetWorkingDays || 20;

    const dailyRate = this.roundMoney(dto.monthlySalary / targetWorkingDays);
    const month =
      dto.month ?? (dto.anchorDate ? dto.anchorDate.slice(0, 7) : '2026-12');

    const summary = await this.getMonthlySummary(
      {
        sellerId: dto.sellerId,
        month,
        targetWorkingDays,
      },
      dto.monthlySalary,
    );

    const daysAbsent =
      typeof dto.daysAbsent === 'number' ? dto.daysAbsent : summary.daysAbsent;
    const daysWorked =
      typeof dto.daysWorked === 'number' ? dto.daysWorked : summary.daysWorked;
    const deductedDays = Math.max(0, targetWorkingDays - daysWorked);
    const deductionAmount =
      typeof dto.deductionAmount === 'number'
        ? this.roundMoney(dto.deductionAmount)
        : this.roundMoney(deductedDays * dailyRate);
    const netSalaryAmount =
      typeof dto.netSalaryAmount === 'number'
        ? this.roundMoney(dto.netSalaryAmount)
        : Math.max(0, this.roundMoney(dto.monthlySalary - deductionAmount));

    const code = `LIQ-${Date.now().toString().slice(-6)}`;
    const anchor = dto.anchorDate
      ? new Date(`${dto.anchorDate}T00:00:00.000Z`)
      : new Date();

    const row = await this.prisma.sellerSalaryPayout.create({
      data: {
        code,
        sellerId: dto.sellerId,
        periodType: this.mapPeriodType(dto.periodType),
        periodStart: new Date(
          Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1),
        ),
        periodEnd: anchor,
        monthlySalary: new Prisma.Decimal(dto.monthlySalary).toDecimalPlaces(2),
        targetWorkingDays,
        daysWorked: new Prisma.Decimal(daysWorked),
        daysAbsent: new Prisma.Decimal(daysAbsent),
        dailyRate: new Prisma.Decimal(dailyRate).toDecimalPlaces(2),
        deductionAmount: new Prisma.Decimal(deductionAmount).toDecimalPlaces(2),
        netSalaryAmount: new Prisma.Decimal(netSalaryAmount).toDecimalPlaces(2),
        paymentMethod: this.mapPaymentMethod(dto.paymentMethod),
        reference: dto.reference ?? null,
        notes: dto.notes ?? null,
        createdByUserId: user.id,
      },
    });

    await this.recordAudit(
      user,
      'SELLER_SALARY_PAYOUT_CREATED',
      'seller_salary_payout',
      row.id,
      null,
      row,
      meta,
    );

    return row;
  }

  async listPayouts(query: SellerPayoutsQueryDto) {
    const where: Prisma.SellerSalaryPayoutWhereInput = query.sellerId
      ? { sellerId: query.sellerId }
      : {};

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.sellerSalaryPayout.findMany({
        where,
        include: {
          seller: {
            include: {
              user: { select: { id: true, firstName: true, lastName: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.sellerSalaryPayout.count({ where }),
    ]);

    return buildPaginatedResult(rows, total, query.page, query.pageSize);
  }

  async exportSalaryPayouts(query: SellerPayoutsQueryDto) {
    const where: Prisma.SellerSalaryPayoutWhereInput = query.sellerId
      ? { sellerId: query.sellerId }
      : {};
    const rows = await this.prisma.sellerSalaryPayout.findMany({
      where,
      include: {
        seller: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return createExcelExport('sueldos-vendedores', {
      worksheetName: 'Sueldos',
      title: 'Liquidaciones de sueldo a vendedores',
      totalLabel: `TOTAL (${rows.length} liquidaciones)`,
      columns: [
        { header: 'Código', value: (r) => r.code, width: 16 },
        {
          header: 'Vendedor',
          value: (r) =>
            `${r.seller?.code ?? ''} ${r.seller?.user?.firstName ?? ''} ${r.seller?.user?.lastName ?? ''}`.trim(),
          width: 32,
        },
        { header: 'Fecha pago', value: (r) => r.createdAt, width: 18, format: 'datetime' },
        { header: 'Sueldo base (Bs)', value: (r) => Number(r.monthlySalary), width: 16, format: 'number' },
        { header: 'Días trabajados', value: (r) => Number(r.daysWorked), width: 16, format: 'number' },
        { header: 'Días base', value: (r) => r.targetWorkingDays, width: 12, format: 'integer' },
        { header: 'Descuento (Bs)', value: (r) => Number(r.deductionAmount), width: 16, format: 'number' },
        { header: 'Neto pagado (Bs)', value: (r) => Number(r.netSalaryAmount), width: 18, format: 'number' },
        { header: 'Método', value: (r) => r.paymentMethod, width: 14 },
        { header: 'Referencia', value: (r) => r.reference ?? '', width: 20 },
      ],
      rows,
    });
  }

  async getPayoutById(id: string) {
    const payout = await this.prisma.sellerSalaryPayout.findUnique({
      where: { id },
      include: {
        seller: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    if (!payout) {
      throw new NotFoundError(
        'SELLER_SALARY_PAYOUT_NOT_FOUND',
        `Pago ${id} no encontrado.`,
      );
    }

    return payout;
  }

  private async recordAudit(
    user: AuthenticatedUser,
    action: string,
    entityType: string,
    entityId: string,
    beforeData: unknown,
    afterData: unknown,
    meta: RequestMeta,
  ) {
    await this.audit.record({
      actorUserId: user.id,
      action,
      entityType,
      entityId,
      beforeData: beforeData as Prisma.InputJsonValue | undefined,
      afterData: afterData as Prisma.InputJsonValue | undefined,
      ...meta,
    });
  }
}
