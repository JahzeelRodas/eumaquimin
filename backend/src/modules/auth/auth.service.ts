
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { APP_CONFIG_KEYS } from '../../config/app.config';
import { AUDIT_ACTIONS, ENTITY_TYPES } from '../../common/constants/metadata.constants';
import {
  AccountLockedError,
  BusinessRuleError,
  UnauthorizedError,
} from '../../common/exceptions/app-error';
import { randomToken, sha256Hex } from '../../common/utils/crypto.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PrismaService } from '../../database/prisma.service';
import { UsersService, type UserView } from '../users/users.service';
import { AuditService } from '../audit/audit.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ThemePreferenceDto } from './dto/update-theme.dto';
import { PasswordPolicyService } from './services/password-policy.service';
import { SessionsService } from './services/sessions.service';
import { TokenService } from './services/token.service';

const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
  traceId?: string;
}

export interface AuthResult {
  user: UserView;
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

export interface SessionView {
  id: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
  isCurrent: boolean;
}

@Injectable()
export class AuthService {
  private dummyHashPromise?: Promise<string>;

  constructor(
    private readonly usersService: UsersService,
    private readonly sessionsService: SessionsService,
    private readonly tokenService: TokenService,
    private readonly passwordPolicy: PasswordPolicyService,
    private readonly auditService: AuditService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}


