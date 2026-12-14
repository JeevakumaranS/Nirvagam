import {
  DebitNoteReasonCode,
  InvoiceType,
  SalesReturnItemCondition,
  SalesReturnReasonCode,
  SalesReturnSettlementMethod,
} from "@nirvagam/shared";

export type DebitNoteReason = DebitNoteReasonCode;

export const SALES_RETURN_REASON_OPTIONS: Array<{
  value: SalesReturnReasonCode;
  label: string;
}> = [
  { value: SalesReturnReasonCode.DAMAGED_DEFECTIVE, label: "Damaged / Defective" },
  { value: SalesReturnReasonCode.WRONG_ITEM_SUPPLIED, label: "Wrong Item Supplied" },
  { value: SalesReturnReasonCode.QUALITY_ISSUE, label: "Quality Issue" },
  { value: SalesReturnReasonCode.EXCESS_SUPPLY, label: "Excess Supply" },
  { value: SalesReturnReasonCode.CUSTOMER_CANCELLED, label: "Customer Cancelled" },
  { value: SalesReturnReasonCode.OTHER, label: "Other" },
];

export const SALES_RETURN_CONDITION_OPTIONS: Array<{
  value: SalesReturnItemCondition;
  label: string;
}> = [
  { value: SalesReturnItemCondition.RESALABLE, label: "Resalable" },
  { value: SalesReturnItemCondition.DAMAGED, label: "Damaged" },
  { value: SalesReturnItemCondition.SCRAP, label: "Scrap" },
];

export const SALES_RETURN_SETTLEMENT_OPTIONS: Array<{
  value: SalesReturnSettlementMethod;
  label: string;
}> = [
  { value: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT, label: "Credit to Account (Offset AR)" },
  { value: SalesReturnSettlementMethod.REFUND_BANK, label: "Refund via Bank" },
  { value: SalesReturnSettlementMethod.REFUND_CASH, label: "Refund via Cash" },
  { value: SalesReturnSettlementMethod.KEEP_AS_CUSTOMER_CREDIT, label: "Keep as Customer Credit" },
];

export const DEBIT_NOTE_REASON_OPTIONS: Array<{
  value: DebitNoteReason;
  label: string;
  description: string;
  requiresOriginalInvoice: boolean;
}> = [
  {
    value: DebitNoteReasonCode.PRICE_INCREASE,
    label: "Price Increase",
    description: "Increase unit rate on original invoice items.",
    requiresOriginalInvoice: true,
  },
  {
    value: DebitNoteReasonCode.ADDITIONAL_CHARGES,
    label: "Additional Charges",
    description: "Add freight, installation, packing, late fee, or other charges.",
    requiresOriginalInvoice: false,
  },
  {
    value: DebitNoteReasonCode.QUANTITY_SHORTFALL,
    label: "Quantity Shortfall",
    description: "Bill extra units delivered beyond the billed quantity.",
    requiresOriginalInvoice: true,
  },
  {
    value: DebitNoteReasonCode.TAX_RATE_CORRECTION,
    label: "Tax Rate Correction",
    description: "Debit only the GST rate difference on original invoice lines.",
    requiresOriginalInvoice: true,
  },
];

export const DEBIT_NOTE_CHARGE_CHIPS = ["Freight", "Packing", "Late fee"] as const;

export type SalesSummaryMode =
  | "STANDARD"
  | "PROFORMA"
  | "CREDIT_NOTE"
  | "DEBIT_NOTE"
  | "NO_PAYMENT";

export interface SalesDocTypeConfig {
  invoiceType: InvoiceType;
  isDebitNote: boolean;
  isCreditNote: boolean;
  isAdjustment: boolean;
  lockDocTypeWhenOpened: boolean;
  originalInvoiceFirst: boolean;
  showOriginalInvoiceSelector: boolean;
  originalInvoiceRequired: boolean;
  originalInvoiceTypesAllowed: InvoiceType[];
  showDueDate: boolean;
  dueDateLabel: string;
  dueDateRequired: boolean;
  useCustomerPaymentTermsForDueDate: boolean;
  lockCustomerFromOriginalInvoice: boolean;
  hideProductSearchAndScanner: boolean;
  hideDiscountPercentColumn: boolean;
  showDiscountAndChargesSection: boolean;
  showPaymentSection: boolean;
  showTermsCollapsed: boolean;
  canSaveDraft: boolean;
  primaryButtonLabel: string;
  saveAndPrintLabel: string;
  summaryMode: SalesSummaryMode;
}

const DEFAULT_CONFIG: Omit<SalesDocTypeConfig, "invoiceType"> = {
  isDebitNote: false,
  isCreditNote: false,
  isAdjustment: false,
  lockDocTypeWhenOpened: false,
  originalInvoiceFirst: false,
  showOriginalInvoiceSelector: false,
  originalInvoiceRequired: false,
  originalInvoiceTypesAllowed: [],
  showDueDate: true,
  dueDateLabel: "Due Date",
  dueDateRequired: false,
  useCustomerPaymentTermsForDueDate: true,
  lockCustomerFromOriginalInvoice: false,
  hideProductSearchAndScanner: false,
  hideDiscountPercentColumn: false,
  showDiscountAndChargesSection: true,
  showPaymentSection: true,
  showTermsCollapsed: false,
  canSaveDraft: true,
  primaryButtonLabel: "Create Document",
  saveAndPrintLabel: "Save and Print",
  summaryMode: "STANDARD",
};

