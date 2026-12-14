"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronRight,
  PackageOpen,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  DebitNoteReasonCode,
  InvoiceType,
  PaymentMode,
  RecurrenceFrequency,
  SalesReturnItemCondition,
  SalesReturnReasonCode,
  SalesReturnSettlementMethod,
  calculateGstInvoice,
  computeRoundOff,
  getGstCreditNoteDeadline,
  roundQuantity,
  validateCreditNoteRemainingQuantity,
} from "@nirvagam/shared";
import { apiFetch } from "@/lib/api";
import {
  INDIAN_STATES,
  ALLOWED_GST_RATES,
  validateCustomerGstin,
} from "@/lib/indian-states";
import { playPosBeep } from "@/services/pos/hardware";
import { BarcodeScannerModal } from "@/components/pos/BarcodeScannerModal";
import {
  BillChargeRow,
  DiscountChargesCard,
} from "@/components/shared/DiscountChargesCard";
import { Button } from "@/components/ui/button";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import {
  SearchableSelect,
  SearchableSelectOption,
} from "@/components/ui/searchable-select";
import { useToast } from "@/components/ui/toast";
import {
  formatInr,
  getPrimaryButtonLabel,
  SalesSummaryCard,
} from "./SalesSummaryCard";
import {
  INDIAN_STATE_GROUPED_OPTIONS,
  SALES_DOC_TYPE_GROUPED_OPTIONS,
} from "./sales-combobox-options";
import {
  DEBIT_NOTE_REASON_OPTIONS,
  DebitNoteReason,
  SALES_RETURN_REASON_OPTIONS,
  SALES_RETURN_SETTLEMENT_OPTIONS,
  getSalesDocTypeConfig,
} from "./sales-doc-config";
import {
  SalesReturnItemsSection,
  SalesReturnLineItem,
} from "./SalesReturnItemsSection";
import {
  DebitChargeLine,
  DebitNoteItemsSection,
  DebitPriceIncreaseRow,
  DebitShortfallRow,
  DebitTaxCorrectionRow,
  IncomeAccountOption,
} from "./DebitNoteItemsSection";

export interface SalesLineItem {
  variantId: string;
  name: string;
  sku?: string;
  hsnCode: string;
  unitName: string;
  unitDecimalPlaces?: number;
  unitQuantityType?: string;
  quantity: number;
  quantityInput: string;
  unitPrice: number;
  unitPriceInput: string;
  gstRate: number;
  isTaxInclusive: boolean;
  discountPercent: number;
  discountPercentInput: string;
  discountAmount: number;
  discountAmountInput: string;
  description?: string;
  orderedQty?: number;
  prevDeliveredQty?: number;
  remainingQty?: number;
  origDiscount?: number;
  availableStock?: number;
}

interface SalesDocumentFormProps {
  initialType?: InvoiceType;
  draftDoc?: any | null;
  sourceInvoiceId?: string;
}

const invoiceTypeOptions = [
  { value: InvoiceType.TAX_INVOICE, label: "Tax Invoice" },
  { value: InvoiceType.BILL_OF_SUPPLY, label: "Bill of Supply" },
  { value: InvoiceType.PROFORMA, label: "Proforma Invoice" },
  { value: InvoiceType.QUOTATION, label: "Quotation" },
  { value: InvoiceType.CREDIT_NOTE, label: "Credit Note" },
  { value: InvoiceType.DEBIT_NOTE, label: "Debit Note" },
  { value: InvoiceType.SALES_RETURN, label: "Sales Return" },
  { value: InvoiceType.RECURRING_INVOICE, label: "Recurring Invoice" },
];

type UiPaymentMode = PaymentMode | "CREDIT";
interface SalesExtraCharge {
  name: string;
  amount: string;
  gstRate: number;
}

const normalizeSalesExtraCharge = (charge: {
  type?: unknown;
  name?: unknown;
  amount?: unknown;
  gstRate?: unknown;
}): SalesExtraCharge => {
  const savedName = typeof charge.name === "string" ? charge.name.trim() : "";
  const savedType = typeof charge.type === "string" ? charge.type : "";
  const name =
    savedName ||
    (savedType === "Other"
      ? ""
      : savedType === "Delivery"
        ? "Delivery Charges"
        : savedType);
  return {
    name,
    amount: String(charge.amount ?? ""),
    gstRate: Number(charge.gstRate ?? 0),
  };
};

const PAYMENT_MODE_BUTTONS: Array<{ value: UiPaymentMode; label: string }> = [
  { value: PaymentMode.CASH, label: "Cash" },
  { value: PaymentMode.UPI, label: "UPI" },
  { value: PaymentMode.CARD, label: "Card" },
  { value: PaymentMode.BANK_TRANSFER, label: "Bank" },
  { value: "CREDIT", label: "Credit" },
];

const PAYMENT_REFERENCE_META: Record<
  string,
  { label: string; placeholder: string; requiredMessage: string }
> = {
  [PaymentMode.CASH]: {
    label: "Collected By (Name)",
    placeholder: "Enter name of person who collected cash",
    requiredMessage: "Enter who collected the cash payment.",
  },
  [PaymentMode.UPI]: {
    label: "UPI ID / Transaction Ref",
    placeholder: "e.g. name@upi or UTR",
    requiredMessage: "Enter the UPI ID or transaction reference.",
  },
  [PaymentMode.BANK_TRANSFER]: {
    label: "Transaction / UTR Number",
    placeholder: "Enter bank reference or UTR number",
    requiredMessage: "Enter the bank transfer reference / UTR number.",
  },
  [PaymentMode.CARD]: {
    label: "Card Last 4 / Auth Code",
    placeholder: "e.g. 4242 or approval code",
    requiredMessage: "Enter the card last 4 digits or authorization code.",
  },
  [PaymentMode.CHEQUE]: {
    label: "Cheque Number",
    placeholder: "Enter cheque number",
    requiredMessage: "Enter the cheque number.",
  },
};

function getPaymentReferenceMeta(mode: UiPaymentMode) {
  return (
    PAYMENT_REFERENCE_META[mode] || {
      label: "Payment Reference",
      placeholder: "Enter payment reference",
      requiredMessage: "Enter the payment reference.",
    }
  );
}

const adjustmentDocumentTypes = new Set<InvoiceType>([
  InvoiceType.CREDIT_NOTE,
  InvoiceType.DEBIT_NOTE,
  InvoiceType.SALES_RETURN,
]);

const paymentDocumentTypes = new Set<InvoiceType>([
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.NON_GST,
  InvoiceType.POS_RECEIPT,
]);

const ITEMS_GRID_CLS =
  "md:grid md:grid-cols-[minmax(240px,2.5fr)_80px_80px_110px_80px_80px_130px_48px] md:items-center md:gap-x-[12px]";

const todayIso = () => new Date().toISOString().slice(0, 10);

const addDaysIso = (baseIso: string, days: number) => {
  const base = new Date(`${baseIso || todayIso()}T00:00:00`);
  if (Number.isNaN(base.getTime())) return todayIso();
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
};

const resolveIndianStateCode = (stateName?: string) => {
  if (!stateName) return undefined;
  const clean = String(stateName).trim().toLowerCase();
  return INDIAN_STATES.find((s) => s.name.toLowerCase() === clean)?.code;
};
const normalizeNumericInput = (value: string) => value.replace(/^0+(?=\d)/, "");
const formatNumericInput = (value: number) =>
  value === 0 ? "" : String(value);
const formatItemNumericInput = (value: number) =>
  formatNumericInput(Number(value.toFixed(2)));
