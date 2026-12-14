import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { APP_CONFIG_KEYS } from '../../config/app.config';
import { ForbiddenError } from '../exceptions/app-error';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Valida `Origin`/`Referer` en métodos mutantes (F1-21).
 * En producción una cabecera ausente se rechaza.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method.toUpperCase())) return true;

    const allowed = this.allowedOrigins();
    const originHeader = this.headerValue(request.headers.origin);
    const refererHeader = this.headerValue(request.headers.referer);

    if (originHeader) {
      const origin = this.toOrigin(originHeader);
      if (!origin || !this.isAccepted(origin, allowed)) {
        throw new ForbiddenError('AUTH_ORIGIN_NOT_ALLOWED', 'Origen de la solicitud no permitido.');
      }
      return true;
    }

    if (refererHeader) {
      const refererOrigin = this.toOrigin(refererHeader);
      if (!refererOrigin || !this.isAccepted(refererOrigin, allowed)) {
        throw new ForbiddenError(
          'AUTH_ORIGIN_NOT_ALLOWED',
          'Origen de la solicitud no permitido.',
        );
      }
      return true;
    }

    if (this.config.get<boolean>(APP_CONFIG_KEYS.allowMissingOrigin) === true) {
      return true;
    }

    throw new ForbiddenError('AUTH_ORIGIN_MISSING', 'La solicitud no incluye Origin/Referer.');
  }

  private allowedOrigins(): string[] {
    const configured = this.config.get<string>(APP_CONFIG_KEYS.corsOrigins) ?? '';
    const appUrl = this.config.get<string>(APP_CONFIG_KEYS.appUrl) ?? '';
    return Array.from(
      new Set(
        [...configured.split(','), appUrl]
          .map((value) => value.trim())
          .filter(Boolean)
          .map((value) => this.toOrigin(value))
          .filter((value): value is string => Boolean(value)),
      ),
    );
  }

  private isAccepted(origin: string, allowed: string[]): boolean {
    if (allowed.includes(origin)) return true;
    // En desarrollo se permite cualquier host loopback (localhost, 127.0.0.1, ::1),
    // sin importar el puerto, para poder abrir el frontend de más de una forma.
    // En producción solo cuentan los orígenes configurados.
    return this.isDevelopment() && this.isLoopback(origin);
  }

  private isDevelopment(): boolean {
    return this.config.get<string>(APP_CONFIG_KEYS.nodeEnv) !== 'production';
  }

  private isLoopback(origin: string): boolean {
    try {
      const { hostname } = new URL(origin);
      return (
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '::1' ||
        hostname === '[::1]'
      );
    } catch {
      return false;
    }
  }

  private headerValue(value: string | string[] | undefined): string | undefined {
    if (Array.isArray(value)) return value[0];
    return value;
  }

  private toOrigin(value: string): string | undefined {
    try {
      return new URL(value).origin;
    } catch {
      return undefined;
    }
  }
}
