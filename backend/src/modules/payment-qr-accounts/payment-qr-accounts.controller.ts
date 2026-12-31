import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname, join } from 'path';

import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { BusinessRuleError } from '../../common/exceptions/app-error';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';

import {
  CreatePaymentQrAccountDto,
  ListPaymentQrAccountsQueryDto,
  UpdatePaymentQrAccountDto,
} from './dto/payment-qr-account.dto';
import { PaymentQrAccountsService } from './payment-qr-accounts.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

const QR_UPLOAD_DIR = join(process.cwd(), 'uploads', 'qr');
mkdirSync(QR_UPLOAD_DIR, { recursive: true });

@ApiTags('cuentas QR de pago (Banca Móvil)')
@ApiBearerAuth()
@Controller('payment-qr-accounts')
export class PaymentQrAccountsController {
  constructor(private readonly qrAccountsService: PaymentQrAccountsService) {}

  @Get()
  @RequirePermissions('sales.sale.read')
  @ApiOperation({
    summary:
      'Lista las cuentas QR de Banca Móvil disponibles para cobrar (por defecto solo activas, con el monto acumulado en cada una).',
  })
  list(@Query() query: ListPaymentQrAccountsQueryDto) {
    return this.qrAccountsService.list(query);
  }

  @Post('upload')
  @RequirePermissions('sales.sale.authorize')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Sube la imagen del código QR generado en banca móvil.' })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => cb(null, QR_UPLOAD_DIR),
        filename: (_req, file, cb) => {
          const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(
            extname(file.originalname).toLowerCase(),
          )
            ? extname(file.originalname).toLowerCase()
            : '.png';
          const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExt}`;
          cb(null, unique);
        },
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
          return cb(
            new BusinessRuleError(
              'INVALID_QR_IMAGE',
              'Solo se permiten archivos de imagen.',
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  uploadQrImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BusinessRuleError(
        'QR_IMAGE_REQUIRED',
        'Debe seleccionar una imagen QR.',
      );
    }
    return {
      qrImageUrl: `/uploads/qr/${file.filename}`,
      url: `/uploads/qr/${file.filename}`,
    };
  }

  @Post()
  @RequirePermissions('sales.sale.authorize')
  @ApiOperation({ summary: 'Registra una nueva cuenta QR de Banca Móvil.' })
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreatePaymentQrAccountDto) {
    return this.qrAccountsService.create(req.user, dto, requestMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('sales.sale.authorize')
  @ApiOperation({
    summary: 'Actualiza una cuenta QR (datos, imagen/payload QR, activa/inactiva).',
  })
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePaymentQrAccountDto,
  ) {
    return this.qrAccountsService.update(req.user, id, dto, requestMeta(req));
  }
}
