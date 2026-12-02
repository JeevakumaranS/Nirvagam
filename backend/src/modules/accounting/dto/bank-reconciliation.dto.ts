import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested, IsArray } from 'class-validator';
import { Type } from 'class-transformer';

export class BankStatementLineDto {
  @ApiProperty({ example: '2026-11-30' })
  @IsDateString()
  transactionDate!: string;

  @ApiProperty({ example: 'NEFT CUSTOMER RECEIPT' })
  @IsString()
  description!: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  reference?: string;

  @ApiPropertyOptional({ example: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  debit?: number;

  @ApiPropertyOptional({ example: 12500 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  credit?: number;

  @ApiPropertyOptional({ example: 112500 })
  @IsNumber()
  @IsOptional()
  runningBalance?: number;
}

export class ImportBankStatementDto {
  @ApiProperty()
  @IsUUID()
  branchId!: string;

  @ApiProperty()
  @IsUUID()
  bankAccountId!: string;

  @ApiProperty()
  @IsDateString()
  statementStart!: string;

  @ApiProperty()
  @IsDateString()
  statementEnd!: string;

  @ApiProperty({ example: 100000 })
  @IsNumber()
  openingBalance!: number;

  @ApiProperty({ example: 112500 })
  @IsNumber()
  closingBalance!: number;

  @ApiProperty({ example: 'sha256:...' })
  @IsString()
  importHash!: string;

  @ApiProperty({ type: [BankStatementLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BankStatementLineDto)
  lines!: BankStatementLineDto[];
}
