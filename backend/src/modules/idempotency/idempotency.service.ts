import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type IdempotencyKey } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { APP_CONFIG_KEYS } from '../../config/app.config';

export type IdempotencyReservation =
  | { state: 'new'; record: IdempotencyKey }
  | { state: 'completed'; record: IdempotencyKey }
  | { state: 'failed'; record: IdempotencyKey }
  | { state: 'in_progress'; record: IdempotencyKey }
  | { state: 'mismatch'; record: IdempotencyKey };

@Injectable()
export class IdempotencyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async reserve(input: {
    userId: string;
    operation: string;
    endpoint: string;
    key: string;
    requestHash: string;
  }): Promise<IdempotencyReservation> {
    const ttlHours = this.config.get<number>(APP_CONFIG_KEYS.idempotencyTtlHours) ?? 48;
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    try {
      const record = await this.prisma.idempotencyKey.create({
        data: {
          userId: input.userId,
          operation: input.operation,
          endpoint: input.endpoint,
          key: input.key,
          requestHash: input.requestHash,
          expiresAt,
        },
      });
      return { state: 'new', record };
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      ) {
        throw error;
      }
    }

    const existing = await this.prisma.idempotencyKey.findUnique({
      where: {
        userId_operation_key: {
          userId: input.userId,
          operation: input.operation,
          key: input.key,
        },
      },
    });

    if (!existing) {
      // Condición de carrera: el registro desapareció entre el INSERT y la lectura.
      return this.reserve(input);
    }

    if (existing.expiresAt <= new Date()) {
      const refreshed = await this.prisma.idempotencyKey.updateMany({
        where: { id: existing.id, expiresAt: { lte: new Date() } },
        data: {
          requestHash: input.requestHash,
          status: 'IN_PROGRESS',
          responseStatus: null,
          responseBody: Prisma.JsonNull,
          resourceType: null,
          resourceId: null,
          expiresAt,
        },
      });
      if (refreshed.count === 1) {
        const record = await this.prisma.idempotencyKey.findUniqueOrThrow({
          where: { id: existing.id },
        });
        return { state: 'new', record };
      }
      const current = await this.prisma.idempotencyKey.findUniqueOrThrow({
        where: { id: existing.id },
      });
      return this.classify(current, input.requestHash);
    }

    return this.classify(existing, input.requestHash);
  }

  async complete(
    id: string,
    responseStatus: number,
    responseBody: unknown,
    resource?: { type?: string; id?: string },
  ): Promise<void> {
    await this.prisma.idempotencyKey.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        responseStatus,
        responseBody: toJsonValue(responseBody),
        resourceType: resource?.type,
        resourceId: resource?.id,
      },
    });
  }

  async fail(id: string, responseStatus: number, responseBody: unknown): Promise<void> {
    await this.prisma.idempotencyKey.update({
      where: { id },
      data: {
        status: 'FAILED',
        responseStatus,
        responseBody: toJsonValue(responseBody),
      },
    });
  }

  async purgeExpired(): Promise<number> {
    const result = await this.prisma.idempotencyKey.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
    return result.count;
  }

  private classify(record: IdempotencyKey, requestHash: string): IdempotencyReservation {
    if (record.requestHash !== requestHash) {
      return { state: 'mismatch', record };
    }
    if (record.status === 'COMPLETED') return { state: 'completed', record };
    if (record.status === 'FAILED') return { state: 'failed', record };
    return { state: 'in_progress', record };
  }
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}
