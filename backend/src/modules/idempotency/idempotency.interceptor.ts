import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { lastValueFrom, Observable } from 'rxjs';
import { APP_CONFIG_KEYS } from '../../config/app.config';
import { AUDIT_ACTIONS, ENTITY_TYPES } from '../../common/constants/metadata.constants';
import { IDEMPOTENT_KEY } from '../../common/decorators/idempotent.decorator';
import {
  BusinessRuleError,
  ConflictError,
  UnauthorizedError,
} from '../../common/exceptions/app-error';
import { buildErrorPayload } from '../../common/filters/error-payload';
import { getTraceId } from '../../common/logger/request-context';
import { AppLogger } from '../../common/logger/app-logger.service';
import { canonicalJson } from '../../common/utils/canonical-json.util';
import { sha256Hex } from '../../common/utils/crypto.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { AuditService } from '../audit/audit.service';
import { IdempotencyService } from './idempotency.service';

const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,200}$/;

type IdempotentRequest = Request & {
  user?: AuthenticatedUser;
  body?: unknown;
  params?: Record<string, string>;
  query?: Record<string, unknown>;
};

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
    private readonly idempotencyService: IdempotencyService,
    private readonly auditService: AuditService,
    private readonly logger: AppLogger,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const operation = this.reflector.getAllAndOverride<string>(IDEMPOTENT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!operation) return next.handle();

    const http = context.switchToHttp();
    const request = http.getRequest<IdempotentRequest>();
    const response = http.getResponse<Response>();
    const user = request.user;
    if (!user) {
      throw new UnauthorizedError('AUTH_TOKEN_MISSING', 'Sesión no válida o expirada.');
    }

    const headerName = (
      this.config.get<string>(APP_CONFIG_KEYS.idempotencyHeader) ?? 'Idempotency-Key'
    ).toLowerCase();
    const rawKey = request.headers[headerName];
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
    if (!key || !KEY_PATTERN.test(key)) {
      throw new BusinessRuleError(
        'IDEMPOTENCY_KEY_INVALID',
        'El encabezado Idempotency-Key es obligatorio y debe tener entre 8 y 200 caracteres válidos.',
      );
    }

    const path = (request.originalUrl ?? request.url).split('?')[0] ?? request.path;
    const requestHash = sha256Hex(
      canonicalJson({
        method: request.method,
        path,
        params: request.params ?? {},
        query: request.query ?? {},
        body: request.body ?? null,
      }),
    );

    const reservation = await this.idempotencyService.reserve({
      userId: user.id,
      operation,
      endpoint: path,
      key,
      requestHash,
    });

    switch (reservation.state) {
      case 'mismatch':
        await this.auditService.record({
          actorUserId: user.id,
          action: AUDIT_ACTIONS.idempotencyKeyReused,
          entityType: ENTITY_TYPES.idempotencyKey,
          entityId: reservation.record.id,
          afterData: { operation, key, reason: 'request_hash_mismatch' },
          ipAddress: request.ip,
          userAgent: request.headers['user-agent'],
          traceId: getTraceId(),
        });
        throw new BusinessRuleError(
          'IDEMPOTENCY_KEY_REUSED',
          'La clave de idempotencia ya fue utilizada con un contenido distinto.',
          { operation },
        );
      case 'completed':
      case 'failed':
        response.status(reservation.record.responseStatus ?? 200);
        return new Observable((subscriber) => {
          subscriber.next(reservation.record.responseBody);
          subscriber.complete();
        });
      case 'in_progress':
        await this.auditService.record({
          actorUserId: user.id,
          action: AUDIT_ACTIONS.idempotencyKeyConflict,
          entityType: ENTITY_TYPES.idempotencyKey,
          entityId: reservation.record.id,
          afterData: { operation, key },
          ipAddress: request.ip,
          userAgent: request.headers['user-agent'],
          traceId: getTraceId(),
        });
        throw new ConflictError(
          'IDEMPOTENCY_IN_PROGRESS',
          'La operación con esta clave está en proceso. Espere e intente de nuevo.',
        );
      case 'new':
        break;
    }

    try {
      const result = await lastValueFrom(next.handle());
      await this.idempotencyService.complete(
        reservation.record.id,
        response.statusCode,
        result,
        extractResource(result),
      );
      return new Observable((subscriber) => {
        subscriber.next(result);
        subscriber.complete();
      });
    } catch (error) {
      const payload = buildErrorPayload(error, {
        traceId: getTraceId(),
        path,
        isProduction: this.config.get<string>(APP_CONFIG_KEYS.nodeEnv) === 'production',
      });
      await this.idempotencyService.fail(reservation.record.id, payload.statusCode, payload);
      this.logger.warn('Idempotent operation failed', {
        operation,
        code: payload.code,
      });
      throw error;
    }
  }
}

function extractResource(result: unknown): { type?: string; id?: string } | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const record = result as Record<string, unknown>;
  return typeof record.id === 'string' ? { id: record.id } : undefined;
}
