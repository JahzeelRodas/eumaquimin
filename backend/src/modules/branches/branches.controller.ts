import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import { BranchesService } from './branches.service';
import { BranchQueryDto } from './dto/branch-query.dto';
import { CreateBranchDto, UpdateBranchDto, UpdateBranchStatusDto } from './dto/branch.dto';

@ApiTags('sucursales')
@ApiBearerAuth()
@Controller('branches')
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Get()
  @RequirePermissions('branches.branch.read')
  @ApiOperation({ summary: 'Lista sucursales dentro del alcance del usuario' })
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: BranchQueryDto) {
    return this.branchesService.findAll(user, {
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      isActive: query.isActive,
    });
  }

  @Get('export')
  @RequirePermissions('branches.branch.read')
  @ApiOperation({ summary: 'Exporta el listado de sucursales a Excel' })
  async exportBranches(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: BranchQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.branchesService.exportBranches(user, {
        search: query.search,
        isActive: query.isActive,
      }),
    );
  }

  @Get(':id')
  @RequirePermissions('branches.branch.read')
  @ApiOperation({ summary: 'Obtiene una sucursal por id' })
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.branchesService.findById(user, id);
  }

  @Post()
  @RequirePermissions('branches.branch.create')
  @ApiOperation({ summary: 'Crea una sucursal' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBranchDto,
    @Req() request: Request,
  ) {
    return this.branchesService.create(user, dto, requestMeta(request));
  }

  @Patch(':id')
  @RequirePermissions('branches.branch.update')
  @ApiOperation({ summary: 'Actualiza una sucursal' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateBranchDto,
    @Req() request: Request,
  ) {
    return this.branchesService.update(user, id, dto, requestMeta(request));
  }

  @Patch(':id/status')
  @RequirePermissions('branches.branch.update')
  @ApiOperation({ summary: 'Activa o desactiva una sucursal' })
  changeStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateBranchStatusDto,
    @Req() request: Request,
  ) {
    return this.branchesService.changeStatus(user, id, dto.isActive, requestMeta(request));
  }
}
