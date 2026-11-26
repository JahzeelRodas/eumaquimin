import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ForbiddenError } from '../exceptions/app-error';
import type { AuthenticatedUser } from '../types/authenticated-user';
import { REQUIRE_DIFFERENT_USER_KEY } from '../decorators/require-different-user.decorator';

type SegregationRequest = Request & { user?: AuthenticatedUser };

/**
 * Segregación de funciones (DP-46). El creador no puede aprobar su propia
 * operación salvo con permiso explícito `force_approve` y motivo auditado.
 */
@Injectable()
export class SegregationOfDutiesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const field = this.reflector.getAllAndOverride<string>(REQUIRE_DIFFERENT_USER_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!field) return true;

    const request = context.switchToHttp().getRequest<SegregationRequest>();
    const user = request.user;
    if (!user) return true;

    const body = (request.body ?? {}) as Record<string, unknown>;
    const params = (request.params ?? {}) as Record<string, unknown>;
    const approverUserId = body[field] ?? params[field];
    if (typeof approverUserId !== 'string' || approverUserId.length === 0) return true;
    if (approverUserId !== user.id) return true;

    const forceApprove = body.forceApprove === true;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const canForce =
      forceApprove &&
      reason.length > 0 &&
      (user.isSuperAdmin || user.permissions.includes('security.approval.force_approve'));

    if (canForce) return true;

    throw new ForbiddenError(
      'SEGREGATION_OF_DUTIES',
      'El creador no puede aprobar su propia operación.',
    );
  }
}
