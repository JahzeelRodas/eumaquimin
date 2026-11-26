import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';

export enum ThemePreferenceDto {
  LIGHT = 'LIGHT',
  DARK = 'DARK',
  SYSTEM = 'SYSTEM',
}

export class UpdateThemeDto {
  @ApiProperty({ enum: ThemePreferenceDto, example: ThemePreferenceDto.SYSTEM })
  @IsEnum(ThemePreferenceDto)
  theme!: ThemePreferenceDto;
}
