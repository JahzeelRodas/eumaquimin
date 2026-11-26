import { HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../exceptions/app-error';

export interface ErrorPayload {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  traceId?: string;
  timestamp: string;
  path: string;
}

const STATUS_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'AUTH_UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'AUTH_FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.LOCKED]: 'LOCKED',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_ERROR',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

export function mapPrismaError(error: Prisma.PrismaClientKnownRequestError): {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
} {
  switch (error.code) {
    case 'P2002':
      return {
        statusCode: HttpStatus.CONFLICT,
        code: 'CONFLICT_UNIQUE',
        message: 'Ya existe un registro con los mismos datos únicos.',
        details: { target: error.meta?.target },
      };
    case 'P2003':
      return {
        statusCode: HttpStatus.CONFLICT,
        code: 'CONFLICT_FOREIGN_KEY',
        message: 'La operación viola una referencia existente.',
        details: { field: error.meta?.field_name },
      };
    case 'P2025':
      return {
        statusCode: HttpStatus.NOT_FOUND,
        code: 'NOT_FOUND',
        message: 'El recurso solicitado no existe.',
      };
    case 'P2000':
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'VALUE_TOO_LONG',
        message: 'Uno de los valores excede la longitud permitida.',
      };
    default:
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        code: 'DATABASE_ERROR',
        message: 'Error interno al procesar la solicitud.',
      };
  }
}

export function buildErrorPayload(
  exception: unknown,
  options: { traceId?: string; path: string; isProduction: boolean },
): ErrorPayload {
  const base = {
    traceId: options.traceId,
    timestamp: new Date().toISOString(),
    path: options.path,
  };

  if (exception instanceof AppError) {
    return {
      statusCode: exception.statusCode,
      code: exception.code,
      message: exception.message,
      ...(exception.details !== undefined ? { details: exception.details } : {}),
      ...base,
    };
  }

  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = mapPrismaError(exception);
    return {
      ...mapped,
      ...(mapped.statusCode >= 500 && options.isProduction
        ? { message: 'Error interno al procesar la solicitud.' }
        : {}),
      ...base,
    };
  }

  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();

    if (typeof response === 'string') {
      return {
        statusCode,
        code: STATUS_CODES[statusCode] ?? `HTTP_${statusCode}`,
        message: response,
        ...base,
      };
    }

    if (response && typeof response === 'object') {
      const record = response as Record<string, unknown>;
      const rawMessage = record.message;
      const isValidation = statusCode === HttpStatus.BAD_REQUEST && Array.isArray(rawMessage);

      return {
        statusCode,
        code:
          typeof record.code === 'string'
            ? record.code
            : isValidation
              ? 'VALIDATION_ERROR'
              : (STATUS_CODES[statusCode] ?? `HTTP_${statusCode}`),
        message: isValidation
          ? 'La solicitud contiene datos inválidos.'
          : typeof rawMessage === 'string'
            ? rawMessage
            : exception.message,
        ...(isValidation ? { details: rawMessage } : {}),
        ...(record.details !== undefined ? { details: record.details } : {}),
        ...base,
      };
    }

    return {
      statusCode,
      code: STATUS_CODES[statusCode] ?? `HTTP_${statusCode}`,
      message: exception.message,
      ...base,
    };
  }

  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'INTERNAL_ERROR',
    message: options.isProduction
      ? 'Error interno del servidor.'
      : exception instanceof Error
        ? exception.message
        : 'Error interno del servidor.',
    ...base,
  };
}
