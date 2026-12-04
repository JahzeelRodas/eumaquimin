import { PayoutPeriodType, PaymentMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MaxLength,
} from 'class-validator';

export class PreviewSellerPayoutQueryDto {
  @IsUUID()
  sellerId!: string;

  @IsEnum(PayoutPeriodType)
  periodType!: PayoutPeriodType;

  @IsOptional()
  @IsDateString()
  anchorDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  commissionPct?: number;
}

export class CreateSellerPayoutDto {
  @IsUUID()
  sellerId!: string;

  @IsEnum(PayoutPeriodType)
  periodType!: PayoutPeriodType;

  @IsOptional()
  @IsDateString()
  anchorDate?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  commissionPct!: number;

  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class ListSellerPayoutsQueryDto {
  @IsOptional()
  @IsUUID()
  sellerId?: string;

  @IsOptional()
  @IsEnum(PayoutPeriodType)
  periodType?: PayoutPeriodType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 15;
}