import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Response } from 'express';
import { APP_CONFIG_KEYS, AUTH_CONSTANTS, COOKIE_NAMES } from '../../../config/app.config';
import { TokenService } from './token.service';

export interface AuthCookiePayload {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

@Injectable()
export class AuthCookieService {
  constructor(
    private readonly config: ConfigService,
    private readonly tokenService: TokenService,
  ) {}

  setAuthCookies(response: Response, payload: AuthCookiePayload): void {
    response.cookie(COOKIE_NAMES.access, payload.accessToken, {
      ...this.baseOptions(),
      httpOnly: true,
      sameSite: 'lax',
      path: AUTH_CONSTANTS.accessCookiePath,
      // The JWT expires in 15 min, but the cookie remains so the refresh route can rotate it.
      maxAge: this.tokenService.refreshTtlMs,
    });

    response.cookie(COOKIE_NAMES.refresh, payload.refreshToken, {
      ...this.baseOptions(),
      httpOnly: true,
      sameSite: 'strict',
      path: AUTH_CONSTANTS.refreshCookiePath,
      maxAge: this.tokenService.refreshTtlMs,
    });

    response.cookie(COOKIE_NAMES.csrf, payload.csrfToken, {
      ...this.baseOptions(),
      httpOnly: false,
      sameSite: 'lax',
      path: AUTH_CONSTANTS.csrfCookiePath,
      maxAge: this.tokenService.refreshTtlMs,
    });
  }

  clearAuthCookies(response: Response): void {
    response.clearCookie(COOKIE_NAMES.access, {
      ...this.baseOptions(),
      httpOnly: true,
      sameSite: 'lax',
      path: AUTH_CONSTANTS.accessCookiePath,
    });
    response.clearCookie(COOKIE_NAMES.refresh, {
      ...this.baseOptions(),
      httpOnly: true,
      sameSite: 'strict',
      path: AUTH_CONSTANTS.refreshCookiePath,
    });
    response.clearCookie(COOKIE_NAMES.csrf, {
      ...this.baseOptions(),
      httpOnly: false,
      sameSite: 'lax',
      path: AUTH_CONSTANTS.csrfCookiePath,
    });
  }

  private baseOptions(): CookieOptions {
    const domain = this.config.get<string>(APP_CONFIG_KEYS.cookieDomain);
    return {
      secure: this.config.get<boolean>(APP_CONFIG_KEYS.cookieSecure) === true,
      ...(domain ? { domain } : {}),
    };
  }
}
