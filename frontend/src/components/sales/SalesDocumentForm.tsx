"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  InvoiceType,
  PaymentMode,
  RecurrenceFrequency,
  calculateGstInvoice,
} from "@nirvagam/shared";
import { apiFetch } from "@/lib/api";
import {
  INDIAN_STATES,
  validateCustomerGstin,
} from "@/lib/indian-states";
import { playPosBeep } from "@/services/pos/hardware";
import { BarcodeScannerModal } from "@/components/pos/BarcodeScannerModal";
import { Button } from "@/components/ui/button";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import {
  SearchableSelect,
  SearchableSelectOption,
} from "@/components/ui/searchable-select";
import { useToast } from "@/components/ui/toast";
import { formatInr, SalesSummaryCard } from "./SalesSummaryCard";
import {
  INDIAN_STATE_GROUPED_OPTIONS,
  SALES_DOC_TYPE_GROUPED_OPTIONS,
} from "./sales-combobox-options";

export interface SalesLineItem {
  variantId: string;
  name: string;
  sku?: string;
  hsnCode: string;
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
}

interface SalesDocumentFormProps {
  initialType?: InvoiceType;
  draftDoc?: any | null;
}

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

type UiPaymentMode = PaymentMode | "CREDIT";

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
  "md:grid md:grid-cols-[minmax(200px,2.4fr)_84px_72px_108px_78px_76px_112px_40px] md:items-start md:gap-2.5";

const todayIso = () => new Date().toISOString().slice(0, 10);
const normalizeNumericInput = (value: string) => value.replace(/^0+(?=\d)/, "");
const formatNumericInput = (value: number) => (value === 0 ? "" : String(value));
const formatItemNumericInput = (value: number) =>
  formatNumericInput(Number(value.toFixed(2)));
const parseNumericInput = (value: string) => {
  const parsed = Number(normalizeNumericInput(value));
  return Number.isFinite(parsed) ? parsed : 0;
};
const getProductUnitPrice = (product: any, variant = product?.variants?.[0]) => {
  const variantSalesPrice = Number(variant?.retailPrice ?? variant?.salesPrice);
  return Number.isFinite(variantSalesPrice) ? variantSalesPrice : 0;
};

const INPUT_BASE_CLS =
  "h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-[15px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors";

