
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const transformBooleanQuery = ({
  value,
}: {
  value: unknown;
}): unknown =>
  value === 'true'
    ? true
    : value === 'false'
      ? false
      : value;

export class CreateUserDto {
  @ApiProperty({ maxLength: 320 })
  @Transform(trim)
  @IsEmail({}, { message: 'El correo no es válido.' })
  @MaxLength(320)
  email!: string;

  @ApiPropertyOptional({
    minLength: 3,
    maxLength: 50,
    example: 'jrodas',
    description:
      'Nombre de usuario opcional. Si se omite, el sistema lo generará automáticamente.',
  })
  @IsOptional()
  @Transform(normalizeUsername)
  @IsString()
  @MinLength(3, {
    message: 'El nombre de usuario debe tener al menos 3 caracteres.',
  })
  @MaxLength(50, {
    message: 'El nombre de usuario no puede superar los 50 caracteres.',
  })
  @Matches(/^[a-z0-9._-]+$/, {
    message:
      'El nombre de usuario solo puede contener letras minúsculas, números, puntos, guiones y guiones bajos.',
  })
  username?: string;

  @ApiProperty({ minLength: 12, maxLength: 200 })
  @IsString()
  @MinLength(12)
  @MaxLength(200)
  password!: string;

  @ApiProperty({ maxLength: 100 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

  @ApiProperty({ maxLength: 100 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName!: string;

  @ApiPropertyOptional({
    enum: UserStatus,
    default: UserStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  roleCodes?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  branchIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  defaultBranchId?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName?: string;
}

export class UpdateUserStatusDto {
  @ApiProperty({ enum: UserStatus })
  @IsEnum(UserStatus)
  status!: UserStatus;
}

export class UpdateUserRolesDto {
  @ApiProperty({
    type: [String],
    example: ['VENDEDOR'],
  })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  roleCodes!: string[];
}

export class UpdateUserBranchesDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  branchIds!: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  defaultBranchId?: string;
}

export class AdminResetPasswordDto {
  @ApiPropertyOptional({
    minLength: 12,
    maxLength: 200,
    description:
      'Si se omite, la API genera una contraseña temporal de un solo uso.',
  })
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(200)
  newPassword?: string;
}

export class UserQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  roleCode?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({
    description:
      'Si es true, devuelve únicamente usuarios activos que no estén asociados a empleados ni vendedores.',
    default: false,
  })
  @IsOptional()
  @Transform(transformBooleanQuery)
  @IsBoolean()
  availableForEmployee?: boolean;

  @ApiPropertyOptional({
    description:
      'Si es true, devuelve únicamente usuarios activos que no tengan un perfil de vendedor. Pueden estar vinculados a un empleado.',
    default: false,
  })
  @IsOptional()
  @Transform(transformBooleanQuery)
  @IsBoolean()
  availableForSeller?: boolean;
}
