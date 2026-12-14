
import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { Prisma, type ThemePreference, type UserStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PasswordPolicyService } from '../auth/services/password-policy.service';
import {
  PHASE2_AUDIT_ACTIONS,
  ENTITY_TYPES,
} from '../../common/constants/metadata.constants';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
} from '../../common/exceptions/app-error';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import type {
  CreateUserDto,
  UpdateUserDto,
  UpdateUserBranchesDto,
  UserQueryDto,
} from './dto/user.dto';

const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

const USERNAME_MAX_LENGTH = 50;
const USERNAME_GENERATION_ATTEMPTS = 100;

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
  defaultBranch: true,
} satisfies Prisma.UserInclude;

export type UserWithAccess = Prisma.UserGetPayload<{
  include: typeof userAccessInclude;
}>;

export interface UserView {
  id: string;
  email: string;
  username: string | null;
  firstName: string;
  lastName: string;
  status: string;
  mustChangePassword: boolean;
  themePreference: ThemePreference;
  roles: string[];
  permissions: string[];
  branches: Array<{ id: string; code: string; name: string }>;
  defaultBranchId: string | null;
  isSuperAdmin: boolean;
  hasFinancialAccess: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export interface ManagedUserView extends UserView {
  defaultBranch: { id: string; code: string; name: string } | null;
  lockedUntil: Date | null;
  updatedAt: Date;
}

/**
 * Datos mínimos para crear un usuario desde el flujo de empleados.
 */
export interface CreateEmployeeUserInput {
  email: string;
  firstName: string;
  lastName: string;
  branchIds: string[];
  defaultBranchId?: string | null;
}

/**
 * Resultado interno de creación de usuario para empleado-vendedor.
 */
export interface CreatedEmployeeUser {
  user: UserWithAccess;
  temporaryPassword: string;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly passwordPolicy: PasswordPolicyService,
  ) {}

  normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  normalizeUsername(username: string): string {
    return username.trim().toLowerCase();
  }

  findByEmail(email: string): Promise<UserWithAccess | null> {
    return this.prisma.user.findFirst({
      where: {
        email: this.normalizeEmail(email),
        deletedAt: null,
      },
      include: userAccessInclude,
    });
  }

