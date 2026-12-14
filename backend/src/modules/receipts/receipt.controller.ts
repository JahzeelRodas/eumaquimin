import {
  Body,
  Controller,
  Get,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ReceiptService } from './receipt.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@ApiTags('receipts')
@ApiBearerAuth()
@Controller('receipts')
export class ReceiptsController {
  private readonly logger = new Logger(ReceiptsController.name);

  constructor(private readonly receiptService: ReceiptService) {}

  @Post(':salesOrderId')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Generar recibo PDF para una venta confirmada' })
  @ApiResponse({ status: 200, description: 'PDF del recibo generado exitosamente' })
  async generateReceipt(
    @Req() req: AuthenticatedRequest,
    @Param('salesOrderId', new ParseUUIDPipe()) salesOrderId: string,
  ) {
    this.logger.log(
      `Generating receipt for sales order: ${salesOrderId} by user: ${req.user?.id}`,
    );

    const { buffer, filename } = await this.receiptService.generateReceiptPDF(
      salesOrderId,
      req.user,
    );

    return {
      message: 'Recibo generado exitosamente',
      filename,
      contentType: 'application/pdf',
      data: buffer.toString('base64'),
    };
  }

  @Post('with-order')
  @RequirePermissions('sales.sale.pay')
  @ApiOperation({
    summary: 'Generar recibo PDF con datos completos de la venta',
  })
  @ApiResponse({ status: 200, description: 'PDF del recibo generado con datos completos' })
  async generateReceiptWithOrder(
    @Req() req: AuthenticatedRequest,
    @Body() dto: { salesOrderId: string },
  ) {
    this.logger.log(
      `Generating receipt with order data for: ${dto.salesOrderId} by user: ${req.user?.id}`,
    );

    const { buffer, filename } = await this.receiptService.generateReceiptPDF(
      dto.salesOrderId,
      req.user,
    );

    return {
      message: 'Recibo generado exitosamente con datos',
      filename,
      contentType: 'application/pdf',
      data: buffer.toString('base64'),
    };
  }

  @Get('template/:salesOrderId')
  @RequirePermissions('sales.sale.read')
  @ApiOperation({ summary: 'Obtener plantilla HTML del recibo' })
  @ApiResponse({ status: 200, description: 'Plantilla HTML del recibo' })
  async getReceiptTemplate(
    @Req() req: AuthenticatedRequest,
    @Param('salesOrderId', new ParseUUIDPipe()) salesOrderId: string,
  ) {
    const html = await this.receiptService.generateReceiptHTML(
      salesOrderId,
      req.user,
    );
    return { html };
  }
}