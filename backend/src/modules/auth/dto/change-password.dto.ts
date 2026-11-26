import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ example: 'Contraseña.Actual.2026!' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  currentPassword!: string;

  @ApiProperty({ example: 'Nueva.Contraseña.2026!' })
  @IsString()
  @MinLength(8)
  @MaxLength(200)
  newPassword!: string;
}
