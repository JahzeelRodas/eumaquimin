
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma, type Session, type SessionStatus } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { NotFoundError, UnauthorizedError } from '../../../common/exceptions/app-error';
import { userAccessInclude, type UserWithAccess } from '../../users/users.service';
import { TokenService } from './token.service';

export type SessionWithUser = Session & { user: UserWithAccess };

export interface CreateSessionInput {
  userId: string;
  rawRefreshToken: string;
  expiresAt: Date;
  ipAddress?: string;
  userAgent?: string;
  familyId?: string;
  maxSessions: number;
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
  ) {}

  async createSession(input: CreateSessionInput): Promise<Session> {
    const familyId = input.familyId ?? randomUUID();
    const refreshTokenHash = this.tokenService.hashToken(input.rawRefreshToken);

    return this.prisma.$transaction(async (transaction) => {
      await this.lockUser(transaction, input.userId);

      await this.enforceSessionLimit(
        transaction,
        input.userId,
        input.maxSessions,
      );

      return transaction.session.create({
        data: {
          userId: input.userId,
          familyId,
          refreshTokenHash,
          expiresAt: input.expiresAt,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
        },
      });
    });
  }

  findByRefreshHash(hash: string): Promise<SessionWithUser | null> {
    return this.prisma.session.findUnique({
      where: { refreshTokenHash: hash },
      include: { user: { include: userAccessInclude } },
    });
  }

  findById(sessionId: string): Promise<Session | null> {
    return this.prisma.session.findUnique({
      where: { id: sessionId },
    });
  }

  async rotateSession(
    current: Session,
    rawRefreshToken: string,
    expiresAt: Date,
    ipAddress: string | undefined,
    userAgent: string | undefined,
    maxSessions: number,
  ): Promise<Session> {
    const refreshTokenHash = this.tokenService.hashToken(rawRefreshToken);

    return this.prisma.$transaction(async (transaction) => {
      await this.lockUser(transaction, current.userId);

      const created = await transaction.session.create({
        data: {
          userId: current.userId,
          familyId: current.familyId,
          refreshTokenHash,
          expiresAt,
          ipAddress,
          userAgent,
        },
      });

      const now = new Date();

      const revoked = await transaction.session.updateMany({
        where: {
          id: current.id,
          status: 'ACTIVE',
        },
        data: {
          status: 'REVOKED',
          revokedAt: now,
          lastUsedAt: now,
          replacedBySessionId: created.id,
        },
      });

      if (revoked.count !== 1) {
        throw new UnauthorizedError(
          'AUTH_REFRESH_REUSED',
          'Sesión no válida o expirada.',
        );
      }

      await this.enforceSessionLimit(
        transaction,
        current.userId,
        maxSessions,
        created.id,
      );

      return created;
    });
  }

  async revokeSession(
    sessionId: string,
    reasonStatus: SessionStatus = 'REVOKED',
  ): Promise<void> {
    await this.prisma.session.updateMany({
      where: {
        id: sessionId,
        status: 'ACTIVE',
      },
      data: {
        status: reasonStatus,
        revokedAt: new Date(),
      },
    });
  }

  async revokeSessionForUser(
    userId: string,
    sessionId: string,
  ): Promise<void> {
    const result = await this.prisma.session.updateMany({
      where: {
        id: sessionId,
        userId,
        status: 'ACTIVE',
      },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
      },
    });

    if (result.count === 0) {
      throw new NotFoundError(
        'SESSION_NOT_FOUND',
        'La sesión no existe o ya fue revocada.',
      );
    }
  }

  async revokeFamily(familyId: string): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: {
        familyId,
        status: 'ACTIVE',
      },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
      },
    });

    return result.count;
  }

  async revokeAllForUser(userId: string): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        status: 'ACTIVE',
      },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
      },
    });

    return result.count;
  }

  listForUser(userId: string): Promise<Session[]> {
    return this.prisma.session.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  countActive(userId: string): Promise<number> {
    return this.prisma.session.count({
      where: {
        userId,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
      },
    });
  }

  async purgeExpired(before: Date): Promise<number> {
    const result = await this.prisma.session.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: before } },
          {
            status: 'REVOKED',
            revokedAt: { lt: before },
          },
        ],
      },
    });

    return result.count;
  }

  private async lockUser(
    transaction: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM users
      WHERE id = ${userId}::uuid
      FOR UPDATE
    `;
  }

  private async enforceSessionLimit(
    transaction: Prisma.TransactionClient,
    userId: string,
    maxSessions: number,
    keepSessionId?: string,
  ): Promise<void> {
    const active = await transaction.session.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
        ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });

    const allowedExisting = maxSessions - 1;
    const excess = active.length - allowedExisting;

    if (excess <= 0) {
      return;
    }

    const toRevoke = active
      .slice(0, excess)
      .map((session) => session.id);

    if (toRevoke.length > 0) {
      await transaction.session.updateMany({
        where: {
          id: { in: toRevoke },
        },
        data: {
          status: 'REVOKED',
          revokedAt: new Date(),
        },
      });
    }
  }
}
