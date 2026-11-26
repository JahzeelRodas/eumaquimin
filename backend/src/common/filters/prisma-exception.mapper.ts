import { Prisma } from '@prisma/client';

/**
 * Mapeo explícito de errores Prisma a la respuesta estable de la API.
 * Se usa desde AllExceptionsFilter y desde el interceptor de idempotencia.
 */
export { mapPrismaError } from './error-payload';

export function isPrismaKnownError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError;
}
