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
import { SuppliersService } from './suppliers.service';
import {
  CreateSupplierDto,
  SupplierContactDto,
  SupplierQueryDto,
  UpdateSupplierContactDto,
  UpdateSupplierDto,
  UpdateSupplierStatusDto,
} from './dto/supplier.dto';

@ApiTags('proveedores')
@ApiBearerAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @RequirePermissions('suppliers.supplier.read')
  @ApiOperation({ summary: 'Lista proveedores con contactos' })
  findAll(@Query() query: SupplierQueryDto) {
    return this.suppliersService.findAll(query);
  }

  @Get('export')
  @RequirePermissions('suppliers.supplier.read')
  @ApiOperation({ summary: 'Exporta el listado de proveedores a Excel' })
  async exportSuppliers(
    @Query() query: SupplierQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.suppliersService.exportSuppliers(query),
    );
  }

  @Get(':id')
  @RequirePermissions('suppliers.supplier.read')
  @ApiOperation({ summary: 'Obtiene un proveedor por id' })
  findOne(@Param('id') id: string) {
    return this.suppliersService.findById(id);
  }

  @Get(':id/history')
  @RequirePermissions('suppliers.supplier.read')
  @ApiOperation({ summary: 'Historial derivado del proveedor (auditoría y documentos)' })
  history(@Param('id') id: string) {
    return this.suppliersService.history(id);
  }

  @Post()
  @RequirePermissions('suppliers.supplier.create')
  @ApiOperation({ summary: 'Crea un proveedor' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSupplierDto,
    @Req() request: Request,
  ) {
    return this.suppliersService.create(user, dto, requestMeta(request));
  }

  @Patch(':id')
  @RequirePermissions('suppliers.supplier.update')
  @ApiOperation({ summary: 'Actualiza un proveedor' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @Req() request: Request,
  ) {
    return this.suppliersService.update(user, id, dto, requestMeta(request));
  }

  @Patch(':id/status')
  @RequirePermissions('suppliers.supplier.update')
  @ApiOperation({ summary: 'Activa o desactiva un proveedor' })
  changeStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateSupplierStatusDto,
    @Req() request: Request,
  ) {
    return this.suppliersService.changeStatus(user, id, dto.status, requestMeta(request));
  }

  @Get(':id/contacts')
  @RequirePermissions('suppliers.supplier.read')
  @ApiOperation({ summary: 'Lista los contactos de un proveedor' })
  listContacts(@Param('id') id: string) {
    return this.suppliersService.listContacts(id);
  }

  @Post(':id/contacts')
  @RequirePermissions('suppliers.supplier.update')
  @ApiOperation({ summary: 'Agrega un contacto al proveedor' })
  createContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SupplierContactDto,
    @Req() request: Request,
  ) {
    return this.suppliersService.createContact(user, id, dto, requestMeta(request));
  }

  @Patch(':id/contacts/:contactId')
  @RequirePermissions('suppliers.supplier.update')
  @ApiOperation({ summary: 'Actualiza un contacto del proveedor' })
  updateContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('contactId') contactId: string,
    @Body() dto: UpdateSupplierContactDto,
    @Req() request: Request,
  ) {
    return this.suppliersService.updateContact(
      user,
      id,
      contactId,
      dto,
      requestMeta(request),
    );
  }

  @Delete(':id/contacts/:contactId')
  @RequirePermissions('suppliers.supplier.update')
  @ApiOperation({ summary: 'Elimina un contacto del proveedor' })
  deleteContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('contactId') contactId: string,
    @Req() request: Request,
  ) {
    return this.suppliersService.deleteContact(user, id, contactId, requestMeta(request));
  }
}
