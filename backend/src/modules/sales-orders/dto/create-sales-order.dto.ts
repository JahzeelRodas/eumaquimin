import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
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
}

export class CreateSalesOrderDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Cliente. Puede omitirse para una venta sin cliente registrado.' })
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', description: 'Vendedor. Si se omite, se utiliza el vendedor asociado al usuario autenticado.' })
  @IsOptional()
  @IsUUID()
  sellerId?: string;

  @ApiProperty({ format: 'uuid', description: 'Almacén operativo de la sucursal donde se registra la venta.' })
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
