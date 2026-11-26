import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, MaxLength } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'usuario@example.local', maxLength: 320 })
  @IsEmail({}, { message: 'El correo no es válido.' })
  @MaxLength(320)
  email!: string;
}
