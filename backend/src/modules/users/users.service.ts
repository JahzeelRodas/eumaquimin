import { Injectable } from '@nestjs/common';
import { Prisma, type ThemePreference } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

export const userAccessInclude = {
  roles: {
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
    },
  },
  branchAccess: { include: { branch: true } },
} satisfies Prisma.UserInclude;

export type UserWithAccess = Prisma.UserGetPayload<{ include: typeof userAccessInclude }>;

export interface UserView {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  mustChangePassword: boolean;
  themePreference: ThemePreference;
  roles: string[];
  permissions: string[];
  branches: Array<{ id: string; code: string; name: string }>;
  isSuperAdmin: boolean;
  hasFinancialAccess: boolean;
  lastLoginAt: Date | null;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  findByEmail(email: string): Promise<UserWithAccess | null> {
    return this.prisma.user.findFirst({
      where: { email: this.normalizeEmail(email), deletedAt: null },
      include: userAccessInclude,
    });
  }

  findByIdWithAccess(id: string): Promise<UserWithAccess | null> {
    return this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: userAccessInclude,
    });
  }

  async registerFailedLogin(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<{ failedLoginAttempts: number; lockedUntil: Date | null }> {
    const rows = await this.prisma.$queryRaw<
      Array<{ failed_login_attempts: number; locked_until: Date | null }>
    >(Prisma.sql`
      UPDATE users
         SET failed_login_attempts = failed_login_attempts + 1,
             locked_until = CASE
               WHEN failed_login_attempts + 1 >= ${maxAttempts}::int
               THEN now() + make_interval(mins => ${lockMinutes}::int)
               ELSE locked_until
             END,
             updated_at = now()
       WHERE id = ${userId}::uuid
       RETURNING failed_login_attempts, locked_until
    `);

    const row = rows[0];
    return {
      failedLoginAttempts: row?.failed_login_attempts ?? 0,
      lockedUntil: row?.locked_until ?? null,
    };
  }

  async registerSuccessfulLogin(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
  }

  async updateTheme(userId: string, theme: ThemePreference): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { themePreference: theme },
    });
  }

  toView(user: UserWithAccess): UserView {
    const roles = user.roles.map((userRole) => userRole.role.code);
    const permissions = Array.from(
      new Set(
        user.roles.flatMap((userRole) =>
          userRole.role.permissions.map((rolePermission) => rolePermission.permission.code),
        ),
      ),
    );
    const isSuperAdmin = roles.includes('SUPER_ADMIN');

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
      themePreference: user.themePreference,
      roles,
      permissions,
      branches: user.branchAccess.map((access) => ({
        id: access.branch.id,
        code: access.branch.code,
        name: access.branch.name,
      })),
      isSuperAdmin,
      hasFinancialAccess:
        isSuperAdmin || permissions.some((code) => code.endsWith('.view_financial')),
      lastLoginAt: user.lastLoginAt,
    };
  }
}
