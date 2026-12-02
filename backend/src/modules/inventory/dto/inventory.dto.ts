import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class InventoryStockQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por almacén.' })
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por variante.' })
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por producto.' })
  @IsOptional()
  @IsUUID()
  productId?: string;
}

export class AdjustStockDto {
  @ApiProperty({ format: 'uuid', description: 'Almacén donde se ajusta el stock.' })
  @IsUUID()
  warehouseId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Variante del producto (requerida si no se envía productId).',
  })
  @ValidateIf((o: AdjustStockDto) => !o.productId || Boolean(o.variantId))
  @IsUUID()
  variantId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Producto sin variante (se crea/usa su variante por defecto si no se envía variantId).',
  })
  @ValidateIf((o: AdjustStockDto) => !o.variantId || Boolean(o.productId))
  @IsUUID()
  productId?: string;

  @ApiProperty({
    example: 10,
    description:
      'Cantidad firmada. Positiva para entrada, negativa para salida. No puede ser cero.',
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  quantity!: number;

  @ApiProperty({
    example: 'Carga inicial de inventario',
    minLength: 3,
    maxLength: 500,
  })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  reference?: string;
}