  async login(dto: LoginDto, meta: RequestMeta): Promise<AuthResult> {
    const user = await this.usersService.findByIdentifier(dto.identifier);
    const now = new Date();

    if (!user) {
      // Verificación ficticia para reducir la diferencia de tiempo
      // entre un usuario existente y uno inexistente.
      await argon2.verify(await this.getDummyHash(), dto.password).catch(() => false);

      throw new UnauthorizedError(
        'AUTH_INVALID_CREDENTIALS',
        'Credenciales no válidas. Verifique su correo, nombre de usuario y contraseña.',
      );
    }

    if (user.status !== 'ACTIVE' || user.deletedAt !== null) {
      await this.auditService.record({
        actorUserId: user.id,
        action: AUDIT_ACTIONS.loginFailed,
        entityType: ENTITY_TYPES.user,
        entityId: user.id,
        afterData: { reason: 'USER_NOT_ACTIVE' },
        ...meta,
      });

      throw new UnauthorizedError(
        'AUTH_INVALID_CREDENTIALS',
        'Credenciales no válidas. Verifique su correo, nombre de usuario y contraseña.',
      );
    }

    if (user.lockedUntil && user.lockedUntil > now) {
      throw new AccountLockedError();
    }

    const passwordValid = await argon2
      .verify(user.passwordHash, dto.password)
      .catch(() => false);

    if (!passwordValid) {
      const maxAttempts = this.config.getOrThrow<number>(
        APP_CONFIG_KEYS.authMaxFailedAttempts,
      );
      const lockMinutes = this.config.getOrThrow<number>(
        APP_CONFIG_KEYS.authLockMinutes,
      );

      const result = await this.usersService.registerFailedLogin(
        user.id,
        maxAttempts,
        lockMinutes,
      );

      await this.auditService.record({
        actorUserId: user.id,
        action: AUDIT_ACTIONS.loginFailed,
        entityType: ENTITY_TYPES.user,
        entityId: user.id,
        afterData: {
          failedLoginAttempts: result.failedLoginAttempts,
          locked: Boolean(result.lockedUntil),
        },
        ...meta,
      });

      if (result.lockedUntil && result.lockedUntil > new Date()) {
        throw new AccountLockedError();
      }

      throw new UnauthorizedError(
        'AUTH_INVALID_CREDENTIALS',
        'Credenciales no válidas. Verifique su correo, nombre de usuario y contraseña.',
      );
    }

    await this.usersService.registerSuccessfulLogin(user.id);

    const refreshToken = this.tokenService.generateRefreshToken();

    const session = await this.sessionsService.createSession({
      userId: user.id,
      rawRefreshToken: refreshToken,
      expiresAt: this.tokenService.refreshExpiresAt(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      familyId: randomUUID(),
      maxSessions: this.config.getOrThrow<number>(
        APP_CONFIG_KEYS.authMaxSessions,
      ),
    });

    const accessToken = await this.tokenService.signAccessToken(
      user.id,
      session.id,
    );

    const csrfToken = this.tokenService.generateCsrfToken();

    await this.auditService.record({
      actorUserId: user.id,
      action: AUDIT_ACTIONS.userLoggedIn,
      entityType: ENTITY_TYPES.session,
      entityId: session.id,
      afterData: { email: user.email },
      ...meta,
    });

    return {
      user: this.usersService.toView(user),
      accessToken,
      refreshToken,
      csrfToken,
    };
  }


  async refresh(rawRefreshToken: string, meta: RequestMeta): Promise<AuthResult> {
    const hash = this.tokenService.hashToken(rawRefreshToken);
    const session = await this.sessionsService.findByRefreshHash(hash);

    if (!session) {
      throw new UnauthorizedError(
        'AUTH_REFRESH_INVALID',
        'Sesión no válida o expirada.',
      );
    }

    if (session.status === 'REVOKED') {
      // Una sesión revocada solo se considera reutilizada si fue sustituida
      // por otra sesión durante una rotación de refresh token.
      if (!session.replacedBySessionId) {
        throw new UnauthorizedError(
          'AUTH_REFRESH_INVALID',
          'Sesión no válida o expirada.',
        );
      }

      await this.sessionsService.revokeFamily(session.familyId);

      await this.auditService.record({
        actorUserId: session.userId,
        action: AUDIT_ACTIONS.refreshReuseDetected,
        entityType: ENTITY_TYPES.session,
        entityId: session.id,
        afterData: {
          familyId: session.familyId,
          reason: 'REFRESH_TOKEN_REUSE',
        },
        ...meta,
      });

      throw new UnauthorizedError(
        'AUTH_REFRESH_REUSED',
        'Sesión no válida o expirada.',
      );
    }

    if (session.status === 'EXPIRED' || session.expiresAt <= new Date()) {
      await this.sessionsService.revokeSession(session.id, 'EXPIRED');

      throw new UnauthorizedError(
        'AUTH_REFRESH_EXPIRED',
        'Sesión no válida o expirada.',
      );
    }

    if (session.user.status !== 'ACTIVE' || session.user.deletedAt !== null) {
      await this.sessionsService.revokeFamily(session.familyId);

      throw new UnauthorizedError(
        'AUTH_SESSION_INVALID',
        'Sesión no válida o expirada.',
      );
    }

    const newRefreshToken = this.tokenService.generateRefreshToken();

    let rotated;

    try {
      rotated = await this.sessionsService.rotateSession(
        session,
        newRefreshToken,
        this.tokenService.refreshExpiresAt(),
        meta.ipAddress,
        meta.userAgent,
        this.config.getOrThrow<number>(APP_CONFIG_KEYS.authMaxSessions),
      );
    } catch (error) {
      if (
        !(error instanceof UnauthorizedError) ||
        error.code !== 'AUTH_REFRESH_REUSED'
      ) {
        throw error;
      }

      // Otra solicitud pudo completar la rotación mientras esta solicitud
      // esperaba el bloqueo de usuario. Consultamos el estado actualizado.
      const currentSession = await this.sessionsService.findByRefreshHash(hash);

      if (
        currentSession?.status === 'REVOKED' &&
        currentSession.replacedBySessionId !== null
      ) {
        await this.sessionsService.revokeFamily(currentSession.familyId);

        await this.auditService.record({
          actorUserId: currentSession.userId,
          action: AUDIT_ACTIONS.refreshReuseDetected,
          entityType: ENTITY_TYPES.session,
          entityId: currentSession.id,
          afterData: {
            familyId: currentSession.familyId,
            reason: 'REFRESH_TOKEN_REUSE',
          },
          ...meta,
        });
      }

      throw error;
    }

    const accessToken = await this.tokenService.signAccessToken(
      session.userId,
      rotated.id,
    );

    const csrfToken = this.tokenService.generateCsrfToken();

    return {
      user: this.usersService.toView(session.user),
      accessToken,
      refreshToken: newRefreshToken,
      csrfToken,
    };
  }

  async logout(user: AuthenticatedUser, meta: RequestMeta): Promise<void> {
    await this.sessionsService.revokeSession(user.sessionId);
    await this.auditService.record({
      actorUserId: user.id,
      action: AUDIT_ACTIONS.userLoggedOut,
      entityType: ENTITY_TYPES.session,
      entityId: user.sessionId,
      ...meta,
    });
  }

  async logoutAll(user: AuthenticatedUser, meta: RequestMeta): Promise<{ revoked: number }> {
    const revoked = await this.sessionsService.revokeAllForUser(user.id);
    await this.auditService.record({
      actorUserId: user.id,
      action: AUDIT_ACTIONS.allSessionsRevoked,
      entityType: ENTITY_TYPES.user,
      entityId: user.id,
      afterData: { revoked },
      ...meta,
    });
    return { revoked };
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
    meta: RequestMeta,
  ): Promise<{ message: string; resetToken?: string }> {
    const neutralMessage =
      'Si el correo está registrado, recibirá las instrucciones para restablecer la contraseña.';
    const user = await this.usersService.findByEmail(dto.email);
    if (!user || user.status !== 'ACTIVE') {
      return { message: neutralMessage };
    }

    const ttlMinutes = this.config.getOrThrow<number>(
      APP_CONFIG_KEYS.passwordResetTtlMinutes,
    );
    const rawToken = randomToken(48);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      }),
    ]);

    await this.auditService.record({
      actorUserId: user.id,
      action: AUDIT_ACTIONS.passwordResetRequested,
      entityType: ENTITY_TYPES.user,
      entityId: user.id,
      ...meta,
    });

    const devReturn =
      this.config.get<boolean>(APP_CONFIG_KEYS.authDevReturnResetToken) === true &&
      this.config.get<string>(APP_CONFIG_KEYS.nodeEnv) !== 'production';

    return {
      message: neutralMessage,
      ...(devReturn ? { resetToken: rawToken } : {}),
    };
  }

  async resetPassword(dto: ResetPasswordDto, meta: RequestMeta): Promise<{ message: string }> {
    const tokenHash = sha256Hex(dto.token);
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !resetToken ||
      resetToken.usedAt !== null ||
      resetToken.expiresAt <= new Date() ||
      resetToken.user.status !== 'ACTIVE' ||
      resetToken.user.deletedAt !== null
    ) {
      throw new BusinessRuleError(
        'PASSWORD_RESET_INVALID',
        'El enlace de recuperación no es válido o ya expiró.',
      );
    }

    this.passwordPolicy.validate(dto.newPassword, {
      email: resetToken.user.email,
      firstName: resetToken.user.firstName,
      lastName: resetToken.user.lastName,
    });

    const samePassword = await argon2
      .verify(resetToken.user.passwordHash, dto.newPassword)
      .catch(() => false);
    if (samePassword) {
      throw new BusinessRuleError(
        'PASSWORD_REUSE',
        'La nueva contraseña debe ser distinta de la contraseña actual.',
      );
    }

    const passwordHash = await argon2.hash(dto.newPassword, ARGON2_OPTIONS);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetToken.userId },
        data: {
          passwordHash,
          passwordChangedAt: now,
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { usedAt: now },
      }),
      this.prisma.session.updateMany({
        where: { userId: resetToken.userId, status: 'ACTIVE' },
        data: { status: 'REVOKED', revokedAt: now },
      }),
    ]);

    await this.auditService.record({
      actorUserId: resetToken.userId,
      action: AUDIT_ACTIONS.passwordResetCompleted,
      entityType: ENTITY_TYPES.user,
      entityId: resetToken.userId,
      ...meta,
    });

    return { message: 'Contraseña restablecida. Inicie sesión con la nueva contraseña.' };
  }

  async changePassword(
    user: AuthenticatedUser,
    dto: ChangePasswordDto,
    meta: RequestMeta,
  ): Promise<{ message: string }> {
    const current = await this.usersService.findByIdWithAccess(user.id);
    if (!current) {
      throw new UnauthorizedError('AUTH_SESSION_INVALID', 'Sesión no válida o expirada.');
    }

    const currentValid = await argon2
      .verify(current.passwordHash, dto.currentPassword)
      .catch(() => false);
    if (!currentValid) {
      throw new BusinessRuleError(
        'CURRENT_PASSWORD_INVALID',
        'La contraseña actual no es correcta.',
      );
    }

    this.passwordPolicy.validate(dto.newPassword, {
      email: current.email,
      firstName: current.firstName,
      lastName: current.lastName,
    });

    const samePassword = await argon2
      .verify(current.passwordHash, dto.newPassword)
      .catch(() => false);
    if (samePassword) {
      throw new BusinessRuleError(
        'PASSWORD_REUSE',
        'La nueva contraseña debe ser distinta de la contraseña actual.',
      );
    }

    const passwordHash = await argon2.hash(dto.newPassword, ARGON2_OPTIONS);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: current.id },
        data: {
          passwordHash,
          passwordChangedAt: now,
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.session.updateMany({
        where: { userId: current.id, status: 'ACTIVE' },
        data: { status: 'REVOKED', revokedAt: now },
      }),
    ]);

    await this.auditService.record({
      actorUserId: current.id,
      action: AUDIT_ACTIONS.passwordChanged,
      entityType: ENTITY_TYPES.user,
      entityId: current.id,
      ...meta,
    });

    return { message: 'Contraseña actualizada. Inicie sesión nuevamente.' };
  }

  async getMe(user: AuthenticatedUser): Promise<UserView & { sessionId: string }> {
    const current = await this.usersService.findByIdWithAccess(user.id);
    if (!current) {
      throw new UnauthorizedError('AUTH_SESSION_INVALID', 'Sesión no válida o expirada.');
    }
    return { ...this.usersService.toView(current), sessionId: user.sessionId };
  }

  async updateTheme(
    user: AuthenticatedUser,
    theme: ThemePreferenceDto,
    meta: RequestMeta,
  ): Promise<{ theme: ThemePreferenceDto }> {
    await this.usersService.updateTheme(user.id, theme);
    await this.auditService.record({
      actorUserId: user.id,
      action: AUDIT_ACTIONS.themeChanged,
      entityType: ENTITY_TYPES.user,
      entityId: user.id,
      beforeData: { themePreference: user.themePreference },
      afterData: { themePreference: theme },
      ...meta,
    });
    return { theme };
  }

  async listSessions(user: AuthenticatedUser): Promise<SessionView[]> {
    const sessions = await this.sessionsService.listForUser(user.id);
    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      isCurrent: session.id === user.sessionId,
    }));
  }

  async revokeSession(
    user: AuthenticatedUser,
    sessionId: string,
    meta: RequestMeta,
  ): Promise<{ revoked: boolean; current: boolean }> {
    await this.sessionsService.revokeSessionForUser(user.id, sessionId);
    const current = sessionId === user.sessionId;
    await this.auditService.record({
      actorUserId: user.id,
      action: AUDIT_ACTIONS.sessionRevoked,
      entityType: ENTITY_TYPES.session,
      entityId: sessionId,
      ...meta,
    });
    return { revoked: true, current };
  }

  async revokeAllSessions(
    user: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<{ revoked: number }> {
    return this.logoutAll(user, meta);
  }

  private getDummyHash(): Promise<string> {
    this.dummyHashPromise ??= argon2.hash(randomToken(24), ARGON2_OPTIONS);
    return this.dummyHashPromise;
  }
}
