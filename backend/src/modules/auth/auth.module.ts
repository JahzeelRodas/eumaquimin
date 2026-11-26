import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AuditModule } from '../audit/audit.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthCookieService } from './services/auth-cookie.service';
import { AuthMaintenanceService } from './services/auth-maintenance.service';
import { PasswordPolicyService } from './services/password-policy.service';
import { SessionsService } from './services/sessions.service';
import { TokenService } from './services/token.service';

@Module({
  imports: [UsersModule, AuditModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthCookieService,
    AuthMaintenanceService,
    PasswordPolicyService,
    SessionsService,
    TokenService,
  ],
})
export class AuthModule {}
