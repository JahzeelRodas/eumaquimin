
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { APP_CONFIG_KEYS } from '../../../config/app.config';
import { randomToken, sha256Hex } from '../../../common/utils/crypto.util';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.getOrThrow<number>(APP_CONFIG_KEYS.jwtAccessTtlSeconds);
  }

  get refreshTtlSeconds(): number {
    return this.config.getOrThrow<number>(APP_CONFIG_KEYS.jwtRefreshTtlSeconds);
  }

  get accessTtlMs(): number {
    return this.accessTtlSeconds * 1000;
  }

  get refreshTtlMs(): number {
    return this.refreshTtlSeconds * 1000;
  }

  refreshExpiresAt(from: Date = new Date()): Date {
    return new Date(from.getTime() + this.refreshTtlMs);
  }

  generateRefreshToken(): string {
    return randomToken(48);
  }

  generateCsrfToken(): string {
    return randomToken(32);
  }

  hashToken(token: string): string {
    return sha256Hex(token);
  }

  async signAccessToken(userId: string, sessionId: string): Promise<string> {
    return this.jwtService.signAsync(
      { sub: userId, sid: sessionId, type: 'access' },
      {
        secret: this.config.getOrThrow<string>(APP_CONFIG_KEYS.jwtSecret),
        algorithm: 'HS256',
        expiresIn: this.accessTtlSeconds,
        issuer: this.config.getOrThrow<string>(APP_CONFIG_KEYS.jwtIssuer),
        audience: this.config.getOrThrow<string>(APP_CONFIG_KEYS.jwtAudience),
      },
    );
  }
}
