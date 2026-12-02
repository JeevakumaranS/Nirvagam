import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';

export class OpeningBalanceLineDto {
  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  debit?: number;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  credit?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ enum: ['CUSTOMER', 'SUPPLIER'] })
  @IsString()
  @IsOptional()
  partyType?: 'CUSTOMER' | 'SUPPLIER';

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  partyId?: string;
}

export class CreateOpeningBalanceDto {
  @ApiProperty()
  @IsUUID()
  branchId!: string;

  @ApiProperty()
  @IsDateString()
  openingDate!: string;

  @ApiProperty({ type: [OpeningBalanceLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpeningBalanceLineDto)
  lines!: OpeningBalanceLineDto[];

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  finalize?: boolean;
}
