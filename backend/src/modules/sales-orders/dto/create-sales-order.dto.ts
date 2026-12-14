import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const emptyToUndefined = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class CreateSalesOrderItemDto {
  @ApiProperty({ format: 'uuid', description: 'ID de la variante del producto.' })
  @IsUUID()
  variantId!: string;

  @ApiProperty({ example: 1, description: 'Cantidad a vender. Debe ser mayor que cero.' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  quantity!: number;

  @ApiProperty({ example: 150.5, description: 'Precio unitario acordado para esta venta.' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice!: number;

  @ApiPropertyOptional({ example: 0, default: 0, minimum: 0, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  discountPct?: number;

  @ApiPropertyOptional({
    example: 1.5,
    default: 0,
    minimum: 0,
    description:
      'Descuento en bolivianos (BOB) aplicado al subtotal de la línea.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;
}

export class CreateSalesOrderCustomerDto {
  @ApiProperty({
    example: 'Constructora Andina S.R.L.',
    maxLength: 250,
    description: 'Razón social o nombre completo del nuevo cliente.',
  })
  @Transform(trim)
  @IsString()
  @MaxLength(250)
  legalName!: string;

  @ApiPropertyOptional({
    example: 'Constructora Andina',
    maxLength: 250,
    description: 'Nombre comercial (opcional).',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(250)
  tradeName?: string;

  @ApiPropertyOptional({
    example: '1020304019',
    maxLength: 50,
    description: 'NIT o documento de identificación tributaria (opcional).',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(50)
  taxId?: string;

  @ApiPropertyOptional({
    example: 'compras@constructora.bo',
    maxLength: 180,
    description: 'Correo electrónico de contacto (opcional).',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEmail()
  @MaxLength(180)
  email?: string;

  @ApiPropertyOptional({
    example: '+591 70000000',
    maxLength: 60,
    description: 'Teléfono de contacto (opcional).',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(60)
  phone?: string;

  @ApiPropertyOptional({
    example: 'Av. Cristo Redentor Km 4',
    maxLength: 500,
    description: 'Dirección del cliente (opcional).',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(500)
  address?: string;
}

export class CreateSalesOrderDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ID de un cliente existente. Puede omitirse si se envía newCustomer o si la venta no tiene cliente.',
  })
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @ApiPropertyOptional({
    type: CreateSalesOrderCustomerDto,
    description: 'Datos para registrar un nuevo cliente en el mismo flujo de venta si aún no está registrado.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateSalesOrderCustomerDto)
  newCustomer?: CreateSalesOrderCustomerDto | null;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Vendedor. Si se omite, se utiliza el vendedor asociado al usuario autenticado.',
  })
  @IsOptional()
  @IsUUID()
  sellerId?: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Almacén operativo de la sucursal donde se registra la venta.',
  })
  @IsUUID()
  warehouseId!: string;

  @ApiPropertyOptional({ type: [CreateSalesOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((item: CreateSalesOrderItemDto) => item.variantId, {
    message: 'No se puede repetir una variante en los detalles de la venta.',
  })
  @ValidateNested({ each: true })
  @Type(() => CreateSalesOrderItemDto)
  items!: CreateSalesOrderItemDto[];

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(5000)
  notes?: string | null;
}