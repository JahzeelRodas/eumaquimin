import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

export const SALES_PAYMENT_METHODS = ['CASH', 'QR'] as const;
export type SalesPaymentMethod = (typeof SALES_PAYMENT_METHODS)[number];

const emptyToUndefined = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class ConfirmSalesOrderDto {
  @ApiProperty({ enum: SALES_PAYMENT_METHODS, example: 'CASH' })
  @IsIn(SALES_PAYMENT_METHODS)
  paymentMethod!: SalesPaymentMethod;

  @ApiPropertyOptional({
    example: 500,
    description: 'Monto abonado a la venta (si se omite, se asume el total de la venta).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;

  @ApiPropertyOptional({
    example: 500,
    description: 'Efectivo entregado por el cliente (debe ser >= amount cuando paymentMethod es CASH).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amountReceived?: number;

  @ApiPropertyOptional({ example: 'QR-77821', maxLength: 120 })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(120)
  paymentReference?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Cuenta QR de Banca Móvil destino del pago (solo cuando paymentMethod es QR). Si se omite, se usa la cuenta QR asignada al vendedor.',
  })
  @IsOptional()
  @IsUUID()
  qrAccountId?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(1000)
  notes?: string;
}