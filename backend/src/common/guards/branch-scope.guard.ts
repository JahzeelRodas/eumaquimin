import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ForbiddenError } from '../exceptions/app-error';
import type { AuthenticatedUser } from '../types/authenticated-user';
import { BRANCH_SCOPE_KEY } from '../decorators/branch-scope.decorator';

type ScopedRequest = Request & { user?: AuthenticatedUser };

/**
 * Verifica que la sucursal de la operación pertenezca al alcance del usuario.
 * El `branchId` del cliente nunca se acepta sin esta comprobación.
 */
@Injectable()
export class BranchScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const field = this.reflector.getAllAndOverride<string>(BRANCH_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!field) return true;

    const request = context.switchToHttp().getRequest<ScopedRequest>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenError('AUTH_FORBIDDEN', 'No tiene permiso para esta acción.');
    }
    if (user.isSuperAdmin) return true;

    const value = this.readValue(request, field);
    if (!value) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_REQUIRED',
        'La operación requiere una sucursal válida.',
      );
    }
    if (!user.branches.some((branch) => branch.id === value)) {
      throw new ForbiddenError(
        'BRANCH_SCOPE_DENIED',
        'La sucursal no pertenece a su alcance autorizado.',
        { branchId: value },
      );
    }

    return true;
  }

  private readValue(request: ScopedRequest, field: string): string | undefined {
    const candidates: unknown[] = [
      (request.params as Record<string, unknown> | undefined)?.[field],
      (request.body as Record<string, unknown> | undefined)?.[field],
      (request.query as Record<string, unknown> | undefined)?.[field],
    ];

    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.length > 0) return candidate;
      if (Array.isArray(candidate) && typeof candidate[0] === 'string') return candidate[0];
    }
    return undefined;
  }
}