export function getSalesDocTypeConfig(
  invoiceType: InvoiceType,
  options?: { isEditing?: boolean },
): SalesDocTypeConfig {
  const isEditing = Boolean(options?.isEditing);
  switch (invoiceType) {
    case InvoiceType.DEBIT_NOTE:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        isDebitNote: true,
        isAdjustment: true,
        lockDocTypeWhenOpened: true,
        originalInvoiceFirst: true,
        showOriginalInvoiceSelector: true,
        originalInvoiceRequired: true,
        originalInvoiceTypesAllowed: [InvoiceType.TAX_INVOICE],
        showDueDate: true,
        dueDateLabel: "Due Date",
        dueDateRequired: true,
        useCustomerPaymentTermsForDueDate: true,
        lockCustomerFromOriginalInvoice: true,
        hideProductSearchAndScanner: true,
        hideDiscountPercentColumn: true,
        showDiscountAndChargesSection: false,
        showPaymentSection: false,
        showTermsCollapsed: true,
        canSaveDraft: true,
        primaryButtonLabel: isEditing ? "Update Debit Note" : "Issue Debit Note",
        saveAndPrintLabel: "Issue and Print",
        summaryMode: "DEBIT_NOTE",
      };
    case InvoiceType.SALES_RETURN:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        isCreditNote: true,
        isAdjustment: true,
        showOriginalInvoiceSelector: true,
        originalInvoiceRequired: true,
        originalInvoiceTypesAllowed: [
          InvoiceType.TAX_INVOICE,
          InvoiceType.BILL_OF_SUPPLY,
          InvoiceType.NON_GST,
          InvoiceType.POS_RECEIPT,
        ],
        showDueDate: false,
        showDiscountAndChargesSection: false,
        showPaymentSection: false,
        canSaveDraft: true,
        primaryButtonLabel: isEditing
          ? "Update Sales Return"
          : "Create Sales Return",
        summaryMode: "CREDIT_NOTE",
      };
    case InvoiceType.CREDIT_NOTE:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        isCreditNote: true,
        isAdjustment: true,
        showOriginalInvoiceSelector: true,
        originalInvoiceRequired: true,
        originalInvoiceTypesAllowed: [
          InvoiceType.TAX_INVOICE,
          InvoiceType.BILL_OF_SUPPLY,
        ],
        showDueDate: false,
        showDiscountAndChargesSection: false,
        showPaymentSection: false,
        canSaveDraft: false,
        primaryButtonLabel: "Create Credit Note",
        summaryMode: "CREDIT_NOTE",
      };
    case InvoiceType.QUOTATION:
    case InvoiceType.ESTIMATE:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        dueDateLabel: "Valid Until",
        dueDateRequired: true,
        useCustomerPaymentTermsForDueDate: false,
        showPaymentSection: false,
        canSaveDraft: false,
        primaryButtonLabel: "Create Quotation",
        summaryMode: "NO_PAYMENT",
      };
    case InvoiceType.PROFORMA:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        showOriginalInvoiceSelector: true,
        originalInvoiceTypesAllowed: [
          InvoiceType.QUOTATION,
          InvoiceType.SALES_ORDER,
        ],
        dueDateLabel: "Valid Until",
        showPaymentSection: false,
        canSaveDraft: false,
        primaryButtonLabel: "Create Proforma Invoice",
        summaryMode: "PROFORMA",
      };
    case InvoiceType.DELIVERY_CHALLAN:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        showOriginalInvoiceSelector: true,
        originalInvoiceTypesAllowed: [InvoiceType.SALES_ORDER],
        showDueDate: false,
        showDiscountAndChargesSection: false,
        showPaymentSection: false,
        canSaveDraft: false,
        primaryButtonLabel: "Create Delivery Challan",
        summaryMode: "NO_PAYMENT",
      };
    case InvoiceType.RECURRING_INVOICE:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        showDueDate: false,
        dueDateRequired: false,
        showPaymentSection: false,
        canSaveDraft: false,
        primaryButtonLabel: isEditing
          ? "Update Recurring Invoice"
          : "Save Recurring Invoice",
        summaryMode: "NO_PAYMENT",
      };
    case InvoiceType.BILL_OF_SUPPLY:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        primaryButtonLabel: isEditing
          ? "Update Bill of Supply"
          : "Create Bill of Supply",
      };
    case InvoiceType.TAX_INVOICE:
    default:
      return {
        ...DEFAULT_CONFIG,
        invoiceType,
        primaryButtonLabel: isEditing
          ? "Update Tax Invoice"
          : "Create Tax Invoice",
      };
  }
}
