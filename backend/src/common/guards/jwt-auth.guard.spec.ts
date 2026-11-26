
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard';
import { APP_CONFIG_KEYS, COOKIE_NAMES } from '../../config/app.config';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { UnauthorizedError } from '../exceptions/app-error';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;

  const reflector = {
    getAllAndOverride: jest.fn(),
  };

  const jwtService = {
    verifyAsync: jest.fn(),
  };

  const prisma = {
    session: {
      findUnique: jest.fn(),
    },
  };

  const config = {
    getOrThrow: jest.fn((key: string) => {
      const values: Record<string, string> = {
        [APP_CONFIG_KEYS.jwtSecret]: 'test-only-secret-for-unit-tests',
        [APP_CONFIG_KEYS.jwtIssuer]: 'eumaquimin-api',
        [APP_CONFIG_KEYS.jwtAudience]: 'eumaquimin-client',
      };

      return values[key];
    }),
  };

  const createContext = (request: Record<string, unknown> = {}) => {
    const handler = jest.fn();
    const controller = jest.fn();

    return {
      getHandler: jest.fn().mockReturnValue(handler),
      getClass: jest.fn().mockReturnValue(controller),
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: jest.fn().mockReturnValue({
          headers: {},
          ...request,
        }),
      }),
    } as any;
  };

  const validPayload = {
    type: 'access',
    sub: 'user-001',
    sid: 'session-001',
  };

  type TestSession = {
    id: string;
    userId: string;
    status: string;
    expiresAt: Date;
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      status: string;
      deletedAt: Date | null;
      mustChangePassword: boolean;
      themePreference: string;
      roles: {
        role: {
          code: string;
          permissions: {
            permission: {
              code: string;
            };
          }[];
        };
      }[];
      branchAccess: {
        branch: {
          id: string;
          code: string;
          name: string;
        };
      }[];
    };
  };

  const validSession = (): TestSession => ({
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
      roles: [
        {
          role: {
            code: 'USER',
            permissions: [
              {
                permission: {
                  code: 'inventory.view',
                },
              },
            ],
          },
        },
      ],
      branchAccess: [
        {
          branch: {
            id: 'branch-001',
            code: 'LP',
            name: 'La Paz',
          },
        },
      ],
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();

    reflector.getAllAndOverride.mockReturnValue(false);
    jwtService.verifyAsync.mockResolvedValue(validPayload);
    prisma.session.findUnique.mockResolvedValue(validSession());

    guard = new JwtAuthGuard(
      reflector as unknown as Reflector,
      jwtService as unknown as JwtService,
      prisma as any,
      config as unknown as ConfigService,
    );
  });

  it('debe permitir el acceso a rutas públicas sin verificar JWT', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    const context = createContext();

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    expect(prisma.session.findUnique).not.toHaveBeenCalled();
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      IS_PUBLIC_KEY,
      expect.any(Array),
    );
  });

  it('debe rechazar solicitudes sin token', async () => {
    const context = createContext();

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('debe verificar JWT exclusivamente con HS256, issuer y audience', async () => {
    const context = createContext({
      headers: {
        authorization: 'Bearer valid-token',
      },
    });

    await guard.canActivate(context);

    expect(jwtService.verifyAsync).toHaveBeenCalledWith('valid-token', {
      secret: 'test-only-secret-for-unit-tests',
      algorithms: ['HS256'],
      issuer: 'eumaquimin-api',
      audience: 'eumaquimin-client',
    });
  });

  it('debe rechazar un token cuya verificación JWT falle', async () => {
    jwtService.verifyAsync.mockRejectedValue(new Error('Invalid signature'));

    const context = createContext({
      headers: {
        authorization: 'Bearer invalid-token',
      },
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    expect(prisma.session.findUnique).not.toHaveBeenCalled();
  });

  it('debe rechazar un token cuyo tipo no sea access', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      ...validPayload,
      type: 'refresh',
    });

    const context = createContext({
      headers: {
        authorization: 'Bearer token',
      },
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    expect(prisma.session.findUnique).not.toHaveBeenCalled();
  });

  it('debe rechazar tokens sin sub o sid', async () => {
    const invalidPayloads = [
      { type: 'access', sid: 'session-001' },
      { type: 'access', sub: 'user-001' },
    ];

    for (const payload of invalidPayloads) {
      jwtService.verifyAsync.mockResolvedValue(payload);

      const context = createContext({
        headers: {
          authorization: 'Bearer token',
        },
      });

      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        UnauthorizedError,
      );
    }

    expect(prisma.session.findUnique).not.toHaveBeenCalled();
  });

  it('debe rechazar una sesión inexistente', async () => {
    prisma.session.findUnique.mockResolvedValue(null);

    const context = createContext({
      headers: {
        authorization: 'Bearer token',
      },
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('debe rechazar una sesión que pertenezca a otro usuario', async () => {
    prisma.session.findUnique.mockResolvedValue({
      ...validSession(),
      userId: 'another-user',
    });

    const context = createContext({
      headers: {
        authorization: 'Bearer token',
      },
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('debe aceptar una sesión válida y construir request.user', async () => {
    const context = createContext({
      headers: {
        authorization: 'Bearer valid-token',
      },
    });

    const request = context.switchToHttp().getRequest();

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(request.user).toEqual(
      expect.objectContaining({
        id: 'user-001',
        email: 'test@example.com',
        sessionId: 'session-001',
        roles: ['USER'],
        permissions: ['inventory.view'],
        isSuperAdmin: false,
        hasFinancialAccess: false,
        branches: [
          {
            id: 'branch-001',
            code: 'LP',
            name: 'La Paz',
          },
        ],
      }),
    );
  });

  it('debe identificar correctamente un SUPER_ADMIN', async () => {
    const session = validSession();

    session.user.roles = [
      {
        role: {
          code: 'SUPER_ADMIN',
          permissions: [],
        },
      },
    ];

    prisma.session.findUnique.mockResolvedValue(session);

    const context = createContext({
      headers: {
        authorization: 'Bearer valid-token',
      },
    });

    const request = context.switchToHttp().getRequest();

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(request.user.isSuperAdmin).toBe(true);
    expect(request.user.hasFinancialAccess).toBe(true);
  });

  it('debe aceptar el token desde la cookie de acceso', async () => {
    const context = createContext({
      cookies: {
        [COOKIE_NAMES.access]: 'cookie-token',
      },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(jwtService.verifyAsync).toHaveBeenCalledWith(
      'cookie-token',
      expect.objectContaining({
        algorithms: ['HS256'],
      }),
    );
  });

  it('debe rechazar una sesión expirada', async () => {
    prisma.session.findUnique.mockResolvedValue({
      ...validSession(),
      expiresAt: new Date(Date.now() - 60_000),
    });

    const context = createContext({
      headers: {
        authorization: 'Bearer token',
      },
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('debe rechazar una sesión que no esté ACTIVE', async () => {
    prisma.session.findUnique.mockResolvedValue({
      ...validSession(),
      status: 'REVOKED',
    });

    const context = createContext({
      headers: {
        authorization: 'Bearer token',
      },
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('debe rechazar un usuario que no esté ACTIVE', async () => {
    const session = validSession();
    session.user.status = 'INACTIVE';

    prisma.session.findUnique.mockResolvedValue(session);

    const context = createContext({
      headers: {
        authorization: 'Bearer token',
      },
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('debe rechazar un usuario eliminado', async () => {
    const session = validSession();
    session.user.deletedAt = new Date();

    prisma.session.findUnique.mockResolvedValue(session);

    const context = createContext({
      headers: {
        authorization: 'Bearer token',
      },
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });
});
