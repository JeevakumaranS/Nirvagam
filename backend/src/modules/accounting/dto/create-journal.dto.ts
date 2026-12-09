import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';

export class CreateJournalLineDto {
  @ApiProperty({ example: 'account-id' })
  @IsString()
  @IsNotEmpty()
  accountId!: string;

  @ApiProperty({ example: 5000.0 })
  @IsNumber()
  @Min(0)
  debit!: number;

  @ApiProperty({ example: 0 })
  @IsNumber()
  @Min(0)
  credit!: number;

  @ApiProperty({ example: 'Rent payment for Nov 2026', required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ example: 'CUSTOMER', required: false })
  @IsString()
  @IsOptional()
  partyType?: string;

  @ApiProperty({ example: '00000000-0000-0000-0000-000000000000', required: false })
  @IsUUID()
  @IsOptional()
  partyId?: string;
}

export class CreateJournalDto {
  @ApiProperty({ example: 'Office Rent & Utilities Payment' })
  @IsString()
  @IsNotEmpty()
  narration!: string;

  @ApiProperty({ example: '2026-11-20', required: false })
  @IsString()
  @IsOptional()
  date?: string;

  @ApiProperty({ example: '00000000-0000-0000-0000-000000000000', required: false })
  @IsUUID()
  @IsOptional()
  branchId?: string;

  @ApiProperty({ example: '00000000-0000-0000-0000-000000000000', required: false, description: 'Accounting Financial Year; resolved from date when omitted.' })
  @IsUUID()
  @IsOptional()
  financialYearId?: string;

  @ApiProperty({ example: 'CHEQUE-998811', required: false })
  @IsString()
  @IsOptional()
  reference?: string;

  @ApiProperty({ example: 'sales-invoice', required: false })
  @IsString()
  @IsOptional()
  sourceType?: string;

  @ApiProperty({ example: '00000000-0000-0000-0000-000000000000', required: false })
  @IsUUID()
  @IsOptional()
  sourceId?: string;

  @ApiProperty({ example: 'sales:invoice:123', required: false })
  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @ApiProperty({ enum: ['DRAFT', 'PENDING_APPROVAL', 'POSTED'], required: false })
  @IsIn(['DRAFT', 'PENDING_APPROVAL', 'POSTED'])
  @IsOptional()
  status?: 'DRAFT' | 'PENDING_APPROVAL' | 'POSTED';

  @ApiProperty({ type: [CreateJournalLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateJournalLineDto)
  lines!: CreateJournalLineDto[];
}
