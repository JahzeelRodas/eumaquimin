import { ConfigService } from '@nestjs/config';

import type { RequestMeta } from '../../common/utils/request-meta.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';

import {
  localDateString,
  SellerAttendanceService,
} from './seller-attendance.service';

const sellerId = '11111111-1111-1111-1111-111111111111';
const code = 'VEN-001';
const user = { id: '22222222-2222-2222-2222-222222222222' } as AuthenticatedUser;
const meta = {
  ip: '127.0.0.1',
  userAgent: 'jest',
  requestId: 'req-1',
} as unknown as RequestMeta;

const sellerRow = {
  id: sellerId,
  code,
  monthlySalary: 3000,
  targetWorkingDays: 20,
  isActive: true,
  user: { id: 'u1', firstName: 'Ana', lastName: 'Pérez', email: 'ana@test.bo' },
  employee: null,
  branches: [],
};

function makeService(prisma: Record<string, unknown>) {
  const config = {
    get: (key: string) =>
      key === 'JWT_SECRET' ? 'test-secret' : 'America/La_Paz',
  } as unknown as ConfigService;
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new SellerAttendanceService(
    prisma as never,
    audit as never,
    config,
  );
  return { service, audit };
}

describe('SellerAttendanceService QR', () => {
  it('localDateString usa la zona configurada', () => {
    // 2026-12-31T02:00Z sigue siendo 30/12 en America/La_Paz (UTC-4).
    expect(localDateString(new Date('2026-12-31T02:00:00Z'), 'America/La_Paz')).toBe(
      '2026-12-30',
    );
    expect(localDateString(new Date('2026-12-31T12:00:00Z'), 'America/La_Paz')).toBe(
      '2026-12-31',
    );
  });

  it('escaneo válido registra asistencia PRESENTE del día actual con método QR', async () => {
    const { service } = makeService({});
    const credential = service['toCredential'](sellerRow as never);

    const upsert = jest.fn().mockImplementation(async (args: unknown) => ({
      id: 'att-1',
      ...(args as { create: Record<string, unknown> }).create,
    }));
    const prisma = {
      seller: { findUnique: jest.fn().mockResolvedValue(sellerRow) },
      sellerAttendanceRecord: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert,
      },
    };
    const { service: svc } = makeService(prisma);
    const now = new Date('2026-12-31T12:00:00.000Z');

    const result = await svc.scanAttendance(
      user,
      { qrPayload: credential.qrPayload },
      meta,
      now,
    );

    expect(result.alreadyRegistered).toBe(false);
    expect(result.date).toBe('2026-12-31');
    expect(result.seller.code).toBe(code);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          sellerId,
          date: '2026-12-31',
          status: 'PRESENT',
          method: 'QR',
          checkedInAt: now,
        }),
      }),
    );
  });

  it('rechaza un QR con firma alterada', async () => {
    const prisma = {
      seller: { findUnique: jest.fn() },
      sellerAttendanceRecord: { findUnique: jest.fn(), upsert: jest.fn() },
    };
    const { service: svc } = makeService(prisma);
    const { service } = makeService({});
    const credential = service['toCredential'](sellerRow as never);
    const tampered = credential.qrPayload.replace(/.$/, 'x');

    await expect(
      svc.scanAttendance(user, { qrPayload: tampered }, meta),
    ).rejects.toThrow('firma');
    expect(prisma.seller.findUnique).not.toHaveBeenCalled();
  });

  it('un segundo escaneo el mismo día no duplica el registro', async () => {
    const existing = {
      id: 'att-1',
      sellerId,
      date: '2026-12-31',
      status: 'PRESENT',
      method: 'QR',
      checkedInAt: new Date('2026-12-31T12:00:00.000Z'),
    };
    const prisma = {
      seller: { findUnique: jest.fn().mockResolvedValue(sellerRow) },
      sellerAttendanceRecord: {
        findUnique: jest.fn().mockResolvedValue(existing),
        upsert: jest.fn(),
      },
    };
    const { service: svc } = makeService(prisma);
    const { service } = makeService({});
    const credential = service['toCredential'](sellerRow as never);

    const result = await svc.scanAttendance(
      user,
      { qrPayload: credential.qrPayload },
      meta,
      new Date('2026-12-31T15:00:00.000Z'),
    );

    expect(result.alreadyRegistered).toBe(true);
    expect(result.record).toBe(existing);
    expect(prisma.sellerAttendanceRecord.upsert).not.toHaveBeenCalled();
  });

  it('acepta el código del vendedor como respaldo manual del escaneo', async () => {
    const prisma = {
      seller: { findFirst: jest.fn().mockResolvedValue(sellerRow) },
      sellerAttendanceRecord: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockImplementation(async (args: unknown) => ({
          id: 'att-2',
          ...(args as { create: Record<string, unknown> }).create,
        })),
      },
    };
    const { service: svc } = makeService(prisma);

    const result = await svc.scanAttendance(
      user,
      { qrPayload: code },
      meta,
      new Date('2026-12-31T12:00:00.000Z'),
    );

    expect(result.seller.id).toBe(sellerId);
    expect(result.alreadyRegistered).toBe(false);
  });
});
