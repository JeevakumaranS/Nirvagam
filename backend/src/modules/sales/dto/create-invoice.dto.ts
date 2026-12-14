import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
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
import { InvoiceType, PaymentMode, RecurrenceFrequency } from '@nirvagam/shared';

const RECEIPT_PAYMENT_MODES = [
  PaymentMode.CASH,
  PaymentMode.BANK_TRANSFER,
  PaymentMode.UPI,
  PaymentMode.CARD,
  PaymentMode.CHEQUE,
];

const ADDITIONAL_CHARGE_TYPES = [
  "Freight",
  "Delivery",
  "Delivery Charges",
  "Installation",
  "Service",
  "Packing",
  "Late fee",
  "Interest",
  "Misc",
  "Other",
];

export class CreateInvoiceAdditionalChargeDto {
  @ApiProperty({ enum: ADDITIONAL_CHARGE_TYPES })
  @IsIn(ADDITIONAL_CHARGE_TYPES)
  type!: (typeof ADDITIONAL_CHARGE_TYPES)[number];

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  name?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  @MaxLength(20)
  hsnCode?: string;

  @ApiProperty({ example: 100 })
  @IsNumber()
  @Min(0)
  amount!: number;

  @ApiProperty({ example: 18 })
  @IsNumber()
  @Min(0)
  gstRate!: number;
}

export class CreateInvoicePaymentDto {
  @ApiProperty({ example: 1000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ enum: RECEIPT_PAYMENT_MODES })
  @IsIn(RECEIPT_PAYMENT_MODES)
  mode!: Exclude<PaymentMode, PaymentMode.CREDIT>;

  @ApiProperty({ example: '2026-11-23', required: false })
  @IsDateString()
  @IsOptional()
  paymentDate?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  reference?: string;

  @ApiProperty({ required: false, description: 'Client-generated key for safe retries' })
  @IsString()
  @IsOptional()
  idempotencyKey?: string;
}

export class CreateInvoiceItemDto {
  @ApiProperty({ example: 'variant-id' })
  @IsString()
  @IsNotEmpty()
  variantId!: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  @MaxLength(250)
  description?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  unitName?: string;

  @ApiProperty({ example: 2 })
  @IsNumber()
  @Min(0.01)
  quantity!: number;

  @ApiProperty({ example: 899.0 })
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @ApiProperty({ example: 0, required: false })
  @IsNumber()
  @Min(0)
  @IsOptional()
  discountAmount?: number;

  @ApiProperty({ example: 18.0 })
  @IsNumber()
  @Min(0)
  gstRate!: number;

  @ApiProperty({ required: false, enum: ['RESALABLE', 'DAMAGED', 'SCRAP'] })
  @IsIn(['RESALABLE', 'DAMAGED', 'SCRAP'])
  @IsOptional()
  itemCondition?: 'RESALABLE' | 'DAMAGED' | 'SCRAP';

  @ApiProperty({ enum: ['EXEMPT', 'NIL_RATED', 'NON_GST'], required: false })
  @IsIn(['EXEMPT', 'NIL_RATED', 'NON_GST'])
  @IsOptional()
  supplyType?: 'EXEMPT' | 'NIL_RATED' | 'NON_GST';

  @ApiProperty({ required: false })
  @IsBoolean()
  @IsOptional()
  isTaxInclusive?: boolean;
}

export class CreateInvoiceDto {
  @ApiProperty({ example: 'customer-id' })
  @IsString()
  @IsOptional()
  customerId!: string;

  @ApiProperty({ enum: InvoiceType, default: InvoiceType.TAX_INVOICE })
  @IsEnum(InvoiceType)
  @IsOptional()
  invoiceType?: InvoiceType;

  @ApiProperty({ required: false, description: 'Original invoice for a credit note, debit note, or sales return.' })
  @IsString()
  @IsOptional()
  relatedInvoiceId?: string;

  @ApiProperty({ enum: RecurrenceFrequency, required: false })
  @IsEnum(RecurrenceFrequency)
  @IsOptional()
  recurrenceFrequency?: RecurrenceFrequency;

