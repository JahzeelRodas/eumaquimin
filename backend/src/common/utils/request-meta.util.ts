import type { Request } from 'express';
import { getTraceId } from '../logger/request-context';
import { getClientIp, getUserAgent } from './request.util';

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
  traceId?: string;
}

export function requestMeta(request: Request): RequestMeta {
  return {
    ipAddress: getClientIp(request),
    userAgent: getUserAgent(request),
    traceId: getTraceId(),
  };
}
