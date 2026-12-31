
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const transformBoolean = ({ value }: { value: unknown }): unknown => {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
};

export class CreateSellerDto {
  @ApiProperty({
    description: 'ID del usuario existente al que se asignará el perfil de vendedor.',
  })
  @IsUUID()
  userId!: string;

  @ApiPropertyOptional({
    description: 'ID del empleado que se vinculará al vendedor. Es opcional.',
  })
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Sucursales asignadas al vendedor.',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  branchIds?: string[];

  @ApiPropertyOptional({
    default: true,
    description: 'Indica si el perfil de vendedor estará activo.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Cuenta QR de Banca Móvil asignada por defecto a este vendedor para cobrar por QR.',
  })
  @IsOptional()
  @IsUUID()
  qrAccountId?: string | null;
}

export class UpdateSellerDto {
  @ApiPropertyOptional({
    description: 'ID del empleado que se vinculará al vendedor. Puede ser null para quitar el vínculo.',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  employeeId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Cuenta QR de Banca Móvil asignada por defecto a este vendedor. Null = sin QR asignado (el vendedor elige al cobrar).',
  })
  @IsOptional()
  @IsUUID()
  qrAccountId?: string | null;
}

export class UpdateSellerBranchesDto {
  @ApiProperty({
    type: [String],
    description: 'Listado de IDs de sucursales asignadas al vendedor.',
  })
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  branchIds!: string[];
}

export class SellerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrar vendedores por sucursal.',
  })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({
    description: 'Filtrar por estado activo o inactivo.',
  })
  @IsOptional()
  @Transform(transformBoolean)
  @IsBoolean()
  isActive?: boolean;
}
