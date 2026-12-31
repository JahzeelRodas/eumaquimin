import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { sendExcelResponse } from '../../common/excel/excel-export.util';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';

import {
  CreateSellerPayoutDto,
  SaveSellerAttendanceDto,
  ScanSellerAttendanceDto,
  SellerAttendanceQueryDto,
  SellerPayoutsQueryDto,
} from './dto/seller-attendance.dto';
import { SellerAttendanceService } from './seller-attendance.service';

@ApiTags('asistencia y liquidación de vendedores')
@ApiBearerAuth()
@Controller()
export class SellerAttendanceController {
  constructor(
    private readonly sellerAttendanceService: SellerAttendanceService,
  ) {}

  @Post('seller-attendance/scan')
  @RequirePermissions('sellers.attendance.write')
  @ApiOperation({
    summary:
      'Registra la asistencia PRESENTE del día actual escaneando el QR de la credencial del vendedor',
  })
  scanAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ScanSellerAttendanceDto,
    @Req() request: Request,
  ) {
    return this.sellerAttendanceService.scanAttendance(
      user,
      dto,
      requestMeta(request),
    );
  }

  @Get('seller-attendance/credentials')
  @RequirePermissions('sellers.attendance.read')
  @ApiOperation({ summary: 'Lista las credenciales QR de todos los vendedores' })
  listCredentials() {
    return this.sellerAttendanceService.listCredentials();
  }

  @Get('seller-attendance/credential/:sellerId')
  @RequirePermissions('sellers.attendance.read')
  @ApiOperation({ summary: 'Obtiene la credencial QR imprimible de un vendedor' })
  getCredential(@Param('sellerId', new ParseUUIDPipe()) sellerId: string) {
    return this.sellerAttendanceService.getCredential(sellerId);
  }

  @Post('seller-attendance')
  @RequirePermissions('sellers.attendance.write')
  @ApiOperation({ summary: 'Registra o actualiza la asistencia diaria de un vendedor (manual)' })
  saveAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveSellerAttendanceDto,
    @Req() request: Request,
  ) {
    return this.sellerAttendanceService.saveAttendance(
      user,
      dto,
      requestMeta(request),
    );
  }

  @Get('seller-attendance')
  @RequirePermissions('sellers.attendance.read')
  @ApiOperation({ summary: 'Consulta el resumen mensual y registros de asistencia de un vendedor' })
  getAttendance(@Query() query: SellerAttendanceQueryDto) {
    return this.sellerAttendanceService.getMonthlySummary(query);
  }

  // Liquidación de sueldo fijo. Se usa seller-salary-payouts (y NO seller-payouts)
  // porque esa ruta ya pertenece a la liquidación de comisiones por venta
  // (SellerPayoutsModule); reutilizarla hacía que este endpoint nunca se ejecutara.
  @Get('seller-salary-payouts/export')
  @RequirePermissions('sellers.payouts.read')
  @ApiOperation({ summary: 'Exportar liquidaciones de sueldo a Excel.' })
  async exportSalaryPayouts(
    @Query() query: SellerPayoutsQueryDto,
    @Res() response: Response,
  ) {
    const result =
      await this.sellerAttendanceService.exportSalaryPayouts(query);
    sendExcelResponse(response, result);
  }

  @Post('seller-salary-payouts')
  @RequirePermissions('sellers.payouts.create')
  @ApiOperation({ summary: 'Registra una liquidación de sueldo para un vendedor' })
  createPayout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSellerPayoutDto,
    @Req() request: Request,
  ) {
    return this.sellerAttendanceService.createPayout(
      user,
      dto,
      requestMeta(request),
    );
  }

  @Get('seller-salary-payouts')
  @RequirePermissions('sellers.payouts.read')
  @ApiOperation({ summary: 'Lista liquidaciones de sueldo paginadas' })
  listPayouts(@Query() query: SellerPayoutsQueryDto) {
    return this.sellerAttendanceService.listPayouts(query);
  }

  @Get('seller-salary-payouts/:id')
  @RequirePermissions('sellers.payouts.read')
  @ApiOperation({ summary: 'Consulta el detalle de una liquidación de sueldo' })
  getPayoutById(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.sellerAttendanceService.getPayoutById(id);
  }
}
