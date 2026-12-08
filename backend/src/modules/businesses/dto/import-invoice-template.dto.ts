import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class ImportInvoiceTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsString()
  @IsIn(['HTML_CSS', 'JSON'])
  fileFormat!: 'HTML_CSS' | 'JSON';

  @IsString()
  @IsNotEmpty()
  @MaxLength(50000)
  content!: string;
}

export class PreviewInvoiceTemplateDto {
  @IsString()
  @IsIn(['HTML_CSS', 'JSON'])
  fileFormat!: 'HTML_CSS' | 'JSON';

  @IsString()
  @IsNotEmpty()
  @MaxLength(50000)
  content!: string;
}

export class UpdateCustomInvoiceTemplateMetadataDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @IsString()
  @MaxLength(500)
  description!: string;
}