  @ApiProperty({ required: false, description: 'Income ledger for income module invoices; defaults to Sales Revenue.' })
  @IsUUID()
  @IsOptional()
  incomeAccountId?: string;

  @ApiProperty({ example: '2026-11-20', required: false })
  @IsDateString()
  @IsOptional()
  invoiceDate?: string;

  @ApiProperty({ example: '2026-12-20', required: false })
  @IsDateString()
  @IsOptional()
  dueDate?: string;

  @ApiProperty({ required: false, default: false })
  @IsBoolean()
  @IsOptional()
  pricesIncludeTax?: boolean;

  @ApiProperty({ example: '33', required: false })
  @IsString()
  @IsOptional()
  placeOfSupplyCode?: string;

  @ApiProperty({ type: [CreateInvoiceItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInvoiceItemDto)
  items!: CreateInvoiceItemDto[];

  @ApiProperty({ example: 0, required: false })
  @IsNumber()
  @Min(0)
  @IsOptional()
  discountAmount?: number;

  @ApiProperty({ example: 0, required: false })
  @IsNumber()
  @Min(0)
  @IsOptional()
  additionalCharges?: number;

  @ApiProperty({ type: [CreateInvoiceAdditionalChargeDto], required: false })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInvoiceAdditionalChargeDto)
  @IsOptional()
  additionalChargeLines?: CreateInvoiceAdditionalChargeDto[];

  @ApiProperty({ type: [CreateInvoicePaymentDto], required: false })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInvoicePaymentDto)
  @IsOptional()
  payments?: CreateInvoicePaymentDto[];

  @ApiProperty({ example: '12 MG Road, Chennai, Tamil Nadu, 600001', required: false })
  @IsString()
  @IsOptional()
  billingAddress?: string;

  @ApiProperty({ example: 'Thank you for your business.', required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ example: 'Standard commercial sales terms apply.', required: false })
  @IsString()
  @IsOptional()
  terms?: string;

  @ApiProperty({ required: false, default: false })
  @IsBoolean()
  @IsOptional()
  saveAsDraft?: boolean;

  @ApiProperty({ enum: ['REGULAR', 'COMPOSITION', 'UNREGISTERED'], required: false })
  @IsIn(['REGULAR', 'COMPOSITION', 'UNREGISTERED'])
  @IsOptional()
  sellerRegistrationType?: 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED';

  @ApiProperty({ example: 5000, required: false })
  @IsNumber()
  @Min(0)
  @IsOptional()
  requestedAdvance?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  deliveryMetadata?: Record<string, any>;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  reasonCode?: string;

  @ApiProperty({ required: false, default: false })
  @IsBoolean()
  @IsOptional()
  physicalReturn?: boolean;

  @ApiProperty({
    enum: ['RESTOCK_SELLABLE', 'DAMAGED', 'QUARANTINE', 'SCRAP'],
    required: false,
  })
  @IsIn(['RESTOCK_SELLABLE', 'DAMAGED', 'QUARANTINE', 'SCRAP'])
  @IsOptional()
  stockDisposition?: 'RESTOCK_SELLABLE' | 'DAMAGED' | 'QUARANTINE' | 'SCRAP';

  @ApiProperty({ required: false })
  @IsUUID()
  @IsOptional()
  returnBranchId?: string;

  @ApiProperty({ required: false })
  @IsDateString()
  @IsOptional()
  returnDate?: string;

  @ApiProperty({ required: false, default: true })
  @IsBoolean()
  @IsOptional()
  gstAdjustmentEligible?: boolean;

