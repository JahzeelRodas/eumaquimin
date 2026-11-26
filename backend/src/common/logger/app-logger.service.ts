import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pino from 'pino';
import { APP_CONFIG_KEYS } from '../../config/app.config';
import { getTraceId } from './request-context';

type LogContext = Record<string, unknown>;

@Injectable()
export class AppLogger {
  private readonly logger: pino.Logger;

  constructor(config: ConfigService) {
    const level = config.get<string>(APP_CONFIG_KEYS.logLevel) ?? 'info';
    const pretty = config.get<boolean>(APP_CONFIG_KEYS.logPretty) === true;
    const appName = config.get<string>(APP_CONFIG_KEYS.appName) ?? 'eumaquimin';

    this.logger = pino({
      level,
      base: {
        app: appName,
        env: config.get<string>(APP_CONFIG_KEYS.nodeEnv) ?? 'development',
      },
      timestamp: pino.stdTimeFunctions.isoTime,
      serializers: { err: pino.stdSerializers.err },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'password',
          'currentPassword',
          'newPassword',
          'token',
          'accessToken',
          'refreshToken',
          'csrfToken',
          '*.password',
          '*.token',
        ],
        censor: '[REDACTED]',
      },
      transport: pretty
        ? {
            target: 'pino-pretty',
            options: {
              colorize: true,
              singleLine: true,
              translateTime: 'SYS:standard',
            },
          }
        : undefined,
    });
  }

  info(message: string, context?: LogContext): void {
    this.logger.info(this.withTrace(context), message);
  }

  warn(message: string, context?: LogContext): void {
    this.logger.warn(this.withTrace(context), message);
  }

  debug(message: string, context?: LogContext): void {
    this.logger.debug(this.withTrace(context), message);
  }

  error(message: string, error?: unknown, context?: LogContext): void {
    this.logger.error(
      {
        ...this.withTrace(context),
        ...(error !== undefined ? { err: error } : {}),
      },
      message,
    );
  }

  private withTrace(context?: LogContext): LogContext {
    const traceId = getTraceId();
    return {
      ...(traceId ? { traceId } : {}),
      ...(context ?? {}),
    };
  }
}
