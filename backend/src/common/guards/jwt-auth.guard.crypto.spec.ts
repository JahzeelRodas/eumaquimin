
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard';
import { APP_CONFIG_KEYS } from '../../config/app.config';
import { UnauthorizedError } from '../exceptions/app-error';

describe('JwtAuthGuard - Validación criptográfica real', () => {
  const JWT_SECRET = 'test-only-secret-for-cryptographic-tests';
  const JWT_ISSUER = 'eumaquimin-api';
  const JWT_AUDIENCE = 'eumaquimin-client';

  let guard: JwtAuthGuard;
  let jwtService: JwtService;

  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(false),
  };

  const prisma = {
    session: {
      findUnique: jest.fn(),
    },
  };

  const config = {
    getOrThrow: jest.fn((key: string) => {
      const values: Record<string, string> = {
        [APP_CONFIG_KEYS.jwtSecret]: JWT_SECRET,
        [APP_CONFIG_KEYS.jwtIssuer]: JWT_ISSUER,
        [APP_CONFIG_KEYS.jwtAudience]: JWT_AUDIENCE,
      };

      return values[key];
    }),
  };

  const validSession = () => ({
    id: 'session-001',
    userId: 'user-001',
    status: 'ACTIVE',
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: 'user-001',
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User',
      status: 'ACTIVE',
      deletedAt: null,
      mustChangePassword: false,
      themePreference: 'LIGHT',
      roles: [],
      branchAccess: [],
    },
  });

  const createContext = (token: string) => {
    const handler = jest.fn();
    const controller = jest.fn();

    return {
      getHandler: jest.fn().mockReturnValue(handler),
      getClass: jest.fn().mockReturnValue(controller),
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: jest.fn().mockReturnValue({
          headers: {
            authorization: `Bearer ${token}`,
          },
        }),
      }),
    } as any;
  };

  beforeEach(() => {
    jest.clearAllMocks();

    jwtService = new JwtService({
      secret: JWT_SECRET,
      signOptions: {
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      },
    });

    prisma.session.findUnique.mockResolvedValue(validSession());

    guard = new JwtAuthGuard(
      reflector as unknown as Reflector,
      jwtService,
      prisma as any,
      config as unknown as ConfigService,
    );
  });

  it('debe aceptar un JWT firmado criptográficamente con HS256', async () => {
    const token = await jwtService.signAsync(
      {
        type: 'access',
        sub: 'user-001',
        sid: 'session-001',
      },
      {
        algorithm: 'HS256',
        expiresIn: '5m',
      },
    );

    const context = createContext(token);

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(prisma.session.findUnique).toHaveBeenCalled();
  });

  it('debe rechazar un JWT válido firmado con HS512', async () => {
    const token = await jwtService.signAsync(
      {
        type: 'access',
        sub: 'user-001',
        sid: 'session-001',
      },
      {
        algorithm: 'HS512',
        expiresIn: '5m',
      },
    );

    const context = createContext(token);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    expect(prisma.session.findUnique).not.toHaveBeenCalled();
  });

  it('debe rechazar un JWT con issuer diferente', async () => {
    const token = await jwtService.signAsync(
      {
        type: 'access',
        sub: 'user-001',
        sid: 'session-001',
      },
      {
        algorithm: 'HS256',
        issuer: 'otro-emisor',
        expiresIn: '5m',
      },
    );

    const context = createContext(token);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    expect(prisma.session.findUnique).not.toHaveBeenCalled();
  });

  it('debe rechazar un JWT con audience diferente', async () => {
    const token = await jwtService.signAsync(
      {
        type: 'access',
        sub: 'user-001',
        sid: 'session-001',
      },
      {
        algorithm: 'HS256',
        audience: 'otra-aplicacion',
        expiresIn: '5m',
      },
    );

    const context = createContext(token);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    expect(prisma.session.findUnique).not.toHaveBeenCalled();
  });
});
