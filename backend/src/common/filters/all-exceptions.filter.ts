import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { APP_CONFIG_KEYS } from '../../config/app.config';
import { AppLogger } from '../logger/app-logger.service';
import { getTraceId } from '../logger/request-context';
import { buildErrorPayload } from './error-payload';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    private readonly logger: AppLogger,
    private readonly config: ConfigService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const isProduction = this.config.get<string>(APP_CONFIG_KEYS.nodeEnv) === 'production';
    const traceId = getTraceId() ?? (request as Request & { traceId?: string }).traceId;

    const payload = buildErrorPayload(exception, {
      traceId,
      path: request.originalUrl ?? request.url,
      isProduction,
    });

    if (response.headersSent) {
      return;
    }

    if (payload.statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error('Unhandled request error', exception, {
        statusCode: payload.statusCode,
        code: payload.code,
        method: request.method,
        path: request.originalUrl,
      });
    } else if (!(exception instanceof HttpException) || payload.statusCode >= 400) {
      this.logger.warn('Request rejected', {
        statusCode: payload.statusCode,
        code: payload.code,
        method: request.method,
        path: request.originalUrl,
      });
    }

    response.status(payload.statusCode).json(payload);
  }
}
