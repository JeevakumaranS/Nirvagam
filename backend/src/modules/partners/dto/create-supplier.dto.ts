import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';

export class CreateSupplierDto {
  @ApiProperty({ example: 'Sree Textiles Mills' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: 'Sree Mills India Ltd' })
  @IsString()
  @IsNotEmpty()
  companyName!: string;

  @ApiProperty({ example: 'contact@sreemills.com', required: false })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({ example: '9789012345' })
  @IsString()
  @IsNotEmpty()
  @Length(10, 10)
  @Matches(/^\d{10}$/)
  phone!: string;

  @ApiProperty({ example: '33AABCS5432G1Z1', required: false })
  @IsString()
  @ValidateIf((_object, value) => value !== undefined && value !== null && value !== '')
  @Length(15, 15)
  @Matches(/^[A-Z0-9]{15}$/i)
  gstin?: string;

  @ApiProperty({ example: 'AABCS5432G', required: false })
  @IsString()
  @IsOptional()
  pan?: string;

  @ApiProperty({ example: 'Tirupur Ring Road', required: false })
  @IsString()
  @IsOptional()
  addressStreet?: string;

  @ApiProperty({ example: 'Tirupur', required: false })
  @IsString()
  @IsOptional()
  @MaxLength(30)
  city?: string;

  @ApiProperty({ example: 'Tamil Nadu' })
  @IsString()
  @IsNotEmpty()
  state!: string;

  @ApiProperty({ example: '33' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{2}$/)
  stateCode!: string;

  @ApiProperty({ example: '641604', required: false })
  @IsString()
  @IsOptional()
  pincode?: string;

  @ApiProperty({ example: 0, required: false })
  @IsNumber()
  @IsOptional()
  openingBalance?: number;

  @ApiProperty({ example: 'DUE', required: false, enum: ['DUE', 'ADVANCE', 'DR', 'CR'] })
  @IsString()
  @IsOptional()
  openingBalanceType?: 'DUE' | 'ADVANCE' | 'DR' | 'CR';

  @ApiProperty({ example: '2026-04-01', required: false })
  @IsString()
  @IsOptional()
  openingBalanceDate?: string;
}
