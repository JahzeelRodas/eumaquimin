import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ForbiddenError, UnauthorizedError } from '../exceptions/app-error';
import type { AuthenticatedUser } from '../types/authenticated-user';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { PERMISSIONS_ANY_KEY, PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const handlers = [context.getHandler(), context.getClass()];
    const requiredAll =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, handlers) ?? [];
    const requiredAny =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_ANY_KEY, handlers) ?? [];
    if (requiredAll.length === 0 && requiredAny.length === 0) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user) {
      throw new UnauthorizedError('AUTH_TOKEN_MISSING', 'Sesión no válida o expirada.');
    }
    if (user.isSuperAdmin) return true;

    const missingPermissions = requiredAll.filter(
      (permission) => !user.permissions.includes(permission),
    );
    if (missingPermissions.length > 0) {
      throw new ForbiddenError('AUTH_PERMISSION_DENIED', 'No tiene permiso para esta acción.', {
        missingPermissions,
      });
    }

    if (
      requiredAny.length > 0 &&
      !requiredAny.some((permission) => user.permissions.includes(permission))
    ) {
      throw new ForbiddenError('AUTH_PERMISSION_DENIED', 'No tiene permiso para esta acción.', {
        missingPermissions: requiredAny,
      });
    }

    return true;
  }
}