const parseNumericInput = (value: string) => {
  const parsed = Number(normalizeNumericInput(value));
  return Number.isFinite(parsed) ? parsed : 0;
};
const sanitizeDecimalInput = (value: string) => {
  const cleaned = value.replace(/[^0-9.]/g, "");
  const parts = cleaned.split(".");
  return parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join("")}`;
};
const getProductUnitPrice = (
  product: any,
  variant = product?.variants?.[0],
) => {
  const variantSalesPrice = Number(variant?.retailPrice ?? variant?.salesPrice);
  return Number.isFinite(variantSalesPrice) ? variantSalesPrice : 0;
};

const DOC_TYPE_SUBTITLES: Record<string, string> = {
  [InvoiceType.TAX_INVOICE]:
    "Record a GST tax invoice to deduct stock and track customer receivable.",
  [InvoiceType.BILL_OF_SUPPLY]:
    "Issue a nil-rated or composition bill of supply without charging GST.",
  [InvoiceType.QUOTATION]:
    "Prepare a price quotation for your customer without affecting stock or ledgers.",
  [InvoiceType.PROFORMA]:
    "Send a proforma invoice and request an advance before final billing.",
  [InvoiceType.SALES_ORDER]:
    "Confirm a customer order and track fulfillment and delivery.",
  [InvoiceType.DELIVERY_CHALLAN]:
    "Record goods dispatched to a customer without generating an invoice.",
  [InvoiceType.CREDIT_NOTE]:
    "Issue a credit note to adjust a customer's invoice balance or return.",
  [InvoiceType.DEBIT_NOTE]:
    "Issue a debit note for additional charges or price differences.",
  [InvoiceType.SALES_RETURN]:
    "Record returned goods from a customer and restock inventory.",
  [InvoiceType.RECURRING_INVOICE]:
    "Save a recurring billing template for scheduled invoices.",
};

function getDocFlowSteps(
  invoiceType: InvoiceType,
  isEditing: boolean,
  isPaid: boolean,
): Array<{ label: string; state: "done" | "current" | "future" }> {
  if (
    invoiceType === InvoiceType.QUOTATION ||
    invoiceType === InvoiceType.PROFORMA
  ) {
    return [
      { label: "Draft", state: isEditing ? "done" : "current" },
      {
        label: isEditing ? "Ready to Issue" : "Issue",
        state: isEditing ? "current" : "future",
      },
      { label: "Convert to Invoice", state: "future" },
    ];
  }
  if (invoiceType === InvoiceType.SALES_ORDER) {
    return [
      { label: "Draft", state: isEditing ? "done" : "current" },
      { label: "Confirmed", state: isEditing ? "current" : "future" },
      { label: "Dispatched", state: "future" },
    ];
  }
  if (invoiceType === InvoiceType.RECURRING_INVOICE) {
    return [
      { label: "Template", state: isEditing ? "done" : "current" },
      { label: "Active", state: isEditing ? "current" : "future" },
      { label: "Generate Invoices", state: "future" },
    ];
  }
  if (
    adjustmentDocumentTypes.has(invoiceType) ||
    invoiceType === InvoiceType.DELIVERY_CHALLAN
  ) {
    return [
      { label: "Draft", state: isEditing ? "done" : "current" },
      { label: "Posted", state: isEditing ? "current" : "future" },
    ];
  }
  return [
    { label: "Draft", state: isEditing ? "done" : "current" },
    {
      label: "Posted",
      state: isPaid ? "done" : isEditing ? "current" : "future",
    },
    { label: "Paid", state: isPaid ? "current" : "future" },
  ];
}

const INPUT_BASE_CLS =
  "h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-[15px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors";
const SALES_ITEM_INPUT_WRAPPER_CLS =
  "relative flex h-[44px] w-full min-w-0 items-center rounded-lg border border-border bg-surface transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40";
const SALES_ITEM_QUANTITY_INPUT_WRAPPER_CLS = `${SALES_ITEM_INPUT_WRAPPER_CLS} gap-1 pr-2`;
const SALES_ITEM_INPUT_CLS =
  "h-[44px] min-w-0 flex-1 border-0 bg-transparent px-2 text-right text-[15px] tabular-nums text-text-primary placeholder:text-text-tertiary focus:outline-none";

export function SalesDocumentForm({
  initialType = InvoiceType.TAX_INVOICE,
  draftDoc = null,
  sourceInvoiceId,
}: SalesDocumentFormProps) {
  const router = useRouter();
  const { toast } = useToast();
  const isEditing = Boolean(draftDoc?.id);
  const localDraftKey = `nirvagam_sales_draft_${draftDoc?.id || "new"}`;

  // Master data
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerOptions, setCustomerOptions] = useState<any[]>([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [products, setProducts] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [taxContext, setTaxContext] = useState<{
    stateCode: string;
    registered: boolean;
    businessName?: string;
    gstin?: string;
    address?: string;
  }>({ stateCode: "33", registered: true });
  const [masterLoading, setMasterLoading] = useState(true);

  // Card 1: Document details
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(
    draftDoc?.invoiceType || initialType,
  );
  const [invoiceDate, setInvoiceDate] = useState<string>(
    draftDoc?.invoiceDate
      ? String(draftDoc.invoiceDate).slice(0, 10)
      : todayIso(),
  );
  const [dueDate, setDueDate] = useState<string>(() => {
    if (draftDoc?.dueDate) return String(draftDoc.dueDate).slice(0, 10);
    const baseDate = draftDoc?.invoiceDate
      ? String(draftDoc.invoiceDate).slice(0, 10)
      : todayIso();
    const effectiveType = draftDoc?.invoiceType || initialType;
    return effectiveType === InvoiceType.QUOTATION ||
      effectiveType === InvoiceType.PROFORMA
      ? addDaysIso(baseDate, 7)
      : baseDate;
  });
  const [dueDateManuallyChanged, setDueDateManuallyChanged] = useState<boolean>(
    Boolean(draftDoc?.dueDate),
  );
  const [referenceNo, setReferenceNo] = useState<string>(
    draftDoc?.reference || "",
  );
  const [relatedInvoiceId, setRelatedInvoiceId] = useState<string>(
    draftDoc?.relatedInvoiceId || "",
  );
  const [recurrenceFrequency, setRecurrenceFrequency] =
    useState<RecurrenceFrequency>(
      draftDoc?.recurrenceFrequency || RecurrenceFrequency.MONTHLY,
    );
  const [sellerRegistrationType, setSellerRegistrationType] = useState<
    "REGULAR" | "COMPOSITION" | "UNREGISTERED"
  >(draftDoc?.sellerRegistrationType || "REGULAR");
  const [blockedTaxablePrompt, setBlockedTaxablePrompt] = useState(false);
  const [requestedAdvance, setRequestedAdvance] = useState("");
  const [requestedAdvanceMode, setRequestedAdvanceMode] = useState<
    "amount" | "percent"
  >("amount");
  const [requestedAdvancePercent, setRequestedAdvancePercent] = useState("");
  const [salesperson, setSalesperson] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState("Pickup");
  const [orderPaymentTerms, setOrderPaymentTerms] = useState("Advance");
  const [customerNotes, setCustomerNotes] = useState("");
  const [internalRemarks, setInternalRemarks] = useState("");

  // Challan / Return / CN / DN metadata
  const [reasonForTransportation, setReasonForTransportation] =
    useState("Stock Transfer");
  const [challanDeliveryAddress, setChallanDeliveryAddress] = useState("");
  const [challanExpectedDeliveryDate, setChallanExpectedDeliveryDate] =
    useState("");
  const [challanDeliveryMethod, setChallanDeliveryMethod] =
    useState("Transport");
  const [transporterName, setTransporterName] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [ewayBillNumber, setEwayBillNumber] = useState("");
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  const [challanInternalRemarks, setChallanInternalRemarks] = useState("");
  const [originalInvoiceDate, setOriginalInvoiceDate] = useState("");
  const [returnReason, setReturnReason] = useState("Damaged");
  const [itemCondition, setItemCondition] = useState("Good");
  const [returnToWarehouse, setReturnToWarehouse] = useState("Main Warehouse");
  const [stockTreatment, setStockTreatment] = useState("Restock");
  const [returnCustomerRemarks, setReturnCustomerRemarks] = useState("");
  const [returnInternalRemarks, setReturnInternalRemarks] = useState("");
  const [creditNoteReason, setCreditNoteReason] = useState("Sales Return");
  const [adjustmentType, setAdjustmentType] = useState<
    "Full Invoice" | "Selected Items" | "Amount Only"
  >("Selected Items");
  const [referenceInvoiceNumber, setReferenceInvoiceNumber] = useState("");
  const [creditNoteDescription, setCreditNoteDescription] = useState("");
  const [settlementMethod, setSettlementMethod] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [adjustAgainstFutureInvoice, setAdjustAgainstFutureInvoice] =
    useState(false);
  const [creditNoteInternalRemarks, setCreditNoteInternalRemarks] =
    useState("");
  const [creditOnlyAmount, setCreditOnlyAmount] = useState("");
  const [creditOnlyGstRate, setCreditOnlyGstRate] = useState("0");
  const [creditNoteSourceItems, setCreditNoteSourceItems] = useState<
    SalesLineItem[]
  >([]);
  const [debitNoteReason, setDebitNoteReason] = useState<DebitNoteReason | "">(
    () =>
      ((draftDoc?.reasonCode ||
        draftDoc?.deliveryMetadata?.debitNoteReason ||
        "") as DebitNoteReason | ""),
  );
  const [selectedOriginalInvoice, setSelectedOriginalInvoice] = useState<any | null>(null);
  const [debitPriceIncreaseRows, setDebitPriceIncreaseRows] = useState<
    DebitPriceIncreaseRow[]
  >([]);
  const [debitShortfallRows, setDebitShortfallRows] = useState<
    DebitShortfallRow[]
  >([]);
  const [debitTaxCorrectionRows, setDebitTaxCorrectionRows] = useState<
    DebitTaxCorrectionRow[]
  >([]);
  const [debitChargeLines, setDebitChargeLines] = useState<DebitChargeLine[]>([]);
  const [debitStockAlreadyMoved, setDebitStockAlreadyMoved] = useState(false);
  const [debitOtherIncomeAccountId, setDebitOtherIncomeAccountId] = useState(
    () => draftDoc?.incomeAccountId || "",
  );
  const [debitOtherTaxable, setDebitOtherTaxable] = useState(false);
  const [debitOtherGstRate, setDebitOtherGstRate] = useState(18);
  const [debitOtherAmountInput, setDebitOtherAmountInput] = useState("");
  const [debitOtherRemarks, setDebitOtherRemarks] = useState(
    () => draftDoc?.notes || "",
  );
  const [debitEnableInventoryImpact, setDebitEnableInventoryImpact] =
    useState(false);
  const [incomeAccounts, setIncomeAccounts] = useState<IncomeAccountOption[]>(
    [],
  );
  const [salesReturnItems, setSalesReturnItems] = useState<
    SalesReturnLineItem[]
  >([]);
  const [salesReturnReason, setSalesReturnReason] = useState<
    SalesReturnReasonCode | ""
  >(() => (draftDoc?.reasonCode as SalesReturnReasonCode | "") || "");
  const [salesReturnSettlement, setSalesReturnSettlement] = useState<
    SalesReturnSettlementMethod | ""
  >(
    () =>
      (draftDoc?.settlementMethod as SalesReturnSettlementMethod | "") || "",
  );
  const [salesReturnRemarks, setSalesReturnRemarks] = useState(
    () => draftDoc?.notes || "",
  );
  const [salesReturnWarehouseId, setSalesReturnWarehouseId] = useState(
    () => draftDoc?.returnBranchId || "",
  );
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [debitAdjustmentType, setDebitAdjustmentType] = useState<
    "Selected Items" | "Amount Only"
  >("Selected Items");
  const [debitAdjustmentDescription, setDebitAdjustmentDescription] =
    useState("");
  const [debitSettlementTerms, setDebitSettlementTerms] = useState("");
  const [debitNoteInternalRemarks, setDebitNoteInternalRemarks] = useState("");
  const [debitOnlyAmount, setDebitOnlyAmount] = useState("");
  const [debitOnlyGstRate, setDebitOnlyGstRate] = useState("0");
  const [debitNoteSourceItems, setDebitNoteSourceItems] = useState<
    SalesLineItem[]
  >([]);

  // Card 2: Customer
  const [customerId, setCustomerId] = useState<string>(
    draftDoc?.customerId || "",
  );
  const [isWalkIn, setIsWalkIn] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [billingAddressId, setBillingAddressId] = useState<string>(
    draftDoc?.billingAddress || "",
  );
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState<string>(
    draftDoc?.placeOfSupplyCode || "",
  );
  const [shippingAddress, setShippingAddress] = useState("");
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [newCustCompany, setNewCustCompany] = useState("");
  const [newCustGstin, setNewCustGstin] = useState("");
  const [newCustStateCode, setNewCustStateCode] = useState("33");
  const [newCustAddress, setNewCustAddress] = useState("");
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  // Card 3: Items
  const [items, setItems] = useState<SalesLineItem[]>(() =>
    draftDoc?.items
      ? draftDoc.items.map((item: any) => ({
          variantId: item.variantId,
          name: item.variant?.product?.name || item.description || "Item",
          sku: item.variant?.sku || item.variant?.product?.sku || "",
          hsnCode: item.variant?.product?.hsnCode || "",
          unitName:
            item.unitName || item.variant?.product?.unit?.symbol || "PCS",
          quantity: Number(item.quantity),
          quantityInput: formatNumericInput(Number(item.quantity)),
          unitPrice: Number(item.unitPrice),
          unitPriceInput: formatNumericInput(Number(item.unitPrice)),
          gstRate: Number(item.gstRate),
          isTaxInclusive: Boolean(
            item.variant?.isTaxInclusive ??
            item.variant?.product?.isTaxInclusive ??
            draftDoc.pricesIncludeTax,
          ),
          discountPercent: 0,
          discountPercentInput: "0",
          discountAmount: Number(item.discountAmount || 0),
          discountAmountInput: formatItemNumericInput(
            Number(item.discountAmount || 0),
          ),
          description: item.description || "",
        }))
      : [],
  );
  const [productSearch, setProductSearch] = useState("");
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanShaking, setScanShaking] = useState(false);
  const [focusQtyIndex, setFocusQtyIndex] = useState<number | null>(null);
  const qtyInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const customerBoxRef = useRef<HTMLDivElement | null>(null);
  const productBoxRef = useRef<HTMLDivElement | null>(null);

  // Card 4: Discount & Charges (collapsible)
  const [discountOpen, setDiscountOpen] = useState(false);
  const [invoiceDiscountInputMode, setInvoiceDiscountInputMode] = useState<
    "percent" | "amount"
  >(() => (Number(draftDoc?.discountAmount || 0) > 0 ? "amount" : "percent"));
  const [invoiceDiscount, setInvoiceDiscount] = useState<number>(
    Number(draftDoc?.discountAmount || 0),
  );
  const [invoiceDiscountPercent, setInvoiceDiscountPercent] =
    useState<number>(0);
  const [invoiceDiscountAmountInput, setInvoiceDiscountAmountInput] =
    useState<string>(
      draftDoc?.discountAmount && Number(draftDoc.discountAmount) > 0
        ? String(draftDoc.discountAmount)
        : "",
    );
  const [invoiceDiscountPercentInput, setInvoiceDiscountPercentInput] =
    useState<string>("");
  const [discountTouched, setDiscountTouched] = useState(false);
  const [charges, setCharges] = useState<SalesExtraCharge[]>(() =>
    Array.isArray(draftDoc?.additionalChargeLines)
      ? draftDoc.additionalChargeLines.map((charge: any) =>
          normalizeSalesExtraCharge(charge),
        )
      : Array.isArray(draftDoc?.charges)
        ? draftDoc.charges.map((charge: any) =>
            normalizeSalesExtraCharge(charge),
          )
        : Number(draftDoc?.additionalCharges || 0) > 0
          ? [
              normalizeSalesExtraCharge({
                type: "Other",
                name: "Additional charges",
                amount: draftDoc.additionalCharges,
              }),
            ]
          : [],
  );
  const [availableAdditionalCharges, setAvailableAdditionalCharges] = useState<
    string[]
  >([]);
  const [additionalChargesLoading, setAdditionalChargesLoading] =
    useState(true);
  const [additionalChargesError, setAdditionalChargesError] = useState("");

  // Card 5: Payment — default to Credit / 0 received unless Walk-in Customer
  const [paymentMode, setPaymentMode] = useState<UiPaymentMode>("CREDIT");
  const [amountReceivedInput, setAmountReceivedInput] = useState<string>("0");
  const [paymentReference, setPaymentReference] = useState<string>("");
  const [paymentAmountManuallyChanged, setPaymentAmountManuallyChanged] =
    useState(true);

  // Card 6: Notes & Terms (collapsible)
  const [notesOpen, setNotesOpen] = useState(
    Boolean(draftDoc?.notes || draftDoc?.terms),
  );
  const [notes, setNotes] = useState<string>(draftDoc?.notes || "");
  const [terms, setTerms] = useState<string>(draftDoc?.terms || "");

  // Validation, dirty tracking, local auto-save
  const [submitting, setSubmitting] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>(
    {},
  );
  const [localDraftBanner, setLocalDraftBanner] = useState(false);
  const [autoSavedAt, setAutoSavedAt] = useState<string | null>(null);
  const isDirtyRef = useRef(false);
  const [isDirty, setIsDirty] = useState(false);
  const hydratedRef = useRef(false);

  // Focus Qty input after adding a line
  useEffect(() => {
    if (focusQtyIndex !== null) {
      const el = qtyInputRefs.current[focusQtyIndex];
      if (el) {
        el.focus();
        el.select();
      }
      setFocusQtyIndex(null);
    }
  }, [focusQtyIndex, items.length]);

  // Close dropdowns on outside click
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (customerBoxRef.current && !customerBoxRef.current.contains(target)) {
        setCustomerMenuOpen(false);
      }
      if (productBoxRef.current && !productBoxRef.current.contains(target)) {
        setProductMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  // Load initial master data
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setMasterLoading(true);
      try {
        const [custRes, prodRes, taxRes, invRes] = await Promise.all([
          apiFetch("/customers", { params: { limit: 100 } }).catch(() => ({
            data: [],
          })),
          apiFetch("/products", { params: { limit: 200 } }).catch(() => ({
            data: [],
          })),
          apiFetch("/sales/tax-context").catch(() => ({
            stateCode: "33",
            registered: true,
          })),
          apiFetch("/sales/invoices", { params: { limit: 100 } }).catch(() => ({
            data: [],
          })),
        ]);
        if (cancelled) return;
        const custList = Array.isArray(custRes?.data)
          ? custRes.data
          : Array.isArray(custRes)
            ? custRes
            : [];
        if (
          draftDoc?.customer &&
          !custList.some((c: any) => c.id === draftDoc.customer.id)
        ) {
          custList.unshift(draftDoc.customer);
        }
        setCustomers(custList);
        setCustomerOptions(custList);
        const loadedProducts = prodRes?.data || [];
        setProducts(loadedProducts);
        if (loadedProducts.length > 0) {
          const variantTaxMap = new Map<string, boolean>();
          for (const prod of loadedProducts) {
            for (const v of prod.variants || []) {
              variantTaxMap.set(
                v.id,
                Boolean(v.isTaxInclusive ?? prod.isTaxInclusive),
              );
            }
          }
          setItems((prev) =>
            prev.map((item) =>
              variantTaxMap.has(item.variantId)
                ? {
                    ...item,
                    isTaxInclusive: variantTaxMap.get(item.variantId)!,
                  }
                : item,
            ),
          );
        }
        const ctx = taxRes?.data ||
          taxRes || { stateCode: "33", registered: true };
        setTaxContext(ctx);
        setPlaceOfSupplyCode((prev) => prev || ctx.stateCode || "33");
        setNewCustStateCode(ctx.stateCode || "33");
        setInvoices(invRes?.data || []);
      } finally {
        if (!cancelled) {
          setMasterLoading(false);
          window.setTimeout(() => {
            hydratedRef.current = true;
          }, 150);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [draftDoc]);

  useEffect(() => {
    let cancelled = false;
    setAdditionalChargesLoading(true);
    apiFetch("/purchases/additional-charges?activeOnly=true")
      .then((response) => {
        const list = Array.isArray(response) ? response : response?.data;
        if (!Array.isArray(list)) {
          throw new Error(
            "The additional charges setting returned invalid data.",
          );
        }
        const names = list
          .filter(
            (charge: any) =>
              charge.isActive !== false &&
              typeof charge.name === "string" &&
              charge.name.trim().length > 0,
          )
          .map((charge: any) => charge.name.trim());
        if (cancelled) return;
        setAvailableAdditionalCharges(names);
        setAdditionalChargesError("");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof Error
            ? error.message
            : "Unable to load the additional charges setting.";
        console.error("Failed to load sales additional charge settings", error);
        setAdditionalChargesError(message);
        toast({
          type: "error",
          title: "Unable to load additional charges",
          message,
        });
      })
      .finally(() => {
        if (!cancelled) setAdditionalChargesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [toast]);

  // Fetch Income accounts for Debit Note "OTHER" reason
  useEffect(() => {
    if (invoiceType !== InvoiceType.DEBIT_NOTE) return;
    let cancelled = false;
    apiFetch<any>("/accounting/accounts")
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : res?.data || [];
        const incomeList = list
          .filter(
            (a: any) =>
              String(a.group || "").toUpperCase() === "INCOME" &&
              a.isActive !== false,
          )
          .map((a: any) => ({
            id: a.id,
            code: String(a.code || ""),
            name: String(a.name || ""),
          }));
        setIncomeAccounts(incomeList);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, [invoiceType]);

  // Fetch branches for Sales Return warehouse selection
  useEffect(() => {
    if (invoiceType !== InvoiceType.SALES_RETURN) return;
    let cancelled = false;
    apiFetch<any>("/branches")
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : res?.data || [];
        const mapped = list
          .filter((b: any) => b.isActive !== false)
          .map((b: any) => ({ id: b.id, name: b.name || "Branch" }));
        setBranches(mapped);
        if (!salesReturnWarehouseId && mapped[0]?.id) {
          setSalesReturnWarehouseId(mapped[0].id);
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, [invoiceType, salesReturnWarehouseId]);

  // Customer search debounce
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(
      async () => {
        setCustomersLoading(true);
        try {
          const res = await apiFetch("/customers", {
            params: { search: customerSearch.trim() || undefined, limit: 100 },
          });
          const list = Array.isArray(res?.data)
            ? res.data
            : Array.isArray(res)
              ? res
              : [];
          if (!active) return;
          setCustomerOptions(list);
          setCustomers((prev) => {
            const map = new Map(prev.map((c) => [c.id, c]));
            list.forEach((c: any) => map.set(c.id, c));
            return Array.from(map.values());
          });
        } catch {
          // ignore transient search errors
        } finally {
          if (active) setCustomersLoading(false);
        }
      },
      customerSearch.trim() ? 220 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [customerSearch]);

  // Check local auto-saved draft on mount (only for new form)
  useEffect(() => {
    if (isEditing || typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(localDraftKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          (parsed.customerId || (parsed.items && parsed.items.length > 0))
        ) {
          setLocalDraftBanner(true);
        }
      }
    } catch {
      // ignore invalid storage
    }
  }, [isEditing, localDraftKey]);

  const restoreLocalDraft = () => {
    try {
      const raw = localStorage.getItem(localDraftKey);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.invoiceType) setInvoiceType(d.invoiceType);
      if (d.invoiceDate) setInvoiceDate(d.invoiceDate);
      if (d.dueDate) setDueDate(d.dueDate);
      if (d.referenceNo !== undefined) setReferenceNo(d.referenceNo);
      if (d.customerId !== undefined) setCustomerId(d.customerId);
      if (d.isWalkIn !== undefined) setIsWalkIn(Boolean(d.isWalkIn));
      if (d.placeOfSupplyCode) setPlaceOfSupplyCode(d.placeOfSupplyCode);
      if (
        d.billingAddressId !== undefined ||
        d.selectedBillingAddress !== undefined
      ) {
        setBillingAddressId(
          String(d.billingAddressId ?? d.selectedBillingAddress ?? ""),
        );
      }
      if (Array.isArray(d.items)) {
        const variantTaxMap = new Map<string, boolean>();
        for (const prod of products) {
          for (const v of prod.variants || []) {
            variantTaxMap.set(
              v.id,
              Boolean(v.isTaxInclusive ?? prod.isTaxInclusive),
            );
          }
        }
        setItems(
          d.items.map((item: any) => ({
            ...item,
            isTaxInclusive: variantTaxMap.has(item.variantId)
              ? variantTaxMap.get(item.variantId)!
              : Boolean(item.isTaxInclusive),
          })),
        );
      }
      if (Array.isArray(d.charges)) {
        setCharges(
          d.charges.map((charge: any) => normalizeSalesExtraCharge(charge)),
        );
      }
      if (d.notes !== undefined) setNotes(d.notes);
      if (d.terms !== undefined) setTerms(d.terms);
      setLocalDraftBanner(false);
      toast({
        type: "info",
        title: "Draft Restored",
        message: "Your unsaved local draft has been restored.",
      });
    } catch {
      setLocalDraftBanner(false);
    }
  };

  const discardLocalDraft = () => {
    try {
      localStorage.removeItem(localDraftKey);
    } catch {
      // ignore
    }
    setLocalDraftBanner(false);
  };

  // Auto-save locally & track dirty state
  useEffect(() => {
    if (!hydratedRef.current) return;
    setIsDirty(true);
    isDirtyRef.current = true;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          localDraftKey,
          JSON.stringify({
            invoiceType,
            invoiceDate,
            dueDate,
            referenceNo,
            customerId,
            isWalkIn,
            placeOfSupplyCode,
            billingAddressId,
            selectedBillingAddress: selectedBillingAddressObj?.label || "",
            items,
            charges,
            notes,
            terms,
            savedAt: new Date().toISOString(),
          }),
        );
        setAutoSavedAt(
          new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
      } catch {
        // ignore storage quota errors
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    invoiceType,
    invoiceDate,
    dueDate,
    referenceNo,
    customerId,
    isWalkIn,
    placeOfSupplyCode,
    billingAddressId,
    items,
    charges,
    notes,
    terms,
    localDraftKey,
    relatedInvoiceId,
    debitNoteReason,
    debitPriceIncreaseRows,
    debitShortfallRows,
    debitTaxCorrectionRows,
    debitChargeLines,
  ]);

  // Warn on browser close / tab refresh when dirty
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // F2 keyboard shortcut for camera scanner
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        setScannerOpen((p) => !p);
      } else if (e.key === "Escape" && scannerOpen) {
        setScannerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [scannerOpen]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) || null,
    [customers, customerId],
  );

  const getCustomerBillingAddresses = useCallback((customer: any) => {
    if (!customer) {
      return [] as Array<{
        id: string;
        label: string;
        stateCode?: string;
        isDefaultBilling: boolean;
        isDefaultShipping: boolean;
      }>;
    }
    const list: Array<{
      id: string;
      label: string;
      stateCode?: string;
      isDefaultBilling: boolean;
      isDefaultShipping: boolean;
    }> = [];
    const seen = new Set<string>();
    const normalizeText = (s?: string) =>
      String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
    const pushAddr = (
      label?: string,
      stateCode?: string,
      opts?: {
        id?: string;
        isDefaultBilling?: boolean;
        isDefaultShipping?: boolean;
      },
    ) => {
      const clean = (label || "").trim();
      if (!clean) return;
      const norm = normalizeText(clean);
      if (seen.has(clean) || (norm && seen.has(norm))) return;
      seen.add(clean);
      if (norm) seen.add(norm);
      list.push({
        id: opts?.id ? String(opts.id) : clean,
        label: clean,
        stateCode,
        isDefaultBilling: Boolean(opts?.isDefaultBilling),
        isDefaultShipping: Boolean(opts?.isDefaultShipping),
      });
    };
    if (Array.isArray(customer.billingAddresses)) {
      customer.billingAddresses.forEach((addr: any, idx: number) => {
        if (typeof addr === "string") {
          pushAddr(addr, customer.billingStateCode, { id: addr });
        } else if (addr && typeof addr === "object") {
          const text = [
            addr.label ? `[${addr.label}]` : "",
            addr.street || addr.addressLine1 || addr.address,
            addr.city,
            addr.state,
            addr.pincode,
          ]
            .filter(Boolean)
            .join(", ");
          const matchedState = addr.state
            ? INDIAN_STATES.find(
                (s) =>
                  s.name.toLowerCase() ===
                  String(addr.state).trim().toLowerCase(),
              )?.code
            : undefined;
          pushAddr(
            text,
            addr.stateCode || matchedState || customer.billingStateCode,
            {
              id: addr.id != null ? String(addr.id) : text || `addr-${idx}`,
              isDefaultBilling: Boolean(
                addr.isDefaultBilling ??
                addr.isDefault ??
                addr.is_default_billing,
              ),
              isDefaultShipping: Boolean(
                addr.isDefaultShipping ?? addr.is_default_shipping,
              ),
            },
          );
        }
      });
    }
    const primary = [
      customer.billingAddress || customer.billingStreet,
      customer.billingCity,
      customer.billingState,
      customer.billingPincode,
    ]
      .filter(Boolean)
      .join(", ");
    if (primary) {
      const primaryStreetNorm = normalizeText(
        customer.billingAddress || customer.billingStreet,
      );
      const alreadyCoveredByFirst =
        list.length > 0 &&
        primaryStreetNorm.length > 0 &&
        normalizeText(list[0].label).includes(primaryStreetNorm);
      if (!alreadyCoveredByFirst) {
        pushAddr(primary, customer.billingStateCode, {
          id: customer.billingAddressId
            ? String(customer.billingAddressId)
            : primary,
          isDefaultBilling: list.length === 0,
        });
      }
    }
    return list;
  }, []);

  const customerBillingAddresses = useMemo(
    () => getCustomerBillingAddresses(selectedCustomer),
    [selectedCustomer, getCustomerBillingAddresses],
  );

  const selectCustomer = useCallback(
    (customer: any) => {
      setIsWalkIn(false);
      setCustomerId(customer.id);
      setCustomerSearch("");
      setCustomerMenuOpen(false);
      setTouchedFields((p) => ({ ...p, billingAddress: false }));
      setBillingAddressId("");
      setShippingAddress("");
      const isWalkInCust =
        String(customer.name || "")
          .trim()
          .toLowerCase() === "walk-in customer";
      if (isWalkInCust) {
        setIsWalkIn(true);
        setPaymentMode(PaymentMode.CASH);
        setPaymentAmountManuallyChanged(false);
      } else {
        setPaymentMode("CREDIT");
        setPaymentAmountManuallyChanged(true);
        setAmountReceivedInput("0");
      }
      if (invoiceType === InvoiceType.QUOTATION) {
        if (!dueDateManuallyChanged) {
          setDueDate(addDaysIso(invoiceDate || todayIso(), 7));
        }
      } else if (invoiceType === InvoiceType.PROFORMA) {
        if (!dueDateManuallyChanged) {
          const proformaDays = Number(customer.creditPeriodDays || 7);
          setDueDate(
            addDaysIso(
              invoiceDate || todayIso(),
              proformaDays > 0 ? proformaDays : 7,
            ),
          );
        }
      } else if (invoiceType === InvoiceType.DEBIT_NOTE) {
        if (!dueDateManuallyChanged) {
          setDueDate(invoiceDate || todayIso());
        }
      } else {
        const creditDays = Number(customer.creditPeriodDays ?? 30);
        setDueDate(addDaysIso(invoiceDate || todayIso(), creditDays));
      }
      const addrs = getCustomerBillingAddresses(customer);
      const defBilling =
        addrs.find((a) => a.isDefaultBilling) ??
        (addrs.length === 1 ? addrs[0] : null);
      const defShipping = addrs.find((a) => a.isDefaultShipping) ?? defBilling;
      setBillingAddressId(defBilling ? String(defBilling.id) : "");
      setPlaceOfSupplyCode(
        defBilling?.stateCode ||
          customer.billingStateCode ||
          resolveIndianStateCode(customer.billingState) ||
          customer.shippingStateCode ||
          resolveIndianStateCode(customer.shippingState) ||
          taxContext.stateCode ||
          "33",
      );
      setShippingAddress(customer.shippingAddress || defShipping?.label || "");
    },
    [
      invoiceDate,
      invoiceType,
      dueDateManuallyChanged,
      getCustomerBillingAddresses,
      taxContext.stateCode,
    ],
  );

  useEffect(() => {
    if (!customerId || isWalkIn || customersLoading || !selectedCustomer)
      return;
    if (customerBillingAddresses.length === 0) return;

    const currentMatched = billingAddressId
      ? customerBillingAddresses.find(
          (a) =>
            String(a.id) === String(billingAddressId) ||
            a.label === billingAddressId,
        )
      : undefined;

    if (currentMatched) {
      if (String(currentMatched.id) !== String(billingAddressId)) {
        setBillingAddressId(String(currentMatched.id));
      }
      return;
    }

    const def =
      customerBillingAddresses.find((a) => a.isDefaultBilling) ??
      (customerBillingAddresses.length === 1
        ? customerBillingAddresses[0]
        : null);
    if (def) {
      setBillingAddressId(String(def.id));
      if (def.stateCode) {
        setPlaceOfSupplyCode(def.stateCode);
      }
      const defShip =
        customerBillingAddresses.find((a) => a.isDefaultShipping) ?? def;
      setShippingAddress((prev) => prev || defShip.label);
    } else if (billingAddressId) {
      setBillingAddressId("");
    }
  }, [
    customerId,
    isWalkIn,
    selectedCustomer,
    customerBillingAddresses,
    customersLoading,
    billingAddressId,
  ]);

  const selectWalkInCustomer = async () => {
    setCustomerMenuOpen(false);
    setCustomerSearch("");
    const existingWalkIn = customers.find(
      (c) =>
        String(c.name || "")
          .trim()
          .toLowerCase() === "walk-in customer",
    );
    if (existingWalkIn) {
      selectCustomer(existingWalkIn);
      setIsWalkIn(true);
      return;
    }
    try {
      const created = await apiFetch("/customers", {
        method: "POST",
        body: JSON.stringify({ name: "Walk-in Customer", phone: "0000000000" }),
      });
      const cust = created?.data || created;
      if (cust?.id) {
        setCustomers((prev) => [cust, ...prev]);
        setCustomerOptions((prev) => [cust, ...prev]);
        selectCustomer(cust);
        setIsWalkIn(true);
      }
    } catch (err: any) {
      toast({
        type: "error",
        title: "Could not select Walk-in customer",
        message: err?.message || "Please create or select a customer.",
      });
    }
  };

  const handleCreateQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) {
      toast({
        type: "warning",
        title: "Name Required",
        message: "Enter customer name.",
      });
      return;
    }
    if (!/^\d{10}$/.test(newCustPhone.trim())) {
      toast({
        type: "warning",
        title: "Valid Phone Required",
        message: "Enter a 10-digit mobile number.",
      });
      return;
    }
    try {
      setCreatingCustomer(true);
      const stateObj = INDIAN_STATES.find((s) => s.code === newCustStateCode);
      const res = await apiFetch("/customers", {
        method: "POST",
        body: JSON.stringify({
          name: newCustName.trim().slice(0, 30),
          phone: newCustPhone.trim(),
          companyName: newCustCompany.trim() || undefined,
          gstin: newCustGstin.trim().toUpperCase() || undefined,
          billingAddress: newCustAddress.trim() || undefined,
          billingState: stateObj?.name || undefined,
          billingStateCode: newCustStateCode || undefined,
        }),
      });
      const created = res?.data || res;
      setCustomers((prev) => [created, ...prev]);
      setCustomerOptions((prev) => [created, ...prev]);
      selectCustomer(created);
      setShowNewCustomerModal(false);
      setNewCustName("");
      setNewCustPhone("");
      setNewCustCompany("");
      setNewCustGstin("");
      setNewCustAddress("");
      toast({
        type: "success",
        title: "Customer Added",
        message: `${created.name} selected.`,
      });
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to add customer",
        message: err?.message,
      });
    } finally {
      setCreatingCustomer(false);
    }
  };

  // Filtered product search results (name, SKU, HSN, barcode)
  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = products.filter((p) => {
      if (!q) return true;
      const fields = [
        p.name,
        p.sku,
        p.hsnCode,
        p.barcode,
        ...(p.variants || []).flatMap((v: any) => [v.sku, v.barcode, v.name]),
      ];
      return fields.some((f) =>
        String(f || "")
          .toLowerCase()
          .includes(q),
      );
    });
    return list.slice(0, 25);
  }, [products, productSearch]);

  const isStockOutDoc = useMemo(
    () =>
      [
        InvoiceType.TAX_INVOICE,
        InvoiceType.BILL_OF_SUPPLY,
        InvoiceType.NON_GST,
        InvoiceType.POS_RECEIPT,
        InvoiceType.DELIVERY_CHALLAN,
      ].includes(invoiceType),
    [invoiceType],
  );

  const addItem = useCallback(
    (prod: any, selectedVariant = prod.variants?.[0]) => {
      const variant = selectedVariant;
      if (!variant) return;

      const variantGst = Number(variant.taxRate?.rate ?? 18);
      if (
        invoiceType === InvoiceType.BILL_OF_SUPPLY &&
        sellerRegistrationType === "REGULAR" &&
        variantGst > 0
      ) {
        setBlockedTaxablePrompt(true);
        toast({
          type: "warning",
          title: "Taxable Item Blocked",
          message:
            "Taxable item not allowed on Bill of Supply. Use Tax Invoice.",
        });
        return;
      }
      setBlockedTaxablePrompt(false);

      const variantStock = Array.isArray(variant.stockBalances)
        ? variant.stockBalances.reduce(
            (sum: number, b: any) => sum + Number(b.quantity || 0),
            0,
          )
        : Number(variant.totalStock ?? prod.totalStock ?? 0);

      if (isStockOutDoc && variantStock <= 0) {
        toast({
          type: "warning",
          title: "Out of Stock",
          message: `${prod.name} is currently out of stock.`,
        });
        return;
      }

      const existingIdx = items.findIndex((i) => i.variantId === variant.id);
      if (existingIdx >= 0) {
        const copy = [...items];
        const nextQty = copy[existingIdx].quantity + 1;
        const discountAmount =
          (nextQty *
            copy[existingIdx].unitPrice *
            copy[existingIdx].discountPercent) /
          100;
        copy[existingIdx] = {
          ...copy[existingIdx],
          quantity: nextQty,
          quantityInput: formatNumericInput(nextQty),
          discountAmount,
          discountAmountInput: formatItemNumericInput(discountAmount),
          availableStock: variantStock,
        };
        setItems(copy);
        setFocusQtyIndex(existingIdx);
      } else {
        const unitPrice = getProductUnitPrice(prod, variant);
        const nextIndex = items.length;
        setItems((prev) => [
          ...prev,
          {
            variantId: variant.id,
            name: prod.name,
            sku: variant.sku || prod.sku || "",
            hsnCode: prod.hsnCode || "",
            unitName: prod.unit?.symbol || "PCS",
            unitDecimalPlaces: prod.unit?.decimalPlaces,
            unitQuantityType: prod.unit?.quantityType,
            quantity: 1,
            quantityInput: "1",
            unitPrice,
            unitPriceInput: formatNumericInput(unitPrice),
            gstRate:
              invoiceType === InvoiceType.BILL_OF_SUPPLY ? 0 : variantGst,
            isTaxInclusive: Boolean(
              variant.isTaxInclusive ?? prod.isTaxInclusive,
            ),
            discountPercent: 0,
            discountPercentInput: "0",
            discountAmount: 0,
            discountAmountInput: "0",
            availableStock: variantStock,
          },
        ]);
        setFocusQtyIndex(nextIndex);
      }
      setProductSearch("");
      setProductMenuOpen(false);
    },
    [invoiceType, sellerRegistrationType, isStockOutDoc, items, toast],
  );

  const scanBarcode = useCallback(
    async (rawCode?: string) => {
      const q = (rawCode ?? barcodeInput).trim();
      if (!q) return;
      const code = q.toLowerCase();

      for (const product of products) {
        for (const variant of product.variants || []) {
          if (
            variant.barcode?.trim().toLowerCase() === code ||
            variant.sku?.trim().toLowerCase() === code
          ) {
            addItem(product, variant);
            playPosBeep("success", true);
            if (rawCode === undefined) setBarcodeInput("");
            return;
          }
        }
        if (
          product.barcode?.trim().toLowerCase() === code ||
          product.sku?.trim().toLowerCase() === code
        ) {
          addItem(product, product.variants?.[0]);
          playPosBeep("success", true);
          if (rawCode === undefined) setBarcodeInput("");
          return;
        }
      }

      try {
        const res = await apiFetch(
          `/products/lookup/barcode?code=${encodeURIComponent(q)}`,
        );
        const found = res?.data || res;
        if (found?.variant?.id) {
          addItem(found.product || found, found.variant);
          playPosBeep("success", true);
          if (rawCode === undefined) setBarcodeInput("");
          return;
        }
      } catch {
        // fall through
      }

      setScanShaking(true);
      setTimeout(() => setScanShaking(false), 360);
      toast({
        type: "warning",
        title: "Unknown Barcode / SKU",
        message: `No item matched "${q}".`,
      });
    },
    [barcodeInput, products, addItem, toast],
  );

  const updateLine = (idx: number, patch: Partial<SalesLineItem>) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, ...patch };
        if ("quantityInput" in patch) {
          next.quantity = Math.max(
            0,
            parseNumericInput(patch.quantityInput || "0"),
          );
        }
        if ("unitPriceInput" in patch) {
          next.unitPrice = Math.max(
            0,
            parseNumericInput(patch.unitPriceInput || "0"),
          );
        }
        if ("discountPercentInput" in patch) {
          const pct = Math.min(
            100,
            Math.max(0, parseNumericInput(patch.discountPercentInput || "0")),
          );
          next.discountPercent = pct;
        }
        const lineSubtotal = next.quantity * next.unitPrice;
        next.discountAmount = (lineSubtotal * next.discountPercent) / 100;
        next.discountAmountInput = formatItemNumericInput(next.discountAmount);
        return next;
      }),
    );
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  // Tax & totals calculation (exact parity with sales/page.tsx)
  const previewSellerRegistered =
    invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
    invoiceType !== InvoiceType.NON_GST &&
    (invoiceType === InvoiceType.TAX_INVOICE ||
      taxContext.registered !== false);

  const getEffectiveGstRate = (item: SalesLineItem) =>
    invoiceType === InvoiceType.BILL_OF_SUPPLY ||
    invoiceType === InvoiceType.DELIVERY_CHALLAN
      ? 0
      : item.gstRate;

  const invoiceDiscountableBase = items.reduce((total, item) => {
    const lineAmount = Math.max(
      0,
      item.quantity * item.unitPrice - item.discountAmount,
    );
    const rate = getEffectiveGstRate(item);
    return (
      total +
      (item.isTaxInclusive && previewSellerRegistered && rate > 0
        ? lineAmount / (1 + rate / 100)
        : lineAmount)
    );
  }, 0);

  useEffect(() => {
    if (invoiceDiscountInputMode === "percent") {
      const amount = (invoiceDiscountableBase * invoiceDiscountPercent) / 100;
      if (amount !== invoiceDiscount) setInvoiceDiscount(amount);
      const amountText = formatNumericInput(amount);
      if (amountText !== invoiceDiscountAmountInput) {
        setInvoiceDiscountAmountInput(amountText);
      }
      return;
    }
    const amount = Math.max(0, invoiceDiscount);
    if (amount !== invoiceDiscount) setInvoiceDiscount(amount);
    const percent =
      invoiceDiscountableBase > 0
        ? (amount / invoiceDiscountableBase) * 100
        : 0;
    if (percent !== invoiceDiscountPercent) setInvoiceDiscountPercent(percent);
    const percentText = formatNumericInput(percent);
    if (percentText !== invoiceDiscountPercentInput) {
      setInvoiceDiscountPercentInput(percentText);
    }
  }, [
    invoiceDiscountableBase,
    invoiceDiscountInputMode,
    invoiceDiscountPercent,
    invoiceDiscount,
    invoiceDiscountAmountInput,
    invoiceDiscountPercentInput,
  ]);

  const appliedInvoiceDiscount = Math.min(
    invoiceDiscountableBase,
    Math.max(0, invoiceDiscount),
  );
  const discountPercentValue = parseNumericInput(invoiceDiscountPercentInput);
  const discountAmountValue = parseNumericInput(invoiceDiscountAmountInput);
  const discountInputValidationError =
    invoiceDiscountInputMode === "percent"
      ? discountPercentValue < 0 || discountPercentValue > 100
        ? "Discount percentage must be between 0 and 100."
        : ""
      : discountAmountValue < 0 || discountAmountValue > invoiceDiscountableBase
        ? "Discount must be zero or more and cannot exceed the subtotal before tax."
        : "";
  const discountValidationError = discountTouched
    ? discountInputValidationError
    : "";
  const discountHasInput =
    invoiceDiscountInputMode === "percent"
      ? invoiceDiscountPercentInput.trim().length > 0
      : invoiceDiscountAmountInput.trim().length > 0;
  const activeChargeRows = charges.filter(
    (charge) => Number(charge.amount || 0) > 0,
  );
  const additionalChargesTotal = charges.reduce(
    (sum, ch) => sum + Math.max(0, Number(ch.amount || 0)),
    0,
  );
  const selectedBillingAddressObj = customerBillingAddresses.find(
    (a) =>
      String(a.id) === String(billingAddressId) || a.label === billingAddressId,
  );
  const effectiveCustomerStateCode =
    placeOfSupplyCode ||
    selectedBillingAddressObj?.stateCode ||
    selectedCustomer?.billingStateCode ||
    selectedCustomer?.shippingStateCode ||
    taxContext.stateCode ||
    "33";

  const docConfig = useMemo(
    () => getSalesDocTypeConfig(invoiceType, { isEditing }),
    [invoiceType, isEditing],
  );
  const isDebitNoteMode = docConfig.isDebitNote;
  const isSalesReturnMode = invoiceType === InvoiceType.SALES_RETURN;

  const debitRequiresOriginalInvoice =
    debitNoteReason === DebitNoteReasonCode.PRICE_INCREASE ||
    debitNoteReason === DebitNoteReasonCode.QUANTITY_SHORTFALL ||
    debitNoteReason === DebitNoteReasonCode.TAX_RATE_CORRECTION;

  const debitDerivedCalculation = useMemo(() => {
    const businessState =
      taxContext.stateCode || selectedCustomer?.billingStateCode || "33";
    const isInter =
      businessState.trim().toUpperCase() !==
      effectiveCustomerStateCode.trim().toUpperCase();
    const round2 = (v: number) =>
      Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

    if (
      !isDebitNoteMode ||
      !debitNoteReason ||
      (debitRequiresOriginalInvoice && !relatedInvoiceId)
    ) {
      return {
        gstCalc: calculateGstInvoice(businessState, effectiveCustomerStateCode, [], 0, {
          sellerRegisteredForGst: previewSellerRegistered,
        }),
        activeLineCount: 0,
        hasQtyError: false,
      };
    }

    if (debitNoteReason === DebitNoteReasonCode.PRICE_INCREASE) {
      const hasQtyError = debitPriceIncreaseRows.some((r) => {
        const q = Number(r.qtyInput || 0);
        return q < 0 || q > r.invoicedQty + 1e-6;
      });
      const activeLines = debitPriceIncreaseRows
        .filter((r) => {
          const q = Number(r.qtyInput || 0);
          const nr = Number(r.newRateInput || 0);
          return q > 0 && q <= r.invoicedQty + 1e-6 && nr > r.originalRate;
        })
        .map((r) => ({
          id: r.variantId,
          name: r.name,
          quantity: Number(r.qtyInput || 0),
          unitPrice: round2(Number(r.newRateInput || 0) - r.originalRate),
          discountAmount: 0,
          gstRate: r.gstRate,
          isTaxInclusive: r.isTaxInclusive,
        }));
      return {
        gstCalc: calculateGstInvoice(
          businessState,
          effectiveCustomerStateCode,
          activeLines,
          0,
          {
            pricesIncludeTax: false,
            sellerRegisteredForGst: previewSellerRegistered,
            taxMode: "GST",
          },
        ),
        activeLineCount: activeLines.length,
        hasQtyError,
      };
    }

    if (debitNoteReason === DebitNoteReasonCode.QUANTITY_SHORTFALL) {
      const hasLowStock =
        !debitStockAlreadyMoved &&
        debitShortfallRows.some((r) => {
          const extra = r.selected
            ? Math.max(0, round2(Number(r.actualQtyInput || 0) - r.billedQty))
            : 0;
          return (
            r.selected &&
            extra > 0 &&
            r.availableStock !== undefined &&
            extra > r.availableStock
          );
        });
      const activeLines = debitShortfallRows
        .filter(
          (r) =>
            r.selected &&
            round2(Number(r.actualQtyInput || 0) - r.billedQty) > 0,
        )
        .map((r) => ({
          id: r.variantId,
          name: r.name,
          quantity: round2(Number(r.actualQtyInput || 0) - r.billedQty),
          unitPrice: r.rate,
          discountAmount: 0,
          gstRate: r.gstRate,
          isTaxInclusive: r.isTaxInclusive,
        }));
      return {
        gstCalc: calculateGstInvoice(
          businessState,
          effectiveCustomerStateCode,
          activeLines,
          0,
          {
            pricesIncludeTax: false,
            sellerRegisteredForGst: previewSellerRegistered,
            taxMode: "GST",
          },
        ),
        activeLineCount: activeLines.length,
        hasQtyError: hasLowStock,
      };
    }

    if (debitNoteReason === DebitNoteReasonCode.ADDITIONAL_CHARGES) {
      const activeCharges = debitChargeLines.filter(
        (c) => Number(c.amountInput || 0) > 0,
      );
      const totalChargeBase = round2(
        activeCharges.reduce((s, c) => s + Number(c.amountInput || 0), 0),
      );
      return {
        gstCalc: calculateGstInvoice(businessState, effectiveCustomerStateCode, [], 0, {
          pricesIncludeTax: false,
          sellerRegisteredForGst: previewSellerRegistered,
          otherCharges: totalChargeBase,
          taxableCharges: activeCharges.map((c) => ({
            amount: Number(c.amountInput || 0),
            gstRate: Number(c.gstRate || 0),
          })),
          taxMode: "GST",
        }),
        activeLineCount: activeCharges.length,
        hasQtyError: false,
      };
    }

    if (debitNoteReason === DebitNoteReasonCode.OTHER) {
      const amt = round2(Number(debitOtherAmountInput || 0));
      const gst = debitOtherTaxable ? debitOtherGstRate : 0;
      const validOther =
        amt > 0 &&
        Boolean(debitOtherIncomeAccountId) &&
        debitOtherRemarks.trim().length >= 10;
      return {
        gstCalc: calculateGstInvoice(businessState, effectiveCustomerStateCode, [], 0, {
          pricesIncludeTax: false,
          sellerRegisteredForGst: previewSellerRegistered,
          otherCharges: amt > 0 ? amt : 0,
          taxableCharges: amt > 0 ? [{ amount: amt, gstRate: gst }] : [],
          taxMode: debitOtherTaxable ? "GST" : "NONE",
        }),
        activeLineCount: validOther ? 1 : 0,
        hasQtyError: false,
      };
    }

    // TAX_RATE_CORRECTION: debit only the positive GST difference
    const activeTaxRows = debitTaxCorrectionRows.filter(
      (r) => r.correctedGstRate > r.originalGstRate && r.taxableBase > 0,
    );
    const totalTaxDiff = round2(
      activeTaxRows.reduce(
        (s, r) =>
          s +
          round2(
            (r.taxableBase * (r.correctedGstRate - r.originalGstRate)) / 100,
          ),
        0,
      ),
    );
    const totalCgst = isInter ? 0 : round2(totalTaxDiff / 2);
    const totalSgst = isInter ? 0 : round2(totalTaxDiff - totalCgst);
    const totalIgst = isInter ? totalTaxDiff : 0;
    const { roundOffAmount, netTotal } = computeRoundOff(totalTaxDiff);
    const baseCalc = calculateGstInvoice(
      businessState,
      effectiveCustomerStateCode,
      [],
      0,
      { sellerRegisteredForGst: previewSellerRegistered },
    );
    return {
      gstCalc: {
        ...baseCalc,
        totalTaxable: 0,
        totalCgst,
        totalSgst,
        totalIgst,
        totalTax: totalTaxDiff,
        roundOffAmount,
        netTotal,
        isInterState: isInter,
      },
      activeLineCount: activeTaxRows.length,
      hasQtyError: false,
    };
  }, [
    isDebitNoteMode,
    debitRequiresOriginalInvoice,
    relatedInvoiceId,
    debitNoteReason,
    debitPriceIncreaseRows,
    debitShortfallRows,
    debitStockAlreadyMoved,
    debitChargeLines,
    debitTaxCorrectionRows,
    debitOtherAmountInput,
    debitOtherTaxable,
    debitOtherGstRate,
    debitOtherIncomeAccountId,
    debitOtherRemarks,
    taxContext.stateCode,
    selectedCustomer?.billingStateCode,
    effectiveCustomerStateCode,
    previewSellerRegistered,
  ]);

  const salesReturnDerived = useMemo(() => {
    const businessState =
      taxContext.stateCode || selectedCustomer?.billingStateCode || "33";
    const posCode =
      selectedOriginalInvoice?.placeOfSupplyCode || effectiveCustomerStateCode;
    const round2 = (v: number) =>
      Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

    if (!isSalesReturnMode || !relatedInvoiceId) {
      return {
        gstCalc: calculateGstInvoice(businessState, posCode, [], 0, {
          sellerRegisteredForGst: previewSellerRegistered,
        }),
        proportionalBillDiscount: 0,
        activeCount: 0,
        hasQtyExceeded: false,
        hasResalableLine: false,
      };
    }

    const activeLines = salesReturnItems.filter((r) => r.returnQty > 0);
    const hasQtyExceeded = salesReturnItems.some(
      (r) =>
        r.returnQty >
        Math.max(0, round2(r.invoicedQty - r.alreadyReturnedQty)) + 1e-6,
    );
    const hasResalableLine = activeLines.some(
      (r) => r.itemCondition === SalesReturnItemCondition.RESALABLE,
    );

    const returnedTaxableBeforeBillDisc = activeLines.reduce((sum, r) => {
      const gross = Math.max(0, r.returnQty * r.unitPrice - r.discountAmount);
      const base =
        r.isTaxInclusive && previewSellerRegistered && r.gstRate > 0
          ? gross / (1 + r.gstRate / 100)
          : gross;
      return sum + base;
    }, 0);

    const origBillDisc = Math.max(
      0,
      Number(selectedOriginalInvoice?.discountAmount || 0),
    );
    const origCharges = Math.max(
      0,
      Number(selectedOriginalInvoice?.additionalCharges || 0),
    );
    const origNetTaxableRaw = Math.max(
      0,
      Number(selectedOriginalInvoice?.taxableAmount || 0),
    );
    const origNetTaxable =
      origNetTaxableRaw >= origCharges
        ? origNetTaxableRaw - origCharges
        : origNetTaxableRaw;
    const origTaxableBeforeBillDisc = origNetTaxable + origBillDisc;
    const proportionalBillDiscount =
      origBillDisc > 0 && origTaxableBeforeBillDisc > 0
        ? round2(
            Math.min(
              origBillDisc,
              (origBillDisc * returnedTaxableBeforeBillDisc) /
                origTaxableBeforeBillDisc,
            ),
          )
        : 0;

    const gstCalc = calculateGstInvoice(
      businessState,
      posCode,
      activeLines.map((r) => ({
        id: r.variantId,
        name: r.name,
        quantity: r.returnQty,
        unitPrice: r.unitPrice,
        discountAmount: r.discountAmount,
        gstRate: r.gstRate,
        isTaxInclusive: r.isTaxInclusive,
      })),
      proportionalBillDiscount,
      {
        pricesIncludeTax: false,
        sellerRegisteredForGst: previewSellerRegistered,
        taxMode:
          selectedOriginalInvoice?.invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? "NONE"
            : "GST",
      },
    );

    return {
      gstCalc,
      proportionalBillDiscount,
      activeCount: activeLines.length,
      hasQtyExceeded,
      hasResalableLine,
    };
  }, [
    isSalesReturnMode,
    relatedInvoiceId,
    salesReturnItems,
    selectedOriginalInvoice,
    taxContext.stateCode,
    selectedCustomer?.billingStateCode,
    effectiveCustomerStateCode,
    previewSellerRegistered,
  ]);

  const gstCalculation = isDebitNoteMode
    ? debitDerivedCalculation.gstCalc
    : isSalesReturnMode
      ? salesReturnDerived.gstCalc
      : calculateGstInvoice(
        taxContext.stateCode || selectedCustomer?.billingStateCode || "33",
        effectiveCustomerStateCode,
        items.map((item) => ({
          id: item.variantId,
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountAmount: item.discountAmount,
          gstRate: getEffectiveGstRate(item),
          isTaxInclusive:
            invoiceType === InvoiceType.BILL_OF_SUPPLY
              ? false
              : item.isTaxInclusive,
        })),
        appliedInvoiceDiscount,
        {
          pricesIncludeTax: false,
          sellerRegisteredForGst: previewSellerRegistered,
          otherCharges: additionalChargesTotal,
          taxableCharges: charges.map((charge) => ({
            amount: Math.max(0, Number(charge.amount || 0)),
            gstRate: Number(charge.gstRate || 0),
          })),
          taxMode: invoiceType === InvoiceType.BILL_OF_SUPPLY ? "NONE" : "GST",
        },
      );

  const {
    totalTaxable,
    totalCgst,
    totalSgst,
    totalIgst,
    roundOffAmount,
    netTotal: grandTotal,
    isInterState,
  } = gstCalculation;

  const allItemsTaxInclusive =
    invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
    invoiceType !== InvoiceType.DELIVERY_CHALLAN &&
    items.length > 0 &&
    items.every((item) => item.isTaxInclusive);

  const subtotal = isSalesReturnMode
    ? salesReturnItems.reduce((sum, r) => sum + r.returnQty * r.unitPrice, 0)
    : items.reduce((sum, i) => {
        const line = i.quantity * i.unitPrice;
        const rate = getEffectiveGstRate(i);
        if (
          !allItemsTaxInclusive &&
          i.isTaxInclusive &&
          previewSellerRegistered &&
          rate > 0
        ) {
          return sum + line / (1 + rate / 100);
        }
        return sum + line;
      }, 0);
  const totalDiscount = isSalesReturnMode
    ? salesReturnItems.reduce((sum, r) => sum + r.discountAmount, 0) +
      salesReturnDerived.proportionalBillDiscount
    : items.reduce((sum, i) => sum + i.discountAmount, 0) +
      appliedInvoiceDiscount;

  const rawRequestedAdvanceInput =
    requestedAdvanceMode === "percent"
      ? requestedAdvancePercent
      : requestedAdvance;
  const requestedAdvanceInputError = useMemo(() => {
    if (
      invoiceType !== InvoiceType.PROFORMA &&
      invoiceType !== InvoiceType.SALES_ORDER
    ) {
      return "";
    }
    const raw = rawRequestedAdvanceInput.trim();
    if (!raw) return "";
    const num = Number(raw);
    if (!Number.isFinite(num)) return "Enter a valid advance number.";
    if (num < 0) return "Requested advance cannot be negative.";
    if (requestedAdvanceMode === "percent" && num > 100) {
      return "Advance percentage cannot exceed 100%.";
    }
    if (requestedAdvanceMode === "amount" && num > grandTotal + 0.005) {
      return "Requested advance cannot exceed Grand Total.";
    }
    return "";
  }, [invoiceType, rawRequestedAdvanceInput, requestedAdvanceMode, grandTotal]);

  const resolvedRequestedAdvance =
    requestedAdvanceMode === "percent"
      ? Number(
          (
            (grandTotal *
              Math.min(
                100,
                Math.max(0, Number(requestedAdvancePercent || 0)),
              )) /
            100
          ).toFixed(2),
        )
      : Number(
          Math.min(
            grandTotal,
            Math.max(0, Number(requestedAdvance || 0)),
          ).toFixed(2),
        );

  // Auto-sync payment amount unless manually changed or Credit mode
  useEffect(() => {
    if (!paymentDocumentTypes.has(invoiceType)) return;
    if (paymentMode === "CREDIT") {
      setAmountReceivedInput("0");
      return;
    }
    if (!paymentAmountManuallyChanged) {
      setAmountReceivedInput(grandTotal > 0 ? grandTotal.toFixed(2) : "");
    }
  }, [grandTotal, invoiceType, paymentMode, paymentAmountManuallyChanged]);

  const amountReceived =
    paymentDocumentTypes.has(invoiceType) && paymentMode !== "CREDIT"
      ? Math.max(0, parseNumericInput(amountReceivedInput || "0"))
      : 0;
  const balanceDue = Math.max(0, grandTotal - amountReceived);
  const hasExcessivePayment = amountReceived > grandTotal + 0.005;
  const paymentStatusLabel: "Paid" | "Partial" | "Unpaid" =
    grandTotal > 0 && balanceDue <= 0.01 && amountReceived > 0
      ? "Paid"
      : amountReceived > 0
        ? "Partial"
        : "Unpaid";

  const taxRateLabels = useMemo(() => {
    const activeRates = Array.from(
      new Set(
        gstCalculation.items
          .map((it) => Number(it.gstRate || 0))
          .filter((r) => r > 0),
      ),
    ).sort((a, b) => a - b);
    if (activeRates.length === 0) return {};
    const fmtPct = (r: number) => (Number.isInteger(r) ? `${r}%` : `${r}%`);
    if (isInterState) {
      return { igst: activeRates.map(fmtPct).join(", ") };
    }
    const half = activeRates.map((r) => fmtPct(r / 2)).join(", ");
    return { cgst: half, sgst: half };
  }, [gstCalculation.items, isInterState]);

  const isRegularBillOfSupply =
    invoiceType === InvoiceType.BILL_OF_SUPPLY &&
    sellerRegistrationType === "REGULAR";

  const creditNoteRemainingCheck = useMemo(() => {
    if (
      invoiceType !== InvoiceType.CREDIT_NOTE ||
      adjustmentType === "Amount Only" ||
      items.length === 0
    ) {
      return null;
    }
    return validateCreditNoteRemainingQuantity(
      items.map((item) => ({
        id: item.variantId,
        invoicedQty: item.orderedQty ?? item.quantity,
        previouslyCreditedQty: item.prevDeliveredQty ?? 0,
        currentCreditQty: item.quantity,
      })),
    );
  }, [invoiceType, adjustmentType, items]);

  // Related invoice loader (Proforma, Challan, Return, Credit/Debit Note)
  const handleRelatedInvoiceSelect = async (id: string) => {
    setRelatedInvoiceId(id);
    if (invoiceType === InvoiceType.DEBIT_NOTE) {
      setSelectedOriginalInvoice(null);
      setDebitPriceIncreaseRows([]);
      setDebitShortfallRows([]);
      setDebitTaxCorrectionRows([]);
      setDebitChargeLines([]);
      setDebitNoteSourceItems([]);
      setItems([]);
      setCustomerId("");
      setBillingAddressId("");
      setPlaceOfSupplyCode("");
      setOriginalInvoiceDate("");
      setReferenceInvoiceNumber("");
    }
    if (!id) return;
    try {
      const response = await apiFetch(`/sales/invoices/${id}`);
      const originalInvoice = response?.data || response;
      const prevDispatchedMap = new Map<string, number>();

      if (
        invoiceType === InvoiceType.DELIVERY_CHALLAN &&
        originalInvoice.invoiceType === InvoiceType.SALES_ORDER
      ) {
        (originalInvoice.adjustments || [])
          .filter(
            (adj: any) => adj.invoiceType === InvoiceType.DELIVERY_CHALLAN,
          )
          .forEach((adj: any) => {
            (adj.items || []).forEach((it: any) => {
              prevDispatchedMap.set(
                it.variantId,
                (prevDispatchedMap.get(it.variantId) || 0) +
                  Number(it.quantity || 0),
              );
            });
          });
      }

      if (adjustmentDocumentTypes.has(invoiceType)) {
        if (invoiceType !== InvoiceType.DEBIT_NOTE) {
          (originalInvoice.adjustments || [])
            .filter(
              (adj: any) =>
                adj.invoiceType === InvoiceType.SALES_RETURN ||
                (adj.invoiceType === InvoiceType.CREDIT_NOTE &&
                  adj.deliveryMetadata?.adjustmentType !== "Amount Only"),
            )
            .forEach((adj: any) => {
              (adj.items || []).forEach((it: any) => {
                prevDispatchedMap.set(
                  it.variantId,
                  (prevDispatchedMap.get(it.variantId) || 0) +
                    Number(it.quantity || 0),
                );
              });
            });
        }
        setOriginalInvoiceDate(
          String(originalInvoice.invoiceDate || "").slice(0, 10),
        );
        setReferenceInvoiceNumber(originalInvoice.invoiceNumber || "");
      }

      const mappedItems: SalesLineItem[] = (originalInvoice.items || []).map(
        (item: any) => {
          const orderedQty = Number(item.quantity);
          const prevDeliveredQty = prevDispatchedMap.get(item.variantId) || 0;
          const isChallanFromOrder =
            invoiceType === InvoiceType.DELIVERY_CHALLAN &&
            originalInvoice.invoiceType === InvoiceType.SALES_ORDER;
          const isSalesReturn = invoiceType === InvoiceType.SALES_RETURN;
          const isCreditNote = invoiceType === InvoiceType.CREDIT_NOTE;
          const isDebitNote = invoiceType === InvoiceType.DEBIT_NOTE;
          const remainingQty =
            isChallanFromOrder || isSalesReturn || isCreditNote
              ? Math.max(0, orderedQty - prevDeliveredQty)
              : orderedQty;
          const quantity =
            isSalesReturn ||
            (isCreditNote && adjustmentType === "Selected Items")
              ? 0
              : remainingQty;
          const unitPrice = isDebitNote ? 0 : Number(item.unitPrice);
          const origDiscount = isDebitNote
            ? 0
            : Number(item.discountAmount || 0);
          const discountAmount =
            orderedQty > 0 ? (origDiscount / orderedQty) * quantity : 0;
          const lineTotal = quantity * unitPrice;
          const discountPercent =
            lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
          return {
            variantId: item.variantId,
            name:
              item.variant?.product?.name || item.description || "Invoice item",
            sku: item.variant?.sku || "",
            hsnCode: item.variant?.product?.hsnCode || "",
            unitName:
              item.unitName || item.variant?.product?.unit?.symbol || "PCS",
            quantity,
            quantityInput:
              isSalesReturn ||
              (isCreditNote && adjustmentType === "Selected Items")
                ? "0"
                : formatNumericInput(quantity),
            unitPrice,
            unitPriceInput: isDebitNote ? "0" : formatNumericInput(unitPrice),
            gstRate: Number(item.gstRate),
            isTaxInclusive: isDebitNote
              ? false
              : Boolean(
                  item.variant?.isTaxInclusive ??
                  item.variant?.product?.isTaxInclusive ??
                  originalInvoice.pricesIncludeTax,
                ),
            discountPercent,
            discountPercentInput: formatItemNumericInput(discountPercent),
            discountAmount,
            discountAmountInput: formatItemNumericInput(discountAmount),
            origDiscount,
            description: "",
            orderedQty:
              isChallanFromOrder || isSalesReturn || isCreditNote
                ? orderedQty
                : undefined,
            prevDeliveredQty:
              isChallanFromOrder || isSalesReturn || isCreditNote
                ? prevDeliveredQty
                : undefined,
            remainingQty:
              isChallanFromOrder || isSalesReturn || isCreditNote
                ? remainingQty
                : undefined,
          };
        },
      );

      if (invoiceType === InvoiceType.SALES_RETURN) {
        setSelectedOriginalInvoice(originalInvoice);
        setSalesReturnItems(
          (originalInvoice.items || []).map((item: any) => {
            const invoicedQty = Number(item.quantity || 0);
            const alreadyReturnedQty = prevDispatchedMap.get(item.variantId) || 0;
            return {
              variantId: item.variantId,
              name:
                item.variant?.product?.name || item.description || "Invoice item",
              sku: item.variant?.sku || "",
              barcode: item.variant?.barcode || "",
              hsnCode: item.variant?.product?.hsnCode || "",
              unitName:
                item.unitName || item.variant?.product?.unit?.symbol || "PCS",
              invoicedQty,
              alreadyReturnedQty,
              returnQty: 0,
              returnQtyInput: "0",
              unitPrice: Number(item.unitPrice || 0),
              origDiscount: Number(item.discountAmount || 0),
              discountAmount: 0,
              gstRate: Number(item.gstRate || 0),
              isTaxInclusive: Boolean(
                item.variant?.isTaxInclusive ??
                item.variant?.product?.isTaxInclusive ??
                originalInvoice.pricesIncludeTax,
              ),
              itemCondition: SalesReturnItemCondition.RESALABLE,
            };
          }),
        );
      }
      if (invoiceType === InvoiceType.CREDIT_NOTE)
        setCreditNoteSourceItems(mappedItems);
      if (invoiceType === InvoiceType.DEBIT_NOTE) {
        setSelectedOriginalInvoice(originalInvoice);
        const origItems = Array.isArray(originalInvoice.items)
          ? originalInvoice.items
          : [];
        setDebitPriceIncreaseRows(
          origItems.map((item: any) => {
            const q = Number(item.quantity || 0);
            const r = Number(item.unitPrice || 0);
            return {
              variantId: item.variantId,
              name:
                item.variant?.product?.name || item.description || "Invoice item",
              sku: item.variant?.sku || "",
              hsnCode: item.variant?.product?.hsnCode || "",
              unitName:
                item.unitName || item.variant?.product?.unit?.symbol || "PCS",
              invoicedQty: q,
              qtyInput: formatNumericInput(q),
              originalRate: r,
              newRateInput: formatNumericInput(r),
              gstRate: Number(item.gstRate || 0),
              isTaxInclusive: Boolean(
                item.variant?.isTaxInclusive ??
                item.variant?.product?.isTaxInclusive ??
                originalInvoice.pricesIncludeTax,
              ),
            };
          }),
        );
        setDebitShortfallRows(
          origItems.map((item: any) => {
            const q = Number(item.quantity || 0);
            const r = Number(item.unitPrice || 0);
            return {
              variantId: item.variantId,
              name:
                item.variant?.product?.name || item.description || "Invoice item",
              sku: item.variant?.sku || "",
              hsnCode: item.variant?.product?.hsnCode || "",
              unitName:
                item.unitName || item.variant?.product?.unit?.symbol || "PCS",
              billedQty: q,
              selected: false,
              actualQtyInput: "",
              rate: r,
              gstRate: Number(item.gstRate || 0),
              isTaxInclusive: Boolean(
                item.variant?.isTaxInclusive ??
                item.variant?.product?.isTaxInclusive ??
                originalInvoice.pricesIncludeTax,
              ),
              availableStock:
                item.variant?.totalStock !== undefined
                  ? Number(item.variant.totalStock)
                  : undefined,
            };
          }),
        );
        setDebitTaxCorrectionRows(
          origItems.map((item: any) => {
            const q = Number(item.quantity || 0);
            const r = Number(item.unitPrice || 0);
            const taxableBase = Number(item.taxableValue ?? q * r);
            return {
              variantId: item.variantId,
              name:
                item.variant?.product?.name || item.description || "Invoice item",
              sku: item.variant?.sku || "",
              hsnCode: item.variant?.product?.hsnCode || "",
              unitName:
                item.unitName || item.variant?.product?.unit?.symbol || "PCS",
              quantity: q,
              rate: r,
              taxableBase,
              originalGstRate: Number(item.gstRate || 0),
              correctedGstRate: Number(item.gstRate || 0),
              isTaxInclusive: Boolean(
                item.variant?.isTaxInclusive ??
                item.variant?.product?.isTaxInclusive ??
                originalInvoice.pricesIncludeTax,
              ),
            };
          }),
        );
        setDebitNoteSourceItems(mappedItems);
        setItems([]);
        if (!dueDateManuallyChanged) {
          setDueDate(invoiceDate || todayIso());
        }
      } else {
        setItems(mappedItems);
      }

      if (originalInvoice.billingAddress && !challanDeliveryAddress) {
        setChallanDeliveryAddress(originalInvoice.billingAddress);
      }
      if (originalInvoice.customer) {
        selectCustomer(originalInvoice.customer);
      } else if (originalInvoice.customerId) {
        setCustomerId(originalInvoice.customerId);
      }
      if (originalInvoice.billingAddress) {
        setBillingAddressId(String(originalInvoice.billingAddress));
      }
      if (originalInvoice.placeOfSupplyCode) {
        setPlaceOfSupplyCode(String(originalInvoice.placeOfSupplyCode));
      }
      if (adjustmentDocumentTypes.has(invoiceType)) {
        setInvoiceDiscount(0);
        setInvoiceDiscountPercentInput("0");
        setInvoiceDiscountAmountInput("0");
        setCharges([]);
      } else {
        if (Number(originalInvoice.discountAmount || 0) > 0) {
          setInvoiceDiscountInputMode("amount");
          setInvoiceDiscount(Number(originalInvoice.discountAmount));
          setInvoiceDiscountAmountInput(String(originalInvoice.discountAmount));
          setDiscountOpen(true);
        }
        if (
          Array.isArray(originalInvoice.additionalChargeLines) &&
          originalInvoice.additionalChargeLines.length > 0
        ) {
          setCharges(
            originalInvoice.additionalChargeLines.map((c: any) =>
              normalizeSalesExtraCharge(c),
            ),
          );
          setDiscountOpen(true);
        } else if (Number(originalInvoice.additionalCharges || 0) > 0) {
          setCharges([
            normalizeSalesExtraCharge({
              name: "Extra Charge",
              amount: String(originalInvoice.additionalCharges),
            }),
          ]);
          setDiscountOpen(true);
        }
      }
      if (originalInvoice.notes) setNotes(originalInvoice.notes);
      if (originalInvoice.terms) setTerms(originalInvoice.terms);
    } catch (err: any) {
      toast({
        type: "error",
        title: "Unable to load source document",
        message: err?.message,
      });
    }
  };

  const preloadedSourceRef = useRef(false);
  useEffect(() => {
    if (sourceInvoiceId && !draftDoc && !preloadedSourceRef.current) {
      preloadedSourceRef.current = true;
      void handleRelatedInvoiceSelect(sourceInvoiceId);
    }
  }, [sourceInvoiceId, draftDoc]);

  const resetDebitReasonFields = (nextReason: DebitNoteReason | "") => {
    setDebitNoteReason(nextReason);
    setDebitPriceIncreaseRows((rows) =>
      rows.map((r) => ({
        ...r,
        qtyInput: formatNumericInput(r.invoicedQty),
        newRateInput: formatNumericInput(r.originalRate),
      })),
    );
    setDebitShortfallRows((rows) =>
      rows.map((r) => ({ ...r, selected: false, actualQtyInput: "" })),
    );
    setDebitTaxCorrectionRows((rows) =>
      rows.map((r) => ({ ...r, correctedGstRate: r.originalGstRate })),
    );
    setDebitChargeLines([]);
    setDebitStockAlreadyMoved(false);
    setDebitOtherIncomeAccountId("");
    setDebitOtherTaxable(false);
    setDebitOtherGstRate(18);
    setDebitOtherAmountInput("");
    setDebitOtherRemarks("");
    setDebitEnableInventoryImpact(false);
  };

  const debitDateBeforeInvoiceWarning =
    isDebitNoteMode &&
    Boolean(relatedInvoiceId) &&
    Boolean(originalInvoiceDate) &&
    Boolean(invoiceDate) &&
    invoiceDate < originalInvoiceDate
      ? `Debit note date must be on or after the original invoice date (${originalInvoiceDate}).`
      : "";

  const salesReturnGstDeadlineWarning =
    isSalesReturnMode &&
    Boolean(originalInvoiceDate) &&
    Boolean(invoiceDate) &&
    (() => {
      const deadline = getGstCreditNoteDeadline(originalInvoiceDate);
      return deadline && invoiceDate > deadline
        ? `Return date is past the GST Sec 34 deadline (${deadline}); output GST reversal may not be allowed.`
        : "";
    })();

  const salesReturnDateError =
    isSalesReturnMode && Boolean(invoiceDate)
      ? invoiceDate > todayIso()
        ? "Return date cannot be a future date."
        : originalInvoiceDate && invoiceDate < originalInvoiceDate
          ? `Return date cannot be earlier than the original invoice date (${originalInvoiceDate}).`
          : ""
      : "";

  const salesReturnPrimaryDisabled =
    isSalesReturnMode &&
    (!relatedInvoiceId ||
      !salesReturnReason ||
      !salesReturnSettlement ||
      Boolean(salesReturnDateError) ||
      (salesReturnReason === SalesReturnReasonCode.OTHER &&
        salesReturnRemarks.trim().length < 10) ||
      (salesReturnDerived.hasResalableLine &&
        branches.length > 1 &&
        !salesReturnWarehouseId) ||
      salesReturnDerived.activeCount === 0 ||
      salesReturnDerived.hasQtyExceeded ||
      grandTotal <= 0);

  const debitPrimaryDisabled =
    isDebitNoteMode &&
    ((debitRequiresOriginalInvoice && !relatedInvoiceId) ||
      !customerId ||
      !debitNoteReason ||
      Boolean(debitDateBeforeInvoiceWarning) ||
      debitDerivedCalculation.activeLineCount === 0 ||
      grandTotal <= 0 ||
      debitDerivedCalculation.hasQtyError);

  // Inline validation errors
  const fieldErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (isSalesReturnMode) {
      if (!relatedInvoiceId) {
        errs.relatedInvoiceId = "Select an original posted invoice.";
      }
      if (salesReturnDateError) {
        errs.invoiceDate = salesReturnDateError;
      }
      if (!salesReturnReason) {
        errs.salesReturnReason = "Select a reason for return.";
      }
      if (!salesReturnSettlement) {
        errs.salesReturnSettlement = "Select a settlement method.";
      }
      if (
        salesReturnReason === SalesReturnReasonCode.OTHER &&
        salesReturnRemarks.trim().length < 10
      ) {
        errs.salesReturnRemarks =
          "Remarks (minimum 10 characters) are required for Other.";
      }
      if (
        salesReturnDerived.hasResalableLine &&
        branches.length > 1 &&
        !salesReturnWarehouseId
      ) {
        errs.salesReturnWarehouseId = "Select a return warehouse.";
      }
      if (salesReturnDerived.hasQtyExceeded) {
        errs.items =
          "Return quantity cannot exceed (Invoiced Qty − Already Returned Qty).";
      } else if (salesReturnDerived.activeCount === 0 || grandTotal <= 0) {
        errs.items = "Enter a Return Qty > 0 for at least one item.";
      }
      return errs;
    }
    if (isDebitNoteMode) {
      if (debitRequiresOriginalInvoice && !relatedInvoiceId) {
        errs.relatedInvoiceId = "Select an original posted tax invoice.";
      }
      if (!customerId) {
        errs.customerId = "Select a customer.";
      }
      if (!placeOfSupplyCode) {
        errs.placeOfSupplyCode = "Select Place of Supply.";
      }
      if (!debitNoteReason) {
        errs.debitNoteReason = "Select a debit note reason.";
      }
      if (debitDateBeforeInvoiceWarning) {
        errs.invoiceDate = debitDateBeforeInvoiceWarning;
      }
      if (debitDerivedCalculation.hasQtyError) {
        errs.items =
          debitNoteReason === DebitNoteReasonCode.QUANTITY_SHORTFALL
            ? "Insufficient stock on hand for the extra quantity."
            : "Quantity cannot exceed the original invoiced quantity.";
      } else if (
        debitNoteReason === DebitNoteReasonCode.OTHER &&
        debitOtherRemarks.trim().length < 10
      ) {
        errs.items = "Remarks (minimum 10 characters) are required for Other debit notes.";
      } else if (
        debitNoteReason === DebitNoteReasonCode.OTHER &&
        !debitOtherIncomeAccountId
      ) {
        errs.items = "Select an Income account to credit.";
      } else if (
        debitDerivedCalculation.activeLineCount === 0 ||
        grandTotal <= 0
      ) {
        errs.items = "Add at least one debit line with a positive amount.";
      }
      if (dueDate && invoiceDate && dueDate < invoiceDate) {
        errs.dueDate = "Due Date cannot be earlier than Issue Date.";
      }
      return errs;
    }
    if (!customerId) errs.customerId = "Select a customer or Walk-in customer.";
    if (
      customerId &&
      !isWalkIn &&
      customerBillingAddresses.length > 0 &&
      !billingAddressId.trim()
    ) {
      errs.billingAddress = "Select a billing address.";
    }
    if (!placeOfSupplyCode) {
      errs.placeOfSupplyCode = "Select Place of Supply.";
    }
    if (invoiceType === InvoiceType.QUOTATION && !dueDate) {
      errs.dueDate = "Valid Until date is required.";
    } else if (dueDate && invoiceDate && dueDate < invoiceDate) {
      errs.dueDate =
        invoiceType === InvoiceType.QUOTATION
          ? "Valid Until cannot be earlier than Quotation Date."
          : "Due Date cannot be earlier than Issue Date.";
    }
    if (requestedAdvanceInputError) {
      errs.requestedAdvance = requestedAdvanceInputError;
    }
    if (items.length === 0)
      errs.items = "Add at least one item to the document.";
    if (hasExcessivePayment)
      errs.payment = "Amount received cannot exceed Grand Total.";
    return errs;
  }, [
    customerId,
    isWalkIn,
    customerBillingAddresses.length,
    billingAddressId,
    placeOfSupplyCode,
    invoiceType,
    dueDate,
    invoiceDate,
    items.length,
    hasExcessivePayment,
    isDebitNoteMode,
    relatedInvoiceId,
    debitNoteReason,
    debitDerivedCalculation.hasQtyError,
    debitDerivedCalculation.activeLineCount,
    grandTotal,
    requestedAdvanceInputError,
  ]);

  const scrollToFirstError = () => {
    const first = document.querySelector(
      "[data-field-error='true']",
    ) as HTMLElement | null;
    if (first) {
      first.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const handleSubmit = async (
    saveAsDraft: boolean,
    printAfterSave: boolean,
  ) => {
    setSubmitAttempted(true);

    if (discountInputValidationError) {
      setDiscountTouched(true);
      setDiscountOpen(true);
      toast({
        type: "warning",
        title: "Invalid Discount",
        message: discountInputValidationError,
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (!customerId) {
      toast({
        type: "warning",
        title: "Customer Required",
        message: "Please select a customer.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (
      !isWalkIn &&
      customerBillingAddresses.length > 0 &&
      !billingAddressId.trim()
    ) {
      toast({
        type: "warning",
        title: "Billing Address Required",
        message: "Please select a billing address.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (!placeOfSupplyCode) {
      toast({
        type: "warning",
        title: "Place of Supply Required",
        message: "Please select State (Place of Supply).",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (invoiceType === InvoiceType.QUOTATION && !dueDate) {
      toast({
        type: "warning",
        title: "Valid Until Required",
        message: "Please select a Valid Until date for the quotation.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (dueDate && invoiceDate && dueDate < invoiceDate) {
      toast({
        type: "warning",
        title:
          invoiceType === InvoiceType.QUOTATION
            ? "Invalid Valid Until Date"
            : "Invalid Due Date",
        message:
          invoiceType === InvoiceType.QUOTATION
            ? "Valid Until cannot be earlier than Quotation Date."
            : "Due Date cannot be earlier than Issue Date.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (invoiceType === InvoiceType.TAX_INVOICE) {
      const sellerGstin = String(taxContext.gstin || "").trim();
      if (!sellerGstin || sellerGstin.toLowerCase().includes("configured in")) {
        toast({
          type: "warning",
          title: "Company GSTIN Missing",
          message:
            "Configure a valid GSTIN in Business Settings before issuing a Tax Invoice, or switch to Bill of Supply / Non-GST.",
        });
        return;
      }
      const gstinCheck = validateCustomerGstin(
        selectedCustomer?.gstin || "",
        placeOfSupplyCode || selectedCustomer?.billingStateCode,
      );
      if (!gstinCheck.valid) {
        toast({
          type: "warning",
          title: "Invalid Customer GSTIN",
          message: gstinCheck.error,
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
    }
    if (isSalesReturnMode) {
      if (!relatedInvoiceId) {
        toast({
          type: "warning",
          title: "Original Invoice Required",
          message: "Select an original posted invoice for this Sales Return.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (salesReturnDateError) {
        toast({
          type: "warning",
          title: "Invalid Return Date",
          message: salesReturnDateError,
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (!salesReturnReason) {
        toast({
          type: "warning",
          title: "Reason Required",
          message: "Select a Reason for Return.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (
        salesReturnReason === SalesReturnReasonCode.OTHER &&
        salesReturnRemarks.trim().length < 10
      ) {
        toast({
          type: "warning",
          title: "Remarks Required",
          message: "Enter remarks (minimum 10 characters) when Reason is Other.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (!salesReturnSettlement) {
        toast({
          type: "warning",
          title: "Settlement Method Required",
          message: "Select a Settlement Method for this Sales Return.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (salesReturnDerived.hasQtyExceeded) {
        toast({
          type: "warning",
          title: "Invalid Return Quantity",
          message:
            "Return quantity cannot exceed (Invoiced Qty − Already Returned Qty).",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (salesReturnDerived.activeCount === 0 || grandTotal <= 0) {
        toast({
          type: "warning",
          title: "Return Quantity Required",
          message: "Enter a Return Qty greater than 0 for at least one item.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
    } else if (isDebitNoteMode) {
      if (debitRequiresOriginalInvoice && !relatedInvoiceId) {
        toast({
          type: "warning",
          title: "Original Invoice Required",
          message: "Select a posted Tax Invoice for this Debit Note reason.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (debitDateBeforeInvoiceWarning) {
        toast({
          type: "warning",
          title: "Invalid Debit Note Date",
          message: debitDateBeforeInvoiceWarning,
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (!debitNoteReason) {
        toast({
          type: "warning",
          title: "Reason Required",
          message: "Select a reason for this Debit Note.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (debitDerivedCalculation.hasQtyError) {
        toast({
          type: "warning",
          title: "Invalid Quantity / Stock",
          message:
            fieldErrors.items ||
            "Debit quantity cannot exceed available limits.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
      if (debitDerivedCalculation.activeLineCount === 0 || grandTotal <= 0) {
        toast({
          type: "warning",
          title: "Debit Lines Required",
          message:
            fieldErrors.items ||
            "Add at least one debit line with a positive total.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
    } else if (items.length === 0) {
      toast({
        type: "warning",
        title: "Items Required",
        message: "Add at least one item to the document.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (isRegularBillOfSupply && items.some((i) => i.gstRate > 0)) {
      setBlockedTaxablePrompt(true);
      toast({
        type: "warning",
        title: "Taxable Item Blocked",
        message:
          "Bill of Supply (GST Reg: Regular) only allows GST nil (0%) products.",
      });
      return;
    }
    const isCreditQtyMode =
      invoiceType === InvoiceType.CREDIT_NOTE ||
      invoiceType === InvoiceType.SALES_RETURN;
    const isAmountOnlyAdjustment =
      (invoiceType === InvoiceType.CREDIT_NOTE &&
        adjustmentType === "Amount Only") ||
      (invoiceType === InvoiceType.DEBIT_NOTE &&
        debitAdjustmentType === "Amount Only");

    if (!isAmountOnlyAdjustment) {
      if (isCreditQtyMode) {
        const hasPositiveCreditQty = items.some(
          (i) => Number.isFinite(i.quantity) && i.quantity > 0,
        );
        if (!hasPositiveCreditQty) {
          toast({
            type: "warning",
            title: "Credit Quantity Required",
            message: "Enter a Credit Qty greater than 0 for at least one item.",
          });
          setTimeout(scrollToFirstError, 20);
          return;
        }
        const exceededItem = items.find((i) => {
          const maxQty = i.remainingQty ?? i.orderedQty;
          return maxQty !== undefined && i.quantity > maxQty + 0.0001;
        });
        if (exceededItem) {
          const maxQty = exceededItem.remainingQty ?? exceededItem.orderedQty ?? 0;
          toast({
            type: "warning",
            title: "Quantity Exceeds Ordered",
            message: `Credit Qty for ${exceededItem.name} cannot exceed ${maxQty}.`,
          });
          setTimeout(scrollToFirstError, 20);
          return;
        }
        if (creditNoteRemainingCheck && !creditNoteRemainingCheck.valid) {
          toast({
            type: "warning",
            title: "Full Invoice Credit Blocked",
            message:
              creditNoteRemainingCheck.error ||
              "A credit note cannot cover all items on the invoice. Please cancel the invoice instead.",
          });
          setTimeout(scrollToFirstError, 20);
          return;
        }
      } else if (
        items.some((i) => !Number.isFinite(i.quantity) || i.quantity <= 0)
      ) {
        toast({
          type: "warning",
          title: "Invalid Quantity",
          message: "Enter a quantity greater than 0 for every item.",
        });
        setTimeout(scrollToFirstError, 20);
        return;
      }
    }
    if (
      invoiceType !== InvoiceType.DELIVERY_CHALLAN &&
      invoiceType !== InvoiceType.DEBIT_NOTE &&
      (isCreditQtyMode ? items.filter((i) => i.quantity > 0) : items).some(
        (i) => i.unitPrice <= 0,
      )
    ) {
      toast({
        type: "warning",
        title: "Invalid Rate",
        message: "Rate must be greater than ₹0 for every item.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (
      adjustmentDocumentTypes.has(invoiceType) &&
      (!isDebitNoteMode || debitRequiresOriginalInvoice) &&
      !relatedInvoiceId
    ) {
      toast({
        type: "warning",
        title: "Original Invoice Required",
        message: "Select the original invoice being adjusted.",
      });
      return;
    }
    if (requestedAdvanceInputError) {
      toast({
        type: "warning",
        title: "Invalid Requested Advance",
        message: requestedAdvanceInputError,
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (
      invoiceType === InvoiceType.DELIVERY_CHALLAN &&
      !challanDeliveryAddress.trim()
    ) {
      toast({
        type: "warning",
        title: "Delivery Address Required",
        message: "Enter the delivery address for this Delivery Challan.",
      });
      return;
    }
    if (hasExcessivePayment) {
      toast({
        type: "warning",
        title: "Payment Exceeds Total",
        message: "Amount received cannot exceed the Grand Total.",
      });
      return;
    }
    if (
      paymentDocumentTypes.has(invoiceType) &&
      paymentMode !== "CREDIT" &&
      amountReceived > 0 &&
      !paymentReference.trim()
    ) {
      const meta = getPaymentReferenceMeta(paymentMode);
      toast({
        type: "warning",
        title: "Payment Details Required",
        message: meta.requiredMessage,
      });
      return;
    }

    try {
      setSubmitting(true);
      const round2 = (v: number) =>
        Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
      const debitPayloadItems = isDebitNoteMode
        ? debitNoteReason === DebitNoteReasonCode.PRICE_INCREASE
          ? debitPriceIncreaseRows
              .filter(
                (r) =>
                  Number(r.qtyInput || 0) > 0 &&
                  Number(r.qtyInput || 0) <= r.invoicedQty + 1e-6 &&
                  Number(r.newRateInput || 0) > r.originalRate,
              )
              .map((r) => ({
                variantId: r.variantId,
                quantity: Number(r.qtyInput || 0),
                unitPrice: round2(Number(r.newRateInput || 0) - r.originalRate),
                gstRate: r.gstRate,
                discountAmount: 0,
                unitName: r.unitName,
                description: `${r.name} (Price increase)`,
                isTaxInclusive: r.isTaxInclusive,
              }))
          : debitNoteReason === DebitNoteReasonCode.QUANTITY_SHORTFALL
            ? debitShortfallRows
                .filter(
                  (r) =>
                    r.selected &&
                    round2(Number(r.actualQtyInput || 0) - r.billedQty) > 0,
                )
                .map((r) => ({
                  variantId: r.variantId,
                  quantity: round2(Number(r.actualQtyInput || 0) - r.billedQty),
                  unitPrice: r.rate,
                  gstRate: r.gstRate,
                  discountAmount: 0,
                  unitName: r.unitName,
                  description: `${r.name} (Quantity shortfall)`,
                  isTaxInclusive: r.isTaxInclusive,
                }))
            : debitNoteReason === DebitNoteReasonCode.TAX_RATE_CORRECTION
              ? debitTaxCorrectionRows
                  .filter(
                    (r) =>
                      r.correctedGstRate > r.originalGstRate &&
                      r.taxableBase > 0,
                  )
                  .map((r) => ({
                    variantId: r.variantId,
                    quantity: r.quantity,
                    unitPrice: 0,
                    gstRate: r.correctedGstRate,
                    discountAmount: 0,
                    unitName: r.unitName,
                    description: `${r.name} (GST ${r.originalGstRate}% → ${r.correctedGstRate}%)`,
                    isTaxInclusive: false,
                  }))
              : []
        : [];
      const debitPayloadChargeLines =
        isDebitNoteMode &&
        debitNoteReason === DebitNoteReasonCode.ADDITIONAL_CHARGES
          ? debitChargeLines
              .filter((c) => Number(c.amountInput || 0) > 0)
              .map((c) => ({
                type: (c.chargeType || "Other") as any,
                name: c.description.trim() || c.chargeType || "Additional Charge",
                amount: round2(Number(c.amountInput || 0)),
                gstRate: Number(c.gstRate || 0),
              }))
          : isDebitNoteMode &&
              debitNoteReason === DebitNoteReasonCode.OTHER &&
              Number(debitOtherAmountInput || 0) > 0
            ? [
                {
                  type: "Other" as const,
                  name:
                    debitOtherRemarks.trim().slice(0, 80) ||
                    "Other Debit Adjustment",
                  amount: round2(Number(debitOtherAmountInput || 0)),
                  gstRate: debitOtherTaxable ? Number(debitOtherGstRate || 0) : 0,
                },
              ]
            : [];
      const debitPayloadChargesSum = round2(
        debitPayloadChargeLines.reduce((s, c) => s + c.amount, 0),
      );
      const debitTaxCorrectionMeta =
        isDebitNoteMode &&
        debitNoteReason === DebitNoteReasonCode.TAX_RATE_CORRECTION
          ? debitTaxCorrectionRows
              .filter(
                (r) =>
                  r.correctedGstRate > r.originalGstRate && r.taxableBase > 0,
              )
              .map((r) => ({
                variantId: r.variantId,
                name: r.name,
                hsnCode: r.hsnCode,
                taxableBase: r.taxableBase,
                originalGstRate: r.originalGstRate,
                correctedGstRate: r.correctedGstRate,
                taxDiff: round2(
                  (r.taxableBase * (r.correctedGstRate - r.originalGstRate)) /
                    100,
                ),
              }))
          : undefined;

      const payload = {
        customerId,
        invoiceType,
        relatedInvoiceId: relatedInvoiceId || undefined,
        reasonCode: isDebitNoteMode
          ? debitNoteReason || undefined
          : isSalesReturnMode
            ? salesReturnReason || undefined
            : undefined,
        settlementMethod: isSalesReturnMode
          ? salesReturnSettlement || undefined
          : undefined,
        returnBranchId: isSalesReturnMode
          ? salesReturnWarehouseId || undefined
          : undefined,
        returnDate: isSalesReturnMode ? invoiceDate : undefined,
        incomeAccountId:
          isDebitNoteMode && debitNoteReason === DebitNoteReasonCode.OTHER
            ? debitOtherIncomeAccountId || undefined
            : undefined,
        recurrenceFrequency:
          invoiceType === InvoiceType.RECURRING_INVOICE
            ? recurrenceFrequency
            : undefined,
        invoiceDate,
        dueDate:
          invoiceType === InvoiceType.TAX_INVOICE ||
          invoiceType === InvoiceType.BILL_OF_SUPPLY ||
          invoiceType === InvoiceType.SALES_ORDER ||
          (invoiceType === InvoiceType.DEBIT_NOTE && Boolean(dueDate))
            ? dueDate
            : invoiceType === InvoiceType.DELIVERY_CHALLAN &&
                challanExpectedDeliveryDate
              ? challanExpectedDeliveryDate
              : undefined,
        reference: referenceNo.trim() || undefined,
        saveAsDraft: docConfig.canSaveDraft ? saveAsDraft : undefined,
        sellerRegistrationType:
          invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? sellerRegistrationType
            : undefined,
        requestedAdvance:
          invoiceType === InvoiceType.PROFORMA ||
          invoiceType === InvoiceType.SALES_ORDER
            ? resolvedRequestedAdvance
            : undefined,
        pricesIncludeTax: allItemsTaxInclusive,
        placeOfSupplyCode: effectiveCustomerStateCode,
        billingAddress:
          selectedBillingAddressObj?.label ||
          (customerBillingAddresses.length === 0
            ? selectedCustomer?.billingAddress
            : undefined) ||
          undefined,
        discountAmount: isSalesReturnMode
          ? salesReturnDerived.proportionalBillDiscount
          : invoiceType === InvoiceType.DELIVERY_CHALLAN ||
              adjustmentDocumentTypes.has(invoiceType)
            ? 0
            : appliedInvoiceDiscount,
        additionalCharges: isDebitNoteMode
          ? debitPayloadChargesSum
          : invoiceType === InvoiceType.DELIVERY_CHALLAN ||
              adjustmentDocumentTypes.has(invoiceType)
            ? 0
            : additionalChargesTotal,
        additionalChargeLines: isDebitNoteMode
          ? debitPayloadChargeLines
          : invoiceType === InvoiceType.DELIVERY_CHALLAN ||
              adjustmentDocumentTypes.has(invoiceType)
            ? []
            : charges.map((charge) => ({
                type: "Other",
                name: charge.name,
                amount: Math.max(0, Number(charge.amount || 0)),
                gstRate: Number(charge.gstRate || 0),
              })),
        deliveryMetadata:
          invoiceType === InvoiceType.DELIVERY_CHALLAN
            ? {
                reasonForTransportation,
                deliveryAddress: challanDeliveryAddress.trim(),
                expectedDeliveryDate: challanExpectedDeliveryDate || undefined,
                deliveryMethod: challanDeliveryMethod,
                transporterName: transporterName.trim() || undefined,
                vehicleNumber: vehicleNumber.trim() || undefined,
                ewayBillNumber: ewayBillNumber.trim() || undefined,
                deliveryInstructions: deliveryInstructions.trim() || undefined,
                internalRemarks: challanInternalRemarks.trim() || undefined,
              }
            : invoiceType === InvoiceType.SALES_RETURN
              ? {
                  returnReason,
                  itemCondition,
                  returnToWarehouse,
                  stockTreatment,
                  customerRemarks: returnCustomerRemarks.trim() || undefined,
                  internalRemarks: returnInternalRemarks.trim() || undefined,
                  originalInvoiceDate: originalInvoiceDate || undefined,
                }
              : invoiceType === InvoiceType.CREDIT_NOTE
                ? {
                    creditNoteReason,
                    adjustmentType,
                    referenceInvoiceNumber: referenceInvoiceNumber || undefined,
                    creditNoteDescription:
                      creditNoteDescription.trim() || undefined,
                    settlementMethod: settlementMethod || undefined,
                    refundAmount:
                      refundAmount !== "" ? Number(refundAmount) : undefined,
                    adjustAgainstFutureInvoice,
                    internalRemarks:
                      creditNoteInternalRemarks.trim() || undefined,
                    originalInvoiceDate: originalInvoiceDate || undefined,
                  }
                : invoiceType === InvoiceType.DEBIT_NOTE
                  ? {
                      debitNoteReason,
                      adjustmentType: debitAdjustmentType,
                      referenceInvoiceNumber:
                        referenceInvoiceNumber || undefined,
                      adjustmentDescription:
                        debitAdjustmentDescription.trim() || undefined,
                      settlementTerms: debitSettlementTerms.trim() || undefined,
                      internalRemarks:
                        debitNoteInternalRemarks.trim() || undefined,
                      originalInvoiceDate: originalInvoiceDate || undefined,
                      stockAlreadyMoved: debitStockAlreadyMoved,
                      enableInventoryImpact: debitEnableInventoryImpact,
                      remarks: debitOtherRemarks.trim() || undefined,
                      taxCorrectionLines: debitTaxCorrectionMeta,
                    }
                  : undefined,
        payments:
          paymentDocumentTypes.has(invoiceType) &&
          paymentMode !== "CREDIT" &&
          amountReceived > 0
            ? [
                {
                  amount: amountReceived,
                  mode: paymentMode,
                  reference: paymentReference.trim() || undefined,
                },
              ]
            : [],
        notes:
          invoiceType === InvoiceType.SALES_ORDER
            ? customerNotes.trim() || undefined
            : isDebitNoteMode && debitNoteReason === DebitNoteReasonCode.OTHER
              ? debitOtherRemarks.trim() || undefined
              : isSalesReturnMode && salesReturnReason === SalesReturnReasonCode.OTHER
                ? salesReturnRemarks.trim() || undefined
                : notes.trim() || undefined,
        terms:
          invoiceType === InvoiceType.SALES_ORDER
            ? [
                salesperson.trim() ? `Salesperson: ${salesperson.trim()}` : "",
                `Delivery: ${deliveryMethod}`,
                `Payment Terms: ${orderPaymentTerms}`,
                shippingAddress.trim()
                  ? `Shipping Address: ${shippingAddress.trim()}`
                  : "",
                internalRemarks.trim()
                  ? `Internal Remarks: ${internalRemarks.trim()}`
                  : "",
              ]
                .filter(Boolean)
                .join(" | ") || undefined
            : terms.trim() || undefined,
        items: isDebitNoteMode
          ? debitPayloadItems
          : isSalesReturnMode
            ? salesReturnItems
                .filter((r) => r.returnQty > 0)
                .map((r) => ({
                  variantId: r.variantId,
                  quantity: r.returnQty,
                  unitPrice: r.unitPrice,
                  gstRate: r.gstRate,
                  discountAmount: r.discountAmount,
                  unitName: r.unitName,
                  itemCondition: r.itemCondition,
                  isTaxInclusive: r.isTaxInclusive,
                }))
            : (isCreditQtyMode
                ? items.filter((i) => i.quantity > 0)
                : items
              ).map((i) => ({
              variantId: i.variantId,
              quantity: i.quantity,
              unitPrice:
                invoiceType === InvoiceType.DELIVERY_CHALLAN ? 0 : i.unitPrice,
              gstRate: getEffectiveGstRate(i),
              discountAmount:
                invoiceType === InvoiceType.DELIVERY_CHALLAN ? 0 : i.discountAmount,
              unitName: i.unitName,
              description: i.description || undefined,
              isTaxInclusive:
                invoiceType === InvoiceType.BILL_OF_SUPPLY ||
                invoiceType === InvoiceType.DELIVERY_CHALLAN
                  ? false
                  : i.isTaxInclusive,
            })),
      };

      let savedDoc: any;
      if (isEditing && draftDoc?.id) {
        const updated = await apiFetch(`/sales/invoices/${draftDoc.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        savedDoc = updated?.data || updated;
        if (!saveAsDraft && invoiceType !== InvoiceType.RECURRING_INVOICE) {
          const issued = await apiFetch(
            `/sales/invoices/${draftDoc.id}/issue`,
            {
              method: "POST",
            },
          );
          savedDoc = issued?.data || issued || savedDoc;
        }
      } else {
        const created = await apiFetch("/sales/invoices", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        savedDoc = created?.data || created;
      }

      isDirtyRef.current = false;
      setIsDirty(false);
      discardLocalDraft();

      const docNo =
        savedDoc?.invoiceNumber || draftDoc?.invoiceNumber || "Document";
      const isRecurringTemplate = invoiceType === InvoiceType.RECURRING_INVOICE;
      toast({
        type: "success",
        title: isRecurringTemplate
          ? `Recurring template ${docNo} saved`
          : saveAsDraft
            ? `Draft ${docNo} saved`
            : `Invoice ${docNo} created`,
        message: isRecurringTemplate
          ? "You can generate invoices from this template anytime."
          : saveAsDraft
            ? "Saved as draft — View / Print available."
            : "View / Print your document now.",
      });

      const targetId = savedDoc?.id || draftDoc?.id;
      router.refresh();
      if (targetId) {
        router.push(
          printAfterSave ? `/sales/${targetId}?print=1` : `/sales/${targetId}`,
        );
      } else {
        router.push("/sales");
      }
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to save document",
        message: err?.message || "Please check the fields and try again.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeave = () => {
    if (
      isDirty &&
      !window.confirm(
        "You have unsaved changes. Leave this page and discard them?",
      )
    ) {
      return;
    }
    isDirtyRef.current = false;
    router.refresh();
    router.push("/sales");
  };

  const canSaveDraft =
    docConfig.canSaveDraft ||
    invoiceType === InvoiceType.QUOTATION ||
    invoiceType === InvoiceType.PROFORMA ||
    invoiceType === InvoiceType.SALES_ORDER ||
    invoiceType === InvoiceType.RECURRING_INVOICE;
  const showDueDateField =
    !paymentDocumentTypes.has(invoiceType) ||
    balanceDue > 0.01 ||
    grandTotal === 0;
  const hasPaymentCollection = paymentDocumentTypes.has(invoiceType);
  const showPaymentReference = paymentMode !== "CREDIT" && amountReceived > 0;
  const customerDetailsLoading = Boolean(
    customerId && !selectedCustomer && (customersLoading || masterLoading),
  );

  return (
    <div className="min-h-screen bg-background font-sans">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-6 pb-[96px]">
        {/* Page Header */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={handleLeave}
              className="min-h-[2.5rem] shrink-0"
            >
              <ArrowLeft className="w-4 h-4 mr-1" />
              Back
            </Button>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-heading text-xl sm:text-2xl font-semibold tracking-tight text-text-primary">
                  {isEditing ? "Edit Sales Document" : "New Sales Document"}
                </h1>
                <span className="inline-flex items-center rounded-full bg-blue-100 px-3 py-0.5 text-[13px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  {invoiceTypeOptions.find((o) => o.value === invoiceType)
                    ?.label || "Document"}
                </span>
              </div>
              <p className="mt-0.5 text-[14px] text-text-secondary">
                {DOC_TYPE_SUBTITLES[invoiceType] ||
                  "Create an invoice, quotation or bill for your customer."}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:items-end gap-1.5">
            <div className="flex items-center gap-2 text-[13px]">
              {getDocFlowSteps(
                invoiceType,
                isEditing,
                paymentDocumentTypes.has(invoiceType) &&
                  grandTotal > 0 &&
                  balanceDue <= 0.01,
              ).map((step, i, arr) => (
                <React.Fragment key={step.label}>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium ${
                      step.state === "current"
                        ? "bg-accent text-white"
                        : step.state === "done"
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : "bg-surface-secondary text-text-secondary"
                    }`}
                  >
                    {step.label}
                  </span>
                  {i < arr.length - 1 && (
                    <span className="h-px w-4 bg-border" aria-hidden="true" />
                  )}
                </React.Fragment>
              ))}
            </div>
            {autoSavedAt && (
              <span className="text-[13px] text-text-secondary">
                Draft auto-saved locally at {autoSavedAt}
              </span>
            )}
          </div>
        </div>

        {/* Company GSTIN Missing Banner (in-app only) */}
        {!masterLoading &&
          (!taxContext.gstin ||
            taxContext.gstin.toLowerCase().includes("configured in")) &&
          invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
          invoiceType !== InvoiceType.NON_GST && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900"
            >
              <span>
                <strong>Company GSTIN is missing.</strong> Tax Invoices require
                a valid GSTIN in Business Settings. Use{" "}
                <strong>Bill of Supply</strong> or <strong>Non-GST</strong> if
                your business is unregistered.
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setInvoiceType(InvoiceType.BILL_OF_SUPPLY)}
              >
                Switch to Bill of Supply
              </Button>
            </div>
          )}

        {/* Local Draft Restore Banner */}
        {localDraftBanner && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-[14px]">
            <span className="text-text-primary font-medium">
              An unsaved local draft was found from your previous session.
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={restoreLocalDraft}
              >
                Restore Draft
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={discardLocalDraft}
              >
                Discard
              </Button>
            </div>
          </div>
        )}

        {/* Two-column layout: 70% cards left, 30% sticky summary right */}
        <div className="sales-document-layout grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
          {/* LEFT COLUMN */}
          <div className="space-y-6 min-w-0">
            {/* CARD 1: DOCUMENT DETAILS */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-5">
              <div className="flex items-center gap-2.5 border-b border-border pb-3">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  1
                </span>
                <h2 className="font-heading text-base font-semibold text-text-primary">
                  Document Details
                </h2>
              </div>

              {docConfig.originalInvoiceFirst ? (
                <div className="space-y-4">
                  {/* Document Type (locked), Issue Date, Due Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-4">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                        Document Type <span className="text-rose-500">*</span>
                      </label>
                      {docConfig.lockDocTypeWhenOpened &&
                      (initialType === InvoiceType.DEBIT_NOTE || isEditing) ? (
                        <div className="flex h-[44px] items-center justify-between rounded-lg border border-border bg-surface-secondary/60 px-3 text-[15px] font-medium text-text-primary">
                          <span>Debit Note</span>
                          <span className="rounded bg-surface px-2 py-0.5 text-[11px] font-semibold uppercase text-text-secondary">
                            Locked
                          </span>
                        </div>
                      ) : (
                        <SearchableSelect
                          aria-label="Document Type"
                          value={invoiceType}
                          onChange={(val) => setInvoiceType(val as InvoiceType)}
                          options={SALES_DOC_TYPE_GROUPED_OPTIONS.filter(
                            (o) => o.value !== InvoiceType.DELIVERY_CHALLAN,
                          )}
                          className="text-[15px]"
                        />
                      )}
                    </div>

                    <div className="sm:col-span-4">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                        Issue Date <span className="text-rose-500">*</span>
                      </label>
                      <CalendarPicker
                        mode="date"
                        value={invoiceDate}
                        onChange={(nextDate) => {
                          setInvoiceDate(nextDate);
                          if (!dueDateManuallyChanged) {
                            setDueDate(nextDate);
                          }
                        }}
                        className="[&_button]:h-[44px] [&_button]:text-[15px]"
                      />
                      {debitDateBeforeInvoiceWarning && (
                        <p className="mt-1 text-[12px] font-medium text-rose-600">
                          {debitDateBeforeInvoiceWarning}
                        </p>
                      )}
                    </div>

                    <div
                      className="sm:col-span-4"
                      data-field-error={Boolean(fieldErrors.dueDate)}
                    >
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                        Due Date
                      </label>
                      <CalendarPicker
                        mode="date"
                        value={dueDate}
                        min={invoiceDate}
                        onChange={(nextDue) => {
                          setTouchedFields((p) => ({ ...p, dueDate: true }));
                          setDueDateManuallyChanged(true);
                          setDueDate(nextDue);
                        }}
                        className="[&_button]:h-[44px] [&_button]:text-[15px]"
                      />
                      {(touchedFields.dueDate || submitAttempted) &&
                        fieldErrors.dueDate && (
                          <p className="mt-1 text-[13px] text-rose-600">
                            {fieldErrors.dueDate}
                          </p>
                        )}
                    </div>
                  </div>

                  {/* 3. Reason (required) */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div
                      className="sm:col-span-6"
                      data-field-error={Boolean(
                        (touchedFields.debitNoteReason || submitAttempted) &&
                          fieldErrors.debitNoteReason,
                      )}
                    >
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                        Reason <span className="text-rose-500">*</span>
                      </label>
                      <select
                        aria-label="Debit Note Reason"
                        value={debitNoteReason}
                        onChange={(e) => {
                          setTouchedFields((p) => ({
                            ...p,
                            debitNoteReason: true,
                          }));
                          resetDebitReasonFields(
                            e.target.value as DebitNoteReason | "",
                          );
                        }}
                        className={INPUT_BASE_CLS}
                      >
                        <option value="">Select reason...</option>
                        {DEBIT_NOTE_REASON_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {(touchedFields.debitNoteReason || submitAttempted) &&
                        fieldErrors.debitNoteReason && (
                          <p className="mt-1 text-[13px] text-rose-600">
                            {fieldErrors.debitNoteReason}
                          </p>
                        )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Document Type <span className="text-rose-500">*</span>
                  </label>
                  <SearchableSelect
                    aria-label="Document Type"
                    value={invoiceType}
                    onChange={(val) => {
                      const next = val as InvoiceType;
                      setInvoiceType(next);
                      if (
                        (next === InvoiceType.QUOTATION ||
                          next === InvoiceType.PROFORMA) &&
                        !dueDateManuallyChanged
                      ) {
                        const defaultDays =
                          next === InvoiceType.PROFORMA &&
                          selectedCustomer?.creditPeriodDays
                            ? Number(selectedCustomer.creditPeriodDays)
                            : 7;
                        setDueDate(
                          addDaysIso(invoiceDate || todayIso(), defaultDays),
                        );
                      }
                      setBlockedTaxablePrompt(
                        next === InvoiceType.BILL_OF_SUPPLY &&
                          sellerRegistrationType === "REGULAR" &&
                          items.some((i) => i.gstRate > 0),
                      );
                    }}
                    options={
                      invoiceType === InvoiceType.DELIVERY_CHALLAN && isEditing
                        ? SALES_DOC_TYPE_GROUPED_OPTIONS
                        : SALES_DOC_TYPE_GROUPED_OPTIONS.filter(
                            (option) =>
                              option.value !== InvoiceType.DELIVERY_CHALLAN,
                          )
                    }
                    searchPlaceholder="Search document type..."
                    className="text-[15px]"
                  />
                  {invoiceType === InvoiceType.PROFORMA && (
                    <p className="mt-1.5 text-[13px] text-text-secondary">
                      {relatedInvoiceId ? (
                        <span className="inline-flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-300">
                          <span>
                            Loaded customer, items, and terms from source
                            document — review below before saving.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRelatedInvoiceSelect("")}
                            className="font-medium underline hover:no-underline"
                          >
                            Clear link
                          </button>
                        </span>
                      ) : (
                        "Optional: select an existing Quotation or Sales Order to copy its customer, items, and terms."
                      )}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    {invoiceType === InvoiceType.QUOTATION
                      ? "Quotation Date"
                      : invoiceType === InvoiceType.SALES_ORDER
                        ? "Order Date"
                        : invoiceType === InvoiceType.SALES_RETURN
                          ? "Return Date"
                          : "Issue Date"}{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <CalendarPicker
                    mode="date"
                    value={invoiceDate}
                    min={isSalesReturnMode && originalInvoiceDate ? originalInvoiceDate : undefined}
                    max={isSalesReturnMode ? todayIso() : undefined}
                    onChange={(nextDate) => {
                      setInvoiceDate(nextDate);
                      if (
                        (invoiceType === InvoiceType.QUOTATION ||
                          invoiceType === InvoiceType.PROFORMA) &&
                        !dueDateManuallyChanged
                      ) {
                        setDueDate(addDaysIso(nextDate, 7));
                      } else if (dueDate && nextDate && dueDate < nextDate) {
                        setDueDate(nextDate);
                      }
                    }}
                    className="[&_button]:h-[44px] [&_button]:text-[15px]"
                  />
                  {isSalesReturnMode && salesReturnDateError && (
                    <p className="mt-1 text-[12px] font-medium text-rose-600">
                      {salesReturnDateError}
                    </p>
                  )}
                  {isSalesReturnMode && !salesReturnDateError && salesReturnGstDeadlineWarning && (
                    <p className="mt-1 text-[12px] text-amber-700">
                      {salesReturnGstDeadlineWarning}
                    </p>
                  )}
                  {invoiceType === InvoiceType.PROFORMA && (
                    <p className="mt-1.5 text-[13px] text-text-secondary">
                      {relatedInvoiceId ? (
                        <span className="inline-flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-300">
                          <span>
                            Loaded customer, items, and terms from source
                            document — review below before saving.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRelatedInvoiceSelect("")}
                            className="font-medium underline hover:no-underline"
                          >
                            Clear link
                          </button>
                        </span>
                      ) : (
                        "Optional: select an existing Quotation or Sales Order to copy its customer, items, and terms."
                      )}
                    </p>
                  )}
                </div>

                {isSalesReturnMode ? (
                  <div
                    className="sm:col-span-4"
                    data-field-error={Boolean(
                      (touchedFields.salesReturnSettlement || submitAttempted) &&
                        fieldErrors.salesReturnSettlement,
                    )}
                  >
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Settlement Method <span className="text-rose-500">*</span>
                    </label>
                    <select
                      aria-label="Settlement Method"
                      value={salesReturnSettlement}
                      onChange={(e) => {
                        setTouchedFields((p) => ({
                          ...p,
                          salesReturnSettlement: true,
                        }));
                        setSalesReturnSettlement(
                          e.target.value as SalesReturnSettlementMethod | "",
                        );
                      }}
                      className={INPUT_BASE_CLS}
                    >
                      <option value="">Select settlement...</option>
                      {SALES_RETURN_SETTLEMENT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {(touchedFields.salesReturnSettlement || submitAttempted) &&
                      fieldErrors.salesReturnSettlement && (
                        <p className="mt-1 text-[13px] text-rose-600">
                          {fieldErrors.salesReturnSettlement}
                        </p>
                      )}
                  </div>
                ) : (
                <div
                  className={`sm:col-span-4 ${showDueDateField ? "" : "invisible"}`}
                  data-field-error={
                    showDueDateField && Boolean(fieldErrors.dueDate)
                  }
                  aria-hidden={!showDueDateField}
                >
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    {invoiceType === InvoiceType.QUOTATION
                      ? "Valid Until"
                      : invoiceType === InvoiceType.PROFORMA
                        ? resolvedRequestedAdvance > 0
                          ? "Advance Due Date"
                          : "Valid Until"
                        : invoiceType === InvoiceType.SALES_ORDER
                          ? "Expected Delivery"
                          : "Due Date"}{" "}
                    {invoiceType === InvoiceType.QUOTATION && (
                      <span className="text-rose-500">*</span>
                    )}
                  </label>
                  <CalendarPicker
                    mode="date"
                    value={dueDate}
                    min={invoiceDate}
                    onChange={(nextDue) => {
                      setTouchedFields((p) => ({ ...p, dueDate: true }));
                      setDueDateManuallyChanged(true);
                      setDueDate(nextDue);
                    }}
                    className="[&_button]:h-[44px] [&_button]:text-[15px]"
                  />
                  <div className="mt-1 h-5 overflow-hidden">
                    {(touchedFields.dueDate || submitAttempted) &&
                      fieldErrors.dueDate && (
                        <p className="truncate text-[13px] leading-5 text-rose-600">
                          {fieldErrors.dueDate}
                        </p>
                      )}
                  </div>
                </div>
                )}
              </div>
              )}

              {/* Conditional Document-Type Specific Fields */}
              {(invoiceType === InvoiceType.PROFORMA ||
                invoiceType === InvoiceType.DELIVERY_CHALLAN ||
                adjustmentDocumentTypes.has(invoiceType)) && (
                <div
                  className="mt-4 rounded-lg border border-border bg-surface-secondary/30 p-4"
                  data-field-error={Boolean(
                    isDebitNoteMode &&
                      (touchedFields.relatedInvoiceId || submitAttempted) &&
                      fieldErrors.relatedInvoiceId,
                  )}
                >
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    {invoiceType === InvoiceType.PROFORMA
                      ? "Source Document (Optional: Quotation / Sales Order)"
                      : invoiceType === InvoiceType.DELIVERY_CHALLAN
                        ? "Source Sales Order (Optional)"
                        : isDebitNoteMode
                          ? debitRequiresOriginalInvoice || !debitNoteReason
                            ? "Original Invoice *"
                            : "Original Invoice (Optional)"
                          : "Original Invoice *"}
                  </label>
                  <SearchableSelect
                    aria-label="Original Invoice"
                    value={relatedInvoiceId}
                    onChange={(val) => {
                      setTouchedFields((p) => ({
                        ...p,
                        relatedInvoiceId: true,
                      }));
                      void handleRelatedInvoiceSelect(val);
                    }}
                    placeholder={
                      isDebitNoteMode
                        ? "Search posted tax invoice by number or customer..."
                        : "Select source document..."
                    }
                    searchPlaceholder="Search by invoice #, customer..."
                    options={[
                      ...(!isSalesReturnMode &&
                      (!isDebitNoteMode || !debitRequiresOriginalInvoice)
                        ? [
                            {
                              value: "",
                              label: isDebitNoteMode
                                ? "None — Standalone (no original invoice)"
                                : "None — Select manually",
                              group: "Reset",
                            },
                          ]
                        : []),
                      ...invoices
                        .filter((inv) => {
                          if (
                            inv.status === "CANCELLED" ||
                            inv.documentStatus === "CANCELLED" ||
                            inv.cancelledAt ||
                            inv.isDeleted
                          ) {
                            return false;
                          }
                          if (
                            (invoiceType === InvoiceType.CREDIT_NOTE ||
                              invoiceType === InvoiceType.DEBIT_NOTE ||
                              invoiceType === InvoiceType.SALES_RETURN) &&
                            inv.documentStatus !== "POSTED"
                          ) {
                            return false;
                          }
                          if (
                            invoiceType === InvoiceType.SALES_RETURN &&
                            customerId &&
                            inv.customerId !== customerId
                          ) {
                            return false;
                          }
                          if (invoiceType === InvoiceType.DEBIT_NOTE) {
                            return inv.invoiceType === InvoiceType.TAX_INVOICE;
                          }
                          if (invoiceType === InvoiceType.PROFORMA) {
                            return (
                              inv.invoiceType === InvoiceType.QUOTATION ||
                              inv.invoiceType === InvoiceType.SALES_ORDER
                            );
                          }
                          if (invoiceType === InvoiceType.DELIVERY_CHALLAN) {
                            return inv.invoiceType === InvoiceType.SALES_ORDER;
                          }
                          return (
                            inv.invoiceType === InvoiceType.TAX_INVOICE ||
                            inv.invoiceType === InvoiceType.BILL_OF_SUPPLY
                          );
                        })
                        .map((inv) => ({
                          value: inv.id,
                          label: `${inv.invoiceNumber} — ${inv.customer?.name || "Customer"}`,
                          sublabel: isDebitNoteMode
                            ? `${String(inv.invoiceDate || "").slice(0, 10)} · ${formatInr(Number(inv.grandTotal || 0))}`
                            : formatInr(Number(inv.grandTotal || 0)),
                          group: String(inv.invoiceType || "Documents").replace(
                            /_/g,
                            " ",
                          ),
                          keywords: `${inv.invoiceNumber} ${inv.customer?.name || ""}`,
                        })),
                    ]}
                  />
                  {(isDebitNoteMode || isSalesReturnMode) &&
                    (touchedFields.relatedInvoiceId || submitAttempted) &&
                    fieldErrors.relatedInvoiceId && (
                      <p className="mt-1.5 text-[13px] text-rose-600">
                        {fieldErrors.relatedInvoiceId}
                      </p>
                    )}
                  {isSalesReturnMode && (
                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-12">
                      <div
                        className="sm:col-span-6"
                        data-field-error={Boolean(
                          (touchedFields.salesReturnReason || submitAttempted) &&
                            fieldErrors.salesReturnReason,
                        )}
                      >
                        <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                          Reason for Return <span className="text-rose-500">*</span>
                        </label>
                        <select
                          aria-label="Reason for Return"
                          value={salesReturnReason}
                          onChange={(e) => {
                            setTouchedFields((p) => ({
                              ...p,
                              salesReturnReason: true,
                            }));
                            setSalesReturnReason(
                              e.target.value as SalesReturnReasonCode | "",
                            );
                          }}
                          className={INPUT_BASE_CLS}
                        >
                          <option value="">Select reason...</option>
                          {SALES_RETURN_REASON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        {(touchedFields.salesReturnReason || submitAttempted) &&
                          fieldErrors.salesReturnReason && (
                            <p className="mt-1 text-[13px] text-rose-600">
                              {fieldErrors.salesReturnReason}
                            </p>
                          )}
                      </div>

                      {salesReturnDerived.hasResalableLine && branches.length > 1 && (
                        <div
                          className="sm:col-span-6"
                          data-field-error={Boolean(fieldErrors.salesReturnWarehouseId)}
                        >
                          <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                            Return to Warehouse <span className="text-rose-500">*</span>
                          </label>
                          <select
                            aria-label="Return to Warehouse"
                            value={salesReturnWarehouseId}
                            onChange={(e) => setSalesReturnWarehouseId(e.target.value)}
                            className={INPUT_BASE_CLS}
                          >
                            <option value="">Select warehouse...</option>
                            {branches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                          {submitAttempted && fieldErrors.salesReturnWarehouseId && (
                            <p className="mt-1 text-[13px] text-rose-600">
                              {fieldErrors.salesReturnWarehouseId}
                            </p>
                          )}
                        </div>
                      )}

                      {salesReturnReason === SalesReturnReasonCode.OTHER && (
                        <div
                          className="sm:col-span-12"
                          data-field-error={Boolean(fieldErrors.salesReturnRemarks)}
                        >
                          <div className="mb-1.5 flex items-center justify-between">
                            <label className="text-[14px] font-medium text-text-primary">
                              Remarks <span className="text-rose-500">*</span> (min 10 characters)
                            </label>
                            <span
                              className={`text-[12px] ${
                                salesReturnRemarks.trim().length < 10
                                  ? "text-amber-700"
                                  : "text-emerald-700"
                              }`}
                            >
                              {salesReturnRemarks.trim().length} / 10 min
                            </span>
                          </div>
                          <textarea
                            rows={2}
                            aria-label="Return Remarks"
                            value={salesReturnRemarks}
                            onChange={(e) => setSalesReturnRemarks(e.target.value)}
                            placeholder="Describe the reason for return (at least 10 characters)..."
                            className="w-full rounded-lg border border-border bg-surface p-3 text-[14px] text-text-primary"
                          />
                          {submitAttempted && fieldErrors.salesReturnRemarks && (
                            <p className="mt-1 text-[13px] text-rose-600">
                              {fieldErrors.salesReturnRemarks}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {invoiceType === InvoiceType.PROFORMA && (
                    <p className="mt-1.5 text-[13px] text-text-secondary">
                      {relatedInvoiceId ? (
                        <span className="inline-flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-300">
                          <span>
                            Loaded customer, items, and terms from source
                            document — review below before saving.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRelatedInvoiceSelect("")}
                            className="font-medium underline hover:no-underline"
                          >
                            Clear link
                          </button>
                        </span>
                      ) : (
                        "Optional: select an existing Quotation or Sales Order to copy its customer, items, and terms."
                      )}
                    </p>
                  )}
                </div>
              )}

              {invoiceType === InvoiceType.BILL_OF_SUPPLY && (
                <div className="mt-4 rounded-lg border border-border bg-surface-secondary/40 p-4 text-[13px] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-text-primary">
                      Bill of Supply — Seller GST Registration
                    </span>
                    <div className="w-72">
                      <SearchableSelect
                        aria-label="Seller GST Registration"
                        value={sellerRegistrationType}
                        onChange={(val) => {
                          const nextReg = val as
                            | "REGULAR"
                            | "COMPOSITION"
                            | "UNREGISTERED";
                          setSellerRegistrationType(nextReg);
                          setBlockedTaxablePrompt(
                            nextReg === "REGULAR" &&
                              items.some((i) => i.gstRate > 0),
                          );
                        }}
                        options={[
                          {
                            value: "REGULAR",
                            label: "GST Reg: Regular (Nil-rated only)",
                            group: "GST Registration",
                          },
                          {
                            value: "COMPOSITION",
                            label: "GST Reg: Composition",
                            group: "GST Registration",
                          },
                          {
                            value: "UNREGISTERED",
                            label: "GST Reg: Unregistered",
                            group: "GST Registration",
                          },
                        ]}
                      />
                    </div>
                  </div>
                  {blockedTaxablePrompt && (
                    <p className="text-[13px] font-medium text-rose-600">
                      Taxable products (GST &gt; 0%) are not allowed on Regular
                      Bill of Supply. Switch to Tax Invoice.
                    </p>
                  )}
                </div>
              )}

              {invoiceType === InvoiceType.RECURRING_INVOICE && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Recurrence Frequency
                    </label>
                    <SearchableSelect
                      value={recurrenceFrequency}
                      onChange={(val) =>
                        setRecurrenceFrequency(val as RecurrenceFrequency)
                      }
                      options={[
                        {
                          value: RecurrenceFrequency.WEEKLY,
                          label: "Weekly",
                          group: "Schedule",
                        },
                        {
                          value: RecurrenceFrequency.MONTHLY,
                          label: "Monthly",
                          group: "Schedule",
                        },
                        {
                          value: RecurrenceFrequency.QUARTERLY,
                          label: "Quarterly",
                          group: "Schedule",
                        },
                        {
                          value: RecurrenceFrequency.YEARLY,
                          label: "Yearly",
                          group: "Schedule",
                        },
                      ]}
                    />
                  </div>
                </div>
              )}

              {(invoiceType === InvoiceType.PROFORMA ||
                invoiceType === InvoiceType.SALES_ORDER) && (
                <div
                  className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-border bg-surface-secondary/30 p-4"
                  data-field-error={Boolean(requestedAdvanceInputError)}
                >
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Requested Advance
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={
                          requestedAdvanceMode === "percent"
                            ? requestedAdvancePercent
                            : requestedAdvance
                        }
                        onChange={(e) =>
                          requestedAdvanceMode === "percent"
                            ? setRequestedAdvancePercent(e.target.value)
                            : setRequestedAdvance(e.target.value)
                        }
                        className={INPUT_BASE_CLS}
                      />
                      <div
                        role="group"
                        aria-label="Requested Advance Unit"
                        className="inline-flex h-[44px] shrink-0 items-center rounded-lg border border-border bg-surface p-1 gap-0.5"
                      >
                        <button
                          type="button"
                          aria-pressed={requestedAdvanceMode === "amount"}
                          onClick={() => setRequestedAdvanceMode("amount")}
                          className={`h-[34px] rounded-md px-2.5 text-[14px] font-medium transition-colors ${
                            requestedAdvanceMode === "amount"
                              ? "bg-accent text-white shadow-sm"
                              : "text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          ₹
                        </button>
                        <button
                          type="button"
                          aria-pressed={requestedAdvanceMode === "percent"}
                          onClick={() => setRequestedAdvanceMode("percent")}
                          className={`h-[34px] rounded-md px-2.5 text-[14px] font-medium transition-colors ${
                            requestedAdvanceMode === "percent"
                              ? "bg-accent text-white shadow-sm"
                              : "text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          %
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 min-h-[20px]">
                      {requestedAdvanceInputError ? (
                        <p className="text-[13px] leading-5 text-rose-600">
                          {requestedAdvanceInputError}
                        </p>
                      ) : (
                        <p className="text-[13px] leading-5 text-text-secondary">
                          {requestedAdvanceMode === "percent" &&
                          resolvedRequestedAdvance > 0
                            ? `Equals ${formatInr(resolvedRequestedAdvance)} (optional, max 100%)`
                            : "Optional (leave 0 for no advance, max Grand Total)"}
                        </p>
                      )}
                    </div>
                  </div>
                  {invoiceType === InvoiceType.SALES_ORDER && (
                    <>
                      <div>
                        <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                          Salesperson
                        </label>
                        <input
                          type="text"
                          value={salesperson}
                          onChange={(e) => setSalesperson(e.target.value)}
                          placeholder="Optional"
                          className={INPUT_BASE_CLS}
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                          Delivery Method
                        </label>
                        <SearchableSelect
                          value={deliveryMethod}
                          onChange={(val) => setDeliveryMethod(val)}
                          options={[
                            {
                              value: "Pickup",
                              label: "Pickup",
                              group: "Fulfillment",
                            },
                            {
                              value: "Courier",
                              label: "Courier",
                              group: "Fulfillment",
                            },
                            {
                              value: "Company Transport",
                              label: "Company Transport",
                              group: "Fulfillment",
                            },
                          ]}
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              {invoiceType === InvoiceType.DELIVERY_CHALLAN && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-border bg-surface-secondary/30 p-4">
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Delivery Address <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={challanDeliveryAddress}
                      onChange={(e) =>
                        setChallanDeliveryAddress(e.target.value)
                      }
                      placeholder="Enter destination address"
                      className={INPUT_BASE_CLS}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Vehicle / E-Way Bill
                    </label>
                    <input
                      type="text"
                      value={vehicleNumber}
                      onChange={(e) => setVehicleNumber(e.target.value)}
                      placeholder="e.g. TN-01-AB-1234"
                      className={INPUT_BASE_CLS}
                    />
                  </div>
                </div>
              )}

              {creditNoteRemainingCheck && !creditNoteRemainingCheck.valid && (
                <div
                  role="alert"
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>{creditNoteRemainingCheck.error}</span>
                  </div>
                  {relatedInvoiceId && (
                    <Link
                      href={`/sales/${relatedInvoiceId}`}
                      className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[12px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Cancel Invoice instead →
                    </Link>
                  )}
                </div>
              )}
            </section>

            {/* CARD 2: CUSTOMER */}
            <section
              className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-5"
              data-field-error={Boolean(fieldErrors.customerId)}
            >
              <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    2
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Customer
                  </h2>
                </div>
                {!((docConfig.lockCustomerFromOriginalInvoice || isSalesReturnMode) && Boolean(relatedInvoiceId)) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<UserPlus className="w-4 h-4" />}
                    onClick={() => setShowNewCustomerModal(true)}
                  >
                    Add new customer
                  </Button>
                )}
              </div>

              {(docConfig.lockCustomerFromOriginalInvoice || isSalesReturnMode) && Boolean(relatedInvoiceId) ? (
                <div className="space-y-4">
                  {!selectedOriginalInvoice ? (
                    <div className="rounded-lg border border-dashed border-border bg-surface-secondary/20 px-4 py-6 text-center text-[14px] text-text-secondary">
                      Select an original posted tax invoice above to auto-fill customer and supply details.
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-lg border border-border bg-surface-secondary/30 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-[15px] font-semibold text-text-primary">
                            {selectedOriginalInvoice.customer?.name || "Customer"}
                          </div>
                          <div className="mt-0.5 text-[13px] text-text-secondary">
                            GSTIN:{" "}
                            <span className="font-mono font-medium text-text-primary">
                              {selectedOriginalInvoice.customer?.gstin || "Unregistered"}
                            </span>
                          </div>
                          {selectedOriginalInvoice.billingAddress && (
                            <div className="mt-0.5 text-[13px] text-text-secondary">
                              {selectedOriginalInvoice.billingAddress}
                            </div>
                          )}
                        </div>
                        <span className="inline-flex items-center rounded-full border border-border bg-surface px-3 py-1 text-[12px] font-medium text-text-primary">
                          Supply type:{" "}
                          {isInterState
                            ? "Inter-state (IGST)"
                            : "Intra-state (CGST+SGST)"}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 border-t border-border pt-3 md:grid-cols-4">
                        <div>
                          <div className="text-[12px] text-text-secondary">Invoice no.</div>
                          <div className="mt-0.5 font-mono text-[14px] font-semibold text-text-primary">
                            {selectedOriginalInvoice.invoiceNumber}
                          </div>
                        </div>
                        <div>
                          <div className="text-[12px] text-text-secondary">Invoice date</div>
                          <div className="mt-0.5 text-[14px] font-semibold text-text-primary">
                            {String(selectedOriginalInvoice.invoiceDate || "").slice(0, 10) || "—"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[12px] text-text-secondary">Invoice total</div>
                          <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-text-primary">
                            {formatInr(Number(selectedOriginalInvoice.grandTotal || 0))}
                          </div>
                        </div>
                        <div>
                          <div className="text-[12px] text-text-secondary">Amount outstanding</div>
                          <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-text-primary">
                            {formatInr(
                              Math.max(
                                0,
                                Number(selectedOriginalInvoice.grandTotal || 0) -
                                  Number(selectedOriginalInvoice.paidAmount || 0),
                              ),
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="min-w-0 md:col-span-8">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Select Customer <span className="text-rose-500">*</span>
                  </label>
                  <SearchableSelect
                    aria-label="Select Customer"
                    value={isWalkIn ? "__WALK_IN__" : customerId}
                    placeholder="Search by name, company, phone, or GSTIN..."
                    searchPlaceholder="Type name, company, phone, or GSTIN..."
                    emptyMessage={
                      customersLoading
                        ? "Searching customers..."
                        : "No matching customers found."
                    }
                    onSearchChange={setCustomerSearch}
                    onChange={(val) => {
                      setTouchedFields((p) => ({ ...p, customerId: true }));
                      if (val === "__WALK_IN__") {
                        void selectWalkInCustomer();
                        return;
                      }
                      const found =
                        customerOptions.find((c) => c.id === val) ||
                        customers.find((c) => c.id === val);
                      if (found) selectCustomer(found);
                    }}
                    options={[
                      {
                        value: "__WALK_IN__",
                        label: "Walk-in Customer",
                        sublabel: "Cash / retail counter customer",
                        group: "Quick Select",
                        keywords: "walkin walk-in cash retail",
                      },
                      ...customerOptions.map((c) => ({
                        value: c.id,
                        label: `${c.name}${c.companyName ? ` · ${c.companyName}` : ""}`,
                        sublabel: [
                          c.phone,
                          c.gstin,
                          c.billingAddress || c.billingStreet,
                          c.billingCity,
                          c.billingState,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                        group: "Customers",
                        keywords: `${c.name} ${c.companyName || ""} ${c.phone || ""} ${c.gstin || ""} ${c.billingAddress || c.billingStreet || ""} ${c.billingCity || ""} ${c.billingState || ""}`,
                      })),
                    ]}
                    footerAction={{
                      label: "Add new customer",
                      onClick: () => setShowNewCustomerModal(true),
                    }}
                  />

                  <div className="mt-1 h-5 overflow-hidden">
                    {(touchedFields.customerId || submitAttempted) &&
                      fieldErrors.customerId && (
                        <p
                          className="truncate text-[13px] leading-5 text-rose-600"
                          title={fieldErrors.customerId}
                        >
                          {fieldErrors.customerId}
                        </p>
                      )}
                  </div>
                </div>

                <div
                  className="min-w-0 md:col-span-4"
                  data-field-error={Boolean(
                    (touchedFields.placeOfSupplyCode || submitAttempted) &&
                    fieldErrors.placeOfSupplyCode,
                  )}
                >
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    State (Place of Supply){" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <SearchableSelect
                    aria-label="Place of Supply"
                    value={placeOfSupplyCode}
                    onChange={(val) => {
                      setTouchedFields((p) => ({
                        ...p,
                        placeOfSupplyCode: true,
                      }));
                      setPlaceOfSupplyCode(val);
                    }}
                    options={INDIAN_STATE_GROUPED_OPTIONS}
                    searchPlaceholder="Search state or code (e.g. 33)..."
                  />
                  <div className="h-5 overflow-hidden">
                    {(touchedFields.placeOfSupplyCode || submitAttempted) &&
                    fieldErrors.placeOfSupplyCode ? (
                      <p className="truncate text-[13px] leading-5 text-rose-600">
                        {fieldErrors.placeOfSupplyCode}
                      </p>
                    ) : (
                      <p className="truncate text-[13px] leading-5 text-text-secondary">
                        {isInterState
                          ? "Inter-state (IGST)"
                          : "Intra-state (CGST + SGST)"}
                      </p>
                    )}
                  </div>
                </div>

                <div
                  className="min-w-0 md:col-span-12"
                  data-field-error={Boolean(
                    (touchedFields.billingAddress || submitAttempted) &&
                    fieldErrors.billingAddress,
                  )}
                >
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Billing Address{" "}
                    {!isWalkIn && customerBillingAddresses.length > 0 && (
                      <span className="text-rose-500">*</span>
                    )}
                  </label>
                  <SearchableSelect
                    aria-label="Billing Address"
                    disabled={
                      !selectedCustomer || customerBillingAddresses.length === 0
                    }
                    value={String(billingAddressId || "")}
                    placeholder={
                      !selectedCustomer
                        ? "Select a customer first..."
                        : customerBillingAddresses.length === 0
                          ? "No saved billing address for this customer"
                          : "Search and choose a billing address..."
                    }
                    searchPlaceholder="Search billing address..."
                    emptyMessage="No matching billing address found."
                    onChange={(val) => {
                      const nextId = String(val || "");
                      setTouchedFields((p) => ({ ...p, billingAddress: true }));
                      setBillingAddressId(nextId);
                      const matched = customerBillingAddresses.find(
                        (a) => String(a.id) === nextId,
                      );
                      if (matched?.stateCode) {
                        setPlaceOfSupplyCode(matched.stateCode);
                      }
                      if (
                        matched?.label &&
                        !selectedCustomer?.shippingAddress
                      ) {
                        setShippingAddress(matched.label);
                      }
                    }}
                    options={customerBillingAddresses.map((addr, i) => ({
                      value: String(addr.id),
                      label: addr.label,
                      sublabel: addr.stateCode
                        ? INDIAN_STATES.find((s) => s.code === addr.stateCode)
                            ?.name
                        : undefined,
                      group:
                        customerBillingAddresses.length > 1
                          ? `Saved Addresses (${customerBillingAddresses.length})`
                          : "Billing Address",
                      keywords: `${addr.label} ${addr.stateCode || ""} ${i + 1}`,
                    }))}
                  />
                  <div className="mt-1 h-5 overflow-hidden">
                    {(touchedFields.billingAddress || submitAttempted) &&
                      fieldErrors.billingAddress && (
                        <p
                          className="truncate text-[13px] leading-5 text-rose-600"
                          title={fieldErrors.billingAddress}
                        >
                          {fieldErrors.billingAddress}
                        </p>
                      )}
                  </div>
                </div>
              </div>

              <div
                data-customer-info-strip
                className="grid min-h-[88px] grid-cols-2 gap-3 rounded-lg border border-border bg-surface-secondary/40 px-4 py-3 font-sans md:grid-cols-4"
              >
                <div className="min-w-0">
                  <div className="text-[13px] text-text-secondary">GSTIN</div>
                  <div
                    className={`mt-0.5 h-5 truncate text-[15px] font-semibold ${
                      selectedCustomer
                        ? "text-text-primary"
                        : "text-text-tertiary"
                    }`}
                  >
                    {selectedCustomer
                      ? selectedCustomer.gstin ||
                        (isWalkIn ? "Unregistered" : "—")
                      : "—"}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] text-text-secondary">
                    Payment terms
                  </div>
                  <div
                    className={`mt-0.5 h-5 truncate text-[15px] font-semibold ${
                      selectedCustomer
                        ? "text-text-primary"
                        : "text-text-tertiary"
                    }`}
                  >
                    {selectedCustomer
                      ? `${selectedCustomer.creditPeriodDays ?? 30} days`
                      : "—"}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] text-text-secondary">
                    Outstanding
                  </div>
                  <div
                    className={`mt-0.5 h-5 truncate text-[15px] font-semibold tabular-nums ${
                      !selectedCustomer
                        ? "text-text-tertiary"
                        : Number(selectedCustomer.outstandingBalance || 0) > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-text-primary"
                    }`}
                  >
                    {selectedCustomer
                      ? formatInr(
                          Number(selectedCustomer.outstandingBalance || 0),
                        )
                      : "—"}
                  </div>
                </div>
                <div className="relative min-w-0">
                  <div className="h-5 truncate pr-12 text-[13px] text-text-secondary">
                    Billing address
                  </div>
                  <div
                    className={`mt-0.5 h-9 overflow-hidden text-[15px] font-semibold leading-[18px] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] ${
                      selectedCustomer
                        ? "text-text-primary"
                        : "text-text-tertiary"
                    }`}
                    title={
                      selectedBillingAddressObj?.label ||
                      (customerBillingAddresses.length === 0
                        ? [
                            selectedCustomer?.billingAddress ||
                              selectedCustomer?.billingStreet,
                            selectedCustomer?.billingCity,
                            selectedCustomer?.billingState,
                            selectedCustomer?.billingPincode,
                          ]
                            .filter(Boolean)
                            .join(", ")
                        : "") ||
                      (selectedCustomer ? "—" : "")
                    }
                  >
                    {selectedCustomer
                      ? selectedBillingAddressObj?.label ||
                        (customerBillingAddresses.length === 0
                          ? [
                              selectedCustomer.billingAddress ||
                                selectedCustomer.billingStreet,
                              selectedCustomer.billingCity,
                              selectedCustomer.billingState,
                              selectedCustomer.billingPincode,
                            ]
                              .filter(Boolean)
                              .join(", ") || "—"
                          : "—")
                      : "—"}
                  </div>
                </div>
                <p
                  aria-live="polite"
                  className={`col-span-2 h-4 truncate text-[12px] leading-4 text-text-secondary md:col-span-4 ${
                    selectedCustomer ? "invisible" : ""
                  }`}
                >
                  {customerDetailsLoading
                    ? "Loading customer details..."
                    : "Select a customer to see their details"}
                </p>
              </div>
              </>
              )}
            </section>

            {/* CARD 3: ITEMS */}
            <section
              className="sales-items-container rounded-xl border border-border bg-surface p-4 shadow-sm space-y-5 xl:p-6"
              data-field-error={Boolean(fieldErrors.items)}
            >
              <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    3
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Items ({isDebitNoteMode ? debitDerivedCalculation.activeLineCount : isSalesReturnMode ? salesReturnDerived.activeCount : items.length})
                  </h2>
                </div>
              </div>

              {isSalesReturnMode ? (
                <SalesReturnItemsSection
                  hasOriginalInvoice={Boolean(relatedInvoiceId)}
                  items={salesReturnItems}
                  onChangeItems={setSalesReturnItems}
                  itemsError={fieldErrors.items}
                  showErrors={submitAttempted}
                />
              ) : isDebitNoteMode ? (
                <DebitNoteItemsSection
                  hasOriginalInvoice={Boolean(relatedInvoiceId)}
                  reason={debitNoteReason}
                  priceIncreaseRows={debitPriceIncreaseRows}
                  onChangePriceIncreaseRows={setDebitPriceIncreaseRows}
                  shortfallRows={debitShortfallRows}
                  onChangeShortfallRows={setDebitShortfallRows}
                  stockAlreadyMoved={debitStockAlreadyMoved}
                  onChangeStockAlreadyMoved={setDebitStockAlreadyMoved}
                  taxCorrectionRows={debitTaxCorrectionRows}
                  onChangeTaxCorrectionRows={setDebitTaxCorrectionRows}
                  chargeLines={debitChargeLines}
                  onChangeChargeLines={setDebitChargeLines}
                  availableAdditionalCharges={availableAdditionalCharges}
                  additionalChargesLoading={additionalChargesLoading}
                  additionalChargesError={additionalChargesError}
                  incomeAccounts={incomeAccounts}
                  otherIncomeAccountId={debitOtherIncomeAccountId}
                  onChangeOtherIncomeAccountId={setDebitOtherIncomeAccountId}
                  otherTaxable={debitOtherTaxable}
                  onChangeOtherTaxable={setDebitOtherTaxable}
                  otherGstRate={debitOtherGstRate}
                  onChangeOtherGstRate={setDebitOtherGstRate}
                  otherAmountInput={debitOtherAmountInput}
                  onChangeOtherAmountInput={setDebitOtherAmountInput}
                  otherRemarks={debitOtherRemarks}
                  onChangeOtherRemarks={setDebitOtherRemarks}
                  enableInventoryImpact={debitEnableInventoryImpact}
                  onChangeEnableInventoryImpact={setDebitEnableInventoryImpact}
                  itemsError={fieldErrors.items}
                  showErrors={submitAttempted}
                />
              ) : (
                <>
              {/* Search & Barcode row */}
              <div className="mb-5 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1 min-w-0" ref={productBoxRef}>
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
                  <input
                    type="text"
                    value={productSearch}
                    placeholder="Search products by name, SKU, or HSN..."
                    onFocus={() => setProductMenuOpen(true)}
                    onChange={(e) => {
                      setProductSearch(e.target.value);
                      setProductMenuOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && filteredProducts.length > 0) {
                        e.preventDefault();
                        addItem(
                          filteredProducts[0],
                          filteredProducts[0].variants?.[0],
                        );
                      } else if (e.key === "Escape") {
                        setProductMenuOpen(false);
                      }
                    }}
                    className={`${INPUT_BASE_CLS} pl-9`}
                  />
                  {productMenuOpen && (
                    <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-border bg-surface shadow-lg max-h-72 overflow-y-auto divide-y divide-border/60">
                      {filteredProducts.length === 0 ? (
                        <div className="px-4 py-3 text-[14px] text-text-secondary">
                          {masterLoading
                            ? "Loading products..."
                            : "No matching products."}
                        </div>
                      ) : (
                        filteredProducts.flatMap((prod) => {
                          const variants =
                            Array.isArray(prod.variants) &&
                            prod.variants.length > 0
                              ? prod.variants.filter(
                                  (v: any) => v.isActive !== false,
                                )
                              : [undefined];
                          const showVariantLabel = variants.length > 1;
                          return variants.map((v: any, vIdx: number) => {
                            const stock = Number(
                              showVariantLabel
                                ? (v?.totalStock ?? 0)
                                : (prod.totalStock ?? v?.totalStock ?? 0),
                            );
                            const price = getProductUnitPrice(prod, v);
                            const cat = prod.category?.name || "General";
                            const gstRate = Number(
                              v?.taxRate?.rate ?? prod.taxRate?.rate ?? 18,
                            );
                            const isInclusive = Boolean(
                              v?.isTaxInclusive ?? prod.isTaxInclusive,
                            );
                            const variantLabel =
                              showVariantLabel &&
                              v?.name &&
                              v.name !== "Standard"
                                ? ` — ${v.name}`
                                : "";
                            return (
                              <button
                                key={`${prod.id}-${v?.id || vIdx}`}
                                type="button"
                                onClick={() => addItem(prod, v)}
                                className="w-full px-4 py-2.5 text-left hover:bg-surface-secondary transition-colors flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <div className="truncate text-[15px] font-semibold text-text-primary">
                                    {prod.name}
                                    {variantLabel}
                                  </div>
                                  <div className="text-[13px] text-text-secondary">
                                    {[
                                      cat,
                                      v?.sku || prod.sku,
                                      prod.hsnCode ? `HSN ${prod.hsnCode}` : "",
                                      `GST ${gstRate}% (${isInclusive ? "Incl." : "Excl."})`,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="text-[14px] font-semibold tabular-nums text-text-primary">
                                    {formatInr(price)}
                                  </div>
                                  <div
                                    className={`text-[13px] tabular-nums ${
                                      stock <= 0
                                        ? "text-rose-600"
                                        : "text-text-secondary"
                                    }`}
                                  >
                                    In stock: {stock}
                                  </div>
                                </div>
                              </button>
                            );
                          });
                        })
                      )}
                    </div>
                  )}
                </div>

                <div
                  className={`flex items-center gap-2 w-full sm:w-[270px] shrink-0 ${
                    scanShaking ? "animate-pulse" : ""
                  }`}
                >
                  <input
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        scanBarcode();
                      }
                    }}
                    placeholder="Scan barcode or SKU"
                    className={INPUT_BASE_CLS}
                  />
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    title="Open camera scanner (F2)"
                    aria-label="Open camera barcode scanner"
                    className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-text-primary hover:bg-surface-secondary transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Empty state OR Items table */}
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-secondary/25 px-6 py-10 text-center">
                  <PackageOpen className="w-9 h-9 text-text-tertiary mb-2.5" />
                  <p className="text-[15px] font-medium text-text-primary">
                    No items yet. Search or scan a product above to add it.
                  </p>
                  <div className="mt-1.5 h-5 overflow-hidden">
                    {submitAttempted && fieldErrors.items && (
                      <p className="truncate text-[13px] font-medium leading-5 text-rose-600">
                        {fieldErrors.items}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  {/* Desktop shared grid header (>= 660px container width) */}
                  <div
                    className={`${
                      invoiceType === InvoiceType.CREDIT_NOTE
                        ? "sales-items-grid-credit"
                        : "sales-items-grid"
                    } border-b border-border pb-2.5 text-[13px] font-semibold text-text-secondary`}
                  >
                    <div className="min-w-0 text-left">Item</div>
                    {invoiceType === InvoiceType.CREDIT_NOTE && (
                      <div className="min-w-0 pr-1 text-right">Orig Qty</div>
                    )}
                    <div className="min-w-0 pr-[42px] text-right">
                      {invoiceType === InvoiceType.CREDIT_NOTE
                        ? "Credit Qty"
                        : "Qty"}
                    </div>
                    <div className="min-w-0 pr-2 text-right">Rate (₹)</div>
                    <div className="min-w-0 pr-2 text-right">Disc %</div>
                    <div className="min-w-0 text-right">GST %</div>
                    <div className="min-w-0 text-right leading-tight">
                      <div>Total</div>
                      <div className="text-[13px] font-normal text-text-tertiary">
                        incl. GST
                      </div>
                    </div>
                    <div className="min-w-0" />
                  </div>

                  {/* Rows (Container-queried grid >= 660px, stacked cards < 660px) */}
                  <div className="divide-y divide-border/70">
                    {items.map((item, idx) => {
                      const isCreditQtyMode =
                        invoiceType === InvoiceType.CREDIT_NOTE;
                      const maxCreditQty = isCreditQtyMode
                        ? (item.remainingQty ?? item.orderedQty)
                        : undefined;
                      const creditQtyExceeded =
                        isCreditQtyMode &&
                        maxCreditQty !== undefined &&
                        item.quantity > maxCreditQty + 0.0001;
                      const calcItem = gstCalculation.items[idx];
                      const lineAmount =
                        calcItem?.totalAmount ?? item.quantity * item.unitPrice;
                      const stockExceeded =
                        isStockOutDoc &&
                        item.availableStock !== undefined &&
                        item.quantity > item.availableStock;
                      const stockNear =
                        !stockExceeded &&
                        isStockOutDoc &&
                        item.availableStock !== undefined &&
                        item.availableStock > 0 &&
                        (item.availableStock - item.quantity <= 2 ||
                          item.quantity >= item.availableStock * 0.8);
                      const rateInvalid =
                        invoiceType !== InvoiceType.DELIVERY_CHALLAN &&
                        invoiceType !== InvoiceType.DEBIT_NOTE &&
                        (!isCreditQtyMode || item.quantity > 0) &&
                        item.unitPrice <= 0 &&
                        (touchedFields[`rate-${idx}`] || submitAttempted);

                      return (
                        <div
                          key={`${item.variantId}-${idx}`}
                          className="flex min-h-[88px] items-center py-3"
                        >
                          {/* Desktop row (>= 760px container width) */}
                          <div
                            className={`${
                              isCreditQtyMode
                                ? "sales-items-grid-credit"
                                : "sales-items-grid"
                            } min-h-[64px] w-full`}
                          >
                            <div className="flex min-w-0 flex-col justify-center pr-1">
                              <div
                                className="text-[15px] font-semibold text-text-primary leading-snug line-clamp-2"
                                title={item.name}
                              >
                                {item.name}
                              </div>
                              <div className="mt-0.5 truncate text-[13px] text-text-secondary">
                                {[
                                  item.sku,
                                  item.hsnCode ? `HSN ${item.hsnCode}` : "",
                                  getEffectiveGstRate(item) > 0
                                    ? item.isTaxInclusive
                                      ? "Incl. GST"
                                      : "Excl. GST"
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ") || "—"}
                              </div>
                              {item.availableStock !== undefined && (
                                <div className="mt-1 h-6 overflow-hidden">
                                  <span
                                    title={`In stock: ${item.availableStock}${stockExceeded ? " — exceeds stock" : ""}`}
                                    className={`inline-flex h-6 max-w-full items-center truncate whitespace-nowrap rounded px-2 text-[13px] font-medium tabular-nums ${
                                      stockExceeded
                                        ? "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                                        : stockNear
                                          ? "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                          : "bg-surface-secondary text-text-secondary"
                                    }`}
                                  >
                                    In stock: {item.availableStock}
                                    {stockExceeded ? " — exceeds stock" : ""}
                                  </span>
                                </div>
                              )}
                            </div>

                            {isCreditQtyMode && (
                              <div className="min-w-0 pr-1 text-right">
                                <div className="text-[14px] font-semibold tabular-nums text-text-primary">
                                  {item.orderedQty ?? item.quantity}{" "}
                                  <span className="text-[12px] font-normal text-text-secondary">
                                    {item.unitName || "PCS"}
                                  </span>
                                </div>
                                {item.prevDeliveredQty !== undefined &&
                                  item.prevDeliveredQty > 0 && (
                                    <div className="text-[11px] tabular-nums text-text-secondary">
                                      Avail: {item.remainingQty ?? 0}
                                    </div>
                                  )}
                                <div className="text-[11px] tabular-nums text-emerald-700">
                                  Rem:{" "}
                                  {roundQuantity(
                                    Math.max(
                                      0,
                                      (item.remainingQty ??
                                        item.orderedQty ??
                                        item.quantity) - item.quantity,
                                    ),
                                    3,
                                  )}
                                </div>
                              </div>
                            )}

                            <div className="min-w-0">
                              <div
                                className={`${SALES_ITEM_QUANTITY_INPUT_WRAPPER_CLS} ${
                                  creditQtyExceeded ? "border-rose-500 bg-rose-50/40" : ""
                                }`}
                              >
                                <input
                                  ref={(el) => {
                                    qtyInputRefs.current[idx] = el;
                                  }}
                                  aria-label={`${isCreditQtyMode ? "Credit quantity" : "Quantity"} for ${item.name}`}
                                  type="text"
                                  inputMode="decimal"
                                  value={item.quantityInput}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const parsed = parseNumericInput(raw);
                                    if (
                                      isCreditQtyMode &&
                                      maxCreditQty !== undefined &&
                                      Number.isFinite(parsed) &&
                                      parsed > maxCreditQty
                                    ) {
                                      updateLine(idx, {
                                        quantityInput: String(maxCreditQty),
                                      });
                                      return;
                                    }
                                    updateLine(idx, {
                                      quantityInput: raw,
                                    });
                                  }}
                                  className={SALES_ITEM_INPUT_CLS}
                                />
                                <span
                                  title={item.unitName || "PCS"}
                                  className="w-12 flex-none whitespace-nowrap text-right text-[13px] text-text-secondary"
                                >
                                  {item.unitName || "PCS"}
                                </span>
                              </div>
                            </div>

                            <div className="min-w-0">
                              <div
                                className={`${SALES_ITEM_INPUT_WRAPPER_CLS} ${
                                  rateInvalid ? "border-rose-500" : ""
                                }`}
                              >
                                <input
                                  aria-label={`Rate for ${item.name}`}
                                  aria-invalid={rateInvalid}
                                  aria-describedby={
                                    rateInvalid
                                      ? `rate-error-${idx}`
                                      : undefined
                                  }
                                  type="text"
                                  inputMode="decimal"
                                  value={item.unitPriceInput}
                                  onBlur={() =>
                                    setTouchedFields((p) => ({
                                      ...p,
                                      [`rate-${idx}`]: true,
                                    }))
                                  }
                                  onChange={(e) =>
                                    updateLine(idx, {
                                      unitPriceInput: e.target.value,
                                    })
                                  }
                                  className={SALES_ITEM_INPUT_CLS}
                                />
                                {rateInvalid && (
                                  <p
                                    id={`rate-error-${idx}`}
                                    className="absolute left-0 top-[calc(100%+2px)] z-10 h-5 whitespace-nowrap rounded bg-surface px-1 text-[13px] leading-5 text-rose-600"
                                  >
                                    Rate &gt; 0
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="min-w-0">
                              <div className={SALES_ITEM_INPUT_WRAPPER_CLS}>
                                <input
                                  aria-label={`Discount percentage for ${item.name}`}
                                  type="text"
                                  inputMode="decimal"
                                  value={item.discountPercentInput}
                                  onChange={(e) =>
                                    updateLine(idx, {
                                      discountPercentInput: e.target.value,
                                    })
                                  }
                                  className={SALES_ITEM_INPUT_CLS}
                                />
                              </div>
                            </div>

                            <div className="min-w-0 flex h-[44px] items-center justify-end text-[14px] tabular-nums text-text-secondary whitespace-nowrap">
                              {getEffectiveGstRate(item)}%
                            </div>

                            <div className="min-w-0 flex h-[44px] items-center justify-end text-[15px] font-semibold tabular-nums text-text-primary whitespace-nowrap">
                              {formatInr(lineAmount)}
                            </div>

                            <div className="min-w-0 flex h-[44px] items-center justify-center">
                              <button
                                type="button"
                                onClick={() => removeItem(idx)}
                                aria-label={`Remove ${item.name}`}
                                className="flex h-[40px] w-[40px] items-center justify-center rounded-lg text-text-secondary hover:bg-rose-50 hover:text-rose-600 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Stacked card (< 760px container width) */}
                          <div className="sales-items-stacked rounded-lg border border-border bg-surface-secondary/20 p-3.5 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[15px] font-semibold text-text-primary">
                                  {item.name}
                                </div>
                                <div className="text-[13px] text-text-secondary">
                                  {[
                                    item.sku,
                                    item.hsnCode ? `HSN ${item.hsnCode}` : "",
                                    getEffectiveGstRate(item) > 0
                                      ? item.isTaxInclusive
                                        ? "Incl. GST"
                                        : "Excl. GST"
                                      : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" · ") || "—"}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeItem(idx)}
                                aria-label={`Remove ${item.name}`}
                                className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="mb-1 block text-[13px] font-medium text-text-secondary">
                                  {isCreditQtyMode
                                    ? `Credit Qty (Orig: ${item.orderedQty ?? item.quantity} ${item.unitName || "PCS"})`
                                    : `Qty (${item.unitName || "PCS"})`}
                                </label>
                                <div
                                  className={`${SALES_ITEM_QUANTITY_INPUT_WRAPPER_CLS} ${
                                    creditQtyExceeded ? "border-rose-500 bg-rose-50/40" : ""
                                  }`}
                                >
                                  <input
                                    aria-label={`${isCreditQtyMode ? "Credit quantity" : "Quantity"} for ${item.name}`}
                                    type="text"
                                    inputMode="decimal"
                                    value={item.quantityInput}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      const parsed = parseNumericInput(raw);
                                      if (
                                        isCreditQtyMode &&
                                        maxCreditQty !== undefined &&
                                        Number.isFinite(parsed) &&
                                        parsed > maxCreditQty
                                      ) {
                                        updateLine(idx, {
                                          quantityInput: String(maxCreditQty),
                                        });
                                        return;
                                      }
                                      updateLine(idx, {
                                        quantityInput: raw,
                                      });
                                    }}
                                    className={SALES_ITEM_INPUT_CLS}
                                  />
                                  <span
                                    title={item.unitName || "PCS"}
                                    className="w-12 flex-none whitespace-nowrap text-right text-[13px] text-text-secondary"
                                  >
                                    {item.unitName || "PCS"}
                                  </span>
                                </div>
                              </div>
                              <div>
                                <label className="mb-1 block text-[13px] font-medium text-text-secondary">
                                  Rate (₹)
                                </label>
                                <div className={SALES_ITEM_INPUT_WRAPPER_CLS}>
                                  <input
                                    aria-label={`Rate for ${item.name}`}
                                    type="text"
                                    inputMode="decimal"
                                    value={item.unitPriceInput}
                                    onChange={(e) =>
                                      updateLine(idx, {
                                        unitPriceInput: e.target.value,
                                      })
                                    }
                                    className={SALES_ITEM_INPUT_CLS}
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="mb-1 block text-[13px] font-medium text-text-secondary">
                                  Disc %
                                </label>
                                <div className={SALES_ITEM_INPUT_WRAPPER_CLS}>
                                  <input
                                    aria-label={`Discount percentage for ${item.name}`}
                                    type="text"
                                    inputMode="decimal"
                                    value={item.discountPercentInput}
                                    onChange={(e) =>
                                      updateLine(idx, {
                                        discountPercentInput: e.target.value,
                                      })
                                    }
                                    className={SALES_ITEM_INPUT_CLS}
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="mb-1 block text-[13px] font-medium text-text-secondary">
                                  GST %
                                </label>
                                <div className="flex h-[44px] items-center justify-end rounded-lg border border-border bg-surface-secondary/40 px-3 text-[15px] tabular-nums text-text-secondary">
                                  {getEffectiveGstRate(item)}%
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-1 text-[14px]">
                              <span
                                title={
                                  item.availableStock !== undefined
                                    ? `In stock: ${item.availableStock}${stockExceeded ? " (exceeds)" : ""}`
                                    : undefined
                                }
                                className={`h-5 min-w-0 max-w-[45%] truncate whitespace-nowrap text-[13px] font-medium tabular-nums ${
                                  stockExceeded
                                    ? "text-rose-600"
                                    : stockNear
                                      ? "text-amber-600"
                                      : "text-text-secondary"
                                }`}
                              >
                                {item.availableStock !== undefined
                                  ? `In stock: ${item.availableStock}${stockExceeded ? " (exceeds)" : ""}`
                                  : ""}
                              </span>
                              <span className="shrink-0 whitespace-nowrap text-[15px] font-semibold tabular-nums text-text-primary">
                                Total (incl. GST): {formatInr(lineAmount)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {creditNoteRemainingCheck && !creditNoteRemainingCheck.valid && (
                <div
                  role="alert"
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>{creditNoteRemainingCheck.error}</span>
                  </div>
                  {relatedInvoiceId && (
                    <Link
                      href={`/sales/${relatedInvoiceId}`}
                      className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[12px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Cancel Invoice instead →
                    </Link>
                  )}
                </div>
              )}
              </>
              )}
            </section>

            {/* CARD 4: DISCOUNT AND CHARGES (collapsible) */}
            {docConfig.showDiscountAndChargesSection && (
            <DiscountChargesCard
              step={4}
              expanded={discountOpen}
              onExpandedChange={setDiscountOpen}
              discountValue={
                invoiceDiscountInputMode === "percent"
                  ? invoiceDiscountPercentInput
                  : invoiceDiscountAmountInput
              }
              discountUnit={
                invoiceDiscountInputMode === "percent" ? "PERCENT" : "AMOUNT"
              }
              onDiscountValueChange={(value) => {
                if (invoiceDiscountInputMode === "percent") {
                  setInvoiceDiscountPercentInput(value);
                  setInvoiceDiscountPercent(parseNumericInput(value));
                } else {
                  setInvoiceDiscountAmountInput(value);
                  setInvoiceDiscount(Math.max(0, parseNumericInput(value)));
                }
              }}
              onDiscountUnitChange={(unit) => {
                if (unit === "PERCENT") {
                  if (invoiceDiscountInputMode === "percent") return;
                  const percent =
                    invoiceDiscountableBase > 0
                      ? (invoiceDiscount / invoiceDiscountableBase) * 100
                      : 0;
                  setInvoiceDiscountPercent(percent);
                  setInvoiceDiscountPercentInput(formatNumericInput(percent));
                  setInvoiceDiscountInputMode("percent");
                  return;
                }
                if (invoiceDiscountInputMode === "amount") return;
                const amount =
                  (invoiceDiscountableBase * invoiceDiscountPercent) / 100;
                setInvoiceDiscount(amount);
                setInvoiceDiscountAmountInput(formatNumericInput(amount));
                setInvoiceDiscountInputMode("amount");
              }}
              onDiscountBlur={() => setDiscountTouched(true)}
              discountError={discountValidationError}
              discountHelper={
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span>Applied on the subtotal before tax</span>
                  {discountHasInput && (
                    <span className="font-sans tabular-nums">
                      = {formatInr(appliedInvoiceDiscount)}
                    </span>
                  )}
                </div>
              }
              collapsedHint={
                appliedInvoiceDiscount > 0 || additionalChargesTotal > 0
                  ? [
                      appliedInvoiceDiscount > 0
                        ? `Disc −${formatInr(appliedInvoiceDiscount)}`
                        : "",
                      additionalChargesTotal > 0
                        ? `Charges +${formatInr(additionalChargesTotal)}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "No discount or charges added"
              }
              addChargeDisabled={
                additionalChargesLoading ||
                Boolean(additionalChargesError) ||
                availableAdditionalCharges.length === 0
              }
              chargeNotice={
                additionalChargesError ? (
                  <p className="text-[13px] text-rose-600" role="alert">
                    Unable to load additional charges: {additionalChargesError}
                  </p>
                ) : additionalChargesLoading ? (
                  <p className="text-[13px] text-text-tertiary">
                    Loading additional charges...
                  </p>
                ) : availableAdditionalCharges.length === 0 ? (
                  <p className="text-[13px] text-text-tertiary">
                    No active additional charges are configured. Add them in
                    Settings &gt; Customization.
                  </p>
                ) : null
              }
              onAddCharge={() =>
                setCharges((current) => [
                  ...current,
                  {
                    name: availableAdditionalCharges[0] || "",
                    amount: "",
                    gstRate: 0,
                  },
                ])
              }
              chargeRows={charges.map((charge, index) => {
                const updateCharge = (changes: Partial<SalesExtraCharge>) =>
                  setCharges((current) =>
                    current.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, ...changes } : item,
                    ),
                  );
                const chargeOptions = [
                  ...(charge.name &&
                  !availableAdditionalCharges.includes(charge.name)
                    ? [{ value: charge.name, label: charge.name }]
                    : []),
                  ...availableAdditionalCharges.map((name) => ({
                    value: name,
                    label: name,
                  })),
                ];
                const typeControl = (
                  <SearchableSelect
                    id={`charge-type-${index}`}
                    aria-label={`Charge type ${index + 1}`}
                    value={charge.name}
                    placeholder="Select charge type..."
                    searchPlaceholder="Search additional charges..."
                    onChange={(name) => updateCharge({ name })}
                    options={chargeOptions}
                    disabled={
                      additionalChargesLoading ||
                      Boolean(additionalChargesError) ||
                      availableAdditionalCharges.length === 0
                    }
                    className="h-[44px] min-h-[44px] w-full rounded-lg text-md"
                  />
                );
                const amountControl = (
                  <div
                    data-charge-amount-wrapper={index}
                    className="flex h-[44px] w-full min-w-0 items-center rounded-lg border border-border bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/40"
                  >
                    <span className="shrink-0 pl-3 text-[15px] text-text-secondary">
                      ₹
                    </span>
                    <input
                      id={`charge-amount-${index}`}
                      aria-label={`Charge amount ${index + 1}`}
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={charge.amount}
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={(event) =>
                        updateCharge({
                          amount: sanitizeDecimalInput(event.target.value),
                        })
                      }
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          index === charges.length - 1
                        ) {
                          event.preventDefault();
                          setCharges((current) => [
                            ...current,
                            {
                              name: availableAdditionalCharges[0] || "",
                              amount: "",
                              gstRate: 0,
                            },
                          ]);
                        }
                      }}
                      className="h-full min-w-0 flex-1 border-0 bg-transparent pl-1 pr-3 text-right font-sans tabular-nums text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-0"
                    />
                  </div>
                );
                const gstControl = (
                  <select
                    id={`charge-gst-rate-${index}`}
                    aria-label={`GST rate for charge ${index + 1}`}
                    value={String(charge.gstRate || 0)}
                    onChange={(event) =>
                      updateCharge({ gstRate: Number(event.target.value) })
                    }
                    className="h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-md text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  >
                    {ALLOWED_GST_RATES.map((rate) => (
                      <option key={rate} value={rate}>
                        GST {rate}%
                      </option>
                    ))}
                  </select>
                );
                return (
                  <BillChargeRow
                    key={index}
                    typeControl={typeControl}
                    amountControl={amountControl}
                    gstControl={gstControl}
                    onRemove={() =>
                      setCharges((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index),
                      )
                    }
                    removeLabel={`Remove charge ${index + 1}`}
                  />
                );
              })}
              showNotes={false}
            />
            )}
            {/* CARD 5: PAYMENT */}
            {docConfig.showPaymentSection && (
            <section
              className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-5"
              data-field-error={Boolean(fieldErrors.payment)}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    5
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Payment
                  </h2>
                </div>
                {hasPaymentCollection && (
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-[13px] font-semibold ${
                      paymentStatusLabel === "Paid"
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                        : paymentStatusLabel === "Partial"
                          ? "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                          : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {paymentStatusLabel}
                  </span>
                )}
              </div>

              {!hasPaymentCollection ? (
                <div className="space-y-2">
                  <p className="text-[14px] text-text-secondary">
                    {invoiceType === InvoiceType.QUOTATION
                      ? "Payment is not applicable for quotations — payment is recorded when converting to an invoice."
                      : invoiceType === InvoiceType.PROFORMA
                        ? resolvedRequestedAdvance > 0
                          ? `Requested advance of ${formatInr(resolvedRequestedAdvance)} will be tracked once saved. Record the advance payment after saving, or collect the full balance when converting to a Tax Invoice.`
                          : "No advance requested — payment collection is recorded when converting to the final invoice."
                        : "Payment collection is recorded when converting or issuing the final invoice."}
                  </p>
                  {invoiceType === InvoiceType.PROFORMA && isEditing && (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-secondary/40 px-3 py-1.5 text-[13px]">
                      <span className="text-text-secondary">
                        Advance Received:
                      </span>
                      <span className="font-semibold tabular-nums text-text-primary">
                        {formatInr(amountReceived)}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Payment Mode{" "}
                      <span
                        className={
                          amountReceived > 0 ? "text-rose-500" : "invisible"
                        }
                      >
                        *
                      </span>
                    </label>
                    <div
                      role="group"
                      aria-label="Payment Mode"
                      className="flex flex-wrap w-full sm:w-fit rounded-lg border border-border bg-surface-secondary/50 p-1 gap-1"
                    >
                      {PAYMENT_MODE_BUTTONS.map((m) => {
                        const active = paymentMode === m.value;
                        return (
                          <button
                            key={m.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setPaymentMode(m.value);
                              if (m.value === "CREDIT") {
                                setPaymentAmountManuallyChanged(true);
                                setAmountReceivedInput("0");
                              }
                            }}
                            className={`min-h-[36px] flex-1 sm:flex-initial rounded-md px-3.5 py-1.5 text-[14px] font-medium whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40 ${
                              active
                                ? "bg-accent text-white shadow-sm"
                                : "text-text-primary hover:bg-surface"
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                    <div className="sm:col-span-4">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                        Amount Received (₹)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={paymentMode === "CREDIT"}
                        value={amountReceivedInput}
                        onChange={(e) => {
                          setPaymentAmountManuallyChanged(true);
                          setAmountReceivedInput(e.target.value);
                        }}
                        placeholder="0.00"
                        className={`${INPUT_BASE_CLS} tabular-nums text-right ${
                          paymentMode === "CREDIT"
                            ? "bg-surface-secondary/60 text-text-secondary cursor-not-allowed"
                            : ""
                        }`}
                      />
                    </div>

                    <div
                      className={`sm:col-span-5 ${
                        showPaymentReference
                          ? ""
                          : "invisible pointer-events-none"
                      }`}
                      aria-hidden={!showPaymentReference}
                    >
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                        {getPaymentReferenceMeta(paymentMode).label}
                      </label>
                      <input
                        type="text"
                        disabled={!showPaymentReference}
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder={
                          getPaymentReferenceMeta(paymentMode).placeholder
                        }
                        className={INPUT_BASE_CLS}
                      />
                    </div>

                    <div className="sm:col-span-3 flex items-center justify-start sm:justify-end">
                      <Button
                        type="button"
                        variant="secondary"
                        className="h-[44px] w-full sm:w-auto"
                        onClick={() => {
                          if (paymentMode === "CREDIT")
                            setPaymentMode(PaymentMode.CASH);
                          setPaymentAmountManuallyChanged(false);
                          setAmountReceivedInput(grandTotal.toFixed(2));
                        }}
                      >
                        Mark as fully paid
                      </Button>
                    </div>
                  </div>

                  <div className="h-5 overflow-hidden">
                    {fieldErrors.payment && (
                      <p className="flex truncate items-center gap-1.5 text-[13px] leading-5 text-rose-600">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        {fieldErrors.payment}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {creditNoteRemainingCheck && !creditNoteRemainingCheck.valid && (
                <div
                  role="alert"
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>{creditNoteRemainingCheck.error}</span>
                  </div>
                  {relatedInvoiceId && (
                    <Link
                      href={`/sales/${relatedInvoiceId}`}
                      className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[12px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Cancel Invoice instead →
                    </Link>
                  )}
                </div>
              )}
            </section>
            )}

            {/* CARD 6: TERMS AND CONDITIONS (collapsible) */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm">
              <button
                type="button"
                aria-expanded={notesOpen}
                onClick={() => setNotesOpen((open) => !open)}
                className="flex w-full items-center justify-between gap-3 rounded-lg text-left focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    6
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Terms &amp; Conditions
                  </h2>
                </div>
                <div className="flex items-center gap-3 text-[13px] text-text-secondary">
                  {!notesOpen && (
                    <span>
                      {terms.trim() ? "Terms added" : "No terms added"}
                    </span>
                  )}
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform ${
                      notesOpen ? "rotate-180" : ""
                    }`}
                  />
                  {invoiceType === InvoiceType.PROFORMA && (
                    <p className="mt-1.5 text-[13px] text-text-secondary">
                      {relatedInvoiceId ? (
                        <span className="inline-flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-300">
                          <span>
                            Loaded customer, items, and terms from source
                            document — review below before saving.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRelatedInvoiceSelect("")}
                            className="font-medium underline hover:no-underline"
                          >
                            Clear link
                          </button>
                        </span>
                      ) : (
                        "Optional: select an existing Quotation or Sales Order to copy its customer, items, and terms."
                      )}
                    </p>
                  )}
                </div>
              </button>
              {notesOpen && (
                <div className="mt-5 border-t border-border pt-5">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Terms &amp; Conditions
                  </label>
                  <textarea
                    rows={3}
                    value={terms}
                    onChange={(event) => setTerms(event.target.value)}
                    placeholder="Goods once sold will not be taken back..."
                    className="w-full rounded-lg border border-border bg-surface p-3 text-[15px] text-text-primary placeholder:text-text-tertiary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  {invoiceType === InvoiceType.PROFORMA && (
                    <p className="mt-1.5 text-[13px] text-text-secondary">
                      {relatedInvoiceId ? (
                        <span className="inline-flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-300">
                          <span>
                            Loaded customer, items, and terms from source
                            document — review below before saving.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRelatedInvoiceSelect("")}
                            className="font-medium underline hover:no-underline"
                          >
                            Clear link
                          </button>
                        </span>
                      ) : (
                        "Optional: select an existing Quotation or Sales Order to copy its customer, items, and terms."
                      )}
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: STICKY SUMMARY */}
          <SalesSummaryCard
            invoiceType={invoiceType}
            isEditingDraft={isEditing}
            subtotal={subtotal}
            discountAmount={totalDiscount}
            taxableAmount={totalTaxable}
            cgstAmount={totalCgst}
            sgstAmount={totalSgst}
            igstAmount={totalIgst}
            taxRateLabels={taxRateLabels}
            isInterState={isInterState}
            pricesIncludeTax={allItemsTaxInclusive}
            items={gstCalculation.items.map((item) => ({
              id: item.id,
              name: item.name,
              taxableValue: item.taxableValue,
              gstRate: item.gstRate,
              cgstRate: item.cgstRate,
              cgstAmount: item.cgstAmount,
              sgstRate: item.sgstRate,
              sgstAmount: item.sgstAmount,
              igstRate: item.igstRate,
              igstAmount: item.igstAmount,
              totalAmount: item.totalAmount,
            }))}
            additionalCharges={additionalChargesTotal}
            charges={activeChargeRows.map((charge) => ({
              name: charge.name,
              amount: charge.amount,
              gstRate: charge.gstRate,
              gstAmount: previewSellerRegistered
                ? Number(
                    (
                      (Number(charge.amount || 0) *
                        Number(charge.gstRate || 0)) /
                      100
                    ).toFixed(2),
                  )
                : 0,
            }))}
            roundOffAmount={roundOffAmount}
            grandTotal={grandTotal}
            requestedAdvance={
              invoiceType === InvoiceType.PROFORMA ||
              invoiceType === InvoiceType.SALES_ORDER
                ? resolvedRequestedAdvance
                : 0
            }
            amountReceived={amountReceived}
            balanceDue={balanceDue}
            submitting={submitting}
            canSaveDraft={canSaveDraft}
            primaryDisabled={debitPrimaryDisabled || salesReturnPrimaryDisabled}
            primaryButtonLabelOverride={docConfig.primaryButtonLabel}
            saveAndPrintLabelOverride={docConfig.saveAndPrintLabel}
            customerCurrentOutstanding={Number(
              selectedOriginalInvoice?.customer?.outstandingBalance ??
                selectedCustomer?.outstandingBalance ??
                0,
            )}
            onCreatePrimary={() => handleSubmit(false, false)}
            onSaveDraft={() => handleSubmit(true, false)}
            onSaveAndPrint={() => handleSubmit(false, true)}
            onCancel={handleLeave}
          />
        </div>
      </div>

      {/* MOBILE / TABLET STICKY BOTTOM BAR (< 1024px) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3 shadow-lg">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3">
          <div>
            <div className="text-[13px] text-text-secondary">Grand Total</div>
            <div className="font-heading text-lg font-bold tabular-nums text-text-primary">
              {formatInr(grandTotal)}
            </div>
          </div>
          <Button
            type="button"
            variant="primary"
            className="h-[44px] px-5 text-[15px] font-medium"
            loading={submitting}
            onClick={() => handleSubmit(false, false)}
          >
            {getPrimaryButtonLabel(invoiceType, isEditing)}
          </Button>
        </div>
      </div>

      {/* Quick Add Customer Modal */}
      <Modal
        isOpen={showNewCustomerModal}
        onClose={() => setShowNewCustomerModal(false)}
        title="Add New Customer"
        description="Create a customer and select them immediately for this document."
        maxWidth="md"
      >
        <form onSubmit={handleCreateQuickCustomer} className="space-y-4">
          <Input
            label="Customer Name *"
            value={newCustName}
            onChange={(e) => setNewCustName(e.target.value)}
            placeholder="e.g. Kavitha Silks"
            required
          />
          <Input
            label="Phone Number (10 digits) *"
            value={newCustPhone}
            onChange={(e) =>
              setNewCustPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
            }
            placeholder="9876543210"
            required
          />
          <Input
            label="Company Name"
            value={newCustCompany}
            onChange={(e) => setNewCustCompany(e.target.value)}
            placeholder="Optional"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="GSTIN"
              value={newCustGstin}
              onChange={(e) =>
                setNewCustGstin(e.target.value.toUpperCase().slice(0, 15))
              }
              placeholder="15-char GSTIN (optional)"
            />
            <div>
              <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                State
              </label>
              <SearchableSelect
                aria-label="Customer State"
                value={newCustStateCode}
                onChange={(val) => setNewCustStateCode(val)}
                options={INDIAN_STATE_GROUPED_OPTIONS}
                searchPlaceholder="Search state or code..."
              />
            </div>
          </div>
          <Input
            label="Billing Address"
            value={newCustAddress}
            onChange={(e) => setNewCustAddress(e.target.value)}
            placeholder="Street, City, Pincode"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowNewCustomerModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={creatingCustomer}>
              Save & Select
            </Button>
          </div>
        </form>
      </Modal>

      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => scanBarcode(code)}
        onError={(message) =>
          toast({
            type: "warning",
            title: "Camera scanner unavailable",
            message,
          })
        }
      />
    </div>
  );
}
