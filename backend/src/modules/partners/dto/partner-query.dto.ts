import { IsEnum, IsOptional } from 'class-validator';
import { PartnerStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class PartnerQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(PartnerStatus)
  status?: PartnerStatus;
}
