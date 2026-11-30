import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { UsersService } from './users.service';
import {
  AdminResetPasswordDto,
  CreateUserDto,
  UpdateUserBranchesDto,
  UpdateUserDto,
  UpdateUserRolesDto,
  UpdateUserStatusDto,
  UserQueryDto,
} from './dto/user.dto';

@ApiTags('usuarios')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions('users.user.read')
  @ApiOperation({ summary: 'Lista usuarios internos con roles y sucursales' })
  findAll(@Query() query: UserQueryDto) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('users.user.read')
  @ApiOperation({ summary: 'Obtiene un usuario por id' })
  findOne(@Param('id') id: string) {
    return this.usersService.findManagedById(id);
  }

  @Post()
  @RequirePermissions('users.user.create')
  @ApiOperation({ summary: 'Crea un usuario interno' })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateUserDto,
    @Req() request: Request,
  ) {
    return this.usersService.createUser(actor, dto, requestMeta(request));
  }

  @Patch(':id')
  @RequirePermissions('users.user.update')
  @ApiOperation({ summary: 'Actualiza los datos básicos de un usuario' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @Req() request: Request,
  ) {
    return this.usersService.updateUser(actor, id, dto, requestMeta(request));
  }

  @Patch(':id/status')
  @RequirePermissions('users.user.update')
  @ApiOperation({ summary: 'Activa, desactiva o bloquea un usuario y revoca sus sesiones' })
  changeStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @Req() request: Request,
  ) {
    return this.usersService.changeStatus(actor, id, dto.status, requestMeta(request));
  }

  @Put(':id/roles')
  @RequirePermissions('users.user.authorize')
  @ApiOperation({ summary: 'Reemplaza los roles de un usuario y revoca sus sesiones' })
  updateRoles(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserRolesDto,
    @Req() request: Request,
  ) {
    return this.usersService.updateRoles(actor, id, dto.roleCodes, requestMeta(request));
  }

  @Put(':id/branches')
  @RequirePermissions('users.user.authorize')
  @ApiOperation({ summary: 'Reemplaza el alcance de sucursales de un usuario' })
  updateBranches(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserBranchesDto,
    @Req() request: Request,
  ) {
    return this.usersService.updateBranches(actor, id, dto, requestMeta(request));
  }

  @Get(':id/sessions')
  @RequirePermissions('users.user.authorize')
  @ApiOperation({ summary: 'Lista las sesiones activas de un usuario' })
  async listSessions(@Param('id') id: string) {
    return { data: await this.usersService.listSessions(id) };
  }

  @Delete(':id/sessions')
  @RequirePermissions('users.user.authorize')
  @ApiOperation({ summary: 'Revoca todas las sesiones activas de un usuario' })
  revokeSessions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Req() request: Request,
  ) {
    return this.usersService.revokeAllSessions(actor, id, requestMeta(request));
  }

  @Post(':id/reset-password')
  @RequirePermissions('users.user.authorize')
  @ApiOperation({ summary: 'Restablece la contraseña de un usuario (cambio forzado)' })
  resetPassword(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminResetPasswordDto,
    @Req() request: Request,
  ) {
    return this.usersService.adminResetPassword(
      actor,
      id,
      dto.newPassword,
      requestMeta(request),
    );
  }
}
