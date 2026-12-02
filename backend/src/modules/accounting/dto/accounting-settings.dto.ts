import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

export class UpdateAccountingSettingsDto {
  @ApiPropertyOptional({ enum: ['PERPETUAL', 'PERIODIC'] })
  @IsIn(['PERPETUAL', 'PERIODIC'])
  @IsOptional()
  inventoryMethod?: 'PERPETUAL' | 'PERIODIC';

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  currencyCode?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  timezone?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  approvalRequired?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  allowBackdatedPosting?: boolean;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  defaultCashAccountId?: string | null;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  defaultBankAccountId?: string | null;

  @ApiPropertyOptional({ type: Object, description: 'Stable mapping key to account ID' })
  @IsObject()
  @IsOptional()
  accountMappings?: Record<string, string | null>;

  @ApiPropertyOptional({ type: Object, description: 'Cash-flow classification key to OPERATING, INVESTING, FINANCING, or NON_CASH' })
  @IsObject()
  @IsOptional()
  cashFlowClassifications?: Record<string, string>;
}
