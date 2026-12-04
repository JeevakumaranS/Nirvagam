import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateExpenseCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  description?: string;
}

export class CreateIncomeCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  description?: string;
}

export class UpdateCategoryNameDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

export class CreateAccountDto {
  @ApiProperty({ example: '5200' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Office Rent' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'] })
  @IsIn(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'])
  group!: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  parentId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  subGroup?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isCash?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isBank?: boolean;
}

export class UpdateAccountDto {
  @ApiPropertyOptional({ example: '5200' })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ example: 'Office Rent' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  @MaxLength(250)
  description?: string | null;

  @ApiPropertyOptional({ enum: ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'] })
  @IsIn(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'])
  @IsOptional()
  group?: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  parentId?: string | null;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  subGroup?: string | null;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isCash?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isBank?: boolean;
}
