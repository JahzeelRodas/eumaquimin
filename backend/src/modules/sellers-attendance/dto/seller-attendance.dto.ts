import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export enum AttendanceStatusDto {
  PRESENT = 'PRESENT',
  ABSENT = 'ABSENT',
  HALF_DAY = 'HALF_DAY',
  JUSTIFIED = 'JUSTIFIED',
}

export enum PayoutPeriodTypeDto {
  DAY = 'DAY',
  WEEK = 'WEEK',
  MONTH = 'MONTH',
  CUSTOM = 'CUSTOM',
}

export enum PaymentMethodTypeDto {
  CASH = 'CASH',
  QR = 'QR',
  TRANSFER = 'TRANSFER',
}

export class AttendanceDayItemDto {
  @ApiProperty({ example: '2026-12-31' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date debe tener formato YYYY-MM-DD.' })
  date!: string;

  @ApiPropertyOptional({ example: 'Mié 31', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  dayLabel?: string | null;

  @ApiProperty({ enum: AttendanceStatusDto, default: AttendanceStatusDto.PRESENT })
  @IsEnum(AttendanceStatusDto)
  status!: AttendanceStatusDto;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(5000)
  notes?: string | null;

  @ApiPropertyOptional({ example: 1, minimum: 0, maximum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1)
  workedWeight?: number;
}

export class SaveSellerAttendanceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sellerId!: string;

  @ApiProperty({ example: '2026-12' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}$/, { message: 'month debe tener formato YYYY-MM.' })
  month!: string;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 31 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  targetWorkingDays?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  daysWorked?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  daysAbsent?: number;

  @ApiProperty({ type: [AttendanceDayItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttendanceDayItemDto)
  records!: AttendanceDayItemDto[];
}

export class ScanSellerAttendanceDto {
  @ApiProperty({
    description:
      'Contenido del QR de la credencial (EUMATT1.<sellerId>.<code>.<firma>) o, como respaldo manual, el código del vendedor.',
    example: 'EUMATT1.00000000-0000-0000-0000-000000000000.VEN-001.abc123',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  qrPayload!: string;
}

export class SellerAttendanceQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sellerId!: string;

  @ApiProperty({ example: '2026-12' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}$/, { message: 'month debe tener formato YYYY-MM.' })
  month!: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 31 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  targetWorkingDays?: number;
}

export class CreateSellerPayoutDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sellerId!: string;

  @ApiPropertyOptional({ example: 'SALARY' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  compensationType?: string;

  @ApiPropertyOptional({ enum: PayoutPeriodTypeDto, default: PayoutPeriodTypeDto.MONTH })
  @IsOptional()
  @IsEnum(PayoutPeriodTypeDto)
  periodType?: PayoutPeriodTypeDto;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  anchorDate?: string;

  @ApiPropertyOptional({ example: '2026-12' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(7)
  month?: string;

  @ApiProperty({ example: 3500, minimum: 0 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlySalary!: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 31 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  targetWorkingDays?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  daysWorked?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  daysAbsent?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  dailyRate?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  deductionAmount?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  netSalaryAmount?: number;

  @ApiProperty({ enum: PaymentMethodTypeDto, default: PaymentMethodTypeDto.CASH })
  @IsEnum(PaymentMethodTypeDto)
  paymentMethod!: PaymentMethodTypeDto;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  reference?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(5000)
  notes?: string | null;

  @ApiPropertyOptional({ type: [AttendanceDayItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttendanceDayItemDto)
  attendanceRecords?: AttendanceDayItemDto[];
}

export class SellerPayoutsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sellerId?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 15, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 15;
}
