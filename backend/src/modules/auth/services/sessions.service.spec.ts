
import { UnauthorizedError } from '../../../common/exceptions/app-error';
import { PrismaService } from '../../../database/prisma.service';
import { TokenService } from './token.service';
import { SessionsService } from './sessions.service';
import type { Session } from '@prisma/client';

describe('SessionsService', () => {
  let service: SessionsService;

  let prisma: {
    $transaction: jest.Mock;
    session: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
      deleteMany: jest.Mock;
    };
  };

  let transaction: {
    $queryRaw: jest.Mock;
    session: {
      findMany: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
    };
  };

  let tokenService: {
    hashToken: jest.Mock;
  };

  const now = new Date('2026-11-26T12:00:00.000Z');

  const currentSession = {
    id: 'session-current',
    userId: 'user-1',
    familyId: 'family-1',
    refreshTokenHash: 'old-hash',
    status: 'ACTIVE',
    expiresAt: new Date('2026-12-03T12:00:00.000Z'),
    createdAt: new Date('2026-11-20T12:00:00.000Z'),
    updatedAt: now,
    revokedAt: null,
    lastUsedAt: null,
    replacedBySessionId: null,
    ipAddress: null,
    userAgent: null,
  } as unknown as Session;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(now);

    transaction = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'user-1' }]),
      session: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    prisma = {
      $transaction: jest.fn(
        async (callback: (tx: typeof transaction) => unknown) =>
          callback(transaction),
      ),
      session: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
    };

    tokenService = {
      hashToken: jest.fn((token: string) => `hashed:${token}`),
    };

    service = new SessionsService(
      prisma as unknown as PrismaService,
      tokenService as unknown as TokenService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  describe('createSession', () => {
    it('should lock the user before creating a session', async () => {
      const expiresAt = new Date('2026-12-03T12:00:00.000Z');

      const createdSession = {
        ...currentSession,
        id: 'session-new',
        refreshTokenHash: 'hashed:refresh-token',
        expiresAt,
      };

      transaction.session.create.mockResolvedValue(createdSession);

      const result = await service.createSession({
        userId: 'user-1',
        rawRefreshToken: 'refresh-token',
        expiresAt,
        ipAddress: '127.0.0.1',
        userAgent: 'Jest',
        familyId: 'family-1',
        maxSessions: 5,
      });

      expect(tokenService.hashToken).toHaveBeenCalledWith('refresh-token');

      expect(transaction.$queryRaw).toHaveBeenCalledTimes(1);

      expect(
        transaction.$queryRaw.mock.invocationCallOrder[0]!,
      ).toBeLessThan(
        transaction.session.findMany.mock.invocationCallOrder[0]!,
      );

      expect(
        transaction.$queryRaw.mock.invocationCallOrder[0]!,
      ).toBeLessThan(
        transaction.session.create.mock.invocationCallOrder[0]!,
      );

      expect(transaction.session.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          familyId: 'family-1',
          refreshTokenHash: 'hashed:refresh-token',
          expiresAt,
          ipAddress: '127.0.0.1',
          userAgent: 'Jest',
        }),
      });

      expect(result).toEqual(createdSession);

      expect(transaction.session.create.mock.calls[0][0].data)
        .not.toHaveProperty('rawRefreshToken');
    });

    it('should revoke the oldest active sessions when the limit is exceeded', async () => {
      transaction.session.findMany.mockResolvedValue([
        { id: 'oldest-session' },
        { id: 'second-oldest-session' },
        { id: 'newest-session' },
      ]);

      transaction.session.updateMany.mockResolvedValue({ count: 1 });

      transaction.session.create.mockResolvedValue({
        ...currentSession,
        id: 'session-new',
      });

      await service.createSession({
        userId: 'user-1',
        rawRefreshToken: 'refresh-token',
        expiresAt: new Date('2026-12-03T12:00:00.000Z'),
        maxSessions: 3,
      });

      expect(transaction.session.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: ['oldest-session'] },
        },
        data: {
          status: 'REVOKED',
          revokedAt: now,
        },
      });
    });

    it('should not revoke sessions when the limit is not exceeded', async () => {
      transaction.session.findMany.mockResolvedValue([
        { id: 'existing-session' },
      ]);

      transaction.session.create.mockResolvedValue({
        ...currentSession,
        id: 'session-new',
      });

      await service.createSession({
        userId: 'user-1',
        rawRefreshToken: 'refresh-token',
        expiresAt: new Date('2026-12-03T12:00:00.000Z'),
        maxSessions: 5,
      });

      expect(transaction.session.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('rotateSession', () => {
    it('should lock the user before creating a successor and revoking the current session', async () => {
      const successor = {
        ...currentSession,
        id: 'session-successor',
        refreshTokenHash: 'hashed:new-refresh-token',
      };

      transaction.session.create.mockResolvedValue(successor);
      transaction.session.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.rotateSession(
        currentSession,
        'new-refresh-token',
        new Date('2026-12-03T12:00:00.000Z'),
        '127.0.0.1',
        'Jest',
        5,
      );

      expect(transaction.$queryRaw).toHaveBeenCalledTimes(1);

      expect(
        transaction.$queryRaw.mock.invocationCallOrder[0]!,
      ).toBeLessThan(
        transaction.session.create.mock.invocationCallOrder[0]!,
      );

      expect(transaction.session.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: currentSession.userId,
          familyId: currentSession.familyId,
          refreshTokenHash: 'hashed:new-refresh-token',
        }),
      });

      expect(transaction.session.updateMany).toHaveBeenCalledWith({
        where: {
          id: currentSession.id,
          status: 'ACTIVE',
        },
        data: expect.objectContaining({
          status: 'REVOKED',
          replacedBySessionId: successor.id,
          lastUsedAt: now,
          revokedAt: now,
        }),
      });

      expect(result).toEqual(successor);
    });

    it('should reject rotation when the current session is no longer active', async () => {
      transaction.session.create.mockResolvedValue({
        ...currentSession,
        id: 'session-successor',
      });

      transaction.session.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.rotateSession(
          currentSession,
          'new-refresh-token',
          new Date('2026-12-03T12:00:00.000Z'),
          undefined,
          undefined,
          5,
        ),
      ).rejects.toBeInstanceOf(UnauthorizedError);

      expect(transaction.$queryRaw).toHaveBeenCalledTimes(1);
      expect(transaction.session.create).toHaveBeenCalledTimes(1);
      expect(transaction.session.updateMany).toHaveBeenCalledTimes(1);
      expect(transaction.session.findMany).not.toHaveBeenCalled();
    });
  });

  describe('session queries', () => {
    it('should find a session by refresh token hash', async () => {
      prisma.session.findUnique.mockResolvedValue(currentSession);

      const result = await service.findByRefreshHash('hashed:refresh-token');

      expect(prisma.session.findUnique).toHaveBeenCalledWith({
        where: { refreshTokenHash: 'hashed:refresh-token' },
        include: expect.any(Object),
      });

      expect(result).toEqual(currentSession);
    });

    it('should find a session by ID', async () => {
      prisma.session.findUnique.mockResolvedValue(currentSession);

      const result = await service.findById('session-current');

      expect(prisma.session.findUnique).toHaveBeenCalledWith({
        where: { id: 'session-current' },
      });

      expect(result).toEqual(currentSession);
    });

    it('should list only active and non-expired sessions', async () => {
      prisma.session.findMany.mockResolvedValue([currentSession]);

      await service.listForUser('user-1');

      expect(prisma.session.findMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          status: 'ACTIVE',
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      });
    });

    it('should count active and non-expired sessions', async () => {
      prisma.session.count.mockResolvedValue(3);

      const result = await service.countActive('user-1');

      expect(prisma.session.count).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          status: 'ACTIVE',
          expiresAt: { gt: now },
        },
      });

      expect(result).toBe(3);
    });
  });

  describe('revocation', () => {
    it('should revoke an active session', async () => {
      prisma.session.updateMany.mockResolvedValue({ count: 1 });

      await service.revokeSession('session-current');

      expect(prisma.session.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'session-current',
          status: 'ACTIVE',
        },
        data: {
          status: 'REVOKED',
          revokedAt: now,
        },
      });
    });

    it('should allow marking a session as expired', async () => {
      prisma.session.updateMany.mockResolvedValue({ count: 1 });

      await service.revokeSession('session-current', 'EXPIRED');

      expect(prisma.session.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'session-current',
          status: 'ACTIVE',
        },
        data: {
          status: 'EXPIRED',
          revokedAt: now,
        },
      });
    });

    it('should revoke a session belonging to a specific user', async () => {
      prisma.session.updateMany.mockResolvedValue({ count: 1 });

      await service.revokeSessionForUser('user-1', 'session-current');

      expect(prisma.session.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'session-current',
          userId: 'user-1',
          status: 'ACTIVE',
        },
        data: {
          status: 'REVOKED',
          revokedAt: now,
        },
      });
    });

    it('should throw when the user session does not exist or is already revoked', async () => {
      prisma.session.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.revokeSessionForUser('user-1', 'session-current'),
      ).rejects.toThrow('La sesión no existe o ya fue revocada.');
    });

    it('should revoke all active sessions in a family', async () => {
      prisma.session.updateMany.mockResolvedValue({ count: 2 });

      const result = await service.revokeFamily('family-1');

      expect(prisma.session.updateMany).toHaveBeenCalledWith({
        where: {
          familyId: 'family-1',
          status: 'ACTIVE',
        },
        data: {
          status: 'REVOKED',
          revokedAt: now,
        },
      });

      expect(result).toBe(2);
    });

    it('should revoke all active sessions for a user', async () => {
      prisma.session.updateMany.mockResolvedValue({ count: 3 });

      const result = await service.revokeAllForUser('user-1');

      expect(prisma.session.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          status: 'ACTIVE',
        },
        data: {
          status: 'REVOKED',
          revokedAt: now,
        },
      });

      expect(result).toBe(3);
    });
  });

  describe('purgeExpired', () => {
    it('should delete sessions matching the current retention criteria', async () => {
      prisma.session.deleteMany.mockResolvedValue({ count: 4 });

      const threshold = new Date('2026-08-28T12:00:00.000Z');

      const result = await service.purgeExpired(threshold);

      expect(prisma.session.deleteMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { expiresAt: { lt: threshold } },
            {
              status: 'REVOKED',
              revokedAt: { lt: threshold },
            },
          ],
        },
      });

      expect(result).toBe(4);
    });
  });
});
