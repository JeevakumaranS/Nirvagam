"use client";

import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { BarcodeScannerModal } from "@/components/pos/BarcodeScannerModal";
import { playPosBeep } from "@/services/pos/hardware";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { Select } from "@/components/ui/select";
import {
  DateRangeCalendar,
  DateRangeValue,
} from "@/components/ui/date-range-calendar";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableEmptyState,
} from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import {
  InvoiceType,
  PaymentMode,
  RecurrenceFrequency,
  calculateGstInvoice,
} from "@nirvagam/shared";
import {
  ArrowRightLeft,
  Camera,
  ChevronDown,
  ChevronRight,
  CheckCircle,
  Copy,
  CreditCard,
  FileText,
  Pencil,
  Plus,
  Power,
  Repeat,
  Search,
  RefreshCw,
  Truck,
  XCircle,
  Trash2,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth-context";
import {
  INDIAN_STATES,
  amountInWordsINR,
  validateCustomerGstin,
} from "@/lib/indian-states";
import { TaxInvoicePdfModal } from "@/components/sales/TaxInvoicePdfModal";

const invoiceTypeOptions = [
  { value: InvoiceType.TAX_INVOICE, label: "Tax Invoice" },
  { value: InvoiceType.BILL_OF_SUPPLY, label: "Bill of Supply" },
  { value: InvoiceType.PROFORMA, label: "Proforma Invoice" },
  { value: InvoiceType.QUOTATION, label: "Quotation" },
  { value: InvoiceType.SALES_ORDER, label: "Sales Order" },
  { value: InvoiceType.CREDIT_NOTE, label: "Credit Note" },
  { value: InvoiceType.DEBIT_NOTE, label: "Debit Note" },
  { value: InvoiceType.SALES_RETURN, label: "Sales Return" },
  { value: InvoiceType.RECURRING_INVOICE, label: "Recurring Invoice" },
];

const paymentModeOptions = [
  { value: PaymentMode.CASH, label: "Cash" },
  { value: PaymentMode.BANK_TRANSFER, label: "Bank Transfer" },
  { value: PaymentMode.UPI, label: "UPI" },
  { value: PaymentMode.CARD, label: "Card" },
  { value: PaymentMode.CHEQUE, label: "Cheque" },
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

function getPaymentReferenceMeta(mode: PaymentMode) {
  return (
    PAYMENT_REFERENCE_META[mode] || {
      label: "Payment Reference",
      placeholder: "Enter payment reference",
      requiredMessage: "Enter the payment reference.",
    }
  );
}

const draftDocumentTypes = new Set<InvoiceType>([
  InvoiceType.QUOTATION,
  InvoiceType.ESTIMATE,
  InvoiceType.PROFORMA,
  InvoiceType.SALES_ORDER,
  InvoiceType.RECURRING_INVOICE,
]);

const issuableDraftTypes = new Set<InvoiceType>([
  InvoiceType.QUOTATION,
  InvoiceType.ESTIMATE,
  InvoiceType.PROFORMA,
  InvoiceType.SALES_ORDER,
]);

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

const paymentTrackingDocumentTypes = new Set<InvoiceType>([
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.NON_GST,
  InvoiceType.POS_RECEIPT,
  InvoiceType.DEBIT_NOTE,
]);

const getDocumentStatus = (inv: any): "DRAFT" | "POSTED" | "CANCELLED" => {
  if (inv?.documentStatus) return inv.documentStatus;
  if (inv?.status === "DRAFT" || inv?.status === "CANCELLED") return inv.status;
  return "POSTED";
};

const getPaymentStatus = (
  inv: any,
): "UNPAID" | "PARTIALLY_PAID" | "PAID" | null => {
  if (inv?.paymentStatus !== undefined) return inv.paymentStatus;
  if (["UNPAID", "PARTIALLY_PAID", "PAID"].includes(inv?.status)) {
    return inv.status;
  }
  return null;
};

const DEFAULT_ADDITIONAL_CHARGES = [
  { id: "def-1", name: "Transportation Charges" },
  { id: "def-2", name: "Delivery Charges" },
  { id: "def-3", name: "Loading" },
  { id: "def-4", name: "Unloading" },
];

const today = () => new Date().toISOString().slice(0, 10);
const normalizeNumericInput = (value: string) => value.replace(/^0+(?=\d)/, "");
const formatNumericInput = (value: number) =>
  value === 0 ? "" : String(value);
const formatItemNumericInput = (value: number) =>
  formatNumericInput(Number(value.toFixed(2)));
const parseNumericInput = (value: string) => {
  const parsed = Number(normalizeNumericInput(value));
  return Number.isFinite(parsed) ? parsed : 0;
};
const getProductUnitPrice = (
  product: any,
  variant = product?.variants?.[0],
) => {
  const variantSalesPrice = Number(variant?.retailPrice ?? variant?.salesPrice);
  return Number.isFinite(variantSalesPrice) ? variantSalesPrice : 0;
};

export default function SalesPage() {
  const { t } = useI18n();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerOptions, setCustomerOptions] = useState<any[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState<string | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const [units, setUnits] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [docTypeFilter, setDocTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dateRange, setDateRange] = useState<DateRangeValue>({
    startDate: "",
    endDate: "",
  });
  const [sortBy, setSortBy] = useState<
    | "date_desc"
    | "date_asc"
    | "amount_desc"
    | "amount_asc"
    | "customer_asc"
    | "doc_asc"
  >("date_desc");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<any | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(PaymentMode.CASH);
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanShaking, setScanShaking] = useState(false);
  const [taxContext, setTaxContext] = useState<{
    stateCode: string;
    registered: boolean;
    businessName?: string;
    gstin?: string;
    address?: string;
  }>({
    stateCode: "",
    registered: false,
  });
  const [pdfInvoice, setPdfInvoice] = useState<any | null>(null);
  const [dueDate, setDueDate] = useState(today());
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState("");
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [shippingAddress, setShippingAddress] = useState("");
  const [selectedBillingAddress, setSelectedBillingAddress] = useState("");
  const [sendEmail, setSendEmail] = useState(false);
  const [sendWhatsapp, setSendWhatsapp] = useState(false);
  const [sellerRegistrationType, setSellerRegistrationType] = useState<
    "REGULAR" | "COMPOSITION" | "UNREGISTERED"
  >("REGULAR");
  const [blockedTaxablePrompt, setBlockedTaxablePrompt] = useState(false);
  const [requestedAdvance, setRequestedAdvance] = useState("");
  const [requestedAdvanceMode, setRequestedAdvanceMode] = useState<
    "amount" | "percent"
  >("amount");
  const [requestedAdvancePercent, setRequestedAdvancePercent] = useState("");
  const [salesperson, setSalesperson] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState("Pickup");
  const [orderPaymentTerms, setOrderPaymentTerms] = useState("Advance");
  const [orderAdvanceRequired, setOrderAdvanceRequired] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [internalRemarks, setInternalRemarks] = useState("");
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
  const [ackChallanTarget, setAckChallanTarget] = useState<any | null>(null);
  const [ackReceivedBy, setAckReceivedBy] = useState("");
  const [ackReceivedDate, setAckReceivedDate] = useState(today());
  const [ackReceivedQty, setAckReceivedQty] = useState("");
  const [ackDeliveryStatus, setAckDeliveryStatus] = useState<
    "PENDING" | "PARTIALLY_DELIVERED" | "DELIVERED"
  >("DELIVERED");
  const [ackReceiverSignature, setAckReceiverSignature] = useState("");
  const [ackSubmitting, setAckSubmitting] = useState(false);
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
  const [creditNoteSourceItems, setCreditNoteSourceItems] = useState<any[]>([]);
  const [debitNoteReason, setDebitNoteReason] = useState("Price Difference");
  const [debitAdjustmentType, setDebitAdjustmentType] = useState<
    "Selected Items" | "Amount Only"
  >("Selected Items");
  const [debitAdjustmentDescription, setDebitAdjustmentDescription] =
    useState("");
  const [debitSettlementTerms, setDebitSettlementTerms] = useState("");
  const [debitNoteInternalRemarks, setDebitNoteInternalRemarks] = useState("");
  const [debitOnlyAmount, setDebitOnlyAmount] = useState("");
  const [debitOnlyGstRate, setDebitOnlyGstRate] = useState("0");
  const [debitNoteSourceItems, setDebitNoteSourceItems] = useState<any[]>([]);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [convertProformaTarget, setConvertProformaTarget] = useState<
    any | null
  >(null);
  const [convertTargetType, setConvertTargetType] = useState<
    InvoiceType.TAX_INVOICE | InvoiceType.BILL_OF_SUPPLY
  >(InvoiceType.TAX_INVOICE);
  const [convertSellerRegType, setConvertSellerRegType] = useState<
    "REGULAR" | "COMPOSITION" | "UNREGISTERED"
  >("REGULAR");
  const [convertingProforma, setConvertingProforma] = useState(false);
  const [quotationActionTarget, setQuotationActionTarget] = useState<
    any | null
  >(null);
  const [quotationTargetType, setQuotationTargetType] = useState<
    | "ISSUE_ONLY"
    | InvoiceType.SALES_ORDER
    | InvoiceType.PROFORMA
    | InvoiceType.TAX_INVOICE
    | InvoiceType.BILL_OF_SUPPLY
  >(InvoiceType.PROFORMA);
  const [quotationDueDate, setQuotationDueDate] = useState(today());
  const [quotationPosCode, setQuotationPosCode] = useState("33");
  const [quotationBillingAddress, setQuotationBillingAddress] = useState("");
  const [quotationRequestedAdvance, setQuotationRequestedAdvance] =
    useState("");
  const [quotationSellerRegType, setQuotationSellerRegType] = useState<
    "REGULAR" | "COMPOSITION" | "UNREGISTERED"
  >("REGULAR");
  const [quotationPaymentAmount, setQuotationPaymentAmount] = useState("");
  const [quotationPaymentMode, setQuotationPaymentMode] = useState<PaymentMode>(
    PaymentMode.CASH,
  );
  const [quotationPaymentReference, setQuotationPaymentReference] =
    useState("");
  const [quotationSubmitting, setQuotationSubmitting] = useState(false);

  // Form State
  const [customerId, setCustomerId] = useState("");
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(
    InvoiceType.TAX_INVOICE,
  );
  const [invoiceTaxRate, setInvoiceTaxRate] = useState("");
  const [relatedInvoiceId, setRelatedInvoiceId] = useState("");
  const [recurrenceFrequency, setRecurrenceFrequency] =
    useState<RecurrenceFrequency>(RecurrenceFrequency.MONTHLY);
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);
  const [invoiceDiscountPercent, setInvoiceDiscountPercent] = useState(0);
  const [invoiceDiscountAmountInput, setInvoiceDiscountAmountInput] =
    useState("");
  const [invoiceDiscountPercentInput, setInvoiceDiscountPercentInput] =
    useState("");
  const [invoiceDiscountInputMode, setInvoiceDiscountInputMode] = useState<
    "amount" | "percent"
  >("percent");
  const [charges, setCharges] = useState<
    Array<{
      name: string;
      amount: string;
      allocationMethod?: "VALUE" | "QUANTITY" | "WEIGHT";
    }>
  >([]);
  const [showChargeMenu, setShowChargeMenu] = useState(false);
  const additionalCharges = charges.reduce(
    (sum, ch) => sum + Math.max(0, Number(ch.amount || 0)),
    0,
  );
  const addCharge = (chargeName?: string) => {
    setCharges((prev) => [
      ...prev,
      {
        name: chargeName || "Additional Charge",
        amount: "0",
        allocationMethod: "VALUE",
      },
    ]);
    setShowChargeMenu(false);
  };
  const [payments, setPayments] = useState<
    Array<{ amount: number; mode: PaymentMode; reference?: string }>
  >([{ amount: 0, mode: PaymentMode.CASH, reference: "" }]);
  const [paymentAmountManuallyChanged, setPaymentAmountManuallyChanged] =
    useState(false);
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
  const [items, setItems] = useState<
    Array<{
      variantId: string;
      name: string;
      hsnCode?: string;
      unitName: string;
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
    }>
  >([]);

  const { toast } = useToast();
  const { user } = useAuth();

  const loadData = async () => {
    try {
      setLoading(true);
      const [invRes, custRes, prodRes, unitRes, taxRes, taxRateRes] =
        await Promise.all([
          apiFetch("/sales/invoices", { params: { search } }),
          apiFetch("/customers"),
          apiFetch("/products", { params: { limit: 200 } }),
          apiFetch("/products/meta/units"),
          apiFetch("/sales/tax-context"),
          apiFetch("/products/meta/tax-rates"),
        ]);

      setInvoices(invRes?.data || []);
      const loadedCustomers = custRes?.data || [];
      setCustomers((currentCustomers) => {
        const customersById = new Map(
          currentCustomers.map((customer) => [customer.id, customer]),
        );
        loadedCustomers.forEach((customer: any) =>
          customersById.set(customer.id, customer),
        );
        return Array.from(customersById.values());
      });
      setProducts(prodRes?.data || []);
      setUnits(Array.isArray(unitRes) ? unitRes : unitRes?.data || []);
      setTaxRates(
        Array.isArray(taxRateRes) ? taxRateRes : taxRateRes?.data || [],
      );
      setTaxContext(taxRes?.data || taxRes);
    } catch (err: any) {
      toast({ type: "error", title: "Error", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [search]);

  useEffect(() => {
    if (!isDrawerOpen) return;

    let isCurrentRequest = true;
    setCustomersLoading(true);
    setCustomersError(null);
    setCustomerOptions([]);

    const timer = window.setTimeout(
      async () => {
        try {
          const response = await apiFetch("/customers", {
            params: { search: customerSearch.trim() || undefined, limit: 100 },
          });
          const fetchedCustomers = Array.isArray(response?.data)
            ? response.data
            : Array.isArray(response)
              ? response
              : null;
          if (!fetchedCustomers) {
            throw new Error("Unexpected customer list response.");
          }
          if (!isCurrentRequest) return;

          setCustomerOptions(fetchedCustomers);
          setCustomers((currentCustomers) => {
            const customersById = new Map(
              currentCustomers.map((customer) => [customer.id, customer]),
            );
            fetchedCustomers.forEach((customer: any) =>
              customersById.set(customer.id, customer),
            );
            return Array.from(customersById.values());
          });
        } catch (err: any) {
          if (!isCurrentRequest) return;
          setCustomerOptions([]);
          setCustomersError(err.message || "Unable to load customers.");
        } finally {
          if (isCurrentRequest) setCustomersLoading(false);
        }
      },
      customerSearch.trim() ? 250 : 0,
    );

    return () => {
      isCurrentRequest = false;
      window.clearTimeout(timer);
    };
  }, [isDrawerOpen, customerSearch]);

  const addItem = (prod: any, selectedVariant = prod.variants?.[0]) => {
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
        message: "Taxable item not allowed on Bill of Supply. Use Tax Invoice.",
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
    const isStockOutDoc = [
      InvoiceType.TAX_INVOICE,
      InvoiceType.BILL_OF_SUPPLY,
      InvoiceType.NON_GST,
      InvoiceType.POS_RECEIPT,
      InvoiceType.DELIVERY_CHALLAN,
    ].includes(invoiceType);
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
      const quantity = copy[existingIdx].quantity + 1;
      if (isStockOutDoc && quantity > variantStock) {
        toast({
          type: "warning",
          title: "Stock Limit Reached",
          message: `Only ${variantStock} ${prod.unit?.symbol || ""} available for ${prod.name}.`,
        });
        return;
      }
      const discountAmount =
        (quantity *
          copy[existingIdx].unitPrice *
          copy[existingIdx].discountPercent) /
        100;
      copy[existingIdx] = {
        ...copy[existingIdx],
        quantity,
        quantityInput: formatNumericInput(quantity),
        discountAmount,
        discountAmountInput: formatItemNumericInput(discountAmount),
      };
      setItems(copy);
    } else {
      const unitPrice = getProductUnitPrice(prod, variant);
      setItems([
        ...items,
        {
          variantId: variant.id,
          name: prod.name,
          hsnCode: prod.hsnCode || "",
          unitName: prod.unit?.symbol || "",
          quantity: 1,
          quantityInput: "1",
          unitPrice,
          unitPriceInput: formatNumericInput(unitPrice),
          gstRate: Number(variant.taxRate?.rate ?? 18),
          isTaxInclusive: Boolean(
            variant.isTaxInclusive ?? prod.isTaxInclusive,
          ),
          discountPercent: 0,
          discountPercentInput: "",
          discountAmount: 0,
          discountAmountInput: "",
          description: "",
          availableStock: variantStock,
        },
      ]);
    }
  };

  const getCustomerBillingAddresses = (
    customer: any,
  ): Array<{ label: string; stateCode?: string }> => {
    if (!customer) return [];
    const list: Array<{ label: string; stateCode?: string }> = [];
    const seen = new Set<string>();
    const pushAddr = (label: string, stateCode?: string) => {
      const clean = label.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({ label: clean, stateCode });
    };

    const primary = [
      customer.billingStreet || customer.billingAddress,
      customer.billingCity,
      customer.billingState,
      customer.billingPincode,
    ]
      .filter(Boolean)
      .join(", ");
    if (primary) pushAddr(primary, customer.billingStateCode);

    if (Array.isArray(customer.billingAddresses)) {
      for (const addr of customer.billingAddresses) {
        if (typeof addr === "string") {
          pushAddr(addr, customer.billingStateCode);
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
          );
        }
      }
    }
    return list;
  };

  const selectCustomer = (customer: any) => {
    setCustomerId(customer.id);
    setCustomerSearch("");
    setCustomerMenuOpen(false);
    const creditDays = Number(customer.creditPeriodDays ?? 30);
    const baseDate = new Date(invoiceDate || today());
    baseDate.setDate(baseDate.getDate() + creditDays);
    setDueDate(baseDate.toISOString().slice(0, 10));
    const addrs = getCustomerBillingAddresses(customer);
    const singleAddr = addrs.length === 1 ? addrs[0] : undefined;
    setSelectedBillingAddress(singleAddr?.label || "");
    setPlaceOfSupplyCode(
      singleAddr?.stateCode ||
        customer.shippingStateCode ||
        customer.billingStateCode ||
        taxContext.stateCode ||
        "33",
    );
    setShippingAddress(customer.shippingAddress || singleAddr?.label || "");
  };

  const selectProduct = (product: any) => {
    addItem(product);
    setProductSearch("");
    setProductMenuOpen(false);
  };

  const removeItem = (index: number) => {
    setItems(items.filter((_, idx) => idx !== index));
  };

  const updateQuantity = (index: number, input: string) => {
    const copy = [...items];
    let quantity = Math.max(0, parseNumericInput(input));
    let nextInput = input;
    const isStockOutDoc = [
      InvoiceType.TAX_INVOICE,
      InvoiceType.BILL_OF_SUPPLY,
      InvoiceType.NON_GST,
      InvoiceType.POS_RECEIPT,
      InvoiceType.DELIVERY_CHALLAN,
    ].includes(invoiceType);
    const maxAvail = copy[index].availableStock;
    if (isStockOutDoc && maxAvail !== undefined && quantity > maxAvail) {
      quantity = maxAvail;
      nextInput = formatNumericInput(maxAvail);
      toast({
        type: "warning",
        title: "Stock Limit Reached",
        message: `Maximum available stock for ${copy[index].name} is ${maxAvail}.`,
      });
    }
    const discountAmount =
      (quantity * copy[index].unitPrice * copy[index].discountPercent) / 100;
    copy[index] = {
      ...copy[index],
      quantity,
      quantityInput: nextInput,
      discountAmount,
      discountAmountInput: formatItemNumericInput(discountAmount),
    };
    setItems(copy);
  };

  const updateItemUnitPrice = (index: number, input: string) => {
    const copy = [...items];
    const unitPrice = Math.max(0, parseNumericInput(input));
    const discountAmount =
      (copy[index].quantity * unitPrice * copy[index].discountPercent) / 100;
    copy[index] = {
      ...copy[index],
      unitPrice,
      unitPriceInput: input,
      discountAmount,
      discountAmountInput: formatItemNumericInput(discountAmount),
    };
    setItems(copy);
  };

  const updateItemDiscountPercent = (index: number, input: string) => {
    const copy = [...items];
    const enteredPercent = parseNumericInput(input);
    const discountPercent = Math.min(100, Math.max(0, enteredPercent));
    const discountAmount =
      (copy[index].quantity * copy[index].unitPrice * discountPercent) / 100;
    copy[index] = {
      ...copy[index],
      discountPercent,
      discountPercentInput:
        enteredPercent > 100 ? "100" : enteredPercent < 0 ? "0" : input,
      discountAmount,
      discountAmountInput: formatItemNumericInput(discountAmount),
    };
    setItems(copy);
  };

  const updateItemDiscountAmount = (index: number, input: string) => {
    const copy = [...items];
    const lineTotal = copy[index].quantity * copy[index].unitPrice;
    const enteredAmount = parseNumericInput(input);
    const discountAmount = Math.min(lineTotal, Math.max(0, enteredAmount));
    const discountPercent =
      lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
    copy[index] = {
      ...copy[index],
      discountAmount,
      discountAmountInput:
        enteredAmount > lineTotal
          ? formatNumericInput(discountAmount)
          : enteredAmount < 0
            ? "0"
            : input,
      discountPercent,
      discountPercentInput: formatItemNumericInput(discountPercent),
    };
    setItems(copy);
  };

  const updateItemTaxRate = (index: number, gstRate: number) => {
    if (!Number.isFinite(gstRate) || gstRate < 0) return;
    const copy = [...items];
    copy[index].gstRate = gstRate;
    setItems(copy);
  };

  const selectedCustomer = customers.find(
    (customer) => customer.id === customerId,
  );
  const customerBillingAddresses =
    getCustomerBillingAddresses(selectedCustomer);
  const customerSearchTerm = customerSearch.trim().toLowerCase();
  const matchingCustomerOptions = customerSearchTerm
    ? customerOptions.filter((customer) =>
        [
          customer.name,
          customer.companyName,
          customer.phone,
          customer.gstin,
        ].some((value) =>
          String(value || "")
            .toLowerCase()
            .includes(customerSearchTerm),
        ),
      )
    : customerOptions;
  const productSearchTerm = productSearch.trim().toLowerCase();
  const isRegularBillOfSupply =
    invoiceType === InvoiceType.BILL_OF_SUPPLY &&
    sellerRegistrationType === "REGULAR";
  const productOptions = productSearchTerm
    ? products
        .filter((product) => {
          if (Number(product.totalStock || 0) <= 0) return false;
          if (isRegularBillOfSupply) {
            const rate = Number(product.variants?.[0]?.taxRate?.rate ?? 18);
            if (rate > 0) return false;
          }
          return [
            product.name,
            product.sku,
            product.barcode,
            ...(product.variants || []).flatMap((variant: any) => [
              variant.name,
              variant.sku,
              variant.barcode,
            ]),
          ].some((value) =>
            String(value || "")
              .toLowerCase()
              .includes(productSearchTerm),
          );
        })
        .slice(0, 20)
    : [];
  const canChangeItemTax = Boolean(
    user?.permissions.includes("sales_invoice:create") ||
    user?.roles.includes("SUPER_ADMIN"),
  );
  const taxRateOptions = taxRates
    .map((taxRate: any) => {
      const rate = Number(taxRate.rate);
      return {
        value: String(rate),
        label: `${taxRate.name} (${rate}%)`,
      };
    })
    .filter((taxRate: { value: string }) => {
      const rate = Number(taxRate.value);
      return Number.isFinite(rate) && rate >= 0;
    });
  const getEffectiveGstRate = (item: (typeof items)[number]) => {
    if (
      invoiceType === InvoiceType.BILL_OF_SUPPLY ||
      invoiceType === InvoiceType.NON_GST
    ) {
      return 0;
    }
    return invoiceTaxRate === "" ? item.gstRate : Number(invoiceTaxRate);
  };
  const previewSellerRegistered =
    invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
    invoiceType !== InvoiceType.NON_GST &&
    (invoiceType === InvoiceType.TAX_INVOICE ||
      taxContext.registered !== false);
  const invoiceDiscountableBase = items.reduce((total, item) => {
    const lineAmount = Math.max(
      0,
      item.quantity * item.unitPrice - item.discountAmount,
    );
    return (
      total +
      (item.isTaxInclusive &&
      previewSellerRegistered &&
      getEffectiveGstRate(item) > 0
        ? lineAmount / (1 + getEffectiveGstRate(item) / 100)
        : lineAmount)
    );
  }, 0);
  useEffect(() => {
    if (invoiceDiscountInputMode === "percent") {
      const amount = (invoiceDiscountableBase * invoiceDiscountPercent) / 100;
      if (amount !== invoiceDiscount) setInvoiceDiscount(amount);
      const amountText = formatNumericInput(amount);
      if (amountText !== invoiceDiscountAmountInput)
        setInvoiceDiscountAmountInput(amountText);
      return;
    }

    const amount = Math.max(0, invoiceDiscount);
    if (invoiceDiscountableBase > 0 && amount > invoiceDiscountableBase) {
      setInvoiceDiscount(invoiceDiscountableBase);
      setInvoiceDiscountAmountInput(
        formatNumericInput(invoiceDiscountableBase),
      );
      setInvoiceDiscountPercent(100);
      setInvoiceDiscountPercentInput("100");
      return;
    }

    const percent =
      invoiceDiscountableBase > 0
        ? (amount / invoiceDiscountableBase) * 100
        : 0;
    if (percent !== invoiceDiscountPercent) setInvoiceDiscountPercent(percent);
    const percentText = formatNumericInput(percent);
    if (percentText !== invoiceDiscountPercentInput)
      setInvoiceDiscountPercentInput(percentText);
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
  const selectedBillingAddressObj = customerBillingAddresses.find(
    (a) => a.label === selectedBillingAddress,
  );
  const effectiveCustomerStateCode =
    selectedBillingAddressObj?.stateCode ||
    (invoiceType === InvoiceType.TAX_INVOICE ? placeOfSupplyCode : "") ||
    selectedCustomer?.billingStateCode ||
    selectedCustomer?.shippingStateCode ||
    taxContext.stateCode ||
    "33";
  const gstCalculation = calculateGstInvoice(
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
      otherCharges: additionalCharges,
      taxMode: invoiceType === InvoiceType.BILL_OF_SUPPLY ? "NONE" : "GST",
    },
  );
  const {
    totalTaxable,
    totalTax,
    totalCgst,
    totalSgst,
    totalIgst,
    roundOffAmount,
    netTotal: grandTotal,
  } = gstCalculation;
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
  const resolvedRequestedAdvancePercent =
    requestedAdvanceMode === "percent"
      ? Math.min(100, Math.max(0, Number(requestedAdvancePercent || 0)))
      : grandTotal > 0
        ? (resolvedRequestedAdvance / grandTotal) * 100
        : 0;
  const subtotal = items.reduce(
    (total, item) => total + item.quantity * item.unitPrice,
    0,
  );
  const totalDiscount =
    items.reduce((total, item) => total + item.discountAmount, 0) +
    appliedInvoiceDiscount;
  const paidAmount = paymentDocumentTypes.has(invoiceType)
    ? payments.reduce((total, payment) => total + payment.amount, 0)
    : 0;
  const outstandingAmount = Math.max(0, grandTotal - paidAmount);
  const hasExcessivePayment = paidAmount > grandTotal;

  useEffect(() => {
    if (!paymentDocumentTypes.has(invoiceType) || paymentAmountManuallyChanged)
      return;

    const amount = Math.max(0, grandTotal);
    setPayments((currentPayments) => {
      const currentPayment = currentPayments[0] || {
        amount: 0,
        mode: PaymentMode.CASH,
      };
      if (currentPayments.length === 1 && currentPayment.amount === amount) {
        return currentPayments;
      }
      return [{ ...currentPayment, amount }];
    });
  }, [grandTotal, invoiceType, paymentAmountManuallyChanged]);

  const gstBreakdown = Array.from(
    gstCalculation.items.reduce((rates, item) => {
      const breakdown = rates.get(item.gstRate) || {
        taxableValue: 0,
        taxAmount: 0,
      };
      breakdown.taxableValue += item.taxableValue;
      breakdown.taxAmount +=
        item.cgstAmount + item.sgstAmount + item.igstAmount;
      rates.set(item.gstRate, breakdown);
      return rates;
    }, new Map<number, { taxableValue: number; taxAmount: number }>()),
  ).sort(([firstRate], [secondRate]) => firstRate - secondRate);

  const scanBarcode = useCallback(
    async (rawCode?: string) => {
      const q = (rawCode ?? barcodeInput).trim();
      if (!q) return;
      const code = q.toLowerCase();

      const findMatch = (list: any[]) => {
        for (const candidate of list) {
          const matchedVariant = candidate.variants?.find(
            (variant: any) =>
              variant.barcode?.trim().toLowerCase() === code ||
              variant.sku?.trim().toLowerCase() === code,
          );
          if (matchedVariant) {
            return { product: candidate, variant: matchedVariant };
          }
          if (
            candidate.barcode?.trim().toLowerCase() === code ||
            candidate.sku?.trim().toLowerCase() === code
          ) {
            return { product: candidate, variant: candidate.variants?.[0] };
          }
        }
        return null;
      };

      let match = findMatch(products);
      if (!match) {
        try {
          const res = await apiFetch("/products", {
            params: { search: q, limit: 50 },
          });
          const remoteList = Array.isArray(res?.data)
            ? res.data
            : Array.isArray(res)
              ? res
              : [];
          match = findMatch(remoteList);
        } catch {
          // Fall through to unknown barcode feedback
        }
      }

      if (match?.product && match?.variant) {
        addItem(match.product, match.variant);
        playPosBeep("success", true);
        if (rawCode === undefined) setBarcodeInput("");
        return;
      }

      playPosBeep("error", true);
      setScanShaking(true);
      setTimeout(() => setScanShaking(false), 360);
      toast({
        type: "error",
        title: "Unknown Barcode / SKU",
        message: `No item found for "${q}"`,
      });
    },
    [barcodeInput, products, addItem, toast],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2" && isDrawerOpen) {
        e.preventDefault();
        setScannerOpen((prev) => !prev);
      } else if (e.key === "Escape" && scannerOpen) {
        setScannerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDrawerOpen, scannerOpen]);

  const handleRelatedInvoiceSelect = async (id: string) => {
    setRelatedInvoiceId(id);
    setInvoiceTaxRate("");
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
      if (
        invoiceType === InvoiceType.SALES_RETURN ||
        invoiceType === InvoiceType.CREDIT_NOTE ||
        invoiceType === InvoiceType.DEBIT_NOTE
      ) {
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
      const mappedItems = (originalInvoice.items || []).map((item: any) => {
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
          isSalesReturn || (isCreditNote && adjustmentType === "Selected Items")
            ? 0
            : remainingQty;
        const unitPrice = isDebitNote ? 0 : Number(item.unitPrice);
        const origDiscount = isDebitNote ? 0 : Number(item.discountAmount || 0);
        const discountAmount =
          orderedQty > 0 ? (origDiscount / orderedQty) * quantity : 0;
        const lineTotal = quantity * unitPrice;
        const discountPercent =
          lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
        return {
          variantId: item.variantId,
          name:
            item.variant?.product?.name || item.description || "Invoice item",
          hsnCode: item.variant?.product?.hsnCode || "",
          unitName: item.unitName || item.variant?.product?.unit?.symbol || "",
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
            : (() => {
                const gst = Number(item.gstRate || 0);
                const savedTotal = Math.abs(Number(item.totalAmount || 0));
                const savedTaxable = Math.abs(Number(item.taxableValue || 0));
                const gross = orderedQty * unitPrice - origDiscount;
                if (gst > 0 && savedTotal > 0) {
                  return (
                    Math.abs(savedTotal - gross) <
                    Math.abs(savedTaxable - gross)
                  );
                }
                return Boolean(
                  item.variant?.isTaxInclusive ??
                  item.variant?.product?.isTaxInclusive ??
                  originalInvoice.pricesIncludeTax,
                );
              })(),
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
      });
      if (invoiceType === InvoiceType.CREDIT_NOTE) {
        setCreditNoteSourceItems(mappedItems);
        const defaultGst = String(mappedItems[0]?.gstRate ?? 0);
        setCreditOnlyGstRate(defaultGst);
        if (adjustmentType === "Amount Only" && mappedItems[0]) {
          const amt = Number(creditOnlyAmount) || 0;
          setItems([
            {
              ...mappedItems[0],
              name: "Amount-Only Credit Adjustment",
              quantity: 1,
              quantityInput: "1",
              unitPrice: amt,
              unitPriceInput: formatNumericInput(amt),
              gstRate: Number(defaultGst) || 0,
              isTaxInclusive: false,
              discountPercent: 0,
              discountPercentInput: "0",
              discountAmount: 0,
              discountAmountInput: "0",
            },
          ]);
        } else {
          setItems(mappedItems);
        }
      } else if (invoiceType === InvoiceType.DEBIT_NOTE) {
        setDebitNoteSourceItems(mappedItems);
        const defaultGst = String(mappedItems[0]?.gstRate ?? 0);
        setDebitOnlyGstRate(defaultGst);
        if (debitAdjustmentType === "Amount Only" && mappedItems[0]) {
          const amt = Number(debitOnlyAmount) || 0;
          setItems([
            {
              ...mappedItems[0],
              name: "Amount-Only Debit Adjustment",
              quantity: 1,
              quantityInput: "1",
              unitPrice: amt,
              unitPriceInput: formatNumericInput(amt),
              gstRate: Number(defaultGst) || 0,
              isTaxInclusive: false,
              discountPercent: 0,
              discountPercentInput: "0",
              discountAmount: 0,
              discountAmountInput: "0",
            },
          ]);
        } else {
          setItems(mappedItems);
        }
      } else {
        setItems(mappedItems);
      }
      if (originalInvoice.billingAddress && !challanDeliveryAddress) {
        setChallanDeliveryAddress(originalInvoice.billingAddress);
      }
      setCustomerId(originalInvoice.customerId);
      if (originalInvoice.customer) {
        selectCustomer(originalInvoice.customer);
      }
      if (originalInvoice.billingAddress) {
        setSelectedBillingAddress(originalInvoice.billingAddress);
      }
      if (originalInvoice.notes) setNotes(originalInvoice.notes);
      if (originalInvoice.terms) setTerms(originalInvoice.terms);
    } catch (err: any) {
      toast({
        type: "error",
        title: "Unable to load invoice",
        message: err.message,
      });
    }
  };

  const handleAdjustmentTypeChange = (
    nextType: "Full Invoice" | "Selected Items" | "Amount Only",
  ) => {
    setAdjustmentType(nextType);
    if (creditNoteSourceItems.length === 0) return;
    if (nextType === "Amount Only") {
      const base = creditNoteSourceItems[0];
      const amt = Number(creditOnlyAmount) || 0;
      setItems([
        {
          ...base,
          name: "Amount-Only Credit Adjustment",
          quantity: 1,
          quantityInput: "1",
          unitPrice: amt,
          unitPriceInput: formatNumericInput(amt),
          gstRate: Number(creditOnlyGstRate) || 0,
          isTaxInclusive: false,
          discountPercent: 0,
          discountPercentInput: "0",
          discountAmount: 0,
          discountAmountInput: "0",
        },
      ]);
      return;
    }
    setItems(
      creditNoteSourceItems.map((src) => {
        const remaining = src.remainingQty ?? src.orderedQty ?? src.quantity;
        const qty = nextType === "Full Invoice" ? remaining : 0;
        const origQty = src.orderedQty || src.quantity || 1;
        const discountAmount =
          origQty > 0 ? ((src.origDiscount || 0) / origQty) * qty : 0;
        const lineTotal = qty * src.unitPrice;
        const discountPercent =
          lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
        return {
          ...src,
          quantity: qty,
          quantityInput:
            nextType === "Full Invoice" ? formatNumericInput(qty) : "0",
          discountAmount,
          discountAmountInput: formatItemNumericInput(discountAmount),
          discountPercent,
          discountPercentInput: formatItemNumericInput(discountPercent),
        };
      }),
    );
  };

  const handleDebitAdjustmentTypeChange = (
    nextType: "Selected Items" | "Amount Only",
  ) => {
    setDebitAdjustmentType(nextType);
    if (debitNoteSourceItems.length === 0) return;
    if (nextType === "Amount Only") {
      const base = debitNoteSourceItems[0];
      const amt = Number(debitOnlyAmount) || 0;
      setItems([
        {
          ...base,
          name: "Amount-Only Debit Adjustment",
          quantity: 1,
          quantityInput: "1",
          unitPrice: amt,
          unitPriceInput: formatNumericInput(amt),
          gstRate: Number(debitOnlyGstRate) || 0,
          isTaxInclusive: false,
          discountPercent: 0,
          discountPercentInput: "0",
          discountAmount: 0,
          discountAmountInput: "0",
        },
      ]);
      return;
    }
    setItems(debitNoteSourceItems);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitSalesDocument(false);
  };

  const submitSalesDocument = async (saveAsDraft = false) => {
    if (!customerId) {
      toast({
        type: "warning",
        title: "Customer Required",
        message: "Please select a customer.",
      });
      return;
    }
    if (
      invoiceType !== InvoiceType.SALES_RETURN &&
      invoiceType !== InvoiceType.CREDIT_NOTE &&
      invoiceType !== InvoiceType.DEBIT_NOTE &&
      customerBillingAddresses.length > 1 &&
      !selectedBillingAddress
    ) {
      toast({
        type: "warning",
        title: "Billing Address Required",
        message: "Please choose a billing address for this customer.",
      });
      return;
    }
    if (items.length === 0) {
      toast({
        type: "warning",
        title: "Cart Empty",
        message: "Add at least one item to the invoice.",
      });
      return;
    }
    if (invoiceType === InvoiceType.TAX_INVOICE) {
      if (dueDate && invoiceDate && dueDate < invoiceDate) {
        toast({
          type: "warning",
          title: "Invalid Due Date",
          message: "Due Date cannot be earlier than Issue Date.",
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
        return;
      }
    }
    if (isRegularBillOfSupply && items.some((item) => item.gstRate > 0)) {
      setBlockedTaxablePrompt(true);
      toast({
        type: "warning",
        title: "Taxable Item Blocked",
        message:
          "Bill of Supply (GST Reg: Regular) only allows GST nil (0%) products.",
      });
      return;
    }
    if (
      invoiceType === InvoiceType.SALES_RETURN ||
      (invoiceType === InvoiceType.CREDIT_NOTE &&
        adjustmentType !== "Amount Only")
    ) {
      const returningItems = items.filter((item) => item.quantity > 0);
      if (returningItems.length === 0) {
        toast({
          type: "warning",
          title:
            invoiceType === InvoiceType.CREDIT_NOTE
              ? "Adjustment Quantity Required"
              : "Return Quantity Required",
          message:
            invoiceType === InvoiceType.CREDIT_NOTE
              ? "Enter an adjustment quantity greater than 0 for at least one item."
              : "Enter a return quantity greater than 0 for at least one item.",
        });
        return;
      }
      const overReturned = returningItems.find(
        (item) =>
          item.remainingQty !== undefined && item.quantity > item.remainingQty,
      );
      if (overReturned) {
        toast({
          type: "warning",
          title:
            invoiceType === InvoiceType.CREDIT_NOTE
              ? "Adjustment Exceeds Remaining"
              : "Return Exceeds Remaining",
          message: `${overReturned.name} quantity (${overReturned.quantity}) exceeds remaining adjustable quantity (${overReturned.remainingQty}).`,
        });
        return;
      }
    } else if (
      invoiceType === InvoiceType.CREDIT_NOTE &&
      adjustmentType === "Amount Only"
    ) {
      if ((Number(creditOnlyAmount) || 0) <= 0) {
        toast({
          type: "warning",
          title: "Credit Amount Required",
          message:
            "Enter a credit amount greater than 0 for an Amount-Only Credit Note.",
        });
        return;
      }
    } else if (
      invoiceType === InvoiceType.DEBIT_NOTE &&
      debitAdjustmentType === "Amount Only"
    ) {
      if ((Number(debitOnlyAmount) || 0) <= 0) {
        toast({
          type: "warning",
          title: "Debit Amount Required",
          message:
            "Enter an additional taxable amount greater than 0 for an Amount-Only Debit Note.",
        });
        return;
      }
    } else if (
      invoiceType === InvoiceType.DEBIT_NOTE &&
      debitAdjustmentType === "Selected Items"
    ) {
      const adjustingItems = items.filter(
        (item) => item.quantity > 0 && item.unitPrice > 0,
      );
      if (adjustingItems.length === 0) {
        toast({
          type: "warning",
          title: "Adjustment Required",
          message:
            "Enter an adjustment quantity and additional unit price greater than 0 for at least one item.",
        });
        return;
      }
    } else if (
      items.some(
        (item) => !Number.isFinite(item.quantity) || item.quantity <= 0,
      )
    ) {
      toast({
        type: "warning",
        title: "Invalid Quantity",
        message: "Enter a quantity greater than 0 for every invoice item.",
      });
      return;
    }
    if (adjustmentDocumentTypes.has(invoiceType) && !relatedInvoiceId) {
      toast({
        type: "warning",
        title: "Original Invoice Required",
        message: "Select the invoice being adjusted.",
      });
      return;
    }
    if (
      invoiceType === InvoiceType.PROFORMA &&
      (!Number.isFinite(resolvedRequestedAdvance) ||
        resolvedRequestedAdvance <= 0)
    ) {
      toast({
        type: "warning",
        title: "Requested Advance Required",
        message:
          "Enter a requested advance amount or percentage greater than 0.",
      });
      return;
    }
    if (invoiceType === InvoiceType.DELIVERY_CHALLAN) {
      if (!challanDeliveryAddress.trim()) {
        toast({
          type: "warning",
          title: "Delivery Address Required",
          message: "Enter the delivery address for this Delivery Challan.",
        });
        return;
      }
      const overDispatched = items.find(
        (item) =>
          item.remainingQty !== undefined && item.quantity > item.remainingQty,
      );
      if (overDispatched) {
        toast({
          type: "warning",
          title: "Quantity Exceeds Remaining",
          message: `${overDispatched.name} quantity (${overDispatched.quantity}) exceeds remaining order quantity (${overDispatched.remainingQty}).`,
        });
        return;
      }
    }
    if (hasExcessivePayment) {
      toast({
        type: "warning",
        title: "Payment Exceeds Total",
        message: "Payments cannot exceed the invoice total.",
      });
      return;
    }
    if (paymentDocumentTypes.has(invoiceType)) {
      const missingPaymentDetail = payments.find(
        (payment) => payment.amount > 0 && !payment.reference?.trim(),
      );
      if (missingPaymentDetail) {
        const meta = getPaymentReferenceMeta(missingPaymentDetail.mode);
        toast({
          type: "warning",
          title: "Payment Details Required",
          message: meta.requiredMessage,
        });
        return;
      }
    }

    try {
      setSubmitting(true);
      const payload = {
        customerId,
        invoiceType,
        relatedInvoiceId: relatedInvoiceId || undefined,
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
        saveAsDraft:
          invoiceType === InvoiceType.TAX_INVOICE ||
          invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? saveAsDraft
            : undefined,
        sellerRegistrationType:
          invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? sellerRegistrationType
            : undefined,
        requestedAdvance:
          invoiceType === InvoiceType.PROFORMA ||
          invoiceType === InvoiceType.SALES_ORDER
            ? resolvedRequestedAdvance
            : undefined,
        pricesIncludeTax: false,
        placeOfSupplyCode: effectiveCustomerStateCode,
        billingAddress:
          selectedBillingAddress ||
          selectedBillingAddressObj?.label ||
          customerBillingAddresses[0]?.label ||
          selectedCustomer?.billingAddress ||
          undefined,
        discountAmount:
          invoiceType === InvoiceType.DELIVERY_CHALLAN ||
          invoiceType === InvoiceType.SALES_RETURN ||
          invoiceType === InvoiceType.CREDIT_NOTE ||
          invoiceType === InvoiceType.DEBIT_NOTE
            ? 0
            : appliedInvoiceDiscount,
        additionalCharges:
          invoiceType === InvoiceType.DELIVERY_CHALLAN ||
          invoiceType === InvoiceType.SALES_RETURN ||
          invoiceType === InvoiceType.CREDIT_NOTE ||
          invoiceType === InvoiceType.DEBIT_NOTE
            ? 0
            : additionalCharges,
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
                itemDescriptions: Object.fromEntries(
                  items.map((i) => [i.variantId, i.description || ""]),
                ),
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
                    }
                  : undefined,
        payments: paymentDocumentTypes.has(invoiceType)
          ? payments
              .filter((payment) => payment.amount > 0)
              .map((payment) => ({
                amount: payment.amount,
                mode: payment.mode,
                reference: payment.reference?.trim() || undefined,
              }))
          : [],
        notes:
          invoiceType === InvoiceType.SALES_ORDER
            ? customerNotes.trim() || undefined
            : invoiceType === InvoiceType.DELIVERY_CHALLAN
              ? deliveryInstructions.trim() || undefined
              : invoiceType === InvoiceType.SALES_RETURN
                ? returnCustomerRemarks.trim() || undefined
                : invoiceType === InvoiceType.CREDIT_NOTE
                  ? creditNoteDescription.trim() || undefined
                  : invoiceType === InvoiceType.DEBIT_NOTE
                    ? debitAdjustmentDescription.trim() || undefined
                    : notes,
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
            : invoiceType === InvoiceType.SALES_RETURN
              ? returnInternalRemarks.trim() || undefined
              : invoiceType === InvoiceType.CREDIT_NOTE
                ? creditNoteInternalRemarks.trim() || undefined
                : invoiceType === InvoiceType.DEBIT_NOTE
                  ? [
                      debitSettlementTerms.trim()
                        ? `Settlement Terms: ${debitSettlementTerms.trim()}`
                        : "",
                      debitNoteInternalRemarks.trim(),
                    ]
                      .filter(Boolean)
                      .join(" | ") || undefined
                  : terms,
        items: (invoiceType === InvoiceType.SALES_RETURN ||
        (invoiceType === InvoiceType.CREDIT_NOTE &&
          adjustmentType !== "Amount Only")
          ? items.filter((i) => i.quantity > 0)
          : invoiceType === InvoiceType.DEBIT_NOTE &&
              debitAdjustmentType === "Selected Items"
            ? items.filter((i) => i.quantity > 0 && i.unitPrice > 0)
            : items
        ).map((i) => ({
          variantId: i.variantId,
          quantity: i.quantity,
          unitPrice:
            invoiceType === InvoiceType.DELIVERY_CHALLAN ? 0 : i.unitPrice,
          gstRate:
            invoiceType === InvoiceType.DELIVERY_CHALLAN
              ? 0
              : getEffectiveGstRate(i),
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
      if (editingDraftId) {
        await apiFetch(`/sales/invoices/${editingDraftId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        if (!saveAsDraft && invoiceType !== InvoiceType.RECURRING_INVOICE) {
          await apiFetch(`/sales/invoices/${editingDraftId}/issue`, {
            method: "POST",
          });
        }
      } else {
        await apiFetch("/sales/invoices", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }

      toast({
        type: "success",
        title:
          invoiceType === InvoiceType.RECURRING_INVOICE || saveAsDraft
            ? "Draft Saved"
            : "Document Posted",
        message:
          invoiceType === InvoiceType.RECURRING_INVOICE || saveAsDraft
            ? "Draft document saved without posting accounting entries or changing stock."
            : "Document posted with applicable accounting, inventory, and status updates.",
      });
      setEditingDraftId(null);
      setIsDrawerOpen(false);
      setItems([]);
      setRequestedAdvance("");
      setRequestedAdvancePercent("");
      setRequestedAdvanceMode("amount");
      setSalesperson("");
      setDeliveryMethod("Pickup");
      setOrderPaymentTerms("Advance");
      setOrderAdvanceRequired("");
      setCustomerNotes("");
      setInternalRemarks("");
      setReasonForTransportation("Stock Transfer");
      setChallanDeliveryAddress("");
      setChallanExpectedDeliveryDate("");
      setChallanDeliveryMethod("Transport");
      setTransporterName("");
      setVehicleNumber("");
      setEwayBillNumber("");
      setDeliveryInstructions("");
      setChallanInternalRemarks("");
      setOriginalInvoiceDate("");
      setReturnReason("Damaged");
      setItemCondition("Good");
      setReturnToWarehouse("Main Warehouse");
      setStockTreatment("Restock");
      setReturnCustomerRemarks("");
      setReturnInternalRemarks("");
      setCreditNoteReason("Sales Return");
      setAdjustmentType("Selected Items");
      setReferenceInvoiceNumber("");
      setCreditNoteDescription("");
      setSettlementMethod("");
      setRefundAmount("");
      setAdjustAgainstFutureInvoice(false);
      setCreditNoteInternalRemarks("");
      setCreditOnlyAmount("");
      setCreditOnlyGstRate("0");
      setCreditNoteSourceItems([]);
      setDebitNoteReason("Price Difference");
      setDebitAdjustmentType("Selected Items");
      setDebitAdjustmentDescription("");
      setDebitSettlementTerms("");
      setDebitNoteInternalRemarks("");
      setDebitOnlyAmount("");
      setDebitOnlyGstRate("0");
      setDebitNoteSourceItems([]);
      setPayments([{ amount: 0, mode: PaymentMode.CASH }]);
      setPaymentAmountManuallyChanged(false);
      setCustomerId("");
      setCustomerSearch("");
      setCustomerMenuOpen(false);
      setProductSearch("");
      setProductMenuOpen(false);
      loadData();
    } catch (err: any) {
      const missingSalesAccounts =
        err.message ===
        "Accounts receivable and sales revenue accounts must be configured";
      toast({
        type: "error",
        title: missingSalesAccounts
          ? "Accounting setup required"
          : "Failed to create invoice",
        message: missingSalesAccounts
          ? "This business is missing Accounts Receivable (1030) and Sales Revenue (4010). Contact your administrator to configure these accounts, then try again."
          : err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentInvoice || Number(paymentAmount) <= 0) return;
    if (!paymentReference.trim()) {
      const meta = getPaymentReferenceMeta(paymentMode);
      toast({
        type: "warning",
        title: "Payment Details Required",
        message: meta.requiredMessage,
      });
      return;
    }
    try {
      setPaymentSubmitting(true);
      const response = await apiFetch(
        `/sales/invoices/${paymentInvoice.id}/payments`,
        {
          method: "POST",
          body: JSON.stringify({
            amount: Number(paymentAmount),
            mode: paymentMode,
            reference: paymentReference.trim(),
          }),
        },
      );
      const updatedInvoice = response?.data || response;
      if (updatedInvoice?.id) {
        setInvoices((currentInvoices) =>
          currentInvoices.map((invoice) =>
            invoice.id === updatedInvoice.id
              ? { ...invoice, ...updatedInvoice }
              : invoice,
          ),
        );
      }
      toast({
        type: "success",
        title: "Payment Recorded",
        message: "Invoice balance and payment status updated.",
      });
      setPaymentInvoice(null);
      setPaymentAmount("");
      setPaymentReference("");
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Payment failed", message: err.message });
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleGenerateRecurring = async (
    id: string,
    templateNumber: string,
  ) => {
    try {
      await apiFetch(`/sales/invoices/${id}/generate`, { method: "POST" });
      toast({
        type: "success",
        title: "Invoice Generated",
        message: `A new invoice was created from ${templateNumber}.`,
      });
      loadData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Generation failed",
        message: err.message,
      });
    }
  };

  const handleIssueDraft = async (id: string, documentNumber: string) => {
    try {
      await apiFetch(`/sales/invoices/${id}/issue`, { method: "POST" });
      toast({
        type: "success",
        title: "Document Issued",
        message: `${documentNumber} was issued without posting accounting entries or changing stock.`,
      });
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Issue failed", message: err.message });
    }
  };

  const openQuotationActionModal = async (inv: any) => {
    let fullDoc = inv;
    try {
      const res = await apiFetch(`/sales/invoices/${inv.id}`);
      fullDoc = res?.data || res || inv;
    } catch {
      fullDoc = inv;
    }
    const addrs = getCustomerBillingAddresses(fullDoc.customer);
    const defaultAddr = fullDoc.billingAddress || addrs[0]?.label || "";
    const defaultPos =
      addrs.find((a) => a.label === defaultAddr)?.stateCode ||
      fullDoc.customer?.billingStateCode ||
      taxContext.stateCode ||
      "33";
    setQuotationActionTarget(fullDoc);
    setQuotationTargetType(InvoiceType.PROFORMA);
    setQuotationDueDate(today());
    setQuotationPosCode(defaultPos);
    setQuotationBillingAddress(defaultAddr);
    setQuotationRequestedAdvance("");
    setQuotationSellerRegType("REGULAR");
    setQuotationPaymentAmount("");
    setQuotationPaymentMode(PaymentMode.CASH);
    setQuotationPaymentReference("");
  };

  const handleQuotationActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotationActionTarget) return;

    if (quotationTargetType === "ISSUE_ONLY") {
      setQuotationSubmitting(true);
      try {
        await handleIssueDraft(
          quotationActionTarget.id,
          quotationActionTarget.invoiceNumber,
        );
        setQuotationActionTarget(null);
      } finally {
        setQuotationSubmitting(false);
      }
      return;
    }

    const quotationItems: any[] = quotationActionTarget.items || [];
    if (quotationTargetType === InvoiceType.TAX_INVOICE) {
      const gstinCheck = validateCustomerGstin(
        quotationActionTarget.customer?.gstin || "",
        quotationPosCode,
      );
      if (!gstinCheck.valid) {
        toast({
          type: "warning",
          title: "Invalid Customer GSTIN",
          message: gstinCheck.error,
        });
        return;
      }
    }

    if (
      quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
      quotationSellerRegType === "REGULAR" &&
      quotationItems.some((item) => Number(item.gstRate || 0) > 0)
    ) {
      toast({
        type: "warning",
        title: "Taxable Item Blocked",
        message:
          "Bill of Supply (GST Reg: Regular) only allows GST nil (0%) products. Choose Tax Invoice or Composition/Unregistered.",
      });
      return;
    }

    const payAmt = Number(quotationPaymentAmount || 0);
    if (
      (quotationTargetType === InvoiceType.TAX_INVOICE ||
        quotationTargetType === InvoiceType.BILL_OF_SUPPLY) &&
      payAmt > 0 &&
      !quotationPaymentReference.trim()
    ) {
      const meta = getPaymentReferenceMeta(quotationPaymentMode);
      toast({
        type: "warning",
        title: "Payment Details Required",
        message: meta.requiredMessage,
      });
      return;
    }

    try {
      setQuotationSubmitting(true);
      const res = await apiFetch("/sales/invoices", {
        method: "POST",
        body: JSON.stringify({
          customerId: quotationActionTarget.customerId,
          invoiceType: quotationTargetType,
          relatedInvoiceId: quotationActionTarget.id,
          invoiceDate: today(),
          dueDate:
            quotationTargetType === InvoiceType.TAX_INVOICE ||
            quotationTargetType === InvoiceType.BILL_OF_SUPPLY
              ? quotationDueDate
              : undefined,
          placeOfSupplyCode: quotationPosCode,
          billingAddress: quotationBillingAddress || undefined,
          requestedAdvance:
            quotationTargetType === InvoiceType.PROFORMA
              ? Math.max(0, Number(quotationRequestedAdvance || 0))
              : undefined,
          sellerRegistrationType:
            quotationTargetType === InvoiceType.BILL_OF_SUPPLY
              ? quotationSellerRegType
              : undefined,
          pricesIncludeTax: false,
          discountAmount: Number(quotationActionTarget.discountAmount || 0),
          additionalCharges: Number(
            quotationActionTarget.additionalCharges || 0,
          ),
          notes: quotationActionTarget.notes || undefined,
          terms: quotationActionTarget.terms || undefined,
          payments:
            (quotationTargetType === InvoiceType.TAX_INVOICE ||
              quotationTargetType === InvoiceType.BILL_OF_SUPPLY) &&
            payAmt > 0
              ? [
                  {
                    amount: payAmt,
                    mode: quotationPaymentMode,
                    reference: quotationPaymentReference.trim(),
                  },
                ]
              : [],
          items: quotationItems.map((item) => ({
            variantId: item.variantId,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unitPrice),
            discountAmount: Number(item.discountAmount || 0),
            gstRate:
              quotationTargetType === InvoiceType.BILL_OF_SUPPLY
                ? 0
                : Number(item.gstRate || 0),
            unitName: item.unitName || undefined,
            isTaxInclusive:
              quotationTargetType === InvoiceType.BILL_OF_SUPPLY
                ? false
                : Boolean(
                    item.variant?.isTaxInclusive ??
                    item.variant?.product?.isTaxInclusive ??
                    quotationActionTarget.pricesIncludeTax,
                  ),
          })),
        }),
      });
      await apiFetch(`/sales/invoices/${quotationActionTarget.id}/issue`, {
        method: "POST",
      }).catch(() => undefined);
      const created = res?.data || res;
      toast({
        type: "success",
        title: "Quotation Converted",
        message: `${quotationActionTarget.invoiceNumber} converted to ${created?.invoiceNumber || quotationTargetType}.`,
      });
      setQuotationActionTarget(null);
      loadData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Conversion failed",
        message: err.message,
      });
    } finally {
      setQuotationSubmitting(false);
    }
  };

  const handleAcknowledgeDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ackChallanTarget) return;
    try {
      setAckSubmitting(true);
      await apiFetch(
        `/sales/invoices/${ackChallanTarget.id}/acknowledge-delivery`,
        {
          method: "POST",
          body: JSON.stringify({
            receivedBy: ackReceivedBy,
            receivedDate: ackReceivedDate,
            receivedQuantity: Number(ackReceivedQty),
            deliveryStatus: ackDeliveryStatus,
            receiverSignature: ackReceiverSignature || undefined,
          }),
        },
      );
      toast({
        type: "success",
        title: "Delivery Acknowledged",
        message: `${ackChallanTarget.invoiceNumber} marked as ${ackDeliveryStatus.replace(/_/g, " ")}.`,
      });
      setAckChallanTarget(null);
      loadData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Acknowledgement failed",
        message: err.message,
      });
    } finally {
      setAckSubmitting(false);
    }
  };

  const handleConvertProforma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertProformaTarget) return;
    if (
      convertTargetType === InvoiceType.BILL_OF_SUPPLY &&
      convertSellerRegType === "REGULAR" &&
      (convertProformaTarget.items || []).some(
        (item: any) => Number(item.gstRate || 0) > 0,
      )
    ) {
      toast({
        type: "warning",
        title: "Taxable Item Blocked",
        message:
          "Bill of Supply (GST Reg: Regular) only allows non-GST (0%) products. Use Tax Invoice or Composition/Unregistered.",
      });
      return;
    }
    try {
      setConvertingProforma(true);
      const res = await apiFetch(
        `/sales/invoices/${convertProformaTarget.id}/convert`,
        {
          method: "POST",
          body: JSON.stringify({
            targetType: convertTargetType,
            sellerRegistrationType:
              convertTargetType === InvoiceType.BILL_OF_SUPPLY
                ? convertSellerRegType
                : undefined,
          }),
        },
      );
      const created = res?.data || res;
      toast({
        type: "success",
        title: "Converted & Stock Dispatched",
        message: `Proforma ${convertProformaTarget.invoiceNumber} converted to ${created?.invoiceNumber || convertTargetType} with final stock deduction and accounting posting.`,
      });
      setConvertProformaTarget(null);
      loadData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Conversion failed",
        message: err.message,
      });
    } finally {
      setConvertingProforma(false);
    }
  };

  const handleDuplicateInvoice = async (id: string) => {
    try {
      const response = await apiFetch(`/sales/invoices/${id}`);
      const originalInvoice = response?.data || response;
      setCustomerId(originalInvoice.customerId);
      if (originalInvoice.customer) {
        selectCustomer(originalInvoice.customer);
      }
      if (originalInvoice.billingAddress) {
        setSelectedBillingAddress(originalInvoice.billingAddress);
      }
      if (originalInvoice.notes) setNotes(originalInvoice.notes);
      if (originalInvoice.terms) setTerms(originalInvoice.terms);
      setInvoiceType(
        adjustmentDocumentTypes.has(originalInvoice.invoiceType)
          ? InvoiceType.TAX_INVOICE
          : originalInvoice.invoiceType,
      );
      setRelatedInvoiceId(
        [
          InvoiceType.QUOTATION,
          InvoiceType.ESTIMATE,
          InvoiceType.PROFORMA,
          InvoiceType.SALES_ORDER,
          InvoiceType.DELIVERY_CHALLAN,
        ].includes(originalInvoice.invoiceType)
          ? originalInvoice.id
          : "",
      );
      setInvoiceTaxRate("");
      setInvoiceDate(today());
      const duplicatedDiscount = Math.max(
        0,
        Number(originalInvoice.discountAmount || 0),
      );
      setInvoiceDiscount(duplicatedDiscount);
      setInvoiceDiscountAmountInput(formatNumericInput(duplicatedDiscount));
      setInvoiceDiscountInputMode("amount");
      const taxableBeforeInvoiceDiscount =
        Number(originalInvoice.taxableAmount || 0) +
        Number(originalInvoice.discountAmount || 0);
      const duplicatedDiscountPercent =
        taxableBeforeInvoiceDiscount > 0
          ? (Number(originalInvoice.discountAmount || 0) /
              taxableBeforeInvoiceDiscount) *
            100
          : 0;
      setInvoiceDiscountPercent(duplicatedDiscountPercent);
      setInvoiceDiscountPercentInput(
        formatNumericInput(duplicatedDiscountPercent),
      );
      const duplicatedAdditionalCharges = Math.max(
        0,
        Number(originalInvoice.additionalCharges || 0),
      );
      setCharges(
        duplicatedAdditionalCharges > 0
          ? [
              {
                name: "Additional Charge",
                amount: String(duplicatedAdditionalCharges),
                allocationMethod: "VALUE",
              },
            ]
          : [],
      );
      setRecurrenceFrequency(
        originalInvoice.recurrenceFrequency || RecurrenceFrequency.MONTHLY,
      );
      setPayments([{ amount: 0, mode: PaymentMode.CASH }]);
      setPaymentAmountManuallyChanged(false);
      setNotes(originalInvoice.notes || "");
      setTerms(originalInvoice.terms || "");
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
      if (
        invoiceType === InvoiceType.SALES_RETURN ||
        invoiceType === InvoiceType.CREDIT_NOTE ||
        invoiceType === InvoiceType.DEBIT_NOTE
      ) {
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
      const mappedItems = (originalInvoice.items || []).map((item: any) => {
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
          isSalesReturn || (isCreditNote && adjustmentType === "Selected Items")
            ? 0
            : remainingQty;
        const unitPrice = isDebitNote ? 0 : Number(item.unitPrice);
        const origDiscount = isDebitNote ? 0 : Number(item.discountAmount || 0);
        const discountAmount =
          orderedQty > 0 ? (origDiscount / orderedQty) * quantity : 0;
        const lineTotal = quantity * unitPrice;
        const discountPercent =
          lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
        return {
          variantId: item.variantId,
          name:
            item.variant?.product?.name || item.description || "Invoice item",
          hsnCode: item.variant?.product?.hsnCode || "",
          unitName: item.unitName || item.variant?.product?.unit?.symbol || "",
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
            : (() => {
                const gst = Number(item.gstRate || 0);
                const savedTotal = Math.abs(Number(item.totalAmount || 0));
                const savedTaxable = Math.abs(Number(item.taxableValue || 0));
                const gross = orderedQty * unitPrice - origDiscount;
                if (gst > 0 && savedTotal > 0) {
                  return (
                    Math.abs(savedTotal - gross) <
                    Math.abs(savedTaxable - gross)
                  );
                }
                return Boolean(
                  item.variant?.isTaxInclusive ??
                  item.variant?.product?.isTaxInclusive ??
                  originalInvoice.pricesIncludeTax,
                );
              })(),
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
      });
      if (invoiceType === InvoiceType.CREDIT_NOTE) {
        setCreditNoteSourceItems(mappedItems);
        const defaultGst = String(mappedItems[0]?.gstRate ?? 0);
        setCreditOnlyGstRate(defaultGst);
        if (adjustmentType === "Amount Only" && mappedItems[0]) {
          const amt = Number(creditOnlyAmount) || 0;
          setItems([
            {
              ...mappedItems[0],
              name: "Amount-Only Credit Adjustment",
              quantity: 1,
              quantityInput: "1",
              unitPrice: amt,
              unitPriceInput: formatNumericInput(amt),
              gstRate: Number(defaultGst) || 0,
              isTaxInclusive: false,
              discountPercent: 0,
              discountPercentInput: "0",
              discountAmount: 0,
              discountAmountInput: "0",
            },
          ]);
        } else {
          setItems(mappedItems);
        }
      } else if (invoiceType === InvoiceType.DEBIT_NOTE) {
        setDebitNoteSourceItems(mappedItems);
        const defaultGst = String(mappedItems[0]?.gstRate ?? 0);
        setDebitOnlyGstRate(defaultGst);
        if (debitAdjustmentType === "Amount Only" && mappedItems[0]) {
          const amt = Number(debitOnlyAmount) || 0;
          setItems([
            {
              ...mappedItems[0],
              name: "Amount-Only Debit Adjustment",
              quantity: 1,
              quantityInput: "1",
              unitPrice: amt,
              unitPriceInput: formatNumericInput(amt),
              gstRate: Number(defaultGst) || 0,
              isTaxInclusive: false,
              discountPercent: 0,
              discountPercentInput: "0",
              discountAmount: 0,
              discountAmountInput: "0",
            },
          ]);
        } else {
          setItems(mappedItems);
        }
      } else {
        setItems(mappedItems);
      }
      if (originalInvoice.billingAddress && !challanDeliveryAddress) {
        setChallanDeliveryAddress(originalInvoice.billingAddress);
      }
      setIsDrawerOpen(true);
    } catch (err: any) {
      toast({
        type: "error",
        title: "Unable to duplicate invoice",
        message: err.message,
      });
    }
  };

  const handleCancelInvoice = (inv: any) => {
    setCancelTarget(inv);
    setCancelReason("");
  };

  const submitCancelInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim()) return;
    try {
      setCancelSubmitting(true);
      await apiFetch(`/sales/invoices/${cancelTarget.id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      toast({
        type: "success",
        title: "Document Cancelled",
        message: `${cancelTarget.invoiceNumber} cancelled and applicable accounting/stock entries reversed.`,
      });
      setCancelTarget(null);
      setCancelReason("");
      loadData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Cancellation failed",
        message: err.message,
      });
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleToggleRecurring = async (inv: any) => {
    const nextActive = inv.isRecurringActive === false;
    try {
      await apiFetch(`/sales/invoices/${inv.id}/toggle-recurring`, {
        method: "POST",
        body: JSON.stringify({ active: nextActive }),
      });
      toast({
        type: "success",
        title: nextActive ? "Template Activated" : "Template Deactivated",
        message: `${inv.invoiceNumber} is now ${nextActive ? "active" : "inactive"}.`,
      });
      loadData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Update failed",
        message: err.message,
      });
    }
  };

  const openEditDraft = async (inv: any) => {
    try {
      const res = await apiFetch(`/sales/invoices/${inv.id}`);
      const doc = res?.data || res;
      if (getDocumentStatus(doc) !== "DRAFT") {
        toast({
          type: "warning",
          title: "Cannot Edit Posted Document",
          message: "Only draft documents can be edited.",
        });
        return;
      }
      setEditingDraftId(doc.id);
      setInvoiceType(doc.invoiceType);
      setCustomerId(doc.customerId);
      if (doc.customer) selectCustomer(doc.customer);
      if (doc.billingAddress) setSelectedBillingAddress(doc.billingAddress);
      setRelatedInvoiceId(doc.relatedInvoiceId || "");
      setInvoiceDate(String(doc.invoiceDate || today()).slice(0, 10));
      setDueDate(String(doc.dueDate || today()).slice(0, 10));
      setNotes(doc.notes || "");
      setTerms(doc.terms || "");
      setItems(
        (doc.items || []).map((item: any) => ({
          variantId: item.variantId,
          name: item.variant?.product?.name || item.description || "Item",
          hsnCode: item.variant?.product?.hsnCode || "",
          unitName: item.unitName || item.variant?.product?.unit?.symbol || "",
          quantity: Number(item.quantity),
          quantityInput: formatNumericInput(Number(item.quantity)),
          unitPrice: Number(item.unitPrice),
          unitPriceInput: formatNumericInput(Number(item.unitPrice)),
          gstRate: Number(item.gstRate),
          isTaxInclusive: Boolean(
            item.variant?.isTaxInclusive ?? doc.pricesIncludeTax,
          ),
          discountPercent: 0,
          discountPercentInput: "0",
          discountAmount: Number(item.discountAmount || 0),
          discountAmountInput: formatItemNumericInput(
            Number(item.discountAmount || 0),
          ),
          description: item.description || "",
        })),
      );
      setIsDrawerOpen(true);
    } catch (err: any) {
      toast({
        type: "error",
        title: "Unable to load draft",
        message: err.message,
      });
    }
  };

  const openNewInvoice = () => {
    setEditingDraftId(null);
    setCustomerId("");
    setCustomerSearch("");
    setCustomerMenuOpen(false);
    setProductSearch("");
    setProductMenuOpen(false);
    setInvoiceType(InvoiceType.TAX_INVOICE);
    setInvoiceTaxRate("");
    setRelatedInvoiceId("");
    setRecurrenceFrequency(RecurrenceFrequency.MONTHLY);
    setInvoiceDate(today());
    setInvoiceDiscount(0);
    setInvoiceDiscountPercent(0);
    setInvoiceDiscountAmountInput("");
    setInvoiceDiscountPercentInput("");
    setInvoiceDiscountInputMode("percent");
    setCharges([]);
    setShowChargeMenu(false);
    setPayments([{ amount: 0, mode: PaymentMode.CASH }]);
    setPaymentAmountManuallyChanged(false);
    setNotes("");
    setTerms("");
    setRequestedAdvance("");
    setRequestedAdvancePercent("");
    setRequestedAdvanceMode("amount");
    setSalesperson("");
    setDeliveryMethod("Pickup");
    setOrderPaymentTerms("Advance");
    setOrderAdvanceRequired("");
    setCustomerNotes("");
    setInternalRemarks("");
    setReasonForTransportation("Stock Transfer");
    setChallanDeliveryAddress("");
    setChallanExpectedDeliveryDate("");
    setChallanDeliveryMethod("Transport");
    setTransporterName("");
    setVehicleNumber("");
    setEwayBillNumber("");
    setDeliveryInstructions("");
    setChallanInternalRemarks("");
    setOriginalInvoiceDate("");
    setReturnReason("Damaged");
    setItemCondition("Good");
    setReturnToWarehouse("Main Warehouse");
    setStockTreatment("Restock");
    setReturnCustomerRemarks("");
    setReturnInternalRemarks("");
    setCreditNoteReason("Sales Return");
    setAdjustmentType("Selected Items");
    setReferenceInvoiceNumber("");
    setCreditNoteDescription("");
    setSettlementMethod("");
    setRefundAmount("");
    setAdjustAgainstFutureInvoice(false);
    setCreditNoteInternalRemarks("");
    setCreditOnlyAmount("");
    setCreditOnlyGstRate("0");
    setCreditNoteSourceItems([]);
    setDebitNoteReason("Price Difference");
    setDebitAdjustmentType("Selected Items");
    setDebitAdjustmentDescription("");
    setDebitSettlementTerms("");
    setDebitNoteInternalRemarks("");
    setDebitOnlyAmount("");
    setDebitOnlyGstRate("0");
    setDebitNoteSourceItems([]);
    setItems([]);
    setIsDrawerOpen(true);
  };

  const filteredInvoices = useMemo(() => {
    const start = dateRange.startDate;
    const end = dateRange.endDate || dateRange.startDate;

    const filtered = invoices.filter((inv) => {
      if (docTypeFilter !== "ALL" && inv.invoiceType !== docTypeFilter) {
        return false;
      }
      if (statusFilter !== "ALL") {
        const docStatus = getDocumentStatus(inv);
        const payStatus = getPaymentStatus(inv);
        if (statusFilter === "OVERDUE") {
          if (!inv.isOverdue) return false;
        } else if (["DRAFT", "POSTED", "CANCELLED"].includes(statusFilter)) {
          if (docStatus !== statusFilter) return false;
        } else if (
          ["UNPAID", "PARTIALLY_PAID", "PAID"].includes(statusFilter)
        ) {
          if (payStatus !== statusFilter) return false;
        }
      }
      if (start) {
        const invDate = String(inv.invoiceDate || "").slice(0, 10);
        if (!invDate || invDate < start || (end && invDate > end)) {
          return false;
        }
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "date_asc":
          return (
            new Date(a.invoiceDate).getTime() -
            new Date(b.invoiceDate).getTime()
          );
        case "amount_desc":
          return Number(b.grandTotal || 0) - Number(a.grandTotal || 0);
        case "amount_asc":
          return Number(a.grandTotal || 0) - Number(b.grandTotal || 0);
        case "customer_asc":
          return String(a.customer?.name || "").localeCompare(
            String(b.customer?.name || ""),
          );
        case "doc_asc":
          return String(a.invoiceNumber || "").localeCompare(
            String(b.invoiceNumber || ""),
          );
        case "date_desc":
        default:
          return (
            new Date(b.invoiceDate).getTime() -
            new Date(a.invoiceDate).getTime()
          );
      }
    });
  }, [invoices, docTypeFilter, statusFilter, dateRange, sortBy]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">
            {t("page_salesTitle")}
          </h2>
          <p className="text-xs text-text-secondary mt-0.5">
            {t("page_salesSub")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={loadData}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={openNewInvoice}
            icon={<Plus className="w-3.5 h-3.5" />}
          >
            New Sales Document
          </Button>
        </div>
      </div>

      {/* Filter / Search / Sort Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-64">
          <Input
            placeholder="Filter by invoice # or customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            prefixIcon={<Search className="w-3.5 h-3.5" />}
          />
        </div>
        <div className="w-40">
          <Select
            aria-label="Filter by document type"
            value={docTypeFilter}
            onChange={(e) => setDocTypeFilter(e.target.value)}
            options={[
              { value: "ALL", label: "All Types" },
              ...invoiceTypeOptions,
            ]}
          />
        </div>
        <div className="w-36">
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: "ALL", label: "All Statuses" },
              { value: "DRAFT", label: "Doc: Draft" },
              { value: "POSTED", label: "Doc: Posted" },
              { value: "CANCELLED", label: "Doc: Cancelled" },
              { value: "UNPAID", label: "Pay: Unpaid" },
              { value: "PARTIALLY_PAID", label: "Pay: Partially Paid" },
              { value: "PAID", label: "Pay: Paid" },
              { value: "OVERDUE", label: "Overdue (Derived)" },
            ]}
          />
        </div>
        <DateRangeCalendar
          value={dateRange}
          onChange={setDateRange}
          placeholder="Date range"
          className="w-52"
        />
        <div className="w-44">
          <Select
            aria-label="Sort documents"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            options={[
              { value: "date_desc", label: "Sort: Newest First" },
              { value: "date_asc", label: "Sort: Oldest First" },
              { value: "amount_desc", label: "Sort: Amount High–Low" },
              { value: "amount_asc", label: "Sort: Amount Low–High" },
              { value: "customer_asc", label: "Sort: Customer A–Z" },
              { value: "doc_asc", label: "Sort: Document # A–Z" },
            ]}
          />
        </div>
        {(search ||
          docTypeFilter !== "ALL" ||
          statusFilter !== "ALL" ||
          dateRange.startDate) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearch("");
              setDocTypeFilter("ALL");
              setStatusFilter("ALL");
              setDateRange({ startDate: "", endDate: "" });
              setSortBy("date_desc");
            }}
          >
            Clear
          </Button>
        )}
      </div>

      {/* Invoices Table */}
      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Document #</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Taxable</TableHead>
              <TableHead className="text-right">GST (Total)</TableHead>
              <TableHead className="text-right">Grand Total</TableHead>
              <TableHead className="text-center">Document Status</TableHead>
              <TableHead className="text-center">Payment Status</TableHead>
              <TableHead className="text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredInvoices.length === 0 ? (
              <TableEmptyState message="No sales documents match the selected filters." />
            ) : (
              filteredInvoices.map((inv) => {
                const docStatus = getDocumentStatus(inv);
                const payStatus = getPaymentStatus(inv);
                return (
                  <TableRow key={inv.id}>
                    <TableCell>
                      <div className="font-mono text-accent font-semibold">
                        {inv.invoiceNumber}
                      </div>
                      <div className="text-[10px] text-text-tertiary">
                        {String(inv.invoiceType).replace(/_/g, " ")}
                      </div>
                    </TableCell>
                    <TableCell className="font-medium text-text-primary">
                      {inv.customer?.name || "Walk-in Customer"}
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {new Date(inv.invoiceDate).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      ₹ {Number(inv.taxableAmount).toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      ₹ {Number(inv.totalTax).toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold text-text-primary">
                      ₹ {Number(inv.grandTotal).toFixed(2)}
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex flex-col items-center gap-1">
                        <Badge
                          size="sm"
                          variant={
                            docStatus === "POSTED"
                              ? "accent"
                              : docStatus === "DRAFT"
                                ? "neutral"
                                : "danger"
                          }
                        >
                          {docStatus}
                        </Badge>
                        {inv.invoiceType === InvoiceType.RECURRING_INVOICE &&
                          docStatus !== "CANCELLED" && (
                            <Badge
                              size="sm"
                              variant={
                                inv.isRecurringActive === false
                                  ? "neutral"
                                  : "success"
                              }
                            >
                              {inv.isRecurringActive === false
                                ? "Inactive"
                                : "Active"}
                            </Badge>
                          )}
                        {inv.invoiceType === InvoiceType.SALES_ORDER &&
                          docStatus !== "CANCELLED" &&
                          (() => {
                            const challans = (inv.adjustments || []).filter(
                              (adj: any) =>
                                adj.invoiceType ===
                                InvoiceType.DELIVERY_CHALLAN,
                            );
                            if (!challans.length) return null;
                            const orderedTotal = (inv.items || []).reduce(
                              (s: number, it: any) =>
                                s + Number(it.quantity || 0),
                              0,
                            );
                            const dispatchedTotal = challans.reduce(
                              (s: number, ch: any) =>
                                s +
                                (ch.items || []).reduce(
                                  (cs: number, it: any) =>
                                    cs + Number(it.quantity || 0),
                                  0,
                                ),
                              0,
                            );
                            const full =
                              orderedTotal > 0 &&
                              dispatchedTotal >= orderedTotal;
                            return (
                              <Badge
                                size="sm"
                                variant={full ? "success" : "warning"}
                              >
                                {full ? "Delivered" : "Partially Delivered"}
                              </Badge>
                            );
                          })()}
                        {inv.invoiceType === InvoiceType.DELIVERY_CHALLAN &&
                          docStatus !== "CANCELLED" && (
                            <Badge
                              size="sm"
                              variant={
                                inv.deliveryMetadata?.acknowledgement
                                  ?.deliveryStatus === "DELIVERED"
                                  ? "success"
                                  : inv.deliveryMetadata?.acknowledgement
                                        ?.deliveryStatus ===
                                      "PARTIALLY_DELIVERED"
                                    ? "warning"
                                    : "neutral"
                              }
                            >
                              {String(
                                inv.deliveryMetadata?.acknowledgement
                                  ?.deliveryStatus || "PENDING",
                              ).replace(/_/g, " ")}
                            </Badge>
                          )}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex flex-col items-center gap-1">
                        {docStatus === "POSTED" &&
                        paymentTrackingDocumentTypes.has(inv.invoiceType) &&
                        payStatus ? (
                          <>
                            <Badge
                              size="sm"
                              variant={
                                payStatus === "PAID"
                                  ? "success"
                                  : payStatus === "PARTIALLY_PAID"
                                    ? "warning"
                                    : "danger"
                              }
                            >
                              {payStatus.replace(/_/g, " ")}
                            </Badge>
                            {inv.isOverdue && (
                              <Badge size="sm" variant="danger">
                                OVERDUE
                              </Badge>
                            )}
                          </>
                        ) : inv.invoiceType === InvoiceType.CREDIT_NOTE &&
                          docStatus === "POSTED" ? (
                          <Badge
                            size="sm"
                            variant={
                              inv.creditNoteSettlementStatus === "REFUNDED" ||
                              inv.creditNoteSettlementStatus === "ADJUSTED"
                                ? "success"
                                : inv.creditNoteSettlementStatus ===
                                    "PARTIALLY_REFUNDED"
                                  ? "warning"
                                  : "neutral"
                            }
                          >
                            {String(
                              inv.creditNoteSettlementStatus ||
                                "REFUND_PENDING",
                            ).replace(/_/g, " ")}
                          </Badge>
                        ) : (
                          <span className="text-[11px] text-text-tertiary">
                            Not Applicable
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex items-center justify-end gap-1 pr-12">
                        {inv.invoiceType === InvoiceType.DELIVERY_CHALLAN &&
                          docStatus !== "CANCELLED" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                const totalQty = (inv.items || []).reduce(
                                  (s: number, it: any) =>
                                    s + Number(it.quantity || 0),
                                  0,
                                );
                                const existingAck =
                                  inv.deliveryMetadata?.acknowledgement;
                                setAckChallanTarget(inv);
                                setAckReceivedBy(existingAck?.receivedBy || "");
                                setAckReceivedDate(
                                  existingAck?.receivedDate || today(),
                                );
                                setAckReceivedQty(
                                  existingAck?.receivedQuantity != null
                                    ? String(existingAck.receivedQuantity)
                                    : String(totalQty),
                                );
                                setAckDeliveryStatus(
                                  existingAck?.deliveryStatus || "DELIVERED",
                                );
                                setAckReceiverSignature(
                                  existingAck?.receiverSignature || "",
                                );
                              }}
                              title="Acknowledge Delivery"
                            >
                              <Truck className="w-3.5 h-3.5 text-accent" />
                            </Button>
                          )}
                        {(paymentTrackingDocumentTypes.has(inv.invoiceType) ||
                          inv.invoiceType === InvoiceType.PROFORMA) &&
                          docStatus === "POSTED" &&
                          payStatus !== "PAID" &&
                          Number(inv.paidAmount) < Number(inv.grandTotal) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setPaymentInvoice(inv);
                                setPaymentAmount("");
                                setPaymentMode(PaymentMode.CASH);
                                setPaymentReference("");
                              }}
                              title="Record payment"
                            >
                              <CreditCard className="w-3.5 h-3.5 text-accent" />
                            </Button>
                          )}
                        {docStatus === "DRAFT" &&
                          inv.invoiceType !== InvoiceType.RECURRING_INVOICE && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openEditDraft(inv)}
                              title="Edit Draft"
                            >
                              <Pencil className="w-3.5 h-3.5 text-accent" />
                            </Button>
                          )}
                        {docStatus === "DRAFT" &&
                          inv.invoiceType !== InvoiceType.RECURRING_INVOICE && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                inv.invoiceType === InvoiceType.QUOTATION
                                  ? openQuotationActionModal(inv)
                                  : handleIssueDraft(inv.id, inv.invoiceNumber)
                              }
                              title={
                                inv.invoiceType === InvoiceType.QUOTATION
                                  ? "Issue or Convert Quotation"
                                  : "Issue & Post Document"
                              }
                            >
                              <CheckCircle className="w-3.5 h-3.5 text-accent" />
                            </Button>
                          )}
                        {inv.invoiceType === InvoiceType.RECURRING_INVOICE &&
                          docStatus !== "CANCELLED" && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleToggleRecurring(inv)}
                                title={
                                  inv.isRecurringActive === false
                                    ? "Activate recurring template"
                                    : "Deactivate recurring template"
                                }
                              >
                                <Power
                                  className={`w-3.5 h-3.5 ${
                                    inv.isRecurringActive === false
                                      ? "text-text-tertiary"
                                      : "text-emerald-600"
                                  }`}
                                />
                              </Button>
                              {inv.isRecurringActive !== false && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    handleGenerateRecurring(
                                      inv.id,
                                      inv.invoiceNumber,
                                    )
                                  }
                                  title="Generate invoice from this recurring template"
                                >
                                  <Repeat className="w-3.5 h-3.5 text-accent" />
                                </Button>
                              )}
                            </>
                          )}
                        {inv.invoiceType === InvoiceType.PROFORMA &&
                          docStatus !== "CANCELLED" &&
                          (() => {
                            const convertedDoc = inv.adjustments?.find(
                              (adj: any) =>
                                adj.invoiceType === InvoiceType.TAX_INVOICE ||
                                adj.invoiceType === InvoiceType.BILL_OF_SUPPLY,
                            );
                            if (convertedDoc) {
                              return (
                                <Badge size="sm" variant="success">
                                  → {convertedDoc.invoiceNumber}
                                </Badge>
                              );
                            }
                            const paid = Number(inv.paidAmount || 0);
                            const reqAdv = Number(inv.requestedAdvance || 0);
                            const advanceMet =
                              paid > 0 && (reqAdv <= 0 || paid >= reqAdv);
                            return (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  if (!advanceMet) {
                                    setPaymentInvoice(inv);
                                    setPaymentAmount(
                                      reqAdv > paid
                                        ? String(reqAdv - paid)
                                        : "",
                                    );
                                    setPaymentMode(PaymentMode.BANK_TRANSFER);
                                    setPaymentReference("");
                                    return;
                                  }
                                  setConvertTargetType(InvoiceType.TAX_INVOICE);
                                  setConvertSellerRegType("REGULAR");
                                  setConvertProformaTarget(inv);
                                }}
                                title={
                                  advanceMet
                                    ? "Convert Proforma to Tax Invoice / Bill of Supply"
                                    : "Advance required before converting to Tax Invoice / BoS"
                                }
                              >
                                <ArrowRightLeft
                                  className={`w-3.5 h-3.5 ${advanceMet ? "text-emerald-600" : "text-amber-500"}`}
                                />
                              </Button>
                            );
                          })()}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            try {
                              const res = await apiFetch(
                                `/sales/invoices/${inv.id}`,
                              );
                              setPdfInvoice(res?.data || res);
                            } catch {
                              setPdfInvoice(inv);
                            }
                          }}
                          title="View / Download PDF"
                        >
                          <FileText className="w-3.5 h-3.5 text-accent" />
                        </Button>
                        {docStatus !== "CANCELLED" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCancelInvoice(inv)}
                            title="Cancel Document"
                          >
                            <XCircle className="w-3.5 h-3.5 text-red-500" />
                          </Button>
                        ) : (
                          <span className="text-[11px] text-text-tertiary">
                            Cancelled
                          </span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      )}

      {/* New Invoice Modal */}
      <Modal
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title="Create Sales & Billing Document"
        description="Select a document type, customer, items, tax treatment, and payments."
        maxWidth="5xl"
        panelClassName={
          invoiceType === InvoiceType.SALES_RETURN
            ? "h-[88dvh] max-h-[90dvh]"
            : "max-h-[90dvh]"
        }
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <Select
            label="Document Type *"
            value={invoiceType}
            onChange={(e) => {
              const nextType = e.target.value as InvoiceType;
              setInvoiceType(nextType);
              setBlockedTaxablePrompt(
                nextType === InvoiceType.BILL_OF_SUPPLY &&
                  sellerRegistrationType === "REGULAR" &&
                  items.some((item) => item.gstRate > 0),
              );
            }}
            options={invoiceTypeOptions}
          />

          {invoiceType === InvoiceType.PROFORMA && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3">
              <Select
                label="Source Document (Optional: Quotation / Sales Order)"
                value={relatedInvoiceId}
                onChange={(e) => handleRelatedInvoiceSelect(e.target.value)}
                options={[
                  { value: "", label: "None — Select Customer Directly" },
                  ...invoices
                    .filter(
                      (inv) =>
                        inv.status !== "CANCELLED" &&
                        (inv.invoiceType === InvoiceType.QUOTATION ||
                          inv.invoiceType === InvoiceType.SALES_ORDER) &&
                        (!customerId || inv.customerId === customerId),
                    )
                    .map((inv) => ({
                      value: inv.id,
                      label: `${inv.invoiceNumber} (${inv.invoiceType.replace("_", " ")}) — ${inv.customer?.name || ""} — ₹${Number(inv.grandTotal).toFixed(2)}`,
                    })),
                ]}
              />
            </div>
          )}

          {invoiceType === InvoiceType.BILL_OF_SUPPLY && (
            <div className="rounded-lg border border-border bg-surface-secondary/40 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-text-primary">
                  BILL OF SUPPLY
                </div>
                <select
                  value={sellerRegistrationType}
                  onChange={(e) => {
                    const nextReg = e.target.value as
                      | "REGULAR"
                      | "COMPOSITION"
                      | "UNREGISTERED";
                    setSellerRegistrationType(nextReg);
                    setBlockedTaxablePrompt(
                      nextReg === "REGULAR" &&
                        items.some((item) => item.gstRate > 0),
                    );
                  }}
                  className="rounded border border-border bg-surface px-2 py-1 text-xs"
                >
                  <option value="REGULAR">GST Reg: Regular</option>
                  <option value="COMPOSITION">GST Reg: Composition</option>
                  <option value="UNREGISTERED">GST Reg: Unregistered</option>
                </select>
              </div>
              <div className="text-[11px] text-text-secondary italic">
                Declaration:{" "}
                {sellerRegistrationType === "COMPOSITION"
                  ? "Composition taxable person, not eligible to collect tax on supplies"
                  : "Supply of exempted/nil-rated goods or services. No GST charged."}
              </div>
              {blockedTaxablePrompt && (
                <div className="flex items-center justify-between gap-2 rounded bg-amber-500/10 px-2.5 py-1.5 text-amber-700 dark:text-amber-300">
                  <span>
                    Taxable item not allowed on Bill of Supply. Use Tax Invoice.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setInvoiceType(InvoiceType.TAX_INVOICE);
                      setBlockedTaxablePrompt(false);
                    }}
                  >
                    Switch to Tax Invoice
                  </Button>
                </div>
              )}
            </div>
          )}

          {adjustmentDocumentTypes.has(invoiceType) && (
            <Select
              label="Original Invoice *"
              value={relatedInvoiceId}
              onChange={(e) => handleRelatedInvoiceSelect(e.target.value)}
            >
              <option value="">Select original invoice</option>
              {invoices
                .filter(
                  (invoice) =>
                    getDocumentStatus(invoice) === "POSTED" &&
                    Number(invoice.grandTotal) > 0 &&
                    [
                      InvoiceType.TAX_INVOICE,
                      InvoiceType.BILL_OF_SUPPLY,
                      InvoiceType.NON_GST,
                      InvoiceType.POS_RECEIPT,
                    ].includes(invoice.invoiceType),
                )
                .map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.invoiceNumber} · {invoice.customer?.name} · ₹
                    {Number(invoice.grandTotal).toFixed(2)}
                  </option>
                ))}
            </Select>
          )}

          {invoiceType === InvoiceType.RECURRING_INVOICE && (
            <Select
              label="Repeat Frequency"
              value={recurrenceFrequency}
              onChange={(e) =>
                setRecurrenceFrequency(e.target.value as RecurrenceFrequency)
              }
              options={[
                { value: RecurrenceFrequency.WEEKLY, label: "Weekly" },
                { value: RecurrenceFrequency.MONTHLY, label: "Monthly" },
                { value: RecurrenceFrequency.QUARTERLY, label: "Quarterly" },
                { value: RecurrenceFrequency.YEARLY, label: "Yearly" },
              ]}
            />
          )}

          {invoiceType === InvoiceType.SALES_ORDER && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3">
              <Select
                label="Source Document (Optional: Quotation)"
                value={relatedInvoiceId}
                onChange={(e) => handleRelatedInvoiceSelect(e.target.value)}
                options={[
                  { value: "", label: "None — Select Customer Directly" },
                  ...invoices
                    .filter(
                      (inv) =>
                        getDocumentStatus(inv) !== "CANCELLED" &&
                        inv.invoiceType === InvoiceType.QUOTATION &&
                        (!customerId || inv.customerId === customerId),
                    )
                    .map((inv) => ({
                      value: inv.id,
                      label: `${inv.invoiceNumber} — ${inv.customer?.name || ""} — ₹${Number(inv.grandTotal).toFixed(2)}`,
                    })),
                ]}
              />
            </div>
          )}

          {invoiceType === InvoiceType.DELIVERY_CHALLAN && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-border bg-surface-secondary/30 p-3">
              <Select
                label="Source Document (Optional: Sales Order / Tax Invoice)"
                value={relatedInvoiceId}
                onChange={(e) => handleRelatedInvoiceSelect(e.target.value)}
                options={[
                  { value: "", label: "None — Independent Delivery Challan" },
                  ...invoices
                    .filter(
                      (inv) =>
                        getDocumentStatus(inv) !== "CANCELLED" &&
                        (inv.invoiceType === InvoiceType.SALES_ORDER ||
                          inv.invoiceType === InvoiceType.TAX_INVOICE) &&
                        (!customerId || inv.customerId === customerId),
                    )
                    .map((inv) => ({
                      value: inv.id,
                      label: `${inv.invoiceNumber} (${String(inv.invoiceType).replace(/_/g, " ")}) — ${inv.customer?.name || ""}`,
                    })),
                ]}
              />
              <Select
                label="Reason for Transportation *"
                value={reasonForTransportation}
                onChange={(e) => setReasonForTransportation(e.target.value)}
                options={[
                  { value: "Job Work", label: "Job Work" },
                  { value: "Stock Transfer", label: "Stock Transfer" },
                  { value: "Repair", label: "Repair" },
                  { value: "Approval", label: "Approval" },
                  { value: "Others", label: "Others" },
                ]}
              />
            </div>
          )}

          <div
            className={
              invoiceType === InvoiceType.TAX_INVOICE ||
              invoiceType === InvoiceType.SALES_ORDER ||
              invoiceType === InvoiceType.SALES_RETURN ||
              invoiceType === InvoiceType.CREDIT_NOTE ||
              invoiceType === InvoiceType.DEBIT_NOTE
                ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
                : ""
            }
          >
            <CalendarPicker
              mode="date"
              label={
                invoiceType === InvoiceType.TAX_INVOICE
                  ? "Issue Date *"
                  : invoiceType === InvoiceType.SALES_ORDER
                    ? "Order Date *"
                    : invoiceType === InvoiceType.DELIVERY_CHALLAN
                      ? "Challan Date *"
                      : invoiceType === InvoiceType.SALES_RETURN
                        ? "Return Date *"
                        : invoiceType === InvoiceType.CREDIT_NOTE
                          ? "Credit Note Date *"
                          : invoiceType === InvoiceType.DEBIT_NOTE
                            ? "Debit Note Date *"
                            : "Document Date"
              }
              min="1900-01-01"
              max="9999-12-31"
              value={invoiceDate}
              onChange={(next) => {
                setInvoiceDate(next);
                if (next && dueDate && next > dueDate) {
                  setDueDate(next);
                }
              }}
              required
            />
            {(invoiceType === InvoiceType.TAX_INVOICE ||
              invoiceType === InvoiceType.SALES_ORDER) && (
              <CalendarPicker
                mode="date"
                label={
                  invoiceType === InvoiceType.SALES_ORDER
                    ? "Expected Delivery Date *"
                    : "Due Date *"
                }
                min={invoiceDate || "1900-01-01"}
                max="9999-12-31"
                value={dueDate}
                onChange={setDueDate}
                required
              />
            )}
            {invoiceType === InvoiceType.SALES_RETURN && (
              <Input
                label="Original Invoice Date"
                value={originalInvoiceDate || "—"}
                readOnly
                disabled
                className="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
              />
            )}
            {(invoiceType === InvoiceType.CREDIT_NOTE ||
              invoiceType === InvoiceType.DEBIT_NOTE) && (
              <Input
                label="Reference Invoice Number"
                value={referenceInvoiceNumber || "—"}
                readOnly
                disabled
                className="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
              />
            )}
          </div>

          {invoiceType === InvoiceType.SALES_RETURN ||
          invoiceType === InvoiceType.CREDIT_NOTE ||
          invoiceType === InvoiceType.DEBIT_NOTE ? (
            selectedCustomer && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-border bg-surface-secondary/30 p-3">
                <Input
                  label="Customer"
                  value={selectedCustomer.name || "—"}
                  readOnly
                  disabled
                  className="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
                />
                <Input
                  label="Mobile Number"
                  value={selectedCustomer.phone || "—"}
                  readOnly
                  disabled
                  className="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
                />
                <Input
                  label="Billing Address"
                  value={
                    selectedBillingAddress ||
                    customerBillingAddresses[0]?.label ||
                    selectedCustomer.billingAddress ||
                    "—"
                  }
                  readOnly
                  disabled
                  className="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
                />
              </div>
            )
          ) : (
            <div className="relative">
              <Input
                label={
                  invoiceType === InvoiceType.SALES_ORDER
                    ? "Customer *"
                    : invoiceType === InvoiceType.DELIVERY_CHALLAN
                      ? "Customer / Consignee *"
                      : "Bill To Customer *"
                }
                placeholder="Search customers by name, company, phone, or GSTIN"
                value={
                  customerSearch ||
                  (!customerMenuOpen ? selectedCustomer?.name || "" : "")
                }
                onFocus={() => {
                  setCustomerSearch("");
                  setCustomerMenuOpen(true);
                }}
                onBlur={() => setCustomerMenuOpen(false)}
                onChange={(e) => {
                  setCustomerSearch(e.target.value);
                  setCustomerId("");
                  setCustomerMenuOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && customerMenuOpen) {
                    e.preventDefault();
                    if (matchingCustomerOptions[0])
                      selectCustomer(matchingCustomerOptions[0]);
                  }
                }}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={customerMenuOpen}
                aria-controls="sales-customer-options"
                required={!customerId}
              />
              {customerMenuOpen && (
                <div
                  id="sales-customer-options"
                  role="listbox"
                  className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-md border border-border bg-surface shadow-lg"
                >
                  {customersLoading ? (
                    <p
                      role="status"
                      className="px-3 py-2 text-xs text-text-tertiary"
                    >
                      Loading customers...
                    </p>
                  ) : customersError ? (
                    <p role="alert" className="px-3 py-2 text-xs text-danger">
                      Unable to load customers: {customersError}
                    </p>
                  ) : matchingCustomerOptions.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-text-tertiary">
                      {customerSearch.trim()
                        ? "No customers match your search."
                        : "No customers have been added yet."}
                    </p>
                  ) : (
                    matchingCustomerOptions.map((customer) => (
                      <button
                        type="button"
                        role="option"
                        aria-selected={customer.id === customerId}
                        key={customer.id}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => selectCustomer(customer)}
                        className="block w-full border-b border-border/60 px-3 py-2 text-left last:border-0 hover:bg-surface-secondary"
                      >
                        <span className="block text-xs font-medium text-text-primary">
                          {customer.name}
                          {customer.companyName
                            ? ` · ${customer.companyName}`
                            : ""}
                        </span>
                        <span className="block text-[10px] text-text-tertiary">
                          {[customer.phone, customer.gstin]
                            .filter(Boolean)
                            .join(" · ") || "No contact/GSTIN"}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {invoiceType !== InvoiceType.SALES_RETURN &&
            invoiceType !== InvoiceType.CREDIT_NOTE &&
            invoiceType !== InvoiceType.DEBIT_NOTE &&
            selectedCustomer &&
            customerBillingAddresses.length > 0 && (
              <div>
                {customerBillingAddresses.length === 1 ? (
                  <div className="rounded-md border border-border/70 bg-surface-secondary/30 px-3 py-1.5 text-xs text-text-secondary">
                    <span className="font-medium text-text-primary">
                      Billing Address:
                    </span>{" "}
                    {customerBillingAddresses[0].label}
                  </div>
                ) : (
                  <Select
                    label="Billing Address *"
                    value={selectedBillingAddress}
                    required
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedBillingAddress(val);
                      const matched = customerBillingAddresses.find(
                        (a) => a.label === val,
                      );
                      if (matched?.stateCode)
                        setPlaceOfSupplyCode(matched.stateCode);
                      if (sameAsBilling) setShippingAddress(val);
                    }}
                    options={[
                      { value: "", label: "Select billing address..." },
                      ...customerBillingAddresses.map((a) => ({
                        value: a.label,
                        label: a.label,
                      })),
                    ]}
                  />
                )}
                {invoiceType === InvoiceType.SALES_ORDER && (
                  <div className="pt-1 border-t border-border/60">
                    <Input
                      label="Shipping Address"
                      placeholder="Where goods should be delivered"
                      value={shippingAddress}
                      onChange={(e) => {
                        setSameAsBilling(false);
                        setShippingAddress(e.target.value);
                      }}
                    />
                  </div>
                )}
              </div>
            )}

          {invoiceType === InvoiceType.DELIVERY_CHALLAN && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-border bg-surface-secondary/30 p-3">
              <Input
                label="Mobile Number"
                value={selectedCustomer?.phone || "—"}
                readOnly
                disabled
                className="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
              />
              <div className="sm:col-span-2">
                <Input
                  label="Delivery Address *"
                  placeholder="Destination of goods"
                  value={challanDeliveryAddress}
                  onChange={(e) => setChallanDeliveryAddress(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          {/* Sleek Compact Product Picker (hidden for Sales Return / Credit Note / Debit Note — items come from Original Invoice) */}
          {invoiceType !== InvoiceType.SALES_RETURN &&
            invoiceType !== InvoiceType.CREDIT_NOTE &&
            invoiceType !== InvoiceType.DEBIT_NOTE && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-secondary/30 p-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Input
                    aria-label="Search product"
                    placeholder="Add product by name, SKU, or barcode..."
                    value={productSearch}
                    onFocus={() => setProductMenuOpen(true)}
                    onBlur={() => setProductMenuOpen(false)}
                    onChange={(e) => {
                      setProductSearch(e.target.value);
                      setProductMenuOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && productMenuOpen) {
                        e.preventDefault();
                        if (productOptions[0]) selectProduct(productOptions[0]);
                      }
                    }}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={
                      productMenuOpen && productSearchTerm.length > 0
                    }
                    aria-controls="sales-product-options"
                  />
                  {productMenuOpen && productSearchTerm && (
                    <div
                      id="sales-product-options"
                      role="listbox"
                      className="absolute left-0 right-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-md border border-border bg-surface shadow-lg"
                    >
                      {productOptions.length === 0 ? (
                        <p className="px-3 py-2 text-xs text-text-tertiary">
                          No products match your search.
                        </p>
                      ) : (
                        productOptions.map((product) => (
                          <button
                            type="button"
                            role="option"
                            key={product.id}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => selectProduct(product)}
                            className="flex w-full items-center justify-between gap-2 border-b border-border/60 px-3 py-1.5 text-left last:border-0 hover:bg-surface-secondary"
                          >
                            <span className="min-w-0 truncate text-xs font-medium text-text-primary">
                              {product.name}
                              <span className="ml-1.5 font-mono text-[10px] text-text-tertiary">
                                {product.sku ||
                                  product.variants?.[0]?.sku ||
                                  ""}
                              </span>
                            </span>
                            <span className="shrink-0 text-[10px] font-mono text-text-secondary">
                              Qty {product.totalStock ?? 0} · ₹
                              {getProductUnitPrice(product)}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
                <div
                  className={`w-36 sm:w-44 transition-transform ${scanShaking ? "animate-pulse ring-2 ring-danger rounded-sm" : ""}`}
                >
                  <Input
                    aria-label="Scan barcode or SKU"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        scanBarcode();
                      }
                    }}
                    placeholder="Scan barcode or SKU..."
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setScannerOpen(true)}
                  className="h-8 w-8 shrink-0 !px-0"
                  title="Open camera barcode scanner (F2)"
                  aria-label="Open camera barcode scanner"
                  icon={<Camera className="h-4 w-4" />}
                >
                  <span className="sr-only">Open camera barcode scanner</span>
                </Button>
              </div>
            )}

          {invoiceType === InvoiceType.CREDIT_NOTE && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-3">
              <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                Credit Note Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Select
                  label="Credit Note Reason *"
                  value={creditNoteReason}
                  onChange={(e) => setCreditNoteReason(e.target.value)}
                  options={[
                    { value: "Sales Return", label: "Sales Return" },
                    { value: "Price Difference", label: "Price Difference" },
                    { value: "Discount", label: "Discount" },
                    { value: "Defective Goods", label: "Defective Goods" },
                    { value: "Tax Adjustment", label: "Tax Adjustment" },
                    { value: "Other", label: "Other" },
                  ]}
                />
                <Select
                  label="Adjustment Type *"
                  value={adjustmentType}
                  onChange={(e) =>
                    handleAdjustmentTypeChange(
                      e.target.value as
                        | "Full Invoice"
                        | "Selected Items"
                        | "Amount Only",
                    )
                  }
                  options={[
                    { value: "Full Invoice", label: "Full Invoice" },
                    { value: "Selected Items", label: "Selected Items" },
                    { value: "Amount Only", label: "Amount Only" },
                  ]}
                />
              </div>
              <Input
                label="Description"
                placeholder="Explanation of adjustment"
                value={creditNoteDescription}
                onChange={(e) => setCreditNoteDescription(e.target.value)}
              />
            </div>
          )}

          {invoiceType === InvoiceType.DEBIT_NOTE && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-3">
              <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                Debit Note Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Select
                  label="Debit Note Reason *"
                  value={debitNoteReason}
                  onChange={(e) => setDebitNoteReason(e.target.value)}
                  options={[
                    { value: "Price Difference", label: "Price Difference" },
                    {
                      value: "Additional Charges",
                      label: "Additional Charges",
                    },
                    { value: "Undercharged Tax", label: "Undercharged Tax" },
                    { value: "Other", label: "Other" },
                  ]}
                />
                <Select
                  label="Adjustment Type *"
                  value={debitAdjustmentType}
                  onChange={(e) =>
                    handleDebitAdjustmentTypeChange(
                      e.target.value as "Selected Items" | "Amount Only",
                    )
                  }
                  options={[
                    { value: "Selected Items", label: "Selected Items" },
                    { value: "Amount Only", label: "Amount Only" },
                  ]}
                />
              </div>
              <Input
                label="Adjustment Description"
                placeholder="Explanation of additional amount"
                value={debitAdjustmentDescription}
                onChange={(e) => setDebitAdjustmentDescription(e.target.value)}
              />
            </div>
          )}

          {/* Selected Line Items */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
              {invoiceType === InvoiceType.SALES_ORDER
                ? `Order Items (${items.length})`
                : invoiceType === InvoiceType.DELIVERY_CHALLAN
                  ? `Goods / Items Dispatched (${items.length})`
                  : invoiceType === InvoiceType.SALES_RETURN
                    ? `Returned Items (${items.length})`
                    : invoiceType === InvoiceType.CREDIT_NOTE
                      ? `Credit Note Items / Adjustments (${items.length})`
                      : invoiceType === InvoiceType.DEBIT_NOTE
                        ? `Debit Note Adjustments (${items.length})`
                        : `Invoice Line Items (${items.length})`}
            </p>
            {items.length === 0 ? (
              <div className="py-6 text-center text-xs text-text-tertiary border border-dashed border-border rounded">
                {invoiceType === InvoiceType.SALES_RETURN
                  ? "Select an Original Invoice above to load returnable items."
                  : invoiceType === InvoiceType.CREDIT_NOTE
                    ? "Select an Original Invoice above to load adjustable items."
                    : invoiceType === InvoiceType.DEBIT_NOTE
                      ? "Select an Original Invoice above to load items for debit adjustment."
                      : `Click any catalog item above to add it to this ${
                          invoiceType === InvoiceType.DELIVERY_CHALLAN
                            ? "challan"
                            : "invoice"
                        }.`}
              </div>
            ) : invoiceType === InvoiceType.DEBIT_NOTE &&
              debitAdjustmentType === "Amount Only" ? (
              <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Additional Taxable Amount *"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    value={debitOnlyAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDebitOnlyAmount(val);
                      const amt = Math.max(0, Number(val) || 0);
                      if (items[0]) {
                        setItems([
                          {
                            ...items[0],
                            quantity: 1,
                            quantityInput: "1",
                            unitPrice: amt,
                            unitPriceInput: formatNumericInput(amt),
                            gstRate: Number(debitOnlyGstRate) || 0,
                            discountAmount: 0,
                            discountAmountInput: "0",
                          },
                        ]);
                      }
                    }}
                    required
                  />
                  <Select
                    label="GST Rate (%)"
                    value={debitOnlyGstRate}
                    onChange={(e) => {
                      const nextRate = e.target.value;
                      setDebitOnlyGstRate(nextRate);
                      if (items[0]) {
                        setItems([
                          {
                            ...items[0],
                            gstRate: Number(nextRate) || 0,
                          },
                        ]);
                      }
                    }}
                    options={[
                      { value: "0", label: "0% (Nil / Exempt)" },
                      { value: "5", label: "5%" },
                      { value: "12", label: "12%" },
                      { value: "18", label: "18%" },
                      { value: "28", label: "28%" },
                    ]}
                  />
                </div>
                <p className="text-[11px] text-text-secondary">
                  Amount-Only Debit Note increases customer receivable and
                  records additional GST without changing inventory.
                </p>
              </div>
            ) : invoiceType === InvoiceType.DEBIT_NOTE ? (
              <div className="w-full space-y-2">
                <div className="grid grid-cols-[minmax(140px,2fr)_72px_72px_100px_86px_60px_96px] gap-1.5 px-2 text-[9px] font-semibold uppercase tracking-wide text-text-tertiary">
                  <span>Product</span>
                  <span>HSN</span>
                  <span className="text-center">Adj. Qty</span>
                  <span className="text-right">Addl. Price</span>
                  <span className="text-right">Taxable Adj.</span>
                  <span className="text-right">GST</span>
                  <span className="text-right">Adj. Amount</span>
                </div>
                {items.map((item, idx) => {
                  const calcItem = gstCalculation.items[idx];
                  const taxableAdj = calcItem?.taxableValue ?? 0;
                  const lineTotal = calcItem?.totalAmount ?? 0;
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-[minmax(140px,2fr)_72px_72px_100px_86px_60px_96px] items-center gap-1.5 p-2 bg-surface-secondary border border-border rounded text-xs"
                    >
                      <p className="min-w-0 font-medium text-text-primary truncate">
                        {item.name}
                      </p>
                      <span className="text-[11px] font-mono text-text-secondary truncate">
                        {item.hsnCode || "—"}
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={item.quantityInput}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                          const raw = normalizeNumericInput(e.target.value);
                          const parsed = Math.max(0, parseNumericInput(raw));
                          const copy = [...items];
                          copy[idx] = {
                            ...copy[idx],
                            quantity: parsed,
                            quantityInput: raw,
                          };
                          setItems(copy);
                        }}
                        className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unitPriceInput}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                          const raw = normalizeNumericInput(e.target.value);
                          const parsed = Math.max(0, parseNumericInput(raw));
                          const copy = [...items];
                          copy[idx] = {
                            ...copy[idx],
                            unitPrice: parsed,
                            unitPriceInput: raw,
                          };
                          setItems(copy);
                        }}
                        className="w-full min-w-0 h-7 px-1 text-right font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                      />
                      <span className="text-right font-mono text-text-secondary">
                        ₹{taxableAdj.toFixed(2)}
                      </span>
                      <span className="text-right font-mono text-text-secondary">
                        {getEffectiveGstRate(item)}%
                      </span>
                      <span className="text-right font-mono font-medium text-text-primary">
                        ₹{lineTotal.toFixed(2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : invoiceType === InvoiceType.CREDIT_NOTE &&
              adjustmentType === "Amount Only" ? (
              <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Credit Amount (Before Tax) *"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    value={creditOnlyAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreditOnlyAmount(val);
                      const amt = Math.max(0, Number(val) || 0);
                      if (items[0]) {
                        setItems([
                          {
                            ...items[0],
                            quantity: 1,
                            quantityInput: "1",
                            unitPrice: amt,
                            unitPriceInput: formatNumericInput(amt),
                            gstRate: Number(creditOnlyGstRate) || 0,
                            discountAmount: 0,
                            discountAmountInput: "0",
                          },
                        ]);
                      }
                    }}
                    required
                  />
                  <Select
                    label="GST Rate (%)"
                    value={creditOnlyGstRate}
                    onChange={(e) => {
                      const nextRate = e.target.value;
                      setCreditOnlyGstRate(nextRate);
                      if (items[0]) {
                        setItems([
                          {
                            ...items[0],
                            gstRate: Number(nextRate) || 0,
                          },
                        ]);
                      }
                    }}
                    options={[
                      { value: "0", label: "0% (Nil / Exempt)" },
                      { value: "5", label: "5%" },
                      { value: "12", label: "12%" },
                      { value: "18", label: "18%" },
                      { value: "28", label: "28%" },
                    ]}
                  />
                </div>
                <p className="text-[11px] text-text-secondary">
                  Amount-Only Credit adjusts invoice value without returning
                  physical goods or changing inventory.
                </p>
              </div>
            ) : invoiceType === InvoiceType.SALES_RETURN ||
              invoiceType === InvoiceType.CREDIT_NOTE ? (
              <div className="w-full space-y-2">
                <div className="grid grid-cols-[minmax(140px,2fr)_72px_84px_80px_84px_60px_96px] gap-1.5 px-2 text-[9px] font-semibold uppercase tracking-wide text-text-tertiary">
                  <span>Product</span>
                  <span className="text-center">Orig. Qty</span>
                  <span className="text-center">
                    {invoiceType === InvoiceType.CREDIT_NOTE
                      ? "Prev. Adj."
                      : "Prev. Ret."}
                  </span>
                  <span className="text-center">
                    {invoiceType === InvoiceType.CREDIT_NOTE
                      ? "Adj. Qty"
                      : "Return Qty"}
                  </span>
                  <span className="text-right">Unit Price</span>
                  <span className="text-right">GST</span>
                  <span className="text-right">
                    {invoiceType === InvoiceType.CREDIT_NOTE
                      ? "Credit Amt"
                      : "Return Value"}
                  </span>
                </div>
                {items.map((item, idx) => {
                  const lineReturnVal =
                    gstCalculation.items[idx]?.totalAmount ?? 0;
                  const isFullInvoiceCredit =
                    invoiceType === InvoiceType.CREDIT_NOTE &&
                    adjustmentType === "Full Invoice";
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-[minmax(140px,2fr)_72px_84px_80px_84px_60px_96px] items-center gap-1.5 p-2 bg-surface-secondary border border-border rounded text-xs"
                    >
                      <p className="min-w-0 font-medium text-text-primary truncate">
                        {item.name}
                      </p>
                      <input
                        type="text"
                        readOnly
                        disabled
                        value={item.orderedQty ?? item.quantity}
                        className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed text-xs"
                      />
                      <input
                        type="text"
                        readOnly
                        disabled
                        value={item.prevDeliveredQty ?? 0}
                        className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed text-xs"
                      />
                      <input
                        type="number"
                        min="0"
                        max={item.remainingQty ?? item.orderedQty}
                        step={
                          Number.isInteger(item.orderedQty ?? 1) ? 1 : "any"
                        }
                        readOnly={isFullInvoiceCredit}
                        disabled={isFullInvoiceCredit}
                        value={item.quantityInput}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                          if (isFullInvoiceCredit) return;
                          const raw = normalizeNumericInput(e.target.value);
                          const parsed = Math.max(0, parseNumericInput(raw));
                          const maxRet =
                            item.remainingQty ?? item.orderedQty ?? parsed;
                          const clamped = Math.min(maxRet, parsed);
                          const copy = [...items];
                          const origTotal = item.orderedQty || 1;
                          const prevUnitDisc =
                            origTotal > 0 && item.quantity > 0
                              ? item.discountAmount / item.quantity
                              : (item.origDiscount || 0) / origTotal;
                          copy[idx] = {
                            ...copy[idx],
                            quantity: clamped,
                            quantityInput:
                              parsed > maxRet ? String(clamped) : raw,
                            discountAmount: clamped * prevUnitDisc,
                          };
                          setItems(copy);
                        }}
                        className={
                          isFullInvoiceCredit
                            ? "w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed text-xs"
                            : "w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                        }
                        aria-label={`Return quantity of ${item.name}`}
                      />
                      <span className="h-7 px-1.5 flex items-center justify-end rounded border border-border bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary font-mono">
                        ₹{item.unitPrice.toFixed(2)}
                      </span>
                      <span className="h-7 px-1.5 flex items-center justify-end rounded border border-border bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary font-mono">
                        {getEffectiveGstRate(item)}%
                      </span>
                      <span className="h-7 px-1.5 flex items-center justify-end rounded border border-border bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary font-mono font-semibold">
                        ₹{lineReturnVal.toFixed(2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : invoiceType === InvoiceType.DELIVERY_CHALLAN ? (
              <div className="w-full space-y-2">
                <div className="grid grid-cols-[minmax(140px,2fr)_80px_60px_84px_minmax(140px,2fr)_24px] gap-1.5 px-2 text-[9px] font-semibold uppercase tracking-wide text-text-tertiary">
                  <span>Product</span>
                  <span>HSN Code</span>
                  <span>Unit</span>
                  <span>Quantity</span>
                  <span>Description</span>
                  <span aria-hidden="true" />
                </div>
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[minmax(140px,2fr)_80px_60px_84px_minmax(140px,2fr)_24px] items-center gap-1.5 p-2 bg-surface-secondary border border-border rounded text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary truncate">
                        {item.name}
                      </p>
                      {item.orderedQty !== undefined && (
                        <p className="text-[10px] text-text-tertiary font-mono">
                          Ord: {item.orderedQty} · Prev:{" "}
                          {item.prevDeliveredQty || 0} · Rem:{" "}
                          {item.remainingQty}
                        </p>
                      )}
                    </div>
                    <input
                      type="text"
                      readOnly
                      disabled
                      value={item.hsnCode || "—"}
                      className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed text-xs"
                    />
                    <input
                      type="text"
                      readOnly
                      disabled
                      value={item.unitName || "—"}
                      className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      max={
                        item.remainingQty !== undefined
                          ? item.remainingQty
                          : undefined
                      }
                      step={Number.isInteger(item.quantity) ? 1 : "any"}
                      value={item.quantityInput}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => updateQuantity(idx, e.target.value)}
                      className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                      aria-label={`Quantity of ${item.name}`}
                    />
                    <input
                      type="text"
                      placeholder="Item description / condition"
                      value={item.description || ""}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].description = e.target.value;
                        setItems(copy);
                      }}
                      className="w-full min-w-0 h-7 px-2 border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                      aria-label={`Description of ${item.name}`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setItems(items.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove ${item.name}`}
                      className="text-danger flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="w-full space-y-2">
                <div className="grid grid-cols-[minmax(140px,2fr)_78px_54px_60px_78px_60px_70px_84px_24px] gap-1.5 px-2 text-[9px] font-semibold uppercase tracking-wide text-text-tertiary">
                  <span>Product</span>
                  <span>GST</span>
                  <span>Unit</span>
                  <span>Qty</span>
                  <span>Unit Price</span>
                  <span>Disc. %</span>
                  <span>Disc. Amt</span>
                  <span>Line Total</span>
                  <span aria-hidden="true" />
                </div>
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[minmax(140px,2fr)_78px_54px_60px_78px_60px_70px_84px_24px] items-center gap-1.5 p-2 bg-surface-secondary border border-border rounded text-xs"
                  >
                    <p className="min-w-0 font-medium text-text-primary truncate">
                      {item.name}
                    </p>
                    <Select
                      aria-label={`GST rate for ${item.name}`}
                      value={String(getEffectiveGstRate(item))}
                      onChange={(e) =>
                        updateItemTaxRate(idx, Number(e.target.value))
                      }
                      options={[
                        ...(!taxRateOptions.some(
                          (taxRate) =>
                            Number(taxRate.value) === getEffectiveGstRate(item),
                        )
                          ? [
                              {
                                value: String(getEffectiveGstRate(item)),
                                label: `${getEffectiveGstRate(item)}% (product rate)`,
                              },
                            ]
                          : []),
                        ...taxRateOptions,
                      ]}
                      disabled={
                        !canChangeItemTax ||
                        taxRateOptions.length === 0 ||
                        invoiceTaxRate !== ""
                      }
                      className={`min-w-0 px-1 pr-5 ${
                        !canChangeItemTax ||
                        taxRateOptions.length === 0 ||
                        invoiceTaxRate !== ""
                          ? "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
                          : "bg-white text-slate-900 dark:bg-surface dark:text-text-primary"
                      }`}
                    />
                    <input
                      type="text"
                      readOnly
                      disabled
                      aria-label={`Unit for ${item.name}`}
                      value={item.unitName || "—"}
                      className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      step={Number.isInteger(item.quantity) ? 1 : "any"}
                      value={item.quantityInput}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => updateQuantity(idx, e.target.value)}
                      className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                      aria-label={`Quantity of ${item.name}`}
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      readOnly
                      disabled
                      value={item.unitPriceInput}
                      className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed text-xs"
                      aria-label={`Unit price of ${item.name}`}
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={item.discountPercentInput}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) =>
                        updateItemDiscountPercent(idx, e.target.value)
                      }
                      className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                      aria-label={`Discount percentage on ${item.name}`}
                      title="Discount percentage"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.discountAmountInput}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) =>
                        updateItemDiscountAmount(idx, e.target.value)
                      }
                      className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                      aria-label={`Discount amount on ${item.name}`}
                      title="Item discount amount"
                    />
                    <span className="h-7 px-1.5 flex items-center justify-end rounded border border-border bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary font-mono font-medium whitespace-nowrap">
                      ₹
                      {Math.max(
                        0,
                        item.quantity * item.unitPrice - item.discountAmount,
                      ).toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="justify-self-center p-1 text-text-tertiary hover:text-red-500 rounded"
                      title={`Remove ${item.name}`}
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Invoice Summary Box (hidden for Delivery Challan; discount/charges also hidden for Sales Return / Credit Note / Debit Note) */}
          {invoiceType !== InvoiceType.DELIVERY_CHALLAN &&
            invoiceType !== InvoiceType.SALES_RETURN &&
            invoiceType !== InvoiceType.CREDIT_NOTE &&
            invoiceType !== InvoiceType.DEBIT_NOTE && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label={
                      invoiceType === InvoiceType.SALES_ORDER
                        ? "Order Discount %"
                        : "Invoice Discount %"
                    }
                    type="text"
                    inputMode="decimal"
                    value={invoiceDiscountPercentInput}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const enteredPercent = Math.max(
                        0,
                        parseNumericInput(e.target.value),
                      );
                      const percent = Math.min(100, enteredPercent);
                      setInvoiceDiscountPercentInput(
                        enteredPercent > 100
                          ? String(percent)
                          : normalizeNumericInput(e.target.value),
                      );
                      setInvoiceDiscountInputMode("percent");
                      setInvoiceDiscountPercent(percent);
                      const amount = (invoiceDiscountableBase * percent) / 100;
                      setInvoiceDiscount(amount);
                      setInvoiceDiscountAmountInput(formatNumericInput(amount));
                    }}
                  />
                  <Input
                    label={
                      invoiceType === InvoiceType.SALES_ORDER
                        ? "Order Discount Amount"
                        : "Invoice Discount Amount"
                    }
                    type="text"
                    inputMode="decimal"
                    value={invoiceDiscountAmountInput}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const enteredAmount = Math.max(
                        0,
                        parseNumericInput(e.target.value),
                      );
                      const amount =
                        invoiceDiscountableBase > 0
                          ? Math.min(invoiceDiscountableBase, enteredAmount)
                          : enteredAmount;
                      const amountText =
                        invoiceDiscountableBase > 0 && amount < enteredAmount
                          ? String(amount)
                          : normalizeNumericInput(e.target.value);
                      setInvoiceDiscountAmountInput(amountText);
                      setInvoiceDiscountInputMode("amount");
                      setInvoiceDiscount(amount);
                      const percent =
                        invoiceDiscountableBase > 0
                          ? (amount / invoiceDiscountableBase) * 100
                          : 0;
                      setInvoiceDiscountPercent(percent);
                      setInvoiceDiscountPercentInput(
                        formatNumericInput(percent),
                      );
                    }}
                  />
                </div>

                {/* Additional Charges */}
                <div className="space-y-2 border-t border-border pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-text-primary">
                      Additional Charges
                    </span>
                    <div className="relative">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowChargeMenu((prev) => !prev)}
                        icon={<Plus className="w-3 h-3" />}
                      >
                        Add Charge
                      </Button>
                      {showChargeMenu && (
                        <div className="absolute right-0 mt-1 w-56 z-30 rounded-lg border border-border bg-surface shadow-lg py-1 divide-y divide-border/50">
                          {DEFAULT_ADDITIONAL_CHARGES.map((charge) => (
                            <button
                              key={charge.id}
                              type="button"
                              onClick={() => addCharge(charge.name)}
                              className="w-full text-left px-3 py-2 text-xs text-text-primary hover:bg-surface-secondary"
                            >
                              {charge.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  {charges.map((ch, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-1.5 items-center text-xs"
                    >
                      <input
                        value={ch.name}
                        readOnly
                        disabled
                        className="col-span-7 h-8 px-2 rounded border border-border bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
                        placeholder="Charge Name"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={ch.amount}
                        onFocus={(e) => e.currentTarget.select()}
                        onClick={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                          const copy = [...charges];
                          copy[idx].amount = e.target.value;
                          setCharges(copy);
                        }}
                        className="col-span-4 h-8 px-2 rounded border border-border bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-right font-mono"
                        placeholder="Amt"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setCharges(charges.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 text-danger flex justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

          {invoiceType === InvoiceType.SALES_RETURN && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-3">
              <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                Return Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <Select
                  label="Return Reason *"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  options={[
                    { value: "Damaged", label: "Damaged" },
                    { value: "Defective", label: "Defective" },
                    { value: "Wrong Product", label: "Wrong Product" },
                    {
                      value: "Customer Preference",
                      label: "Customer Preference",
                    },
                    { value: "Other", label: "Other" },
                  ]}
                />
                <Select
                  label="Item Condition *"
                  value={itemCondition}
                  onChange={(e) => setItemCondition(e.target.value)}
                  options={[
                    { value: "Good", label: "Good" },
                    { value: "Damaged", label: "Damaged" },
                    { value: "Defective", label: "Defective" },
                  ]}
                />
                <Input
                  label="Return To Warehouse *"
                  value={returnToWarehouse}
                  onChange={(e) => setReturnToWarehouse(e.target.value)}
                  placeholder="Main Warehouse"
                  required
                />
                <Select
                  label="Stock Treatment *"
                  value={stockTreatment}
                  onChange={(e) => setStockTreatment(e.target.value)}
                  options={[
                    { value: "Restock", label: "Restock" },
                    { value: "Damaged Stock", label: "Damaged Stock" },
                    { value: "Send for Repair", label: "Send for Repair" },
                  ]}
                />
              </div>
            </div>
          )}

          {(invoiceType === InvoiceType.PROFORMA ||
            invoiceType === InvoiceType.SALES_ORDER) && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-text-primary uppercase tracking-wider font-mono">
                {invoiceType === InvoiceType.PROFORMA
                  ? "Requested Advance *"
                  : "Advance Payment"}
              </span>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded border border-border overflow-hidden text-xs">
                  <button
                    type="button"
                    onClick={() => setRequestedAdvanceMode("amount")}
                    className={`px-2 py-1 ${
                      requestedAdvanceMode === "amount"
                        ? "bg-accent text-white"
                        : "bg-surface text-text-secondary"
                    }`}
                  >
                    ₹
                  </button>
                  <button
                    type="button"
                    onClick={() => setRequestedAdvanceMode("percent")}
                    className={`px-2 py-1 ${
                      requestedAdvanceMode === "percent"
                        ? "bg-accent text-white"
                        : "bg-surface text-text-secondary"
                    }`}
                  >
                    %
                  </button>
                </div>
                <input
                  type="number"
                  min={
                    invoiceType === InvoiceType.PROFORMA
                      ? requestedAdvanceMode === "amount"
                        ? "0.01"
                        : "0.1"
                      : "0"
                  }
                  max={
                    requestedAdvanceMode === "amount"
                      ? Math.max(0, grandTotal)
                      : 100
                  }
                  step={requestedAdvanceMode === "amount" ? "0.01" : "0.1"}
                  required={invoiceType === InvoiceType.PROFORMA}
                  placeholder={
                    requestedAdvanceMode === "amount" ? "Amount" : "Percent"
                  }
                  value={
                    requestedAdvanceMode === "amount"
                      ? requestedAdvance
                      : requestedAdvancePercent
                  }
                  onChange={(e) =>
                    requestedAdvanceMode === "amount"
                      ? setRequestedAdvance(e.target.value)
                      : setRequestedAdvancePercent(e.target.value)
                  }
                  className="w-36 h-8 px-2 rounded border border-border bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-right font-mono text-xs"
                />
              </div>
            </div>
          )}

          {invoiceType !== InvoiceType.DELIVERY_CHALLAN && (
            <>
              <div className="p-3 bg-surface-secondary border border-border rounded space-y-1.5 text-xs font-mono">
                <div className="flex justify-between text-text-secondary">
                  <span>
                    {invoiceType === InvoiceType.SALES_RETURN
                      ? "Return Subtotal:"
                      : invoiceType === InvoiceType.CREDIT_NOTE ||
                          invoiceType === InvoiceType.DEBIT_NOTE
                        ? "Adjustment Subtotal:"
                        : "Subtotal:"}
                  </span>
                  <span>₹ {subtotal.toFixed(2)}</span>
                </div>
                {invoiceType !== InvoiceType.DEBIT_NOTE && (
                  <div className="flex justify-between text-text-secondary">
                    <span>
                      {invoiceType === InvoiceType.SALES_RETURN
                        ? "Original Discount Adjustment:"
                        : invoiceType === InvoiceType.CREDIT_NOTE
                          ? "Discount Adjustment:"
                          : "Total Discount:"}
                    </span>
                    <span>₹ {totalDiscount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-text-secondary">
                  <span>
                    {invoiceType === InvoiceType.SALES_RETURN
                      ? "Return Taxable Amount:"
                      : invoiceType === InvoiceType.CREDIT_NOTE
                        ? "Credit Taxable Amount:"
                        : invoiceType === InvoiceType.DEBIT_NOTE
                          ? "Additional Taxable Amount:"
                          : "Taxable Amount:"}
                  </span>
                  <span>₹ {totalTaxable.toFixed(2)}</span>
                </div>
                {invoiceType !== InvoiceType.BILL_OF_SUPPLY ? (
                  <details className="group space-y-1">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-text-secondary">
                      <span className="flex items-center gap-1">
                        {invoiceType === InvoiceType.SALES_RETURN
                          ? `Return GST (${gstCalculation.isInterState ? "IGST" : "CGST+SGST"}):`
                          : invoiceType === InvoiceType.CREDIT_NOTE
                            ? `GST Adjustment (${gstCalculation.isInterState ? "IGST" : "CGST+SGST"}):`
                            : invoiceType === InvoiceType.DEBIT_NOTE
                              ? `Additional GST (${gstCalculation.isInterState ? "IGST" : "CGST+SGST"}):`
                              : `Tax (GST ${gstCalculation.isInterState ? "IGST" : "CGST+SGST"}):`}
                        <ChevronRight className="h-3 w-3 transition-transform duration-150 group-open:rotate-90" />
                      </span>
                      <span>₹ {totalTax.toFixed(2)}</span>
                    </summary>
                    <div className="ml-3 space-y-1 border-l border-border pl-2">
                      {gstBreakdown.map(([rate, breakdown]) => (
                        <div
                          key={rate}
                          className="flex justify-between gap-2 text-text-secondary"
                        >
                          <span>
                            GST {rate}% — taxable ₹
                            {breakdown.taxableValue.toFixed(2)}:
                          </span>
                          <span>₹ {breakdown.taxAmount.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                ) : (
                  <div className="flex justify-between text-text-secondary">
                    <span>Tax (GST):</span>
                    <span>₹ {totalTax.toFixed(2)}</span>
                  </div>
                )}
                {invoiceType !== InvoiceType.SALES_RETURN &&
                  invoiceType !== InvoiceType.CREDIT_NOTE &&
                  invoiceType !== InvoiceType.DEBIT_NOTE &&
                  (charges.length > 0 ? (
                    <details className="group space-y-1">
                      <summary className="flex cursor-pointer list-none items-center justify-between text-text-secondary">
                        <span className="flex items-center gap-1">
                          Additional Charges:
                          <ChevronRight className="h-3 w-3 transition-transform duration-150 group-open:rotate-90" />
                        </span>
                        <span>₹ {additionalCharges.toFixed(2)}</span>
                      </summary>
                      <div className="ml-3 space-y-1 border-l border-border pl-2 text-text-secondary">
                        {charges.map((ch, idx) => (
                          <div key={idx} className="flex justify-between">
                            <span>{ch.name}:</span>
                            <span>
                              ₹ {Math.max(0, Number(ch.amount || 0)).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : (
                    <div className="flex justify-between text-text-secondary">
                      <span>Additional Charges:</span>
                      <span>₹ {additionalCharges.toFixed(2)}</span>
                    </div>
                  ))}
                {invoiceType !== InvoiceType.BILL_OF_SUPPLY && (
                  <div className="pt-1 border-t border-border space-y-1.5">
                    {gstCalculation.isInterState ? (
                      <div className="flex justify-between text-text-secondary">
                        <span>IGST:</span>
                        <span>₹ {totalIgst.toFixed(2)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between text-text-secondary">
                          <span>CGST:</span>
                          <span>₹ {totalCgst.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-text-secondary">
                          <span>SGST:</span>
                          <span>₹ {totalSgst.toFixed(2)}</span>
                        </div>
                      </>
                    )}
                  </div>
                )}
                <div
                  className={`flex justify-between text-text-secondary ${
                    invoiceType === InvoiceType.BILL_OF_SUPPLY
                      ? "pt-1 border-t border-border"
                      : ""
                  }`}
                >
                  <span>Round Off (Auto):</span>
                  <span>₹ {roundOffAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-base font-semibold text-text-primary">
                  <span>
                    {invoiceType === InvoiceType.PROFORMA
                      ? "Estimated Total:"
                      : invoiceType === InvoiceType.SALES_ORDER
                        ? "Order Total:"
                        : invoiceType === InvoiceType.SALES_RETURN
                          ? "Total Return Value:"
                          : invoiceType === InvoiceType.CREDIT_NOTE
                            ? "Total Credit Note Amount:"
                            : invoiceType === InvoiceType.DEBIT_NOTE
                              ? "Total Debit Note Amount:"
                              : "Grand Total:"}
                  </span>
                  <span className="text-accent">₹ {grandTotal.toFixed(2)}</span>
                </div>
                {(invoiceType === InvoiceType.PROFORMA ||
                  invoiceType === InvoiceType.SALES_ORDER) &&
                  resolvedRequestedAdvance > 0 && (
                    <>
                      <div className="flex justify-between text-text-secondary">
                        <span>
                          Advance Requested (
                          {Number.isInteger(resolvedRequestedAdvancePercent)
                            ? resolvedRequestedAdvancePercent.toFixed(0)
                            : resolvedRequestedAdvancePercent.toFixed(1)}
                          %):
                        </span>
                        <span>₹ {resolvedRequestedAdvance.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-text-secondary font-semibold">
                        <span>Balance Payable:</span>
                        <span>
                          ₹{" "}
                          {Math.max(
                            0,
                            grandTotal - resolvedRequestedAdvance,
                          ).toFixed(2)}
                        </span>
                      </div>
                    </>
                  )}
                {invoiceType !== InvoiceType.QUOTATION &&
                  invoiceType !== InvoiceType.PROFORMA &&
                  invoiceType !== InvoiceType.SALES_ORDER &&
                  invoiceType !== InvoiceType.SALES_RETURN &&
                  invoiceType !== InvoiceType.CREDIT_NOTE &&
                  invoiceType !== InvoiceType.DEBIT_NOTE && (
                    <>
                      <div className="flex justify-between text-text-secondary">
                        <span>Paid Amount:</span>
                        <span>₹ {paidAmount.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-text-secondary">
                        <span>Outstanding Amount:</span>
                        <span>₹ {outstandingAmount.toFixed(2)}</span>
                      </div>
                    </>
                  )}
                {hasExcessivePayment && (
                  <p role="alert" className="text-danger">
                    Payments cannot exceed the invoice total.
                  </p>
                )}
              </div>
            </>
          )}

          {invoiceType === InvoiceType.DELIVERY_CHALLAN && (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-3">
                <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                  Transportation Details
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  <Select
                    label="Delivery Method *"
                    value={challanDeliveryMethod}
                    onChange={(e) => setChallanDeliveryMethod(e.target.value)}
                    options={[
                      { value: "Pickup", label: "Pickup" },
                      { value: "Transport", label: "Transport" },
                      { value: "Courier", label: "Courier" },
                    ]}
                  />
                  <CalendarPicker
                    mode="date"
                    label="Expected Delivery Date"
                    min={invoiceDate || "1900-01-01"}
                    max="9999-12-31"
                    value={challanExpectedDeliveryDate}
                    onChange={setChallanExpectedDeliveryDate}
                  />
                  <Input
                    label="Transporter Name"
                    placeholder="Transport company"
                    value={transporterName}
                    onChange={(e) => setTransporterName(e.target.value)}
                  />
                  <Input
                    label="Vehicle Number"
                    placeholder="e.g. TN-01-AB-1234"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                  />
                  <Input
                    label="E-Way Bill Number"
                    placeholder="Applicable E-Way Bill ref"
                    value={ewayBillNumber}
                    onChange={(e) => setEwayBillNumber(e.target.value)}
                  />
                </div>
              </div>
              <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-2">
                <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                  Delivery Instructions
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    label="Notes"
                    placeholder="Special delivery instructions"
                    value={deliveryInstructions}
                    onChange={(e) => setDeliveryInstructions(e.target.value)}
                  />
                  <Input
                    label="Internal Remarks"
                    placeholder="Internal dispatch notes"
                    value={challanInternalRemarks}
                    onChange={(e) => setChallanInternalRemarks(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {invoiceType === InvoiceType.CREDIT_NOTE && (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-3">
                <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                  Refund / Settlement
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Select
                    label="Settlement Method"
                    value={settlementMethod}
                    onChange={(e) => setSettlementMethod(e.target.value)}
                    options={[
                      {
                        value: "",
                        label: "Select settlement method (optional)",
                      },
                      { value: "Cash", label: "Cash" },
                      { value: "Bank", label: "Bank" },
                      { value: "UPI", label: "UPI" },
                      {
                        value: "Adjust Against Future Invoice",
                        label: "Adjust Against Future Invoice",
                      },
                    ]}
                  />
                  <Input
                    label="Refund Amount"
                    type="number"
                    min="0"
                    max={Math.max(0, grandTotal)}
                    step="0.01"
                    placeholder="Actual amount refunded, if applicable"
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adjustAgainstFutureInvoice}
                    onChange={(e) =>
                      setAdjustAgainstFutureInvoice(e.target.checked)
                    }
                    className="rounded border-border"
                  />
                  <span>Adjust Against Future Invoice</span>
                </label>
                <p className="text-[11px] text-text-secondary">
                  Issuing a Credit Note reduces customer receivable or records a
                  refundable/adjustable credit balance without automatically
                  changing inventory.
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-2">
                <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                  Notes
                </p>
                <Input
                  label="Internal Remarks"
                  placeholder="Internal credit note remarks"
                  value={creditNoteInternalRemarks}
                  onChange={(e) => setCreditNoteInternalRemarks(e.target.value)}
                />
              </div>
            </div>
          )}

          {invoiceType === InvoiceType.SALES_RETURN && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-2">
              <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                Notes
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  label="Customer Remarks"
                  placeholder="Reason or explanation from customer"
                  value={returnCustomerRemarks}
                  onChange={(e) => setReturnCustomerRemarks(e.target.value)}
                />
                <Input
                  label="Internal Remarks"
                  placeholder="Internal inspection / return notes"
                  value={returnInternalRemarks}
                  onChange={(e) => setReturnInternalRemarks(e.target.value)}
                />
              </div>
              <p className="text-[11px] text-text-secondary">
                Note: A Sales Return updates stock according to Stock Treatment.
                Issue a Credit Note separately for financial and GST adjustment
                if applicable.
              </p>
            </div>
          )}

          {invoiceType === InvoiceType.DEBIT_NOTE && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-3">
              <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                Payment Terms & Notes
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <CalendarPicker
                  mode="date"
                  label="Due Date"
                  min={invoiceDate || "1900-01-01"}
                  max="9999-12-31"
                  value={dueDate}
                  onChange={setDueDate}
                />
                <Input
                  label="Settlement Terms"
                  placeholder="How the additional amount will be collected"
                  value={debitSettlementTerms}
                  onChange={(e) => setDebitSettlementTerms(e.target.value)}
                />
              </div>
              <Input
                label="Internal Remarks"
                placeholder="Internal debit note remarks"
                value={debitNoteInternalRemarks}
                onChange={(e) => setDebitNoteInternalRemarks(e.target.value)}
              />
              <p className="text-[11px] text-text-secondary">
                Issuing a Debit Note increases customer receivable and records
                additional GST without modifying the original invoice or
                collecting payment here.
              </p>
            </div>
          )}

          {invoiceType === InvoiceType.SALES_ORDER && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 space-y-2">
              <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                Notes
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  label="Customer Notes"
                  placeholder="Instructions from customer"
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                />
                <Input
                  label="Internal Remarks"
                  placeholder="Internal order-related notes"
                  value={internalRemarks}
                  onChange={(e) => setInternalRemarks(e.target.value)}
                />
              </div>
            </div>
          )}

          {paymentDocumentTypes.has(invoiceType) && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
                Initial Payment & Credit
              </p>
              {payments.map((payment, index) => {
                const referenceMeta = getPaymentReferenceMeta(payment.mode);
                return (
                  <div key={index} className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-4 items-end gap-2">
                      <Select
                        label="Payment Mode"
                        value={payment.mode}
                        onChange={(e) => {
                          const copy = [...payments];
                          copy[index].mode = e.target.value as PaymentMode;
                          copy[index].reference = "";
                          setPayments(copy);
                        }}
                        options={paymentModeOptions}
                      />
                      <Input
                        label={referenceMeta.label}
                        placeholder={referenceMeta.placeholder}
                        value={payment.reference || ""}
                        onChange={(e) => {
                          const copy = [...payments];
                          copy[index].reference = e.target.value;
                          setPayments(copy);
                        }}
                        required={payment.amount > 0}
                      />
                      <Input
                        label="Amount Received"
                        type="number"
                        min="0"
                        max={Math.max(0, grandTotal)}
                        step="0.01"
                        value={payment.amount}
                        onChange={(e) => {
                          const copy = [...payments];
                          copy[index].amount = Math.max(
                            0,
                            Number(e.target.value),
                          );
                          setPayments(copy);
                          setPaymentAmountManuallyChanged(true);
                        }}
                      />
                      <Input
                        label="Credit Amount"
                        type="number"
                        min="0"
                        max={Math.max(0, grandTotal)}
                        step="0.01"
                        value={outstandingAmount.toFixed(2)}
                        readOnly
                        className="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {invoiceType === InvoiceType.TAX_INVOICE && selectedCustomer && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 text-xs space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <span className="text-text-tertiary block">
                    Customer GSTIN &amp; Billing Address
                  </span>
                  <span className="font-mono font-medium text-text-primary">
                    {selectedCustomer.gstin || "Unregistered (B2C)"}
                  </span>
                  <div className="text-text-secondary">
                    {selectedCustomer.billingAddress || "No billing address"}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-text-secondary">
                    Place of Supply (State)
                  </label>
                  <select
                    value={
                      placeOfSupplyCode ||
                      selectedCustomer.billingStateCode ||
                      "33"
                    }
                    onChange={(e) => setPlaceOfSupplyCode(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.code} — {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                <label className="flex items-center gap-1.5 text-text-secondary">
                  <input
                    type="checkbox"
                    checked={sameAsBilling}
                    onChange={(e) => {
                      setSameAsBilling(e.target.checked);
                      if (e.target.checked)
                        setShippingAddress(
                          selectedCustomer.billingAddress || "",
                        );
                    }}
                  />
                  Shipping address same as billing
                </label>
                <span className="font-medium text-text-primary">
                  In Words: {amountInWordsINR(grandTotal)}
                </span>
              </div>
              {!sameAsBilling && (
                <Input
                  label="Shipping Address"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                />
              )}
              {grandTotal > 50000 && (
                <div className="rounded bg-amber-500/10 px-2.5 py-1.5 text-amber-700 dark:text-amber-300">
                  E-Way Bill threshold exceeded (&gt; ₹50,000): capture
                  transporter / vehicle details in Notes or GST Management.
                </div>
              )}
              <div className="flex flex-wrap gap-4 pt-1 text-text-secondary">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={sendEmail}
                    onChange={(e) => setSendEmail(e.target.checked)}
                  />
                  Send PDF via Email
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={sendWhatsapp}
                    onChange={(e) => setSendWhatsapp(e.target.checked)}
                  />
                  Send PDF via WhatsApp
                </label>
              </div>
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setEditingDraftId(null);
                setIsDrawerOpen(false);
              }}
            >
              Cancel
            </Button>
            {invoiceType === InvoiceType.RECURRING_INVOICE ? (
              <Button type="submit" variant="primary" loading={submitting}>
                Save Recurring Template
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  loading={submitting}
                  onClick={() => submitSalesDocument(true)}
                >
                  Save Draft
                </Button>
                <Button type="submit" variant="primary" loading={submitting}>
                  Issue &amp; Post Document
                </Button>
              </>
            )}
          </div>
        </form>
      </Modal>

      <Drawer
        isOpen={Boolean(paymentInvoice)}
        onClose={() => setPaymentInvoice(null)}
        title={`Record Payment${paymentInvoice ? ` · ${paymentInvoice.invoiceNumber}` : ""}`}
        description={
          paymentInvoice
            ? `Outstanding: ₹${(Number(paymentInvoice.grandTotal) - Number(paymentInvoice.paidAmount)).toFixed(2)}`
            : ""
        }
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <Select
            label="Payment Mode"
            value={paymentMode}
            onChange={(e) => {
              setPaymentMode(e.target.value as PaymentMode);
              setPaymentReference("");
            }}
            options={paymentModeOptions}
          />
          <Input
            label={getPaymentReferenceMeta(paymentMode).label}
            placeholder={getPaymentReferenceMeta(paymentMode).placeholder}
            value={paymentReference}
            onChange={(e) => setPaymentReference(e.target.value)}
            required
          />
          <Input
            label="Payment Amount"
            type="number"
            min="0.01"
            step="0.01"
            max={
              paymentInvoice
                ? Number(paymentInvoice.grandTotal) -
                  Number(paymentInvoice.paidAmount)
                : undefined
            }
            value={paymentAmount}
            onChange={(e) => setPaymentAmount(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPaymentInvoice(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={paymentSubmitting}>
              Save Payment
            </Button>
          </div>
        </form>
      </Drawer>
      <Modal
        isOpen={Boolean(cancelTarget)}
        onClose={() => {
          setCancelTarget(null);
          setCancelReason("");
        }}
        title={`Cancel Document ${cancelTarget?.invoiceNumber || ""}`}
        description="Cancelling a posted document preserves the original record and creates accounting and inventory reversals."
        maxWidth="md"
      >
        <form onSubmit={submitCancelInvoice} className="space-y-4">
          <Input
            label="Cancellation Reason *"
            placeholder="Enter reason for cancelling this document"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCancelTarget(null);
                setCancelReason("");
              }}
            >
              Close
            </Button>
            <Button type="submit" variant="primary" loading={cancelSubmitting}>
              Confirm Cancellation
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        isOpen={Boolean(quotationActionTarget)}
        onClose={() => setQuotationActionTarget(null)}
        title={`Issue / Convert Quotation ${quotationActionTarget?.invoiceNumber || ""}`}
        description="Choose whether to issue this quotation as-is or convert it into a downstream sales document."
        maxWidth="lg"
      >
        <form onSubmit={handleQuotationActionSubmit} className="space-y-4">
          {quotationActionTarget && (
            <div className="rounded-lg border border-border bg-surface-secondary/40 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-text-secondary">Customer:</span>
                <span className="font-semibold text-text-primary">
                  {quotationActionTarget.customer?.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">Quotation Total:</span>
                {(() => {
                  const origTotal = Number(
                    quotationActionTarget.grandTotal || 0,
                  );
                  const isBosNoGst =
                    quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
                    quotationSellerRegType !== "REGULAR";
                  const updatedTotal = isBosNoGst
                    ? calculateGstInvoice(
                        taxContext.stateCode || "33",
                        taxContext.stateCode || "33",
                        (quotationActionTarget.items || []).map(
                          (item: any) => ({
                            id: item.variantId,
                            name: "Item",
                            quantity: Number(item.quantity),
                            unitPrice: Number(item.unitPrice),
                            discountAmount: Number(item.discountAmount || 0),
                            gstRate: 0,
                            isTaxInclusive: false,
                          }),
                        ),
                        Number(quotationActionTarget.discountAmount || 0),
                        {
                          pricesIncludeTax: false,
                          sellerRegisteredForGst: false,
                          otherCharges: Number(
                            quotationActionTarget.additionalCharges || 0,
                          ),
                          taxMode: "NONE",
                        },
                      ).netTotal
                    : origTotal;
                  return isBosNoGst && updatedTotal !== origTotal ? (
                    <span className="font-mono font-semibold space-x-2">
                      <span className="line-through text-text-tertiary">
                        ₹{origTotal.toFixed(2)}
                      </span>
                      <span className="text-accent">
                        ₹{updatedTotal.toFixed(2)}
                      </span>
                    </span>
                  ) : (
                    <span className="font-mono font-semibold">
                      ₹{origTotal.toFixed(2)}
                    </span>
                  );
                })()}
              </div>
            </div>
          )}

          <Select
            label="Action / Target Document *"
            value={quotationTargetType}
            onChange={(e) => setQuotationTargetType(e.target.value as any)}
            options={[
              {
                value: InvoiceType.PROFORMA,
                label: "Convert to Proforma Invoice (PI-XXXX)",
              },
              {
                value: InvoiceType.SALES_ORDER,
                label: "Convert to Sales Order",
              },
              {
                value: InvoiceType.TAX_INVOICE,
                label: "Convert to Tax Invoice",
              },
              {
                value: InvoiceType.BILL_OF_SUPPLY,
                label: "Convert to Bill of Supply",
              },
              { value: "ISSUE_ONLY", label: "Issue Quotation (as-is)" },
            ]}
          />

          {quotationTargetType === InvoiceType.PROFORMA && (
            <Input
              label="Requested Advance (₹)"
              type="number"
              min="0"
              step="0.01"
              placeholder="Enter advance required before dispatch"
              value={quotationRequestedAdvance}
              onChange={(e) => setQuotationRequestedAdvance(e.target.value)}
              hint="Advance required to proceed with transfer of goods and convert to Tax Invoice / BoS."
            />
          )}

          {(quotationTargetType === InvoiceType.TAX_INVOICE ||
            quotationTargetType === InvoiceType.BILL_OF_SUPPLY) && (
            <div className="space-y-3 rounded-lg border border-border bg-surface-secondary/20 p-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CalendarPicker
                  mode="date"
                  label="Due Date *"
                  value={quotationDueDate}
                  onChange={setQuotationDueDate}
                  required
                />
                {quotationTargetType === InvoiceType.TAX_INVOICE ? (
                  <Select
                    label="Place of Supply (State) *"
                    value={quotationPosCode}
                    onChange={(e) => setQuotationPosCode(e.target.value)}
                    options={INDIAN_STATES.map((s) => ({
                      value: s.code,
                      label: `${s.code} — ${s.name}`,
                    }))}
                  />
                ) : (
                  <Select
                    label="Seller GST Registration *"
                    value={quotationSellerRegType}
                    onChange={(e) =>
                      setQuotationSellerRegType(
                        e.target.value as
                          | "REGULAR"
                          | "COMPOSITION"
                          | "UNREGISTERED",
                      )
                    }
                    options={[
                      { value: "REGULAR", label: "GST Reg: Regular" },
                      { value: "COMPOSITION", label: "GST Reg: Composition" },
                      { value: "UNREGISTERED", label: "GST Reg: Unregistered" },
                    ]}
                  />
                )}
              </div>

              {quotationActionTarget &&
                getCustomerBillingAddresses(quotationActionTarget.customer)
                  .length > 0 && (
                  <Select
                    label="Billing Address"
                    value={quotationBillingAddress}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuotationBillingAddress(val);
                      const matched = getCustomerBillingAddresses(
                        quotationActionTarget.customer,
                      ).find((a) => a.label === val);
                      if (matched?.stateCode)
                        setQuotationPosCode(matched.stateCode);
                    }}
                    options={getCustomerBillingAddresses(
                      quotationActionTarget.customer,
                    ).map((a) => ({ value: a.label, label: a.label }))}
                  />
                )}

              {quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
                quotationSellerRegType === "REGULAR" &&
                (quotationActionTarget?.items || []).some(
                  (item: any) => Number(item.gstRate || 0) > 0,
                ) && (
                  <p
                    role="alert"
                    className="rounded border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger"
                  >
                    This quotation contains GST products. Bill of Supply (GST
                    Reg: Regular) only allows non-GST (0%) products — choose Tax
                    Invoice or switch to Composition / Unregistered.
                  </p>
                )}
              {quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
                quotationSellerRegType !== "REGULAR" && (
                  <p className="text-[11px] text-text-secondary">
                    Composition / Unregistered: GST prices will not be
                    calculated on products.
                  </p>
                )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <Select
                  label="Initial Payment Mode"
                  value={quotationPaymentMode}
                  onChange={(e) => {
                    setQuotationPaymentMode(e.target.value as PaymentMode);
                    setQuotationPaymentReference("");
                  }}
                  options={paymentModeOptions}
                />
                <Input
                  label={getPaymentReferenceMeta(quotationPaymentMode).label}
                  placeholder={
                    getPaymentReferenceMeta(quotationPaymentMode).placeholder
                  }
                  value={quotationPaymentReference}
                  onChange={(e) => setQuotationPaymentReference(e.target.value)}
                  required={Number(quotationPaymentAmount || 0) > 0}
                />
                <Input
                  label="Amount Received (Optional)"
                  type="number"
                  min="0"
                  step="0.01"
                  max={Number(quotationActionTarget?.grandTotal || 0)}
                  placeholder="0.00"
                  value={quotationPaymentAmount}
                  onChange={(e) => setQuotationPaymentAmount(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setQuotationActionTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={quotationSubmitting}
              disabled={
                quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
                quotationSellerRegType === "REGULAR" &&
                (quotationActionTarget?.items || []).some(
                  (item: any) => Number(item.gstRate || 0) > 0,
                )
              }
            >
              {quotationTargetType === "ISSUE_ONLY"
                ? "Issue Quotation"
                : "Convert & Create"}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        isOpen={Boolean(convertProformaTarget)}
        onClose={() => setConvertProformaTarget(null)}
        title={`Convert Proforma ${convertProformaTarget?.invoiceNumber || ""}`}
        description="Finalize dispatch, deduct stock, and post double-entry accounting."
        maxWidth="md"
      >
        <form onSubmit={handleConvertProforma} className="space-y-4">
          {convertProformaTarget && (
            <div className="rounded-lg border border-border bg-surface-secondary/40 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-text-secondary">Customer:</span>
                <span className="font-semibold text-text-primary">
                  {convertProformaTarget.customer?.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">Proforma Total:</span>
                {(() => {
                  const origTotal = Number(
                    convertProformaTarget.grandTotal || 0,
                  );
                  const isBosNoGst =
                    convertTargetType === InvoiceType.BILL_OF_SUPPLY &&
                    convertSellerRegType !== "REGULAR";
                  const updatedTotal = isBosNoGst
                    ? calculateGstInvoice(
                        taxContext.stateCode || "33",
                        taxContext.stateCode || "33",
                        (convertProformaTarget.items || []).map(
                          (item: any) => ({
                            id: item.variantId,
                            name: "Item",
                            quantity: Number(item.quantity),
                            unitPrice: Number(item.unitPrice),
                            discountAmount: Number(item.discountAmount || 0),
                            gstRate: 0,
                            isTaxInclusive: false,
                          }),
                        ),
                        Number(convertProformaTarget.discountAmount || 0),
                        {
                          pricesIncludeTax: false,
                          sellerRegisteredForGst: false,
                          otherCharges: Number(
                            convertProformaTarget.additionalCharges || 0,
                          ),
                          taxMode: "NONE",
                        },
                      ).netTotal
                    : origTotal;
                  return isBosNoGst && updatedTotal !== origTotal ? (
                    <span className="font-mono font-semibold space-x-2">
                      <span className="line-through text-text-tertiary">
                        ₹{origTotal.toFixed(2)}
                      </span>
                      <span className="text-accent">
                        ₹{updatedTotal.toFixed(2)}
                      </span>
                    </span>
                  ) : (
                    <span className="font-mono font-semibold">
                      ₹{origTotal.toFixed(2)}
                    </span>
                  );
                })()}
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Advance Paid:</span>
                <span className="font-mono font-semibold">
                  ₹{Number(convertProformaTarget.paidAmount || 0).toFixed(2)}
                </span>
              </div>
            </div>
          )}
          <Select
            label="Convert To *"
            value={convertTargetType}
            onChange={(e) =>
              setConvertTargetType(
                e.target.value as
                  | InvoiceType.TAX_INVOICE
                  | InvoiceType.BILL_OF_SUPPLY,
              )
            }
            options={[
              { value: InvoiceType.TAX_INVOICE, label: "Tax Invoice" },
              { value: InvoiceType.BILL_OF_SUPPLY, label: "Bill of Supply" },
            ]}
          />
          {convertTargetType === InvoiceType.BILL_OF_SUPPLY && (
            <div className="space-y-2">
              <Select
                label="Seller GST Registration"
                value={convertSellerRegType}
                onChange={(e) =>
                  setConvertSellerRegType(
                    e.target.value as
                      | "REGULAR"
                      | "COMPOSITION"
                      | "UNREGISTERED",
                  )
                }
                options={[
                  { value: "REGULAR", label: "GST Reg: Regular" },
                  { value: "COMPOSITION", label: "GST Reg: Composition" },
                  { value: "UNREGISTERED", label: "GST Reg: Unregistered" },
                ]}
              />
              <p className="text-[11px] text-text-secondary">
                {convertSellerRegType === "REGULAR"
                  ? "Regular: only non-GST (0%) products are allowed on Bill of Supply."
                  : "Composition / Unregistered: GST prices will not be calculated on products."}
              </p>
              {convertSellerRegType === "REGULAR" &&
                (convertProformaTarget?.items || []).some(
                  (item: any) => Number(item.gstRate || 0) > 0,
                ) && (
                  <p
                    role="alert"
                    className="rounded border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger"
                  >
                    This proforma contains GST products. Bill of Supply (GST
                    Reg: Regular) only allows non-GST (0%) products — choose Tax
                    Invoice or switch to Composition / Unregistered.
                  </p>
                )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConvertProformaTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={convertingProforma}
              disabled={
                convertTargetType === InvoiceType.BILL_OF_SUPPLY &&
                convertSellerRegType === "REGULAR" &&
                (convertProformaTarget?.items || []).some(
                  (item: any) => Number(item.gstRate || 0) > 0,
                )
              }
            >
              Convert &amp; Dispatch
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        isOpen={Boolean(ackChallanTarget)}
        onClose={() => setAckChallanTarget(null)}
        title={`Delivery Acknowledgement — ${ackChallanTarget?.invoiceNumber || ""}`}
        description="Record proof of receipt and update delivery status."
        maxWidth="md"
      >
        <form onSubmit={handleAcknowledgeDelivery} className="space-y-3">
          <Input
            label="Received By *"
            placeholder="Person receiving goods"
            value={ackReceivedBy}
            onChange={(e) => setAckReceivedBy(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CalendarPicker
              mode="date"
              label="Received Date *"
              value={ackReceivedDate}
              onChange={setAckReceivedDate}
              required
            />
            <Input
              label="Received Quantity *"
              type="number"
              min="0.01"
              step="any"
              value={ackReceivedQty}
              onChange={(e) => setAckReceivedQty(e.target.value)}
              required
            />
          </div>
          <Select
            label="Delivery Status *"
            value={ackDeliveryStatus}
            onChange={(e) =>
              setAckDeliveryStatus(
                e.target.value as
                  | "PENDING"
                  | "PARTIALLY_DELIVERED"
                  | "DELIVERED",
              )
            }
            options={[
              { value: "PENDING", label: "Pending" },
              { value: "PARTIALLY_DELIVERED", label: "Partially Delivered" },
              { value: "DELIVERED", label: "Delivered" },
            ]}
          />
          <Input
            label="Receiver Signature / Proof"
            placeholder="Signature name or receipt reference"
            value={ackReceiverSignature}
            onChange={(e) => setAckReceiverSignature(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAckChallanTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={ackSubmitting}>
              Save Acknowledgement
            </Button>
          </div>
        </form>
      </Modal>
      <TaxInvoicePdfModal
        isOpen={Boolean(pdfInvoice)}
        onClose={() => setPdfInvoice(null)}
        invoice={pdfInvoice}
        seller={{
          name: taxContext.businessName,
          gstin: taxContext.gstin,
          address: taxContext.address,
          stateCode: taxContext.stateCode,
          declaration:
            pdfInvoice?.invoiceType === InvoiceType.BILL_OF_SUPPLY
              ? sellerRegistrationType === "COMPOSITION"
                ? "Composition taxable person, not eligible to collect tax on supplies"
                : "Supply of exempted/nil-rated goods or services. No GST charged."
              : undefined,
        }}
      />
      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          scanBarcode(code);
        }}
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
