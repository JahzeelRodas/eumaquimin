import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import { CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  CustomerContactDto,
  CustomerQueryDto,
  UpdateCustomerContactDto,
  UpdateCustomerDto,
  UpdateCustomerStatusDto,
} from './dto/customer.dto';

@ApiTags('clientes')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @RequirePermissions('customers.customer.read')
  @ApiOperation({ summary: 'Lista clientes con contactos' })
  findAll(@Query() query: CustomerQueryDto) {
    return this.customersService.findAll(query);
  }

  @Get('export')
  @RequirePermissions('customers.customer.read')
  @ApiOperation({ summary: 'Exporta el listado de clientes a Excel' })
  async exportCustomers(
    @Query() query: CustomerQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.customersService.exportCustomers(query),
    );
  }

  @Get(':id')
  @RequirePermissions('customers.customer.read')
  @ApiOperation({ summary: 'Obtiene un cliente por id' })
  findOne(@Param('id') id: string) {
    return this.customersService.findById(id);
  }

  @Get(':id/history')
  @RequirePermissions('customers.customer.read')
  @ApiOperation({ summary: 'Historial derivado del cliente (auditoría y documentos)' })
  history(@Param('id') id: string) {
    return this.customersService.history(id);
  }

  @Post()
  @RequirePermissions('customers.customer.create')
  @ApiOperation({ summary: 'Crea un cliente' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCustomerDto,
    @Req() request: Request,
  ) {
    return this.customersService.create(user, dto, requestMeta(request));
  }

  @Patch(':id')
  @RequirePermissions('customers.customer.update')
  @ApiOperation({ summary: 'Actualiza un cliente' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @Req() request: Request,
  ) {
    return this.customersService.update(user, id, dto, requestMeta(request));
  }

  @Patch(':id/status')
  @RequirePermissions('customers.customer.update')
  @ApiOperation({ summary: 'Activa o desactiva un cliente' })
  changeStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerStatusDto,
    @Req() request: Request,
  ) {
    return this.customersService.changeStatus(user, id, dto.status, requestMeta(request));
  }

  @Get(':id/contacts')
  @RequirePermissions('customers.customer.read')
  @ApiOperation({ summary: 'Lista los contactos de un cliente' })
  listContacts(@Param('id') id: string) {
    return this.customersService.listContacts(id);
  }

  @Post(':id/contacts')
  @RequirePermissions('customers.customer.update')
  @ApiOperation({ summary: 'Agrega un contacto al cliente' })
  createContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CustomerContactDto,
    @Req() request: Request,
  ) {
    return this.customersService.createContact(user, id, dto, requestMeta(request));
  }

  @Patch(':id/contacts/:contactId')
  @RequirePermissions('customers.customer.update')
  @ApiOperation({ summary: 'Actualiza un contacto del cliente' })
  updateContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('contactId') contactId: string,
    @Body() dto: UpdateCustomerContactDto,
    @Req() request: Request,
  ) {
    return this.customersService.updateContact(
      user,
      id,
      contactId,
      dto,
      requestMeta(request),
    );
  }

  @Delete(':id/contacts/:contactId')
  @RequirePermissions('customers.customer.update')
  @ApiOperation({ summary: 'Elimina un contacto del cliente' })
  deleteContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('contactId') contactId: string,
    @Req() request: Request,
  ) {
    return this.customersService.deleteContact(
      user,
      id,
      contactId,
      requestMeta(request),
    );
  }
}
