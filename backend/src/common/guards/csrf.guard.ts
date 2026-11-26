import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { APP_CONFIG_KEYS, COOKIE_NAMES } from '../../config/app.config';
import { ForbiddenError } from '../exceptions/app-error';
import { safeEqual } from '../utils/crypto.util';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { SKIP_CSRF_KEY } from '../decorators/skip-csrf.decorator';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

type RequestWithCookies = Request & { cookies?: Record<string, string> };

/**
 * CSRF double-submit: la cookie legible y la cabecera deben coincidir.
 * Complementa la validación de Origin/Referer.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithCookies>();
    if (SAFE_METHODS.has(request.method.toUpperCase())) return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic || skipCsrf) return true;

    const cookieToken = request.cookies?.[COOKIE_NAMES.csrf];
    const headerName = (this.config.get<string>(APP_CONFIG_KEYS.csrfHeaderName) ?? 'x-csrf-token')
      .toLowerCase();
    const rawHeader = request.headers[headerName];
    const headerToken = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    if (!cookieToken || !headerToken) {
      throw new ForbiddenError('CSRF_TOKEN_MISSING', 'Falta el token CSRF de la solicitud.');
    }
    if (!safeEqual(cookieToken, headerToken)) {
      throw new ForbiddenError('CSRF_TOKEN_INVALID', 'El token CSRF no es válido.');
    }

    return true;
  }
}
