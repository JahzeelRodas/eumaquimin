import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const PARTNER_PERIOD_TYPES = ['DAY', 'WEEK', 'MONTH', 'CUSTOM'] as const;
export type PartnerPeriodType = (typeof PARTNER_PERIOD_TYPES)[number];

export const PARTNER_PAYMENT_METHODS = ['CASH', 'QR', 'TRANSFER'] as const;
export type PartnerPaymentMethod = (typeof PARTNER_PAYMENT_METHODS)[number];

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class PartnerPeriodQueryDto {
  @ApiProperty({ enum: PARTNER_PERIOD_TYPES, example: 'DAY' })
  @IsIn(PARTNER_PERIOD_TYPES)
  periodType!: PartnerPeriodType;

  @ApiPropertyOptional({
    example: '2026-12-17',
    description: 'Fecha base para DAY, WEEK o MONTH (por defecto hoy).',
  })
  @IsOptional()
  @IsDateString()
  anchorDate?: string;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Fecha inicial (obligatoria cuando periodType es CUSTOM).',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-17',
    description: 'Fecha final (obligatoria cuando periodType es CUSTOM).',
  })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({
    example: 100,
    description:
      'Porcentaje sobre las ventas de los productos asignados al socio (por defecto 100%).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  sharePct?: number;
}

export class CreatePartnerWithdrawalDto {
  @ApiProperty({
    example: 1000,
    description: 'Monto solicitado o retirado por el socio.',
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @ApiProperty({
    example: 'Pago de servicios básicos de su casa',
    description: 'Motivo o concepto del retiro.',
    maxLength: 500,
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({
    example: '2026-12-17',
    description: 'Fecha en que el socio sacó o solicitó el dinero.',
  })
  @IsOptional()
  @IsDateString()
  withdrawalDate?: string;

  @ApiPropertyOptional({ enum: PARTNER_PAYMENT_METHODS, default: 'CASH' })
  @IsOptional()
  @IsIn(PARTNER_PAYMENT_METHODS)
  paymentMethod?: PartnerPaymentMethod;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  reference?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class PartnerWithdrawalQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class CreatePartnerSettlementDto extends PartnerPeriodQueryDto {
  @ApiProperty({ enum: PARTNER_PAYMENT_METHODS, default: 'CASH' })
  @IsIn(PARTNER_PAYMENT_METHODS)
  paymentMethod!: PartnerPaymentMethod;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  reference?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
