import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import { EmployeesService } from './employees.service';
import {
  CreateEmployeeDto,
  EmployeeQueryDto,
  UpdateEmployeeDto,
  UpdateEmployeeStatusDto,
} from './dto/employee.dto';

@ApiTags('empleados')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @RequirePermissions('employees.employee.read')
  @ApiOperation({ summary: 'Lista empleados dentro del alcance del usuario' })
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: EmployeeQueryDto) {
    return this.employeesService.findAll(user, query);
  }

  @Get('export')
  @RequirePermissions('employees.employee.read')
  @ApiOperation({ summary: 'Exporta el listado de empleados a Excel' })
  async exportEmployees(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: EmployeeQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.employeesService.exportEmployees(user, query),
    );
  }

  @Get(':id')
  @RequirePermissions('employees.employee.read')
  @ApiOperation({ summary: 'Obtiene un empleado por id' })
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.employeesService.findById(user, id);
  }

  @Post()
  @RequirePermissions('employees.employee.create')
  @ApiOperation({ summary: 'Crea un empleado' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEmployeeDto,
    @Req() request: Request,
  ) {
    return this.employeesService.create(user, dto, requestMeta(request));
  }

  @Patch(':id')
  @RequirePermissions('employees.employee.update')
  @ApiOperation({ summary: 'Actualiza un empleado' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
    @Req() request: Request,
  ) {
    return this.employeesService.update(user, id, dto, requestMeta(request));
  }

  @Patch(':id/status')
  @RequirePermissions('employees.employee.update')
  @ApiOperation({ summary: 'Activa o desactiva un empleado' })
  changeStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeStatusDto,
    @Req() request: Request,
  ) {
    return this.employeesService.changeStatus(user, id, dto.status, requestMeta(request));
  }
}