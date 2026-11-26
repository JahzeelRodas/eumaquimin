import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token de un solo uso recibido por el canal de recuperación.' })
  @IsString()
  @MinLength(20)
  @MaxLength(300)
  token!: string;

  @ApiProperty({ example: 'Nueva.Contraseña.2026!', maxLength: 200 })
  @IsString()
  @MinLength(8)
  @MaxLength(200)
  newPassword!: string;
}
