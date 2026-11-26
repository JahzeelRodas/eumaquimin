
import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { APP_CONFIG_KEYS, COOKIE_NAMES } from '../../config/app.config';
import { PrismaService } from '../../database/prisma.service';
import { UnauthorizedError } from '../exceptions/app-error';
import type { AccessTokenPayload, AuthenticatedUser } from '../types/authenticated-user';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

type RequestWithAuth = Request & {
  cookies?: Record<string, string>;
  user?: AuthenticatedUser;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<RequestWithAuth>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedError('AUTH_TOKEN_MISSING', 'Sesión no válida o expirada.');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.getOrThrow<string>(APP_CONFIG_KEYS.jwtSecret),
        algorithms: ['HS256'],
        issuer: this.config.getOrThrow<string>(APP_CONFIG_KEYS.jwtIssuer),
        audience: this.config.getOrThrow<string>(APP_CONFIG_KEYS.jwtAudience),
      });
    } catch {
      throw new UnauthorizedError('AUTH_TOKEN_INVALID', 'Sesión no válida o expirada.');
    }

    if (payload.type !== 'access' || !payload.sub || !payload.sid) {
      throw new UnauthorizedError('AUTH_TOKEN_INVALID', 'Sesión no válida o expirada.');
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          include: {
            roles: {
              include: {
                role: {
                  include: {
                    permissions: { include: { permission: true } },
                  },
                },
              },
            },
            branchAccess: { include: { branch: true } },
          },
        },
      },
    });

    const now = new Date();
    if (
      !session ||
      session.userId !== payload.sub ||
      session.status !== 'ACTIVE' ||
      session.expiresAt <= now ||
      session.user.status !== 'ACTIVE' ||
      session.user.deletedAt !== null
    ) {
      throw new UnauthorizedError('AUTH_SESSION_INVALID', 'Sesión no válida o expirada.');
    }

    const roleCodes = session.user.roles.map((userRole) => userRole.role.code);
    const permissions = Array.from(
      new Set(
        session.user.roles.flatMap((userRole) =>
          userRole.role.permissions.map((rolePermission) => rolePermission.permission.code),
        ),
      ),
    );
    const isSuperAdmin = roleCodes.includes('SUPER_ADMIN');

    request.user = {
      id: session.user.id,
      email: session.user.email,
      firstName: session.user.firstName,
      lastName: session.user.lastName,
      status: session.user.status,
      mustChangePassword: session.user.mustChangePassword,
      themePreference: session.user.themePreference,
      sessionId: session.id,
      roles: roleCodes,
      permissions,
      branches: session.user.branchAccess.map((access) => ({
        id: access.branch.id,
        code: access.branch.code,
        name: access.branch.name,
      })),
      isSuperAdmin,
      hasFinancialAccess: isSuperAdmin || permissions.some((code) => code.endsWith('.view_financial')),
    };

    return true;
  }

  private extractToken(request: RequestWithAuth): string | undefined {
    const authorization = request.headers.authorization;
    if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
      return authorization.slice('Bearer '.length).trim();
    }
    return request.cookies?.[COOKIE_NAMES.access];
  }
}
