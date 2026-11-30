
import * as argon2 from 'argon2';
import { UnauthorizedError } from '../../common/exceptions/app-error';
import { AuthService } from './auth.service';

describe('AuthService - login', () => {
  let service: AuthService;

  const usersService = {
    findByIdentifier: jest.fn(),
    findByEmail: jest.fn(),
    registerFailedLogin: jest.fn(),
    registerSuccessfulLogin: jest.fn(),
    toView: jest.fn(),
  };

  const sessionsService = {
    createSession: jest.fn(),
  };

  const tokenService = {
    generateRefreshToken: jest.fn(),
    refreshExpiresAt: jest.fn(),
    signAccessToken: jest.fn(),
    generateCsrfToken: jest.fn(),
  };

  const passwordPolicy = {};

  const auditService = {
    record: jest.fn(),
  };

  const prisma = {};

  const config = {
    getOrThrow: jest.fn(),
    get: jest.fn(),
  };

  const meta = {
    ipAddress: '127.0.0.1',
    userAgent: 'Jest Test',
  };

  let activeUser: any;

  beforeEach(async () => {
    jest.clearAllMocks();

    activeUser = {
      id: 'user-1',
      email: 'test@example.com',
      username: 'jtest',
      firstName: 'Test',
      lastName: 'User',
      status: 'ACTIVE',
      deletedAt: null,
      passwordHash: await argon2.hash('CorrectPassword.2026!'),
      lockedUntil: null,
      failedLoginAttempts: 0,
    };

    usersService.findByIdentifier.mockResolvedValue(activeUser);
    usersService.findByEmail.mockResolvedValue(activeUser);
    usersService.registerFailedLogin.mockResolvedValue({
      failedLoginAttempts: 1,
      lockedUntil: null,
    });
    usersService.registerSuccessfulLogin.mockResolvedValue(undefined);
    usersService.toView.mockReturnValue({
      id: 'user-1',
      email: 'test@example.com',
      username: 'jtest',
    });

    sessionsService.createSession.mockResolvedValue({
      id: 'session-1',
    });

    tokenService.generateRefreshToken.mockReturnValue('refresh-token');
    tokenService.refreshExpiresAt.mockReturnValue(
      new Date('2026-12-03T12:00:00.000Z'),
    );
    tokenService.signAccessToken.mockResolvedValue('access-token');
    tokenService.generateCsrfToken.mockReturnValue('csrf-token');

    config.getOrThrow.mockImplementation((key: string) => {
      if (key === 'AUTH_MAX_FAILED_ATTEMPTS') return 5;
      if (key === 'AUTH_LOCK_MINUTES') return 15;
      if (key === 'AUTH_MAX_SESSIONS') return 5;
      return 5;
    });

    config.get.mockReturnValue(false);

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

  it('should login using an email address', async () => {
    const result = await service.login(
      {
        identifier: 'test@example.com',
        password: 'CorrectPassword.2026!',
      },
      meta,
    );

    expect(usersService.findByIdentifier).toHaveBeenCalledWith(
      'test@example.com',
    );
    expect(result.user.username).toBe('jtest');
    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).toBe('refresh-token');
    expect(result.csrfToken).toBe('csrf-token');
  });

  it('should login using a username', async () => {
    const result = await service.login(
      {
        identifier: 'jtest',
        password: 'CorrectPassword.2026!',
      },
      meta,
    );

    expect(usersService.findByIdentifier).toHaveBeenCalledWith('jtest');
    expect(result.user.username).toBe('jtest');
    expect(result.accessToken).toBe('access-token');
  });

  it('should reject an unknown identifier', async () => {
    usersService.findByIdentifier.mockResolvedValue(null);

    await expect(
      service.login(
        {
          identifier: 'unknown-user',
          password: 'IncorrectPassword.2026!',
        },
        meta,
      ),
    ).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });

    expect(usersService.registerFailedLogin).not.toHaveBeenCalled();
    expect(sessionsService.createSession).not.toHaveBeenCalled();
  });

  it('should register a failed login when the password is incorrect', async () => {
    await expect(
      service.login(
        {
          identifier: 'jtest',
          password: 'IncorrectPassword.2026!',
        },
        meta,
      ),
    ).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });

    expect(usersService.registerFailedLogin).toHaveBeenCalledWith(
      'user-1',
      5,
      15,
    );

    expect(auditService.record).toHaveBeenCalled();
    expect(sessionsService.createSession).not.toHaveBeenCalled();
  });

  it('should reject an inactive user', async () => {
    usersService.findByIdentifier.mockResolvedValue({
      ...activeUser,
      status: 'INACTIVE',
    });

    await expect(
      service.login(
        {
          identifier: 'jtest',
          password: 'CorrectPassword.2026!',
        },
        meta,
      ),
    ).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });

    expect(sessionsService.createSession).not.toHaveBeenCalled();
  });

  it('should reject a deleted user', async () => {
    usersService.findByIdentifier.mockResolvedValue({
      ...activeUser,
      deletedAt: new Date(),
    });

    await expect(
      service.login(
        {
          identifier: 'jtest',
          password: 'CorrectPassword.2026!',
        },
        meta,
      ),
    ).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });

    expect(sessionsService.createSession).not.toHaveBeenCalled();
  });

  it('should reject a user whose account is locked', async () => {
    usersService.findByIdentifier.mockResolvedValue({
      ...activeUser,
      lockedUntil: new Date(Date.now() + 60_000),
    });

    await expect(
      service.login(
        {
          identifier: 'jtest',
          password: 'CorrectPassword.2026!',
        },
        meta,
      ),
    ).rejects.toBeInstanceOf(Error);

    expect(usersService.registerFailedLogin).not.toHaveBeenCalled();
    expect(sessionsService.createSession).not.toHaveBeenCalled();
  });

  it('should not use username lookup for password recovery', async () => {
    usersService.findByEmail.mockResolvedValue(null);

    const result = await service.forgotPassword(
      { email: 'test@example.com' },
      meta,
    );

    expect(usersService.findByEmail).toHaveBeenCalledWith(
      'test@example.com',
    );
    expect(usersService.findByIdentifier).not.toHaveBeenCalled();
    expect(result).toHaveProperty('message');
  });
});