  @ApiProperty({
    enum: [
      'ADJUST_OUTSTANDING',
      'CASH_REFUND',
      'BANK_REFUND',
      'CREDIT_BALANCE',
      'CREDIT_TO_ACCOUNT',
      'REFUND_BANK',
      'REFUND_CASH',
      'KEEP_AS_CUSTOMER_CREDIT',
    ],
    required: false,
  })
  @IsIn([
    'ADJUST_OUTSTANDING',
    'CASH_REFUND',
    'BANK_REFUND',
    'CREDIT_BALANCE',
    'CREDIT_TO_ACCOUNT',
    'REFUND_BANK',
    'REFUND_CASH',
    'KEEP_AS_CUSTOMER_CREDIT',
  ])
  @IsOptional()
  settlementMethod?:
    | 'ADJUST_OUTSTANDING'
    | 'CASH_REFUND'
    | 'BANK_REFUND'
    | 'CREDIT_BALANCE'
    | 'CREDIT_TO_ACCOUNT'
    | 'REFUND_BANK'
    | 'REFUND_CASH'
    | 'KEEP_AS_CUSTOMER_CREDIT';

  @ApiProperty({ required: false })
  @IsUUID()
  @IsOptional()
  settlementAccountId?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  settlementReference?: string;

  @ApiProperty({ required: false })
  @IsDateString()
  @IsOptional()
  settlementDate?: string;

  @ApiProperty({ required: false })
  @IsNumber()
  @Min(0)
  @IsOptional()
  settledAmount?: number;

  @ApiProperty({ required: false })
  @IsUUID()
  @IsOptional()
  allocateToInvoiceId?: string;
}

export class AcknowledgeDeliveryDto {
  @ApiProperty({ example: 'Ramesh Kumar' })
  @IsString()
  @IsNotEmpty()
  receivedBy!: string;

  @ApiProperty({ example: '2026-12-03' })
  @IsDateString()
  receivedDate!: string;

  @ApiProperty({ example: 60 })
  @IsNumber()
  @Min(0.01)
  receivedQuantity!: number;

  @ApiProperty({ enum: ['PENDING', 'PARTIALLY_DELIVERED', 'DELIVERED'] })
  @IsIn(['PENDING', 'PARTIALLY_DELIVERED', 'DELIVERED'])
  deliveryStatus!: 'PENDING' | 'PARTIALLY_DELIVERED' | 'DELIVERED';

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  receiverSignature?: string;
}

export class ConvertProformaDto {
  @ApiProperty({ enum: [InvoiceType.TAX_INVOICE, InvoiceType.BILL_OF_SUPPLY] })
  @IsIn([InvoiceType.TAX_INVOICE, InvoiceType.BILL_OF_SUPPLY])
  targetType!: InvoiceType.TAX_INVOICE | InvoiceType.BILL_OF_SUPPLY;

  @ApiProperty({ enum: ['REGULAR', 'COMPOSITION', 'UNREGISTERED'], required: false })
  @IsIn(['REGULAR', 'COMPOSITION', 'UNREGISTERED'])
  @IsOptional()
  sellerRegistrationType?: 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED';
}

export class CancelInvoiceDto {
  @ApiProperty({ example: 'Customer requested cancellation before dispatch' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class ToggleRecurringDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  active!: boolean;
}

export class SettleCreditNoteDto {
  @ApiProperty({
    enum: ['ADJUST_OUTSTANDING', 'CASH_REFUND', 'BANK_REFUND', 'UPI_REFUND', 'CREDIT_BALANCE'],
  })
  @IsIn(['ADJUST_OUTSTANDING', 'CASH_REFUND', 'BANK_REFUND', 'UPI_REFUND', 'CREDIT_BALANCE'])
  settlementMethod!:
    | 'ADJUST_OUTSTANDING'
    | 'CASH_REFUND'
    | 'BANK_REFUND'
    | 'UPI_REFUND'
    | 'CREDIT_BALANCE';

  @ApiProperty({ example: 500 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ required: false })
  @IsUUID()
  @IsOptional()
  allocateToInvoiceId?: string;

  @ApiProperty({ required: false })
  @IsUUID()
  @IsOptional()
  accountId?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  reference?: string;

  @ApiProperty({ required: false })
  @IsDateString()
  @IsOptional()
  settlementDate?: string;
}