  findByIdentifier(identifier: string): Promise<UserWithAccess | null> {
    const normalized = identifier.trim().toLowerCase();

    return this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { email: normalized },
          { username: normalized },
        ],
      },
      include: userAccessInclude,
    });
  }

  findByIdWithAccess(id: string): Promise<UserWithAccess | null> {
    return this.prisma.user.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: userAccessInclude,
    });
  }

  /**
   * Consulta usuarios administrables.
   *
   * availableForEmployee:
   * - Usuario activo.
   * - Sin empleado asociado.
   * - Sin perfil de vendedor.
   *
   * availableForSeller:
   * - Usuario activo.
   * - Sin perfil de vendedor.
   * - Puede estar asociado a un empleado.
   */
  async findAll(
    query: UserQueryDto,
  ): Promise<PaginatedResult<ManagedUserView>> {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,

      ...(query.status
        ? { status: query.status }
        : {}),

      ...(query.availableForEmployee
        ? {
            status: 'ACTIVE',
            employee: { is: null },
            seller: { is: null },
          }
        : {}),

      ...(query.availableForSeller
        ? {
            status: 'ACTIVE',
            seller: { is: null },
          }
        : {}),

      ...(query.roleCode
        ? {
            roles: {
              some: {
                role: {
                  code: query.roleCode.toUpperCase(),
                },
              },
            },
          }
        : {}),

      ...(query.branchId
        ? {
            branchAccess: {
              some: {
                branchId: query.branchId,
              },
            },
          }
        : {}),

      ...(query.search
        ? {
            OR: [
              {
                email: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                username: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                firstName: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                lastName: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: userAccessInclude,
        orderBy: [
          { firstName: 'asc' },
          { lastName: 'asc' },
        ],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toManagedView(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findManagedById(id: string): Promise<ManagedUserView> {
    const user = await this.findByIdWithAccess(id);

    if (!user) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario no existe.',
      );
    }

    return this.toManagedView(user);
  }

  /**
   * Crea un usuario para el flujo de registro de un empleado-vendedor.
   * Utiliza la transacción recibida desde EmployeesService.
   */
  async createEmployeeUserInTransaction(
    transaction: Prisma.TransactionClient,
    input: CreateEmployeeUserInput,
  ): Promise<CreatedEmployeeUser> {
    const email = this.normalizeEmail(input.email);

    if (!email) {
      throw new BusinessRuleError(
        'USER_EMAIL_REQUIRED',
        'El correo electrónico es obligatorio para crear un vendedor.',
      );
    }

    const existing = await transaction.user.findFirst({
      where: {
        email,
        deletedAt: null,
      },
      select: {
        id: true,
      },
    });

    if (existing) {
      throw new ConflictError(
        'USER_EMAIL_EXISTS',
        'El correo ya está registrado.',
      );
    }

    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();

    if (!firstName || !lastName) {
      throw new BusinessRuleError(
        'USER_NAME_REQUIRED',
        'El nombre y apellido del usuario son obligatorios.',
      );
    }

    const temporaryPassword = this.generateTemporaryPassword({
      firstName,
      lastName,
    });

    this.passwordPolicy.validate(
      temporaryPassword,
      {
        email,
        firstName,
        lastName,
      },
      { allowPersonalData: true },
    );

    const passwordHash = await argon2.hash(
      temporaryPassword,
      ARGON2_OPTIONS,
    );

    const branchIds = Array.from(
      new Set(input.branchIds ?? []),
    );

    await this.validateBranchesInTransaction(
      transaction,
      branchIds,
    );

    const defaultBranchId = input.defaultBranchId ?? null;

    this.validateDefaultBranch(
      defaultBranchId ?? undefined,
      branchIds,
    );

    const role = await transaction.role.findUnique({
      where: {
        code: 'VENDEDOR',
      },
      select: {
        id: true,
      },
    });

    if (!role) {
      throw new BusinessRuleError(
        'USER_ROLE_UNKNOWN',
        'No está configurado el rol VENDEDOR.',
      );
    }

    const username = await this.generateUniqueUsernameInTransaction(
      transaction,
      firstName,
      lastName,
    );

    const user = await transaction.user.create({
      data: {
        email,
        username,
        passwordHash,
        firstName,
        lastName,
        status: 'ACTIVE',
        mustChangePassword: true,
        defaultBranchId,

        roles: {
          create: [
            {
              roleId: role.id,
            },
          ],
        },

        branchAccess: {
          create: branchIds.map((branchId) => ({
            branchId,
          })),
        },
      },
      include: userAccessInclude,
    });

    return {
      user,
      temporaryPassword,
    };
  }

  /**
   * Agrega un rol sin eliminar los roles existentes.
   */
  async assignRoleInTransaction(
    transaction: Prisma.TransactionClient,
    userId: string,
    roleCode: string,
  ): Promise<void> {
    const normalizedRoleCode = roleCode.trim().toUpperCase();

    const role = await transaction.role.findUnique({
      where: {
        code: normalizedRoleCode,
      },
      select: {
        id: true,
      },
    });

    if (!role) {
      throw new BusinessRuleError(
        'USER_ROLE_UNKNOWN',
        `No está configurado el rol ${normalizedRoleCode}.`,
      );
    }

    await transaction.userRole.upsert({
      where: {
        userId_roleId: {
          userId,
          roleId: role.id,
        },
      },
      create: {
        userId,
        roleId: role.id,
      },
      update: {},
    });
  }

  async createUser(
    actor: AuthenticatedUser,
    dto: CreateUserDto,
    meta: RequestMeta,
  ): Promise<ManagedUserView> {
    const email = this.normalizeEmail(dto.email);

    const existing = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      throw new ConflictError(
        'USER_EMAIL_EXISTS',
        'El correo ya está registrado.',
      );
    }

    this.passwordPolicy.validate(dto.password, {
      email,
      firstName: dto.firstName,
      lastName: dto.lastName,
    });

    const roleCodes = Array.from(
      new Set(
        (dto.roleCodes ?? []).map((code) => code.toUpperCase()),
      ),
    );

    if (roleCodes.length === 0) {
      throw new BusinessRuleError(
        'USER_ROLE_REQUIRED',
        'El usuario debe tener al menos un rol asignado.',
      );
    }

    const roles = await this.resolveRoles(roleCodes);
    const branchIds = Array.from(
      new Set(dto.branchIds ?? []),
    );

    await this.validateBranches(branchIds);
    this.validateDefaultBranch(dto.defaultBranchId, branchIds);

    const passwordHash = await argon2.hash(
      dto.password,
      ARGON2_OPTIONS,
    );

    const requestedUsername = dto.username?.trim()
      ? this.normalizeUsername(dto.username)
      : null;

    if (requestedUsername) {
      this.validateUsername(requestedUsername);

      const existingUsername = await this.prisma.user.findUnique({
        where: {
          username: requestedUsername,
        },
        select: {
          id: true,
        },
      });

      if (existingUsername) {
        throw new ConflictError(
          'USER_USERNAME_EXISTS',
          'El nombre de usuario ya está registrado.',
        );
      }
    }

    let user: UserWithAccess | null = null;
    let username = requestedUsername;

    for (
      let attempt = 0;
      attempt < USERNAME_GENERATION_ATTEMPTS;
      attempt += 1
    ) {
      if (!username) {
        username = await this.generateUniqueUsername(
          dto.firstName,
          dto.lastName,
        );
      }

      try {
        user = await this.prisma.$transaction((transaction) =>
          transaction.user.create({
            data: {
              email,
              username,
              passwordHash,
              firstName: dto.firstName,
              lastName: dto.lastName,
              status: dto.status ?? 'ACTIVE',
              mustChangePassword: dto.mustChangePassword ?? true,
              defaultBranchId: dto.defaultBranchId ?? null,

              roles: {
                create: roles.map((role) => ({
                  roleId: role.id,
                })),
              },

              branchAccess: {
                create: branchIds.map((branchId) => ({
                  branchId,
                })),
              },
            },
            include: userAccessInclude,
          }),
        );

        break;
      } catch (error) {
        if (this.isUniqueUsernameViolation(error)) {
          if (requestedUsername) {
            throw new ConflictError(
              'USER_USERNAME_EXISTS',
              'El nombre de usuario ya está registrado.',
            );
          }

          username = null;
          continue;
        }

        if (this.isUniqueEmailViolation(error)) {
          throw new ConflictError(
            'USER_EMAIL_EXISTS',
            'El correo ya está registrado.',
          );
        }

        throw error;
      }
    }

    if (!user) {
      throw new BusinessRuleError(
        'USER_USERNAME_GENERATION_FAILED',
        'No se pudo generar un nombre de usuario único. Intente nuevamente.',
      );
    }

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.userCreated,
      entityType: ENTITY_TYPES.user,
      entityId: user.id,
      afterData: {
        email: user.email,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        status: user.status,
        roleCodes,
        branchIds,
      },
      ...meta,
    });

    return this.toManagedView(user);
  }

  async updateUser(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateUserDto,
    meta: RequestMeta,
  ): Promise<ManagedUserView> {
    const before = await this.findByIdWithAccess(id);

    if (!before) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario no existe.',
      );
    }

    const user = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.firstName === undefined
          ? {}
          : { firstName: dto.firstName }),

        ...(dto.lastName === undefined
          ? {}
          : { lastName: dto.lastName }),
      },
      include: userAccessInclude,
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.userUpdated,
      entityType: ENTITY_TYPES.user,
      entityId: id,
      beforeData: {
        firstName: before.firstName,
        lastName: before.lastName,
      },
      afterData: {
        firstName: user.firstName,
        lastName: user.lastName,
      },
      ...meta,
    });

    return this.toManagedView(user);
  }

  async changeStatus(
    actor: AuthenticatedUser,
    id: string,
    status: UserStatus,
    meta: RequestMeta,
  ): Promise<ManagedUserView> {
    const before = await this.findByIdWithAccess(id);

    if (!before) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario no existe.',
      );
    }

    if (actor.id === id && status !== 'ACTIVE') {
      throw new BusinessRuleError(
        'USER_SELF_DEACTIVATION',
        'No puede desactivar su propia cuenta.',
      );
    }

    if (before.status === 'ACTIVE' && status !== 'ACTIVE') {
      await this.ensureNotLastSuperAdmin(
        before,
        'USER_LAST_SUPER_ADMIN',
      );
    }

    const user = await this.prisma.$transaction(
      async (transaction) => {
        if (status !== 'ACTIVE') {
          await transaction.session.updateMany({
            where: {
              userId: id,
              status: 'ACTIVE',
            },
            data: {
              status: 'REVOKED',
              revokedAt: new Date(),
            },
          });
        }

        return transaction.user.update({
          where: { id },
          data: {
            status,
            ...(status === 'ACTIVE'
              ? {}
              : {
                  failedLoginAttempts: 0,
                  lockedUntil: null,
                }),
          },
          include: userAccessInclude,
        });
      },
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.userStatusChanged,
      entityType: ENTITY_TYPES.user,
      entityId: id,
      beforeData: {
        status: before.status,
      },
      afterData: {
        status,
      },
      ...meta,
    });

    return this.toManagedView(user);
  }

  async updateRoles(
    actor: AuthenticatedUser,
    id: string,
    roleCodes: string[],
    meta: RequestMeta,
  ): Promise<ManagedUserView> {
    const before = await this.findByIdWithAccess(id);

    if (!before) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario no existe.',
      );
    }

    const normalized = Array.from(
      new Set(roleCodes.map((code) => code.toUpperCase())),
    );

    if (normalized.length === 0) {
      throw new BusinessRuleError(
        'USER_ROLE_REQUIRED',
        'El usuario debe tener al menos un rol asignado.',
      );
    }

    const roles = await this.resolveRoles(normalized);

    const keepsSuperAdmin = normalized.includes('SUPER_ADMIN');

    if (!keepsSuperAdmin) {
      await this.ensureNotLastSuperAdmin(
        before,
        'USER_LAST_SUPER_ADMIN',
      );
    }

    const user = await this.prisma.$transaction(
      async (transaction) => {
        await transaction.userRole.deleteMany({
          where: { userId: id },
        });

        await transaction.userRole.createMany({
          data: roles.map((role) => ({
            userId: id,
            roleId: role.id,
          })),
        });

        await transaction.session.updateMany({
          where: {
            userId: id,
            status: 'ACTIVE',
          },
          data: {
            status: 'REVOKED',
            revokedAt: new Date(),
          },
        });

        return transaction.user.findUniqueOrThrow({
          where: { id },
          include: userAccessInclude,
        });
      },
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.userRolesUpdated,
      entityType: ENTITY_TYPES.user,
      entityId: id,
      beforeData: {
        roleCodes: before.roles.map(
          (item) => item.role.code,
        ),
      },
      afterData: {
        roleCodes: normalized,
      },
      ...meta,
    });

    return this.toManagedView(user);
  }

  async updateBranches(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateUserBranchesDto,
    meta: RequestMeta,
  ): Promise<ManagedUserView> {
    const before = await this.findByIdWithAccess(id);

    if (!before) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario no existe.',
      );
    }

    const branchIds = Array.from(
      new Set(dto.branchIds),
    );

    await this.validateBranches(branchIds);
    this.validateDefaultBranch(dto.defaultBranchId, branchIds);

    const user = await this.prisma.$transaction(
      async (transaction) => {
        await transaction.userBranchAccess.deleteMany({
          where: { userId: id },
        });

        if (branchIds.length > 0) {
          await transaction.userBranchAccess.createMany({
            data: branchIds.map((branchId) => ({
              userId: id,
              branchId,
            })),
          });
        }

        await transaction.user.update({
          where: { id },
          data: {
            defaultBranchId: dto.defaultBranchId ?? null,
          },
        });

        await transaction.session.updateMany({
          where: {
            userId: id,
            status: 'ACTIVE',
          },
          data: {
            status: 'REVOKED',
            revokedAt: new Date(),
          },
        });

        return transaction.user.findUniqueOrThrow({
          where: { id },
          include: userAccessInclude,
        });
      },
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.userBranchesUpdated,
      entityType: ENTITY_TYPES.user,
      entityId: id,
      beforeData: {
        branchIds: before.branchAccess.map(
          (item) => item.branchId,
        ),
      },
      afterData: {
        branchIds,
        defaultBranchId: dto.defaultBranchId ?? null,
      },
      ...meta,
    });

    return this.toManagedView(user);
  }

  async listSessions(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        deletedAt: null,
      },
    });

    if (!user) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario no existe.',
      );
    }

    const sessions = await this.prisma.session.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
    }));
  }

  async revokeAllSessions(
    actor: AuthenticatedUser,
    userId: string,
    meta: RequestMeta,
  ): Promise<{ revoked: number }> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        deletedAt: null,
      },
    });

    if (!user) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario no existe.',
      );
    }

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

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.userSessionsRevoked,
      entityType: ENTITY_TYPES.user,
      entityId: userId,
      afterData: {
        revoked: result.count,
      },
      ...meta,
    });

    return {
      revoked: result.count,
    };
  }

  async adminResetPassword(
    actor: AuthenticatedUser,
    userId: string,
    newPassword: string | undefined,
    meta: RequestMeta,
  ): Promise<{
    message: string;
    temporaryPassword?: string;
  }> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        deletedAt: null,
      },
    });

    if (!user) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'El usuario no existe.',
      );
    }

    let password = newPassword;

    if (!password) {
      password = this.generateTemporaryPassword({
        firstName: user.firstName,
        lastName: user.lastName,
      });
    }

    this.passwordPolicy.validate(
      password,
      {
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      { allowPersonalData: !newPassword },
    );

    const passwordHash = await argon2.hash(
      password,
      ARGON2_OPTIONS,
    );

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          mustChangePassword: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),

      this.prisma.session.updateMany({
        where: {
          userId,
          status: 'ACTIVE',
        },
        data: {
          status: 'REVOKED',
          revokedAt: new Date(),
        },
      }),

      this.prisma.passwordResetToken.updateMany({
        where: {
          userId,
          usedAt: null,
        },
        data: {
          usedAt: new Date(),
        },
      }),
    ]);

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.userPasswordReset,
      entityType: ENTITY_TYPES.user,
      entityId: userId,
      afterData: {
        generated: !newPassword,
      },
      ...meta,
    });

    return {
      message:
        'Contraseña restablecida. El usuario deberá cambiarla al iniciar sesión.',
      ...(newPassword
        ? {}
        : { temporaryPassword: password }),
    };
  }

  async registerFailedLogin(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<{
    failedLoginAttempts: number;
    lockedUntil: Date | null;
  }> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        failed_login_attempts: number;
        locked_until: Date | null;
      }>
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

  async updatePassword(
    userId: string,
    passwordHash: string,
  ): Promise<void> {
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

  async updateTheme(
    userId: string,
    theme: ThemePreference,
  ): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        themePreference: theme,
      },
    });
  }

  toView(user: UserWithAccess): UserView {
    const roles = user.roles.map(
      (userRole) => userRole.role.code,
    );

    const permissions = Array.from(
      new Set(
        user.roles.flatMap((userRole) =>
          userRole.role.permissions.map(
            (rolePermission) =>
              rolePermission.permission.code,
          ),
        ),
      ),
    );

    const isSuperAdmin = roles.includes('SUPER_ADMIN');

    return {
      id: user.id,
      email: user.email,
      username: user.username,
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
      defaultBranchId: user.defaultBranchId,
      isSuperAdmin,
      hasFinancialAccess:
        isSuperAdmin ||
        permissions.some((code) =>
          code.endsWith('.view_financial'),
        ),
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    };
  }

  private toManagedView(
    user: UserWithAccess,
  ): ManagedUserView {
    return {
      ...this.toView(user),
      defaultBranch: user.defaultBranch
        ? {
            id: user.defaultBranch.id,
            code: user.defaultBranch.code,
            name: user.defaultBranch.name,
          }
        : null,
      lockedUntil: user.lockedUntil,
      updatedAt: user.updatedAt,
    };
  }

  private async generateUniqueUsername(
    firstName: string,
    lastName: string,
  ): Promise<string> {
    const base = this.buildUsernameBase(
      firstName,
      lastName,
    );

    for (
      let attempt = 0;
      attempt < USERNAME_GENERATION_ATTEMPTS;
      attempt += 1
    ) {
      const suffix =
        attempt === 0
          ? ''
          : String(attempt).padStart(2, '0');

      const candidate =
        `${base.slice(0, USERNAME_MAX_LENGTH - suffix.length)}${suffix}`;

      const existing = await this.prisma.user.findUnique({
        where: {
          username: candidate,
        },
        select: {
          id: true,
        },
      });

      if (!existing) {
        return candidate;
      }
    }

    throw new BusinessRuleError(
      'USER_USERNAME_GENERATION_FAILED',
      'No se pudo generar un nombre de usuario único.',
    );
  }

  private async generateUniqueUsernameInTransaction(
    transaction: Prisma.TransactionClient,
    firstName: string,
    lastName: string,
  ): Promise<string> {
    const base = this.buildUsernameBase(
      firstName,
      lastName,
    );

    for (
      let attempt = 0;
      attempt < USERNAME_GENERATION_ATTEMPTS;
      attempt += 1
    ) {
      const suffix =
        attempt === 0
          ? ''
          : String(attempt).padStart(2, '0');

      const candidate =
        `${base.slice(0, USERNAME_MAX_LENGTH - suffix.length)}${suffix}`;

      const existing = await transaction.user.findUnique({
        where: {
          username: candidate,
        },
        select: {
          id: true,
        },
      });

      if (!existing) {
        return candidate;
      }
    }

    throw new BusinessRuleError(
      'USER_USERNAME_GENERATION_FAILED',
      'No se pudo generar un nombre de usuario único.',
    );
  }

  private buildUsernameBase(
    firstName: string,
    lastName: string,
  ): string {
    const normalizePart = (value: string): string =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    const first = normalizePart(
      firstName.trim().split(/\s+/)[0] ?? '',
    );

    const last = normalizePart(
      lastName.trim().split(/\s+/)[0] ?? '',
    );

    const base = `${first.charAt(0)}${last}`.slice(
      0,
      USERNAME_MAX_LENGTH,
    );

    return base || 'usuario';
  }

  private validateUsername(username: string): void {
    if (
      username.length === 0 ||
      username.length > USERNAME_MAX_LENGTH ||
      !/^[a-z0-9._-]+$/.test(username)
    ) {
      throw new BusinessRuleError(
        'USER_USERNAME_INVALID',
        'El nombre de usuario debe tener hasta 50 caracteres y solo puede contener letras minúsculas, números, puntos, guiones y guiones bajos.',
      );
    }
  }

  private isUniqueUsernameViolation(
    error: unknown,
  ): boolean {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== 'P2002'
    ) {
      return false;
    }

    const target = error.meta?.target;

    if (Array.isArray(target)) {
      return target.some((field) =>
        String(field).toLowerCase().includes('username'),
      );
    }

    return String(target ?? '')
      .toLowerCase()
      .includes('username');
  }

  private isUniqueEmailViolation(
    error: unknown,
  ): boolean {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== 'P2002'
    ) {
      return false;
    }

    const target = error.meta?.target;

    if (Array.isArray(target)) {
      return target.some((field) =>
        String(field).toLowerCase().includes('email'),
      );
    }

    return String(target ?? '')
      .toLowerCase()
      .includes('email');
  }

  private async resolveRoles(
    codes: string[],
  ): Promise<Array<{ id: string; code: string }>> {
    const roles = await this.prisma.role.findMany({
      where: {
        code: {
          in: codes,
        },
      },
      select: {
        id: true,
        code: true,
      },
    });

    if (roles.length !== codes.length) {
      const found = new Set(
        roles.map((role) => role.code),
      );

      throw new BusinessRuleError(
        'USER_ROLE_UNKNOWN',
        'La lista contiene roles desconocidos.',
        {
          unknown: codes.filter(
            (code) => !found.has(code),
          ),
        },
      );
    }

    return roles;
  }

  private async validateBranches(
    branchIds: string[],
  ): Promise<void> {
    if (branchIds.length === 0) return;

    const branches = await this.prisma.branch.findMany({
      where: {
        id: {
          in: branchIds,
        },
      },
      select: {
        id: true,
      },
    });

    if (branches.length !== branchIds.length) {
      const found = new Set(
        branches.map((branch) => branch.id),
      );

      throw new BusinessRuleError(
        'USER_BRANCH_UNKNOWN',
        'La lista contiene sucursales desconocidas.',
        {
          unknown: branchIds.filter(
            (id) => !found.has(id),
          ),
        },
      );
    }
  }

  private async validateBranchesInTransaction(
    transaction: Prisma.TransactionClient,
    branchIds: string[],
  ): Promise<void> {
    if (branchIds.length === 0) return;

    const branches = await transaction.branch.findMany({
      where: {
        id: {
          in: branchIds,
        },
      },
      select: {
        id: true,
      },
    });

    if (branches.length !== branchIds.length) {
      const found = new Set(
        branches.map((branch) => branch.id),
      );

      throw new BusinessRuleError(
        'USER_BRANCH_UNKNOWN',
        'La lista contiene sucursales desconocidas.',
        {
          unknown: branchIds.filter(
            (id) => !found.has(id),
          ),
        },
      );
    }
  }

  private validateDefaultBranch(
    defaultBranchId: string | undefined,
    branchIds: string[],
  ): void {
    if (
      defaultBranchId &&
      !branchIds.includes(defaultBranchId)
    ) {
      throw new BusinessRuleError(
        'USER_DEFAULT_BRANCH_INVALID',
        'La sucursal por defecto debe estar entre las sucursales asignadas.',
      );
    }
  }

  private async ensureNotLastSuperAdmin(
    user: UserWithAccess,
    code: string,
  ): Promise<void> {
    const isSuperAdmin = user.roles.some(
      (item) => item.role.code === 'SUPER_ADMIN',
    );

    if (!isSuperAdmin) return;

    const otherActiveSuperAdmins =
      await this.prisma.user.count({
        where: {
          id: {
            not: user.id,
          },
          status: 'ACTIVE',
          deletedAt: null,
          roles: {
            some: {
              role: {
                code: 'SUPER_ADMIN',
              },
            },
          },
        },
      });

    if (otherActiveSuperAdmins === 0) {
      throw new BusinessRuleError(
        code,
        'La operación dejaría al sistema sin superadministrador activo.',
      );
    }
  }

  /**
   * Genera una contraseña temporal fácil de recordar para el usuario:
   * Nombre + Apellido + dd/MM/yyyy. Ejemplo: JuanPerez+14/12/2026.
   *
   * Se eliminan espacios y acentos para facilitar su escritura. La cuenta
   * sigue marcada con mustChangePassword, por lo que se solicitará cambiarla
   * en el primer inicio de sesión.
   */
  private generateTemporaryPassword(input: {
    firstName: string;
    lastName: string;
    date?: Date;
  }): string {
    const date = input.date ?? new Date();
    const normalizedName =
      `${this.normalizeNameForPassword(input.firstName)}` +
      `${this.normalizeNameForPassword(input.lastName)}`;

    // Garantiza mayúscula y minúscula incluso con nombres de una sola letra.
    const name =
      /[A-Z]/.test(normalizedName) && /[a-z]/.test(normalizedName)
        ? normalizedName
        : `Vendedor${normalizedName}`;

    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();

    return `${name || 'Vendedor'}+${day}/${month}/${year}`;
  }

  private normalizeNameForPassword(value: string): string {
    const firstWord =
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z\s]/g, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)[0] ?? '';

    return firstWord
      ? firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase()
      : '';
  }
}