export function SalesDocumentForm({
  initialType = InvoiceType.TAX_INVOICE,
  draftDoc = null,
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
    draftDoc?.invoiceDate ? String(draftDoc.invoiceDate).slice(0, 10) : todayIso(),
  );
  const [dueDate, setDueDate] = useState<string>(
    draftDoc?.dueDate ? String(draftDoc.dueDate).slice(0, 10) : todayIso(),
  );
  const [referenceNo, setReferenceNo] = useState<string>(
    draftDoc?.reference || "",
  );
  const [relatedInvoiceId, setRelatedInvoiceId] = useState<string>(
    draftDoc?.relatedInvoiceId || "",
  );
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<RecurrenceFrequency>(
    draftDoc?.recurrenceFrequency || RecurrenceFrequency.MONTHLY,
  );
  const [sellerRegistrationType, setSellerRegistrationType] = useState<
    "REGULAR" | "COMPOSITION" | "UNREGISTERED"
  >(draftDoc?.sellerRegistrationType || "REGULAR");
  const [blockedTaxablePrompt, setBlockedTaxablePrompt] = useState(false);
  const [requestedAdvance, setRequestedAdvance] = useState("");
  const [requestedAdvanceMode, setRequestedAdvanceMode] = useState<"amount" | "percent">("amount");
  const [requestedAdvancePercent, setRequestedAdvancePercent] = useState("");
  const [salesperson, setSalesperson] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState("Pickup");
  const [orderPaymentTerms, setOrderPaymentTerms] = useState("Advance");
  const [customerNotes, setCustomerNotes] = useState("");
  const [internalRemarks, setInternalRemarks] = useState("");

  // Challan / Return / CN / DN metadata
  const [reasonForTransportation, setReasonForTransportation] = useState("Stock Transfer");
  const [challanDeliveryAddress, setChallanDeliveryAddress] = useState("");
  const [challanExpectedDeliveryDate, setChallanExpectedDeliveryDate] = useState("");
  const [challanDeliveryMethod, setChallanDeliveryMethod] = useState("Transport");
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
  const [adjustmentType, setAdjustmentType] = useState<"Full Invoice" | "Selected Items" | "Amount Only">("Selected Items");
  const [referenceInvoiceNumber, setReferenceInvoiceNumber] = useState("");
  const [creditNoteDescription, setCreditNoteDescription] = useState("");
  const [settlementMethod, setSettlementMethod] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [adjustAgainstFutureInvoice, setAdjustAgainstFutureInvoice] = useState(false);
  const [creditNoteInternalRemarks, setCreditNoteInternalRemarks] = useState("");
  const [creditOnlyAmount, setCreditOnlyAmount] = useState("");
  const [creditOnlyGstRate, setCreditOnlyGstRate] = useState("0");
  const [creditNoteSourceItems, setCreditNoteSourceItems] = useState<SalesLineItem[]>([]);
  const [debitNoteReason, setDebitNoteReason] = useState("Price Difference");
  const [debitAdjustmentType, setDebitAdjustmentType] = useState<"Selected Items" | "Amount Only">("Selected Items");
  const [debitAdjustmentDescription, setDebitAdjustmentDescription] = useState("");
  const [debitSettlementTerms, setDebitSettlementTerms] = useState("");
  const [debitNoteInternalRemarks, setDebitNoteInternalRemarks] = useState("");
  const [debitOnlyAmount, setDebitOnlyAmount] = useState("");
  const [debitOnlyGstRate, setDebitOnlyGstRate] = useState("0");
  const [debitNoteSourceItems, setDebitNoteSourceItems] = useState<SalesLineItem[]>([]);

  // Card 2: Customer
  const [customerId, setCustomerId] = useState<string>(draftDoc?.customerId || "");
  const [isWalkIn, setIsWalkIn] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [selectedBillingAddress, setSelectedBillingAddress] = useState<string>(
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
          unitName: item.unitName || item.variant?.product?.unit?.symbol || "PCS",
          quantity: Number(item.quantity),
          quantityInput: formatNumericInput(Number(item.quantity)),
          unitPrice: Number(item.unitPrice),
          unitPriceInput: formatNumericInput(Number(item.unitPrice)),
          gstRate: Number(item.gstRate),
          isTaxInclusive: Boolean(item.variant?.isTaxInclusive ?? draftDoc.pricesIncludeTax),
          discountPercent: 0,
          discountPercentInput: "0",
          discountAmount: Number(item.discountAmount || 0),
          discountAmountInput: formatItemNumericInput(Number(item.discountAmount || 0)),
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
  const [invoiceDiscountInputMode, setInvoiceDiscountInputMode] = useState<"percent" | "amount">("percent");
  const [invoiceDiscount, setInvoiceDiscount] = useState<number>(
    Number(draftDoc?.discountAmount || 0),
  );
  const [invoiceDiscountPercent, setInvoiceDiscountPercent] = useState<number>(0);
  const [invoiceDiscountAmountInput, setInvoiceDiscountAmountInput] = useState<string>(
    draftDoc?.discountAmount && Number(draftDoc.discountAmount) > 0
      ? String(draftDoc.discountAmount)
      : "",
  );
  const [invoiceDiscountPercentInput, setInvoiceDiscountPercentInput] = useState<string>("");
  const [charges, setCharges] = useState<Array<{ name: string; amount: string }>>([]);

  // Card 5: Payment
  const [paymentMode, setPaymentMode] = useState<UiPaymentMode>(PaymentMode.CASH);
  const [amountReceivedInput, setAmountReceivedInput] = useState<string>("");
  const [paymentReference, setPaymentReference] = useState<string>("");
  const [paymentAmountManuallyChanged, setPaymentAmountManuallyChanged] = useState(false);

  // Card 6: Notes & Terms (collapsible)
  const [notesOpen, setNotesOpen] = useState(Boolean(draftDoc?.notes || draftDoc?.terms));
  const [notes, setNotes] = useState<string>(draftDoc?.notes || "");
  const [terms, setTerms] = useState<string>(draftDoc?.terms || "");

  // Validation, dirty tracking, local auto-save
  const [submitting, setSubmitting] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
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
          apiFetch("/customers", { params: { limit: 100 } }).catch(() => ({ data: [] })),
          apiFetch("/products", { params: { limit: 200 } }).catch(() => ({ data: [] })),
          apiFetch("/sales/tax-context").catch(() => ({ stateCode: "33", registered: true })),
          apiFetch("/sales/invoices", { params: { limit: 100 } }).catch(() => ({ data: [] })),
        ]);
        if (cancelled) return;
        const custList = Array.isArray(custRes?.data)
          ? custRes.data
          : Array.isArray(custRes)
            ? custRes
            : [];
        if (draftDoc?.customer && !custList.some((c: any) => c.id === draftDoc.customer.id)) {
          custList.unshift(draftDoc.customer);
        }
        setCustomers(custList);
        setCustomerOptions(custList);
        setProducts(prodRes?.data || []);
        const ctx = taxRes?.data || taxRes || { stateCode: "33", registered: true };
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

  // Customer search debounce
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setCustomersLoading(true);
      try {
        const res = await apiFetch("/customers", {
          params: { search: customerSearch.trim() || undefined, limit: 100 },
        });
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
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
    }, customerSearch.trim() ? 220 : 0);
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
        if (parsed && (parsed.customerId || (parsed.items && parsed.items.length > 0))) {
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
      if (d.selectedBillingAddress !== undefined) setSelectedBillingAddress(d.selectedBillingAddress);
      if (Array.isArray(d.items)) setItems(d.items);
      if (Array.isArray(d.charges)) setCharges(d.charges);
      if (d.notes !== undefined) setNotes(d.notes);
      if (d.terms !== undefined) setTerms(d.terms);
      setLocalDraftBanner(false);
      toast({ type: "info", title: "Draft Restored", message: "Your unsaved local draft has been restored." });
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
            selectedBillingAddress,
            items,
            charges,
            notes,
            terms,
            savedAt: new Date().toISOString(),
          }),
        );
        setAutoSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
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
    selectedBillingAddress,
    items,
    charges,
    notes,
    terms,
    localDraftKey,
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
    if (!customer) return [] as Array<{ label: string; stateCode?: string }>;
    const list: Array<{ label: string; stateCode?: string }> = [];
    const seen = new Set<string>();
    const pushAddr = (label?: string, stateCode?: string) => {
      const clean = (label || "").trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({ label: clean, stateCode });
    };
    const primary = [
      customer.billingAddress,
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
                (s) => s.name.toLowerCase() === String(addr.state).trim().toLowerCase(),
              )?.code
            : undefined;
          pushAddr(text, addr.stateCode || matchedState || customer.billingStateCode);
        }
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
      const creditDays = Number(customer.creditPeriodDays ?? 30);
      const baseDate = new Date(`${invoiceDate || todayIso()}T00:00:00`);
      if (!Number.isNaN(baseDate.getTime())) {
        baseDate.setDate(baseDate.getDate() + creditDays);
        setDueDate(baseDate.toISOString().slice(0, 10));
      }
      const addrs = getCustomerBillingAddresses(customer);
      const singleAddr = addrs.length === 1 ? addrs[0] : undefined;
      setSelectedBillingAddress(singleAddr?.label || addrs[0]?.label || "");
      setPlaceOfSupplyCode(
        singleAddr?.stateCode ||
          customer.shippingStateCode ||
          customer.billingStateCode ||
          taxContext.stateCode ||
          "33",
      );
      setShippingAddress(customer.shippingAddress || singleAddr?.label || "");
    },
    [invoiceDate, getCustomerBillingAddresses, taxContext.stateCode],
  );

  const selectWalkInCustomer = async () => {
    setCustomerMenuOpen(false);
    setCustomerSearch("");
    const existingWalkIn = customers.find(
      (c) => String(c.name || "").trim().toLowerCase() === "walk-in customer",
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
      toast({ type: "warning", title: "Name Required", message: "Enter customer name." });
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
      toast({ type: "success", title: "Customer Added", message: `${created.name} selected.` });
    } catch (err: any) {
      toast({ type: "error", title: "Failed to add customer", message: err?.message });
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
      return fields.some((f) => String(f || "").toLowerCase().includes(q));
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
          (nextQty * copy[existingIdx].unitPrice * copy[existingIdx].discountPercent) /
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
            quantity: 1,
            quantityInput: "1",
            unitPrice,
            unitPriceInput: formatNumericInput(unitPrice),
            gstRate:
              invoiceType === InvoiceType.BILL_OF_SUPPLY ? 0 : variantGst,
            isTaxInclusive: Boolean(variant.isTaxInclusive ?? prod.isTaxInclusive),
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
          next.quantity = Math.max(0, parseNumericInput(patch.quantityInput || "0"));
        }
        if ("unitPriceInput" in patch) {
          next.unitPrice = Math.max(0, parseNumericInput(patch.unitPriceInput || "0"));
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
    (invoiceType === InvoiceType.TAX_INVOICE || taxContext.registered !== false);

  const getEffectiveGstRate = (item: SalesLineItem) =>
    invoiceType === InvoiceType.BILL_OF_SUPPLY ||
    invoiceType === InvoiceType.DELIVERY_CHALLAN
      ? 0
      : item.gstRate;

  const invoiceDiscountableBase = items.reduce((total, item) => {
    const lineAmount = Math.max(0, item.quantity * item.unitPrice - item.discountAmount);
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
    if (invoiceDiscountableBase > 0 && amount > invoiceDiscountableBase) {
      setInvoiceDiscount(invoiceDiscountableBase);
      setInvoiceDiscountAmountInput(formatNumericInput(invoiceDiscountableBase));
      setInvoiceDiscountPercent(100);
      setInvoiceDiscountPercentInput("100");
      return;
    }
    const percent =
      invoiceDiscountableBase > 0 ? (amount / invoiceDiscountableBase) * 100 : 0;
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
  const additionalChargesTotal = charges.reduce(
    (sum, ch) => sum + Math.max(0, Number(ch.amount || 0)),
    0,
  );
  const selectedBillingAddressObj = customerBillingAddresses.find(
    (a) => a.label === selectedBillingAddress,
  );
  const effectiveCustomerStateCode =
    placeOfSupplyCode ||
    selectedBillingAddressObj?.stateCode ||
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
        invoiceType === InvoiceType.BILL_OF_SUPPLY ? false : item.isTaxInclusive,
    })),
    appliedInvoiceDiscount,
    {
      pricesIncludeTax: false,
      sellerRegisteredForGst: previewSellerRegistered,
      otherCharges: additionalChargesTotal,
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

  const subtotal = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const totalDiscount =
    items.reduce((sum, i) => sum + i.discountAmount, 0) + appliedInvoiceDiscount;

  const resolvedRequestedAdvance =
    requestedAdvanceMode === "percent"
      ? Number(
          (
            (grandTotal * Math.min(100, Math.max(0, Number(requestedAdvancePercent || 0)))) /
            100
          ).toFixed(2),
        )
      : Number(Math.min(grandTotal, Math.max(0, Number(requestedAdvance || 0))).toFixed(2));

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

  const amountReceived = paymentDocumentTypes.has(invoiceType) && paymentMode !== "CREDIT"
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

  const isRegularBillOfSupply =
    invoiceType === InvoiceType.BILL_OF_SUPPLY &&
    sellerRegistrationType === "REGULAR";

  // Related invoice loader (Proforma, Challan, Return, Credit/Debit Note)
  const handleRelatedInvoiceSelect = async (id: string) => {
    setRelatedInvoiceId(id);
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
          .filter((adj: any) => adj.invoiceType === InvoiceType.DELIVERY_CHALLAN)
          .forEach((adj: any) => {
            (adj.items || []).forEach((it: any) => {
              prevDispatchedMap.set(
                it.variantId,
                (prevDispatchedMap.get(it.variantId) || 0) + Number(it.quantity || 0),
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
                  (prevDispatchedMap.get(it.variantId) || 0) + Number(it.quantity || 0),
                );
              });
            });
        }
        setOriginalInvoiceDate(String(originalInvoice.invoiceDate || "").slice(0, 10));
        setReferenceInvoiceNumber(originalInvoice.invoiceNumber || "");
      }

      const mappedItems: SalesLineItem[] = (originalInvoice.items || []).map((item: any) => {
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
        const discountAmount = orderedQty > 0 ? (origDiscount / orderedQty) * quantity : 0;
        const lineTotal = quantity * unitPrice;
        const discountPercent = lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
        return {
          variantId: item.variantId,
          name: item.variant?.product?.name || item.description || "Invoice item",
          sku: item.variant?.sku || "",
          hsnCode: item.variant?.product?.hsnCode || "",
          unitName: item.unitName || item.variant?.product?.unit?.symbol || "PCS",
          quantity,
          quantityInput:
            isSalesReturn || (isCreditNote && adjustmentType === "Selected Items")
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
            isChallanFromOrder || isSalesReturn || isCreditNote ? orderedQty : undefined,
          prevDeliveredQty:
            isChallanFromOrder || isSalesReturn || isCreditNote ? prevDeliveredQty : undefined,
          remainingQty:
            isChallanFromOrder || isSalesReturn || isCreditNote ? remainingQty : undefined,
        };
      });

      if (invoiceType === InvoiceType.CREDIT_NOTE) setCreditNoteSourceItems(mappedItems);
      if (invoiceType === InvoiceType.DEBIT_NOTE) setDebitNoteSourceItems(mappedItems);
      setItems(mappedItems);

      if (originalInvoice.billingAddress && !challanDeliveryAddress) {
        setChallanDeliveryAddress(originalInvoice.billingAddress);
      }
      if (originalInvoice.customer) {
        selectCustomer(originalInvoice.customer);
      } else if (originalInvoice.customerId) {
        setCustomerId(originalInvoice.customerId);
      }
      if (originalInvoice.billingAddress) {
        setSelectedBillingAddress(originalInvoice.billingAddress);
      }
      if (originalInvoice.notes) setNotes(originalInvoice.notes);
      if (originalInvoice.terms) setTerms(originalInvoice.terms);
    } catch (err: any) {
      toast({ type: "error", title: "Unable to load source document", message: err?.message });
    }
  };

  // Inline validation errors
  const fieldErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (!customerId) errs.customerId = "Select a customer or Walk-in customer.";
    if (dueDate && invoiceDate && dueDate < invoiceDate) {
      errs.dueDate = "Due Date cannot be earlier than Issue Date.";
    }
    if (items.length === 0) errs.items = "Add at least one item to the document.";
    if (hasExcessivePayment) errs.payment = "Amount received cannot exceed Grand Total.";
    return errs;
  }, [customerId, dueDate, invoiceDate, items.length, hasExcessivePayment]);

  const scrollToFirstError = () => {
    const first = document.querySelector("[data-field-error='true']") as HTMLElement | null;
    if (first) {
      first.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const handleSubmit = async (saveAsDraft: boolean, printAfterSave: boolean) => {
    setSubmitAttempted(true);

    if (!customerId) {
      toast({ type: "warning", title: "Customer Required", message: "Please select a customer." });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (dueDate && invoiceDate && dueDate < invoiceDate) {
      toast({
        type: "warning",
        title: "Invalid Due Date",
        message: "Due Date cannot be earlier than Issue Date.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (invoiceType === InvoiceType.TAX_INVOICE) {
      const gstinCheck = validateCustomerGstin(
        selectedCustomer?.gstin || "",
        placeOfSupplyCode || selectedCustomer?.billingStateCode,
      );
      if (!gstinCheck.valid) {
        toast({ type: "warning", title: "Invalid Customer GSTIN", message: gstinCheck.error });
        setTimeout(scrollToFirstError, 20);
        return;
      }
    }
    if (items.length === 0) {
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
        message: "Bill of Supply (GST Reg: Regular) only allows GST nil (0%) products.",
      });
      return;
    }
    if (
      items.some((i) => !Number.isFinite(i.quantity) || i.quantity <= 0) &&
      !(invoiceType === InvoiceType.CREDIT_NOTE && adjustmentType === "Amount Only") &&
      !(invoiceType === InvoiceType.DEBIT_NOTE && debitAdjustmentType === "Amount Only")
    ) {
      toast({
        type: "warning",
        title: "Invalid Quantity",
        message: "Enter a quantity greater than 0 for every item.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (
      invoiceType !== InvoiceType.DELIVERY_CHALLAN &&
      invoiceType !== InvoiceType.DEBIT_NOTE &&
      items.some((i) => i.unitPrice <= 0)
    ) {
      toast({
        type: "warning",
        title: "Invalid Rate",
        message: "Rate must be greater than ₹0 for every item.",
      });
      setTimeout(scrollToFirstError, 20);
      return;
    }
    if (adjustmentDocumentTypes.has(invoiceType) && !relatedInvoiceId) {
      toast({
        type: "warning",
        title: "Original Invoice Required",
        message: "Select the original invoice being adjusted.",
      });
      return;
    }
    if (
      invoiceType === InvoiceType.PROFORMA &&
      (!Number.isFinite(resolvedRequestedAdvance) || resolvedRequestedAdvance <= 0)
    ) {
      toast({
        type: "warning",
        title: "Requested Advance Required",
        message: "Enter a requested advance amount greater than 0.",
      });
      return;
    }
    if (invoiceType === InvoiceType.DELIVERY_CHALLAN && !challanDeliveryAddress.trim()) {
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
      const payload = {
        customerId,
        invoiceType,
        relatedInvoiceId: relatedInvoiceId || undefined,
        recurrenceFrequency:
          invoiceType === InvoiceType.RECURRING_INVOICE ? recurrenceFrequency : undefined,
        invoiceDate,
        dueDate:
          invoiceType === InvoiceType.TAX_INVOICE ||
          invoiceType === InvoiceType.BILL_OF_SUPPLY ||
          invoiceType === InvoiceType.SALES_ORDER ||
          (invoiceType === InvoiceType.DEBIT_NOTE && Boolean(dueDate))
            ? dueDate
            : invoiceType === InvoiceType.DELIVERY_CHALLAN && challanExpectedDeliveryDate
              ? challanExpectedDeliveryDate
              : undefined,
        reference: referenceNo.trim() || undefined,
        saveAsDraft:
          invoiceType === InvoiceType.TAX_INVOICE ||
          invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? saveAsDraft
            : undefined,
        sellerRegistrationType:
          invoiceType === InvoiceType.BILL_OF_SUPPLY ? sellerRegistrationType : undefined,
        requestedAdvance:
          invoiceType === InvoiceType.PROFORMA || invoiceType === InvoiceType.SALES_ORDER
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
          adjustmentDocumentTypes.has(invoiceType)
            ? 0
            : appliedInvoiceDiscount,
        additionalCharges:
          invoiceType === InvoiceType.DELIVERY_CHALLAN ||
          adjustmentDocumentTypes.has(invoiceType)
            ? 0
            : additionalChargesTotal,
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
                    creditNoteDescription: creditNoteDescription.trim() || undefined,
                    settlementMethod: settlementMethod || undefined,
                    refundAmount: refundAmount !== "" ? Number(refundAmount) : undefined,
                    adjustAgainstFutureInvoice,
                    internalRemarks: creditNoteInternalRemarks.trim() || undefined,
                    originalInvoiceDate: originalInvoiceDate || undefined,
                  }
                : invoiceType === InvoiceType.DEBIT_NOTE
                  ? {
                      debitNoteReason,
                      adjustmentType: debitAdjustmentType,
                      referenceInvoiceNumber: referenceInvoiceNumber || undefined,
                      adjustmentDescription: debitAdjustmentDescription.trim() || undefined,
                      settlementTerms: debitSettlementTerms.trim() || undefined,
                      internalRemarks: debitNoteInternalRemarks.trim() || undefined,
                      originalInvoiceDate: originalInvoiceDate || undefined,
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
            : notes.trim() || undefined,
        terms:
          invoiceType === InvoiceType.SALES_ORDER
            ? [
                salesperson.trim() ? `Salesperson: ${salesperson.trim()}` : "",
                `Delivery: ${deliveryMethod}`,
                `Payment Terms: ${orderPaymentTerms}`,
                shippingAddress.trim() ? `Shipping Address: ${shippingAddress.trim()}` : "",
                internalRemarks.trim() ? `Internal Remarks: ${internalRemarks.trim()}` : "",
              ]
                .filter(Boolean)
                .join(" | ") || undefined
            : terms.trim() || undefined,
        items: items.map((i) => ({
          variantId: i.variantId,
          quantity: i.quantity,
          unitPrice: invoiceType === InvoiceType.DELIVERY_CHALLAN ? 0 : i.unitPrice,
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
          const issued = await apiFetch(`/sales/invoices/${draftDoc.id}/issue`, {
            method: "POST",
          });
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

      const docNo = savedDoc?.invoiceNumber || draftDoc?.invoiceNumber || "Document";
      toast({
        type: "success",
        title: saveAsDraft
          ? `Draft ${docNo} saved`
          : `Invoice ${docNo} created`,
        message: saveAsDraft
          ? "Saved as draft — View / Print available."
          : "View / Print your document now.",
      });

      const targetId = savedDoc?.id || draftDoc?.id;
      if (targetId) {
        router.push(printAfterSave ? `/sales/${targetId}?print=1` : `/sales/${targetId}`);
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
      !window.confirm("You have unsaved changes. Leave this page and discard them?")
    ) {
      return;
    }
    isDirtyRef.current = false;
    router.push("/sales");
  };

  const canSaveDraft =
    invoiceType === InvoiceType.TAX_INVOICE ||
    invoiceType === InvoiceType.BILL_OF_SUPPLY ||
    invoiceType === InvoiceType.QUOTATION ||
    invoiceType === InvoiceType.PROFORMA ||
    invoiceType === InvoiceType.SALES_ORDER ||
    invoiceType === InvoiceType.RECURRING_INVOICE;

  return (
    <div className="min-h-screen bg-background font-sans">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-6 pb-[96px]">
        {/* Breadcrumb & Page Header */}
        <nav
          aria-label="Breadcrumb"
          className="mb-3 flex items-center gap-1.5 text-[13px] text-text-secondary"
        >
          <Link href="/sales" className="hover:text-text-primary transition-colors">
            Sales
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-text-tertiary" />
          <span className="font-medium text-text-primary">
            {isEditing ? "Edit" : "New"}
          </span>
        </nav>

        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={handleLeave}
              aria-label="Back to Sales"
              className="mt-0.5 flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-text-primary hover:bg-surface-secondary transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-heading text-2xl sm:text-[26px] font-bold tracking-tight text-text-primary">
                {isEditing ? "Edit Sales Document" : "New Sales Document"}
              </h1>
              <p className="mt-0.5 text-[14px] text-text-secondary">
                Create an invoice, quotation or bill for your customer.
              </p>
            </div>
          </div>

          {autoSavedAt && (
            <span className="text-[13px] text-text-secondary">
              Draft auto-saved locally at {autoSavedAt}
            </span>
          )}
        </div>

        {/* Local Draft Restore Banner */}
        {localDraftBanner && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-[14px]">
            <span className="text-text-primary font-medium">
              An unsaved local draft was found from your previous session.
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="primary" onClick={restoreLocalDraft}>
                Restore Draft
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={discardLocalDraft}>
                Discard
              </Button>
            </div>
          </div>
        )}

        {/* Two-column layout: 70% cards left, 30% sticky summary right */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
          {/* LEFT COLUMN */}
          <div className="space-y-6 min-w-0">
            {/* CARD 1: DOCUMENT DETAILS */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary">
                  1
                </span>
                <h2 className="font-heading text-base font-semibold text-text-primary">
                  Document Details
                </h2>
              </div>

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
                      setBlockedTaxablePrompt(
                        next === InvoiceType.BILL_OF_SUPPLY &&
                          sellerRegistrationType === "REGULAR" &&
                          items.some((i) => i.gstRate > 0),
                      );
                    }}
                    options={SALES_DOC_TYPE_GROUPED_OPTIONS}
                    searchPlaceholder="Search document type..."
                    className="text-[15px]"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Document No.
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={draftDoc?.invoiceNumber || "Auto-generated on save"}
                    className="h-[44px] w-full rounded-lg border border-border bg-surface-secondary/60 px-3 text-[15px] text-text-secondary cursor-default focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Reference / PO No.
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. PO-2026-104"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    className={INPUT_BASE_CLS}
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Issue Date <span className="text-rose-500">*</span>
                  </label>
                  <CalendarPicker
                    mode="date"
                    value={invoiceDate}
                    onChange={(nextDate) => {
                      setInvoiceDate(nextDate);
                      if (dueDate && nextDate && dueDate < nextDate) {
                        setDueDate(nextDate);
                      }
                    }}
                    className="[&_button]:h-[44px] [&_button]:text-[15px]"
                  />
                </div>

                <div
                  className="sm:col-span-6"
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
                      setDueDate(nextDue);
                    }}
                    className="[&_button]:h-[44px] [&_button]:text-[15px]"
                  />
                  {(touchedFields.dueDate || submitAttempted) && fieldErrors.dueDate && (
                    <p className="mt-1 text-[13px] text-rose-600">{fieldErrors.dueDate}</p>
                  )}
                </div>
              </div>

              {/* Conditional Document-Type Specific Fields */}
              {(invoiceType === InvoiceType.PROFORMA ||
                invoiceType === InvoiceType.DELIVERY_CHALLAN ||
                adjustmentDocumentTypes.has(invoiceType)) && (
                <div className="mt-4 rounded-lg border border-border bg-surface-secondary/30 p-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    {invoiceType === InvoiceType.PROFORMA
                      ? "Source Document (Optional: Quotation / Sales Order)"
                      : invoiceType === InvoiceType.DELIVERY_CHALLAN
                        ? "Source Sales Order (Optional)"
                        : "Original Invoice *"}
                  </label>
                  <SearchableSelect
                    value={relatedInvoiceId}
                    onChange={(val) => handleRelatedInvoiceSelect(val)}
                    placeholder="Select source document..."
                    searchPlaceholder="Search by invoice #, customer..."
                    options={[
                      { value: "", label: "None — Select manually", group: "Reset" },
                      ...invoices
                        .filter((inv) => {
                          if (inv.status === "CANCELLED") return false;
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
                          sublabel: formatInr(Number(inv.grandTotal || 0)),
                          group: String(inv.invoiceType || "Documents").replace(/_/g, " "),
                          keywords: `${inv.invoiceNumber} ${inv.customer?.name || ""}`,
                        })),
                    ]}
                  />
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
                            nextReg === "REGULAR" && items.some((i) => i.gstRate > 0),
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
                      Taxable products (GST &gt; 0%) are not allowed on Regular Bill of Supply. Switch to Tax Invoice.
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
                        { value: RecurrenceFrequency.WEEKLY, label: "Weekly", group: "Schedule" },
                        { value: RecurrenceFrequency.MONTHLY, label: "Monthly", group: "Schedule" },
                        { value: RecurrenceFrequency.QUARTERLY, label: "Quarterly", group: "Schedule" },
                        { value: RecurrenceFrequency.YEARLY, label: "Yearly", group: "Schedule" },
                      ]}
                    />
                  </div>
                </div>
              )}

              {(invoiceType === InvoiceType.PROFORMA ||
                invoiceType === InvoiceType.SALES_ORDER) && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-border bg-surface-secondary/30 p-4">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Requested Advance {invoiceType === InvoiceType.PROFORMA ? "*" : ""}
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
                      <button
                        type="button"
                        onClick={() =>
                          setRequestedAdvanceMode((m) =>
                            m === "amount" ? "percent" : "amount",
                          )
                        }
                        className="h-[44px] shrink-0 rounded-lg border border-border bg-surface px-3 text-[14px] font-medium text-text-primary hover:bg-surface-secondary"
                      >
                        {requestedAdvanceMode === "percent" ? "%" : "₹"}
                      </button>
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
                            { value: "Pickup", label: "Pickup", group: "Fulfillment" },
                            { value: "Courier", label: "Courier", group: "Fulfillment" },
                            { value: "Company Transport", label: "Company Transport", group: "Fulfillment" },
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
                      onChange={(e) => setChallanDeliveryAddress(e.target.value)}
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
            </section>

            {/* CARD 2: CUSTOMER */}
            <section
              className="rounded-xl border border-border bg-surface p-6 shadow-sm"
              data-field-error={Boolean(fieldErrors.customerId)}
            >
              <div className="mb-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary">
                    2
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Customer
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewCustomerModal(true)}
                  className="inline-flex items-center gap-1.5 text-[14px] font-medium text-primary hover:underline"
                >
                  <UserPlus className="w-4 h-4" />
                  + Add new customer
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-8">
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
                        sublabel: [c.phone, c.gstin, c.billingState]
                          .filter(Boolean)
                          .join(" · "),
                        group: "Customers",
                        keywords: `${c.name} ${c.companyName || ""} ${c.phone || ""} ${c.gstin || ""}`,
                      })),
                    ]}
                    footerAction={{
                      label: "Add new customer",
                      onClick: () => setShowNewCustomerModal(true),
                    }}
                  />

                  {(touchedFields.customerId || submitAttempted) &&
                    fieldErrors.customerId && (
                      <p className="mt-1 text-[13px] text-rose-600">
                        {fieldErrors.customerId}
                      </p>
                    )}
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Place of Supply
                  </label>
                  <SearchableSelect
                    aria-label="Place of Supply"
                    value={placeOfSupplyCode}
                    onChange={(val) => setPlaceOfSupplyCode(val)}
                    options={INDIAN_STATE_GROUPED_OPTIONS}
                    searchPlaceholder="Search state or code (e.g. 33)..."
                  />
                  <p className="mt-1 text-[13px] text-text-secondary">
                    {isInterState ? "Inter-state (IGST)" : "Intra-state (CGST + SGST)"}
                  </p>
                </div>
              </div>

              {/* Read-only customer info strip */}
              {selectedCustomer && (
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-4 rounded-lg border border-border bg-surface-secondary/40 px-4 py-3">
                  <div>
                    <div className="text-[13px] text-text-secondary">GSTIN</div>
                    <div className="mt-0.5 text-[14px] font-semibold text-text-primary">
                      {selectedCustomer.gstin || (isWalkIn ? "Unregistered" : "—")}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-[13px] text-text-secondary">State</div>
                    <div className="mt-0.5 text-[14px] font-semibold text-text-primary">
                      {INDIAN_STATES.find(
                        (s) => s.code === (selectedCustomer.billingStateCode || placeOfSupplyCode),
                      )?.name ||
                        selectedCustomer.billingState ||
                        "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[13px] text-text-secondary">Payment terms</div>
                    <div className="mt-0.5 text-[14px] font-semibold text-text-primary">
                      {selectedCustomer.creditPeriodDays ?? 30} days
                    </div>
                  </div>
                  <div>
                    <div className="text-[13px] text-text-secondary">Outstanding</div>
                    <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-text-primary">
                      {formatInr(Number(selectedCustomer.outstandingBalance || 0))}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-[13px] text-text-secondary">Billing address</div>
                    {customerBillingAddresses.length > 1 ? (
                      <div className="mt-0.5">
                        <SearchableSelect
                          aria-label="Billing address"
                          value={selectedBillingAddress}
                          onChange={(val) => setSelectedBillingAddress(val)}
                          options={customerBillingAddresses.map((addr) => ({
                            value: addr.label,
                            label: addr.label,
                            group: "Saved Addresses",
                          }))}
                        />
                      </div>
                    ) : (
                      <div className="mt-0.5 truncate text-[14px] font-semibold text-text-primary" title={selectedBillingAddress || selectedCustomer.billingAddress || "—"}>
                        {selectedBillingAddress || selectedCustomer.billingAddress || "—"}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* CARD 3: ITEMS */}
            <section
              className="rounded-xl border border-border bg-surface p-6 shadow-sm"
              data-field-error={Boolean(fieldErrors.items)}
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary">
                    3
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Items ({items.length})
                  </h2>
                </div>
              </div>

              {/* Search & Barcode row */}
              <div className="mb-5 flex flex-col sm:flex-row gap-3">
                <div className="flex-1 min-w-0">
                  <SearchableSelect
                    aria-label="Search and add product"
                    value=""
                    placeholder="Search products by name, SKU, or HSN..."
                    searchPlaceholder="Type product name, SKU, HSN, or barcode..."
                    emptyMessage={
                      masterLoading ? "Loading products..." : "No matching products."
                    }
                    onChange={(val) => {
                      const prod = products.find((p) => p.id === val);
                      if (prod) addItem(prod, prod.variants?.[0]);
                    }}
                    options={products.map((prod): SearchableSelectOption => {
                      const v = prod.variants?.[0];
                      const stock = Number(prod.totalStock ?? v?.totalStock ?? 0);
                      const price = getProductUnitPrice(prod, v);
                      const cat = prod.category?.name || "General";
                      return {
                        value: prod.id,
                        label: prod.name,
                        sublabel: `${formatInr(price)} · In stock: ${stock}${v?.sku || prod.sku ? ` · ${v?.sku || prod.sku}` : ""}`,
                        group: cat,
                        keywords: [
                          prod.name,
                          prod.sku,
                          prod.hsnCode,
                          prod.barcode,
                          ...(prod.variants || []).flatMap((vr: any) => [
                            vr.sku,
                            vr.barcode,
                            vr.name,
                          ]),
                        ]
                          .filter(Boolean)
                          .join(" "),
                      };
                    })}
                  />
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
                  {submitAttempted && fieldErrors.items && (
                    <p className="mt-1.5 text-[13px] font-medium text-rose-600">
                      {fieldErrors.items}
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  {/* Desktop shared grid header */}
                  <div
                    className={`hidden ${ITEMS_GRID_CLS} border-b border-border pb-2.5 text-[13px] font-semibold text-text-secondary`}
                  >
                    <div className="min-w-0 text-left">Item</div>
                    <div className="min-w-0 text-right">Qty</div>
                    <div className="min-w-0 text-left">Unit</div>
                    <div className="min-w-0 text-right">Rate (₹)</div>
                    <div className="min-w-0 text-right">Disc %</div>
                    <div className="min-w-0 text-right">GST %</div>
                    <div className="min-w-0 text-right">Amount (₹)</div>
                    <div />
                  </div>

                  {/* Rows (Desktop grid + Mobile stacked cards <= 768px) */}
                  <div className="divide-y divide-border/70">
                    {items.map((item, idx) => {
                      const calcItem = gstCalculation.items[idx];
                      const lineAmount = calcItem?.totalAmount ?? item.quantity * item.unitPrice;
                      const stockExceeded =
                        isStockOutDoc &&
                        item.availableStock !== undefined &&
                        item.quantity > item.availableStock;
                      const rateInvalid =
                        invoiceType !== InvoiceType.DELIVERY_CHALLAN &&
                        invoiceType !== InvoiceType.DEBIT_NOTE &&
                        item.unitPrice <= 0 &&
                        (touchedFields[`rate-${idx}`] || submitAttempted);

                      return (
                        <div key={`${item.variantId}-${idx}`} className="py-3">
                          {/* Desktop row */}
                          <div className={`hidden ${ITEMS_GRID_CLS}`}>
                            <div className="min-w-0 pr-1">
                              <div
                                className="text-[15px] font-medium text-text-primary leading-snug line-clamp-2"
                                title={item.name}
                              >
                                {item.name}
                              </div>
                              <div className="mt-0.5 text-[13px] text-text-secondary">
                                {[item.sku, item.hsnCode ? `HSN ${item.hsnCode}` : ""]
                                  .filter(Boolean)
                                  .join(" · ") || "—"}
                              </div>
                              {item.availableStock !== undefined && (
                                <div
                                  className={`mt-0.5 text-[13px] tabular-nums ${
                                    stockExceeded
                                      ? "font-medium text-amber-600"
                                      : "text-text-secondary"
                                  }`}
                                >
                                  In stock: {item.availableStock}
                                  {stockExceeded ? " (Exceeds stock!)" : ""}
                                </div>
                              )}
                            </div>

                            <div className="min-w-0">
                              <input
                                ref={(el) => {
                                  qtyInputRefs.current[idx] = el;
                                }}
                                type="text"
                                inputMode="decimal"
                                value={item.quantityInput}
                                onChange={(e) =>
                                  updateLine(idx, { quantityInput: e.target.value })
                                }
                                className={`${INPUT_BASE_CLS} px-2 text-right tabular-nums`}
                              />
                            </div>

                            <div className="min-w-0 flex h-[44px] items-center text-[14px] text-text-secondary">
                              {item.unitName || "PCS"}
                            </div>

                            <div className="min-w-0">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={item.unitPriceInput}
                                onBlur={() =>
                                  setTouchedFields((p) => ({ ...p, [`rate-${idx}`]: true }))
                                }
                                onChange={(e) =>
                                  updateLine(idx, { unitPriceInput: e.target.value })
                                }
                                className={`${INPUT_BASE_CLS} px-2 text-right tabular-nums ${
                                  rateInvalid ? "border-rose-500" : ""
                                }`}
                              />
                              {rateInvalid && (
                                <p className="mt-1 text-[13px] text-rose-600">
                                  Rate &gt; 0
                                </p>
                              )}
                            </div>

                            <div className="min-w-0">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={item.discountPercentInput}
                                onChange={(e) =>
                                  updateLine(idx, { discountPercentInput: e.target.value })
                                }
                                className={`${INPUT_BASE_CLS} px-2 text-right tabular-nums`}
                              />
                            </div>

                            <div className="min-w-0 flex h-[44px] items-center justify-end text-[14px] tabular-nums text-text-secondary">
                              {getEffectiveGstRate(item)}%
                            </div>

                            <div className="min-w-0 flex h-[44px] items-center justify-end text-[15px] font-semibold tabular-nums text-text-primary">
                              {formatInr(lineAmount)}
                            </div>

                            <div className="flex h-[44px] items-center justify-center">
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

                          {/* Mobile stacked card (<= 768px) */}
                          <div className="md:hidden rounded-lg border border-border bg-surface-secondary/20 p-3.5 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[15px] font-semibold text-text-primary">
                                  {item.name}
                                </div>
                                <div className="text-[13px] text-text-secondary">
                                  {[item.sku, item.unitName || "PCS", `GST ${getEffectiveGstRate(item)}%`]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeItem(idx)}
                                aria-label={`Remove ${item.name}`}
                                className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-lg text-text-secondary hover:text-rose-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="grid grid-cols-3 gap-2.5">
                              <div>
                                <label className="mb-1 block text-[13px] text-text-secondary">
                                  Qty
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={item.quantityInput}
                                  onChange={(e) =>
                                    updateLine(idx, { quantityInput: e.target.value })
                                  }
                                  className={`${INPUT_BASE_CLS} px-2 text-right tabular-nums`}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[13px] text-text-secondary">
                                  Rate (₹)
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={item.unitPriceInput}
                                  onChange={(e) =>
                                    updateLine(idx, { unitPriceInput: e.target.value })
                                  }
                                  className={`${INPUT_BASE_CLS} px-2 text-right tabular-nums`}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[13px] text-text-secondary">
                                  Disc %
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={item.discountPercentInput}
                                  onChange={(e) =>
                                    updateLine(idx, { discountPercentInput: e.target.value })
                                  }
                                  className={`${INPUT_BASE_CLS} px-2 text-right tabular-nums`}
                                />
                              </div>
                            </div>
                            <div className="flex items-center justify-between pt-1 text-[14px]">
                              <span className="text-text-secondary">
                                {item.availableStock !== undefined
                                  ? `In stock: ${item.availableStock}`
                                  : ""}
                              </span>
                              <span className="font-semibold tabular-nums text-text-primary">
                                Amount: {formatInr(lineAmount)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* CARD 4: DISCOUNT AND CHARGES (collapsible) */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm">
              <button
                type="button"
                onClick={() => setDiscountOpen((o) => !o)}
                className="flex w-full items-center justify-between gap-3 text-left focus:outline-none"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary">
                    4
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Discount and Charges
                  </h2>
                </div>
                <div className="flex items-center gap-3 text-[13px] text-text-secondary">
                  {(appliedInvoiceDiscount > 0 || additionalChargesTotal > 0) && (
                    <span>
                      {appliedInvoiceDiscount > 0
                        ? `Disc -${formatInr(appliedInvoiceDiscount)}`
                        : ""}
                      {appliedInvoiceDiscount > 0 && additionalChargesTotal > 0 ? " · " : ""}
                      {additionalChargesTotal > 0
                        ? `Charges +${formatInr(additionalChargesTotal)}`
                        : ""}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${
                      discountOpen ? "rotate-180" : ""
                    }`}
                  />
                </div>
              </button>

              {discountOpen && (
                <div className="mt-5 space-y-5 border-t border-border pt-5">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Invoice Discount
                    </label>
                    <div className="flex items-center gap-2 max-w-sm">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder={invoiceDiscountInputMode === "percent" ? "0" : "0.00"}
                        value={
                          invoiceDiscountInputMode === "percent"
                            ? invoiceDiscountPercentInput
                            : invoiceDiscountAmountInput
                        }
                        onChange={(e) => {
                          const v = e.target.value;
                          if (invoiceDiscountInputMode === "percent") {
                            setInvoiceDiscountPercentInput(v);
                            setInvoiceDiscountPercent(
                              Math.min(100, Math.max(0, parseNumericInput(v))),
                            );
                          } else {
                            setInvoiceDiscountAmountInput(v);
                            setInvoiceDiscount(Math.max(0, parseNumericInput(v)));
                          }
                        }}
                        className={`${INPUT_BASE_CLS} tabular-nums`}
                      />
                      <div className="flex h-[44px] shrink-0 rounded-lg border border-border bg-surface-secondary/50 p-1">
                        <button
                          type="button"
                          onClick={() => setInvoiceDiscountInputMode("percent")}
                          className={`rounded-md px-3 text-[14px] font-medium transition-colors ${
                            invoiceDiscountInputMode === "percent"
                              ? "bg-surface text-text-primary shadow-sm"
                              : "text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          %
                        </button>
                        <button
                          type="button"
                          onClick={() => setInvoiceDiscountInputMode("amount")}
                          className={`rounded-md px-3 text-[14px] font-medium transition-colors ${
                            invoiceDiscountInputMode === "amount"
                              ? "bg-surface text-text-primary shadow-sm"
                              : "text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          ₹
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <label className="text-[14px] font-medium text-text-primary">
                        Extra Charges (Freight, Packing, Delivery)
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={<Plus className="w-4 h-4" />}
                        onClick={() =>
                          setCharges((prev) => [...prev, { name: "", amount: "" }])
                        }
                      >
                        Add charge
                      </Button>
                    </div>
                    {charges.length > 0 && (
                      <div className="space-y-2.5">
                        {charges.map((ch, idx) => (
                          <div key={idx} className="flex items-center gap-2.5">
                            <input
                              type="text"
                              placeholder="Charge name (e.g. Freight)"
                              value={ch.name}
                              onChange={(e) =>
                                setCharges((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, name: e.target.value } : c,
                                  ),
                                )
                              }
                              className={`${INPUT_BASE_CLS} flex-1`}
                            />
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0.00"
                              value={ch.amount}
                              onChange={(e) =>
                                setCharges((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, amount: e.target.value } : c,
                                  ),
                                )
                              }
                              className={`${INPUT_BASE_CLS} w-36 text-right tabular-nums`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setCharges((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label="Remove charge"
                              className="flex h-[40px] w-[40px] items-center justify-center rounded-lg text-text-secondary hover:text-rose-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* CARD 5: PAYMENT */}
            <section
              className="rounded-xl border border-border bg-surface p-6 shadow-sm"
              data-field-error={Boolean(fieldErrors.payment)}
            >
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary">
                    5
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Payment
                  </h2>
                </div>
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
              </div>

              {!paymentDocumentTypes.has(invoiceType) ? (
                <p className="text-[14px] text-text-secondary">
                  Payment collection is recorded when converting or issuing the final invoice.
                </p>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Payment Mode
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {PAYMENT_MODE_BUTTONS.map((m) => (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => {
                            setPaymentMode(m.value);
                            if (m.value === "CREDIT") {
                              setPaymentAmountManuallyChanged(true);
                              setAmountReceivedInput("0");
                            }
                          }}
                          className={`h-[40px] rounded-lg border px-4 text-[14px] font-medium transition-colors ${
                            paymentMode === m.value
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-surface text-text-primary hover:bg-surface-secondary"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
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
                        className={`${INPUT_BASE_CLS} tabular-nums text-right`}
                      />
                    </div>

                    {paymentMode !== "CREDIT" && amountReceived > 0 && (
                      <div className="sm:col-span-5">
                        <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                          {getPaymentReferenceMeta(paymentMode).label}
                        </label>
                        <input
                          type="text"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          placeholder={getPaymentReferenceMeta(paymentMode).placeholder}
                          className={INPUT_BASE_CLS}
                        />
                      </div>
                    )}

                    <div className="sm:col-span-3 flex items-center justify-between sm:justify-end gap-3">
                      <Button
                        type="button"
                        variant="secondary"
                        className="h-[44px]"
                        onClick={() => {
                          if (paymentMode === "CREDIT") setPaymentMode(PaymentMode.CASH);
                          setPaymentAmountManuallyChanged(true);
                          setAmountReceivedInput(grandTotal.toFixed(2));
                        }}
                      >
                        Mark as fully paid
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg bg-surface-secondary/50 px-4 py-2.5 text-[14px]">
                    <span className="text-text-secondary">Balance due</span>
                    <span className="font-semibold tabular-nums text-text-primary">
                      {formatInr(balanceDue)}
                    </span>
                  </div>
                  {fieldErrors.payment && (
                    <p className="flex items-center gap-1.5 text-[13px] text-rose-600">
                      <AlertCircle className="w-4 h-4" />
                      {fieldErrors.payment}
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* CARD 6: NOTES AND TERMS (collapsible) */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm">
              <button
                type="button"
                onClick={() => setNotesOpen((o) => !o)}
                className="flex w-full items-center justify-between gap-3 text-left focus:outline-none"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary">
                    6
                  </span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">
                    Notes and Terms
                  </h2>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-text-secondary transition-transform ${
                    notesOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {notesOpen && (
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-border pt-5">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Customer Notes
                    </label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Thank you for your business..."
                      className="w-full rounded-lg border border-border bg-surface p-3 text-[15px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Terms & Conditions
                    </label>
                    <textarea
                      rows={3}
                      value={terms}
                      onChange={(e) => setTerms(e.target.value)}
                      placeholder="Goods once sold will not be taken back..."
                      className="w-full rounded-lg border border-border bg-surface p-3 text-[15px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: STICKY SUMMARY */}
          <div className="lg:sticky lg:top-4 lg:self-start">
            <SalesSummaryCard
              invoiceType={invoiceType}
              isEditingDraft={isEditing}
              subtotal={subtotal}
              discountAmount={totalDiscount}
              taxableAmount={totalTaxable}
              cgstAmount={totalCgst}
              sgstAmount={totalSgst}
              igstAmount={totalIgst}
              isInterState={isInterState}
              additionalCharges={additionalChargesTotal}
              roundOffAmount={roundOffAmount}
              grandTotal={grandTotal}
              amountReceived={amountReceived}
              balanceDue={balanceDue}
              submitting={submitting}
              canSaveDraft={canSaveDraft}
              onCreatePrimary={() => handleSubmit(false, false)}
              onSaveDraft={() => handleSubmit(true, false)}
              onSaveAndPrint={() => handleSubmit(false, true)}
              onCancel={handleLeave}
            />
          </div>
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
            {isEditing ? "Update Document" : "Create Invoice"}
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
            onChange={(e) => setNewCustPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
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
              onChange={(e) => setNewCustGstin(e.target.value.toUpperCase().slice(0, 15))}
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
