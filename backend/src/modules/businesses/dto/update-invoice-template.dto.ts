import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export const BUILT_IN_INVOICE_TEMPLATE_IDS = [
  'MODERN_CLASSIC',
  'ELEGANT_BLUE',
  'MINIMAL_GREY',
  'PROFESSIONAL_DARK',
  'CORPORATE_CLEAN',
] as const;

export class UpdateInvoiceTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  templateId!: string;
}
