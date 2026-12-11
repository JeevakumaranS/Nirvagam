import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PurchaseAdjustmentItemDto {
  @IsUUID()
  @IsOptional()
  variantId?: string;

  @IsUUID()
  @IsOptional()
  invoiceItemId?: string;

  @IsString()
  @IsOptional()
  itemName?: string;

  @IsString()
  @IsOptional()
  unit?: string;

  @IsString()
  @IsOptional()
  hsnCode?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsNumber()
  @Min(0.001)
  quantity!: number;

  @IsNumber()
  @Min(0)
  unitRate!: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  discountAmount?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number;
}

export class CreatePurchaseDebitNoteDto {
  @IsUUID()
  @IsNotEmpty()
  purchaseInvoiceId!: string;

  @IsDateString()
  @IsOptional()
  returnDate?: string;

  @IsString()
  @IsNotEmpty()
  reasonCode!: string;

  @IsString()
  @IsOptional()
  referenceNumber?: string;

  @IsString()
  @IsOptional()
  remarks?: string;

  @IsBoolean()
  @IsOptional()
  physicalReturn?: boolean;

  @IsUUID()
  @IsOptional()
  returnWarehouseId?: string;

  @IsDateString()
  @IsOptional()
  dispatchDate?: string;

  @IsString()
  @IsOptional()
  transporterDetails?: string;

  @IsBoolean()
  @IsOptional()
  gstAdjustmentEligible?: boolean;

  @IsBoolean()
  @IsOptional()
  postImmediately?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseAdjustmentItemDto)
  items!: PurchaseAdjustmentItemDto[];
}

export class CreateSupplierCreditNoteDto {
  @IsUUID()
  @IsNotEmpty()
  purchaseInvoiceId!: string;

  @IsString()
  @IsNotEmpty()
  supplierNoteNumber!: string;

  @IsDateString()
  @IsNotEmpty()
  supplierNoteDate!: string;

  @IsString()
  @IsNotEmpty()
  reasonCode!: string;

  @IsNumber()
  @Min(0.01)
  taxableAmount!: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  cgstAmount?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  sgstAmount?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  igstAmount?: number;

  @IsBoolean()
  @IsOptional()
  gstAdjustmentEligible?: boolean;

  @IsString()
  @IsOptional()
  attachmentUrl?: string;

  @IsIn(['ADJUST_OUTSTANDING', 'CASH_REFUND', 'BANK_REFUND', 'CREDIT_BALANCE'])
  @IsOptional()
  settlementMethod?: 'ADJUST_OUTSTANDING' | 'CASH_REFUND' | 'BANK_REFUND' | 'CREDIT_BALANCE';

  @IsString()
  @IsOptional()
  remarks?: string;

  @IsBoolean()
  @IsOptional()
  postImmediately?: boolean;
}

export class SettlePurchaseAdjustmentDto {
  @IsIn(['ADJUST_OUTSTANDING', 'CASH_REFUND', 'BANK_REFUND', 'CREDIT_BALANCE'])
  settlementMethod!: 'ADJUST_OUTSTANDING' | 'CASH_REFUND' | 'BANK_REFUND' | 'CREDIT_BALANCE';

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsUUID()
  @IsOptional()
  allocateToInvoiceId?: string;

  @IsUUID()
  @IsOptional()
  accountId?: string;

  @IsString()
  @IsOptional()
  reference?: string;

  @IsDateString()
  @IsOptional()
  settlementDate?: string;
}

export class CancelPurchaseAdjustmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}
