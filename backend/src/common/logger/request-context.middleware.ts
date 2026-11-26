import { randomUUID } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { runWithTraceId } from './request-context';

const TRACE_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(request: Request, response: Response, next: NextFunction): void {
    const incoming = request.headers['x-request-id'];
    const candidate = typeof incoming === 'string' ? incoming.trim() : '';
    const traceId = TRACE_ID_PATTERN.test(candidate) ? candidate : randomUUID();

    (request as Request & { traceId?: string }).traceId = traceId;
    response.setHeader('X-Request-Id', traceId);

    runWithTraceId(traceId, () => next());
  }
}
