import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'usuario@example.local', maxLength: 320 })
  @IsEmail({}, { message: 'El correo no es válido.' })
  @MaxLength(320)
  email!: string;

  @ApiProperty({ example: 'Contraseña.Ficticia.2026!', minLength: 1, maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}
