import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PasswordPolicyService } from '../auth/services/password-policy.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuditModule],
  controllers: [UsersController],
  providers: [UsersService, PasswordPolicyService],
  exports: [UsersService],
})
export class UsersModule {}
