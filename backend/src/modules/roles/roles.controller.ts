import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { RolesService } from './roles.service';
import {
  CreateRoleDto,
  UpdateRoleDto,
  UpdateRolePermissionsDto,
} from './dto/role.dto';

@ApiTags('roles y permisos')
@ApiBearerAuth()
@Controller()
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get('roles')
  @RequirePermissions('roles.role.read')
  @ApiOperation({ summary: 'Lista roles con su número de usuarios y permisos' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.rolesService.findAll({
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
    });
  }

  @Get('roles/:id')
  @RequirePermissions('roles.role.read')
  @ApiOperation({ summary: 'Obtiene un rol por id' })
  findOne(@Param('id') id: string) {
    return this.rolesService.findById(id);
  }

  @Post('roles')
  @RequirePermissions('roles.role.create')
  @ApiOperation({ summary: 'Crea un rol personalizado' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateRoleDto,
    @Req() request: Request,
  ) {
    return this.rolesService.create(user, dto, requestMeta(request));
  }

  @Patch('roles/:id')
  @RequirePermissions('roles.role.update')
  @ApiOperation({ summary: 'Actualiza nombre y descripción de un rol' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @Req() request: Request,
  ) {
    return this.rolesService.update(user, id, dto, requestMeta(request));
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('roles.role.authorize')
  @ApiOperation({ summary: 'Reemplaza la matriz de permisos de un rol' })
  updatePermissions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateRolePermissionsDto,
    @Req() request: Request,
  ) {
    return this.rolesService.updatePermissions(
      user,
      id,
      dto.permissionCodes,
      requestMeta(request),
    );
  }

  @Get('permissions')
  @RequirePermissions('roles.permission.read')
  @ApiOperation({ summary: 'Lista el catálogo fijo de permisos' })
  listPermissions() {
    return this.rolesService.listPermissions();
  }
}
