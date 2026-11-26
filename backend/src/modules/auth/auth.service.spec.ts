
import { UnauthorizedError } from '../../common/exceptions/app-error';
import { AuthService } from './auth.service';

describe('AuthService - refresh', () => {
  let service: AuthService;

  const usersService = {
    toView: jest.fn().mockReturnValue({ id: 'user-1', email: 'test@example.com' }),
  };

  const sessionsService = {
    findByRefreshHash: jest.fn(),
    rotateSession: jest.fn(),
    revokeFamily: jest.fn(),
    revokeSession: jest.fn(),
  };

  const tokenService = {
    hashToken: jest.fn().mockReturnValue('refresh-hash'),
    generateRefreshToken: jest.fn().mockReturnValue('new-refresh-token'),
    refreshExpiresAt: jest.fn().mockReturnValue(new Date('2026-12-03T12:00:00.000Z')),
    signAccessToken: jest.fn().mockResolvedValue('new-access-token'),
    generateCsrfToken: jest.fn().mockReturnValue('new-csrf-token'),
  };

  const passwordPolicy = {};
  const auditService = {
    record: jest.fn().mockResolvedValue(undefined),
  };
  const prisma = {};

  const config = {
    getOrThrow: jest.fn().mockReturnValue(5),
  };

  const meta = {
    ipAddress: '127.0.0.1',
    userAgent: 'Jest Test',
  };

  const activeSession = () => ({
    id: 'session-1',
    userId: 'user-1',
    familyId: 'family-1',
    refreshTokenHash: 'refresh-hash',
    status: 'ACTIVE',
    replacedBySessionId: null,
    expiresAt: new Date('2026-12-01T12:00:00.000Z'),
    revokedAt: null,
    user: {
      id: 'user-1',
      email: 'test@example.com',
      status: 'ACTIVE',
      deletedAt: null,
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();

    service = new AuthService(
      usersService as never,
      sessionsService as never,
      tokenService as never,
      passwordPolicy as never,
      auditService as never,
      prisma as never,
      config as never,
    );
  });

  it('should rotate a valid refresh token', async () => {
    const session = activeSession();
    const rotatedSession = {
      id: 'session-2',
      userId: 'user-1',
      familyId: 'family-1',
    };

    sessionsService.findByRefreshHash.mockResolvedValue(session);
    sessionsService.rotateSession.mockResolvedValue(rotatedSession);

    const result = await service.refresh('raw-refresh-token', meta);

    expect(tokenService.hashToken).toHaveBeenCalledWith('raw-refresh-token');
    expect(sessionsService.rotateSession).toHaveBeenCalled();
    expect(tokenService.signAccessToken).toHaveBeenCalledWith('user-1', 'session-2');
    expect(result.accessToken).toBe('new-access-token');
    expect(result.refreshToken).toBe('new-refresh-token');
    expect(result.csrfToken).toBe('new-csrf-token');
    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('should reject an unknown refresh token', async () => {
    sessionsService.findByRefreshHash.mockResolvedValue(null);

    await expect(
      service.refresh('unknown-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
    });

    expect(sessionsService.revokeFamily).not.toHaveBeenCalled();
    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('should revoke the family when a revoked token was replaced by rotation', async () => {
    const session = {
      ...activeSession(),
      status: 'REVOKED',
      replacedBySessionId: 'session-2',
    };

    sessionsService.findByRefreshHash.mockResolvedValue(session);
    sessionsService.revokeFamily.mockResolvedValue(1);

    await expect(
      service.refresh('reused-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_REFRESH_REUSED',
    });

    expect(sessionsService.revokeFamily).toHaveBeenCalledWith('family-1');
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: expect.anything(),
        entityId: 'session-1',
        afterData: expect.objectContaining({
          familyId: 'family-1',
          reason: 'REFRESH_TOKEN_REUSE',
        }),
      }),
    );
  });

  it('should not revoke the family for an administratively revoked session', async () => {
    const session = {
      ...activeSession(),
      status: 'REVOKED',
      replacedBySessionId: null,
    };

    sessionsService.findByRefreshHash.mockResolvedValue(session);

    await expect(
      service.refresh('administratively-revoked-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
    });

    expect(sessionsService.revokeFamily).not.toHaveBeenCalled();
    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('should reject an expired refresh token', async () => {
    const session = {
      ...activeSession(),
      expiresAt: new Date('2020-01-01T00:00:00.000Z'),
    };

    sessionsService.findByRefreshHash.mockResolvedValue(session);

    await expect(
      service.refresh('expired-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_REFRESH_EXPIRED',
    });

    expect(sessionsService.revokeSession).toHaveBeenCalledWith(
      'session-1',
      'EXPIRED',
    );
    expect(sessionsService.revokeFamily).not.toHaveBeenCalled();
  });

  it('should reject a session whose status is EXPIRED', async () => {
    const session = {
      ...activeSession(),
      status: 'EXPIRED',
    };

    sessionsService.findByRefreshHash.mockResolvedValue(session);

    await expect(
      service.refresh('expired-session-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_REFRESH_EXPIRED',
    });

    expect(sessionsService.revokeSession).toHaveBeenCalledWith(
      'session-1',
      'EXPIRED',
    );
  });

  it('should revoke the family when the user is inactive', async () => {
    const session = {
      ...activeSession(),
      user: {
        ...activeSession().user,
        status: 'INACTIVE',
      },
    };

    sessionsService.findByRefreshHash.mockResolvedValue(session);
    sessionsService.revokeFamily.mockResolvedValue(1);

    await expect(
      service.refresh('inactive-user-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_SESSION_INVALID',
    });

    expect(sessionsService.revokeFamily).toHaveBeenCalledWith('family-1');
  });

  it('should revoke the family when the user has been deleted', async () => {
    const session = {
      ...activeSession(),
      user: {
        ...activeSession().user,
        deletedAt: new Date(),
      },
    };

    sessionsService.findByRefreshHash.mockResolvedValue(session);
    sessionsService.revokeFamily.mockResolvedValue(1);

    await expect(
      service.refresh('deleted-user-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_SESSION_INVALID',
    });

    expect(sessionsService.revokeFamily).toHaveBeenCalledWith('family-1');
  });

  it('should confirm reuse after a concurrent rotation failure', async () => {
    const initialSession = activeSession();
    const replacedSession = {
      ...activeSession(),
      status: 'REVOKED',
      replacedBySessionId: 'session-2',
    };

    sessionsService.findByRefreshHash
      .mockResolvedValueOnce(initialSession)
      .mockResolvedValueOnce(replacedSession);

    sessionsService.rotateSession.mockRejectedValue(
      new UnauthorizedError(
        'AUTH_REFRESH_REUSED',
        'Sesión no válida o expirada.',
      ),
    );

    sessionsService.revokeFamily.mockResolvedValue(1);

    await expect(
      service.refresh('concurrent-refresh-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_REFRESH_REUSED',
    });

    expect(sessionsService.findByRefreshHash).toHaveBeenCalledTimes(2);
    expect(sessionsService.revokeFamily).toHaveBeenCalledWith('family-1');
    expect(auditService.record).toHaveBeenCalled();
  });

  it('should not revoke the family if rotation fails without confirmed reuse', async () => {
    const initialSession = activeSession();
    const stillActiveSession = activeSession();

    sessionsService.findByRefreshHash
      .mockResolvedValueOnce(initialSession)
      .mockResolvedValueOnce(stillActiveSession);

    sessionsService.rotateSession.mockRejectedValue(
      new UnauthorizedError(
        'AUTH_REFRESH_REUSED',
        'Sesión no válida o expirada.',
      ),
    );

    await expect(
      service.refresh('rotation-failure-token', meta),
    ).rejects.toMatchObject({
      code: 'AUTH_REFRESH_REUSED',
    });

    expect(sessionsService.findByRefreshHash).toHaveBeenCalledTimes(2);
    expect(sessionsService.revokeFamily).not.toHaveBeenCalled();
    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('should propagate unexpected rotation errors without revoking the family', async () => {
    const session = activeSession();
    const unexpectedError = new Error('Database connection failed');

    sessionsService.findByRefreshHash.mockResolvedValue(session);
    sessionsService.rotateSession.mockRejectedValue(unexpectedError);

    await expect(
      service.refresh('refresh-token', meta),
    ).rejects.toBe(unexpectedError);

    expect(sessionsService.revokeFamily).not.toHaveBeenCalled();
    expect(auditService.record).not.toHaveBeenCalled();
  });
});
