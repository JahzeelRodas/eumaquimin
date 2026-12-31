import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const emptyToNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value ?? null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

export class CreatePaymentQrAccountDto {
  @ApiProperty({ example: 'QR-1', description: 'Código único de la cuenta QR.' })
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  code!: string;

  @ApiProperty({
    example: 'QR Banca Móvil 1',
    description: 'Nombre visible de la cuenta QR (el que elige el vendedor al cobrar).',
  })
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  label!: string;

  @ApiProperty({
    example: 'Juan Pérez',
    description: 'Titular de la cuenta de Banca Móvil.',
  })
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  holderName!: string;

  @ApiPropertyOptional({ example: 'Banco Unión', nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  bankName?: string | null;

  @ApiPropertyOptional({
    example: '•••• 4521',
    nullable: true,
    description: 'Número de cuenta o últimos dígitos (solo referencia visual).',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  accountNumber?: string | null;

  @ApiPropertyOptional({ example: '70000000', nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'URL de la imagen del QR de Banca Móvil (la que se muestra al cliente al cobrar). Tiene prioridad sobre qrPayload.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  qrImageUrl?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Contenido (payload) del QR si no se tiene imagen: el sistema lo dibuja como código QR.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(4000)
  qrPayload?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdatePaymentQrAccountDto {
  @ApiPropertyOptional({ example: 'QR-1' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  code?: string;

  @ApiPropertyOptional({ example: 'QR Banca Móvil 1' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  label?: string;

  @ApiPropertyOptional({ example: 'Juan Pérez' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  holderName?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  bankName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  accountNumber?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  qrImageUrl?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(4000)
  qrPayload?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class ListPaymentQrAccountsQueryDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'Si es true incluye cuentas inactivas (administración). Por defecto solo activas (cobro).',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' || value === true ? true : value === 'false' || value === false ? false : value,
  )
  @IsBoolean()
  includeInactive?: boolean;
}
