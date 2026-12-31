import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { SALES_PAYMENT_METHODS, type SalesPaymentMethod } from './confirm-sales-order.dto';

const emptyToUndefined = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class RegisterSalesPaymentDto {
  @ApiProperty({
    enum: SALES_PAYMENT_METHODS,
    example: 'CASH',
    description: 'Método del abono: CASH (Efectivo) o QR.',
  })
  @IsIn(SALES_PAYMENT_METHODS)
  paymentMethod!: SalesPaymentMethod;

  @ApiProperty({
    example: 500,
    description: 'Monto del abono a aplicar al saldo pendiente (no puede exceder balanceDue).',
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({
    example: 500,
    description: 'Efectivo entregado por el cliente (debe ser >= amount cuando paymentMethod es CASH).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amountReceived?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Cuenta QR de Banca Móvil destino del pago (solo cuando paymentMethod es QR). Si se omite, se usa la cuenta QR asignada al vendedor de la venta.',
  })
  @IsOptional()
  @IsUUID()
  qrAccountId?: string;

  @ApiPropertyOptional({
    example: 'QR-88412',
    maxLength: 120,
    description: 'Referencia o comprobante de pago (opcional).',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(120)
  reference?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Observaciones del abono (opcional).',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(1000)
  notes?: string;
}