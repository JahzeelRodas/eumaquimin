import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ReassignSalesOrderDto {
  @ApiProperty({ format: 'uuid', description: 'ID del nuevo perfil de vendedor (Seller.id).' })
  @IsUUID()
  sellerId!: string;
}
