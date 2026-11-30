
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: 'usuario@example.local o jrodas',
    description: 'Correo electrónico o nombre de usuario.',
    maxLength: 320,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1, {
    message: 'Ingrese su correo electrónico o nombre de usuario.',
  })
  @MaxLength(320, {
    message: 'El identificador no puede superar los 320 caracteres.',
  })
  identifier!: string;

  @ApiProperty({
    example: 'Contraseña.Ficticia.2026!',
    minLength: 1,
    maxLength: 200,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}
