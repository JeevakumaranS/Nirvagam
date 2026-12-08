import { InvoiceType, PaymentMode } from "@nirvagam/shared";
import { INDIAN_STATES } from "@/lib/indian-states";
import type { SearchableSelectOption } from "@/components/ui/searchable-select";

export const SALES_DOC_TYPE_GROUPED_OPTIONS: SearchableSelectOption[] = [
  {
    value: InvoiceType.TAX_INVOICE,
    label: "Tax Invoice",
    sublabel: "GST taxable sales invoice",
    group: "Invoices & Bills",
    keywords: "gst invoice bill tax",
  },
  {
    value: InvoiceType.BILL_OF_SUPPLY,
    label: "Bill of Supply",
    sublabel: "Exempt / composition / nil-rated",
    group: "Invoices & Bills",
    keywords: "bos exempt composition nil",
  },
  {
    value: InvoiceType.RECURRING_INVOICE,
    label: "Recurring Invoice",
    sublabel: "Scheduled subscription / repeat bill",
    group: "Invoices & Bills",
    keywords: "repeat subscription schedule",
  },
  {
    value: InvoiceType.QUOTATION,
    label: "Quotation",
    sublabel: "Price estimate before order",
    group: "Orders & Quotes",
    keywords: "quote estimate proposal",
  },
  {
    value: InvoiceType.PROFORMA,
    label: "Proforma Invoice",
    sublabel: "Advance request before final bill",
    group: "Orders & Quotes",
    keywords: "proforma advance",
  },
  {
    value: InvoiceType.SALES_ORDER,
    label: "Sales Order",
    sublabel: "Confirmed customer order",
    group: "Orders & Quotes",
    keywords: "so order",
  },
  {
    value: InvoiceType.DELIVERY_CHALLAN,
    label: "Delivery Challan",
    sublabel: "Goods dispatch without invoice",
    group: "Dispatch & Adjustments",
    keywords: "dc challan dispatch",
  },
  {
    value: InvoiceType.CREDIT_NOTE,
    label: "Credit Note",
    sublabel: "Reduce customer balance / post-sale discount",
    group: "Dispatch & Adjustments",
    keywords: "cn credit adjustment",
  },
  {
    value: InvoiceType.DEBIT_NOTE,
    label: "Debit Note",
    sublabel: "Additional charge / price difference",
    group: "Dispatch & Adjustments",
    keywords: "dn debit adjustment",
  },
  {
    value: InvoiceType.SALES_RETURN,
    label: "Sales Return",
    sublabel: "Customer goods return & restock",
    group: "Dispatch & Adjustments",
    keywords: "return restock",
  },
];

export const SALES_FILTER_DOC_TYPE_OPTIONS: SearchableSelectOption[] = [
  { value: "ALL", label: "Type: All", group: "All Documents" },
  ...SALES_DOC_TYPE_GROUPED_OPTIONS.map((o) => ({
    ...o,
    sublabel: undefined,
  })),
];

export const SALES_FILTER_STATUS_OPTIONS: SearchableSelectOption[] = [
  { value: "ALL", label: "Status: All", group: "All Statuses" },
  { value: "DRAFT", label: "Doc: Draft", group: "Document Status", keywords: "draft" },
  { value: "POSTED", label: "Doc: Posted", group: "Document Status", keywords: "posted issued" },
  { value: "CANCELLED", label: "Doc: Cancelled", group: "Document Status", keywords: "cancelled void" },
  { value: "PAID", label: "Pay: Paid", group: "Payment Status", keywords: "paid settled" },
  { value: "PARTIALLY_PAID", label: "Pay: Partial", group: "Payment Status", keywords: "partial" },
  { value: "UNPAID", label: "Pay: Unpaid", group: "Payment Status", keywords: "unpaid due" },
];

export const SALES_SORT_OPTIONS: SearchableSelectOption[] = [
  { value: "date_desc", label: "Newest first", group: "By Date" },
  { value: "date_asc", label: "Oldest first", group: "By Date" },
  { value: "amount_desc", label: "Highest amount", group: "By Amount" },
  { value: "amount_asc", label: "Lowest amount", group: "By Amount" },
  { value: "customer_asc", label: "Customer A-Z", group: "By Name / Number" },
  { value: "doc_asc", label: "Document # A-Z", group: "By Name / Number" },
];

export const PAYMENT_MODE_GROUPED_OPTIONS: SearchableSelectOption[] = [
  { value: PaymentMode.CASH, label: "Cash", group: "Instant" },
  { value: PaymentMode.UPI, label: "UPI", group: "Instant" },
  { value: PaymentMode.CARD, label: "Card", group: "Instant" },
  { value: PaymentMode.BANK_TRANSFER, label: "Bank Transfer", group: "Bank & Cheque" },
  { value: PaymentMode.CHEQUE, label: "Cheque", group: "Bank & Cheque" },
];

const STATE_REGION_MAP: Record<string, string> = {
  "28": "South India",
  "29": "South India",
  "32": "South India",
  "33": "South India",
  "36": "South India",
  "24": "West India",
  "27": "West India",
  "30": "West India",
  "01": "North India",
  "02": "North India",
  "03": "North India",
  "05": "North India",
  "06": "North India",
  "07": "North India",
  "08": "North India",
  "09": "North India",
  "22": "Central India",
  "23": "Central India",
  "10": "East India",
  "19": "East India",
  "20": "East India",
  "21": "East India",
  "11": "North-East India",
  "12": "North-East India",
  "13": "North-East India",
  "14": "North-East India",
  "15": "North-East India",
  "16": "North-East India",
  "17": "North-East India",
  "18": "North-East India",
};

export const INDIAN_STATE_GROUPED_OPTIONS: SearchableSelectOption[] =
  INDIAN_STATES.map((st) => ({
    value: st.code,
    label: `${st.code} - ${st.name}`,
    group: STATE_REGION_MAP[st.code] || "Union Territories & Others",
    keywords: `${st.code} ${st.name}`,
  }));
