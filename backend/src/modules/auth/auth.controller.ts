import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { getTraceId } from '../../common/logger/request-context';
import { getClientIp, getUserAgent } from '../../common/utils/request.util';
import { UnauthorizedError } from '../../common/exceptions/app-error';
import { COOKIE_NAMES } from '../../config/app.config';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { AuthService, type RequestMeta } from './auth.service';
import { AuthCookieService } from './services/auth-cookie.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateThemeDto } from './dto/update-theme.dto';

type RequestWithCookies = Request & { cookies?: Record<string, string> };

@ApiTags('autenticación')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly cookieService: AuthCookieService,
  ) {}

  @Public()
  @SkipCsrf()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Inicia sesión y emite cookies httpOnly' })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(dto, this.meta(request));
    this.cookieService.setAuthCookies(response, result);
    return { user: result.user };
  }

  @Public()
  @SkipCsrf()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rota el refresh token y emite nuevas cookies' })
  async refresh(
    @Req() request: RequestWithCookies,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = request.cookies?.[COOKIE_NAMES.refresh];
    if (!refreshToken) {
      this.cookieService.clearAuthCookies(response);
      throw new UnauthorizedError('AUTH_REFRESH_MISSING', 'Sesión no válida o expirada.');
    }

    let result: Awaited<ReturnType<AuthService['refresh']>>;
    try {
      result = await this.authService.refresh(refreshToken, this.meta(request));
    } catch (error) {
      // Si el refresh ya no es válido, no dejamos cookies de sesión obsoletas
      // en el navegador. El frontend podrá redirigir limpiamente al login.
      if (error instanceof UnauthorizedError) {
        this.cookieService.clearAuthCookies(response);
      }
      throw error;
    }

    this.cookieService.setAuthCookies(response, result);
    return { user: result.user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoca la sesión actual' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.logout(user, this.meta(request));
    this.cookieService.clearAuthCookies(response);
    return { message: 'Sesión cerrada.' };
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoca todas las sesiones del usuario' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.logoutAll(user, this.meta(request));
    this.cookieService.clearAuthCookies(response);
    return { message: 'Todas las sesiones fueron cerradas.', ...result };
  }

  @Public()
  @SkipCsrf()
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Solicita recuperación de contraseña (respuesta neutra)' })
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Req() request: Request) {
    return this.authService.forgotPassword(dto, this.meta(request));
  }

  @Public()
  @SkipCsrf()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Restablece la contraseña con un token de un solo uso' })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.resetPassword(dto, this.meta(request));
    this.cookieService.clearAuthCookies(response);
    return result;
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cambia la contraseña del usuario autenticado' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.changePassword(user, dto, this.meta(request));
    this.cookieService.clearAuthCookies(response);
    return result;
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Devuelve usuario, roles, permisos, sucursales y tema' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user);
  }

  @Patch('me/theme')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Persiste la preferencia de tema del usuario' })
  async updateTheme(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateThemeDto,
    @Req() request: Request,
  ) {
    return this.authService.updateTheme(user, dto.theme, this.meta(request));
  }

  @Get('sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lista las sesiones activas del usuario' })
  async sessions(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.authService.listSessions(user) };
  }

  @Delete('sessions/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoca una sesión activa del usuario' })
  async revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') sessionId: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.revokeSession(user, sessionId, this.meta(request));
    if (result.current) {
      this.cookieService.clearAuthCookies(response);
    }
    return result;
  }

  @Delete('sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoca todas las sesiones activas del usuario' })
  async revokeAllSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.revokeAllSessions(user, this.meta(request));
    this.cookieService.clearAuthCookies(response);
    return result;
  }

  private meta(request: Request): RequestMeta {
    return {
      ipAddress: getClientIp(request),
      userAgent: getUserAgent(request),
      traceId: getTraceId(),
    };
  }
}
