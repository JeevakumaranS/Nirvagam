'use client';

import React, { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Drawer } from '@/components/ui/drawer';
import { Modal } from '@/components/ui/modal';
import { Badge } from '@/components/ui/badge';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableEmptyState } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { InvoiceType, PaymentMode, RecurrenceFrequency, calculateGstInvoice } from '@nirvagam/shared';
import {
  ArrowRightLeft,
  Camera,
  ChevronDown,
  ChevronRight,
  CheckCircle,
  Copy,
  CreditCard,
  FileText,
  Plus,
  Repeat,
  Search,
  RefreshCw,
  XCircle,
  Trash2,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth-context';
import {
  INDIAN_STATES,
  amountInWordsINR,
  validateCustomerGstin,
} from '@/lib/indian-states';
import { TaxInvoicePdfModal } from '@/components/sales/TaxInvoicePdfModal';

const invoiceTypeOptions = [
  { value: InvoiceType.TAX_INVOICE, label: 'Tax Invoice' },
  { value: InvoiceType.BILL_OF_SUPPLY, label: 'Bill of Supply' },
  { value: InvoiceType.PROFORMA, label: 'Proforma Invoice' },
  { value: InvoiceType.QUOTATION, label: 'Quotation' },
  { value: InvoiceType.SALES_ORDER, label: 'Sales Order' },
  { value: InvoiceType.DELIVERY_CHALLAN, label: 'Delivery Challan' },
  { value: InvoiceType.CREDIT_NOTE, label: 'Credit Note' },
  { value: InvoiceType.DEBIT_NOTE, label: 'Debit Note' },
  { value: InvoiceType.SALES_RETURN, label: 'Sales Return' },
  { value: InvoiceType.RECURRING_INVOICE, label: 'Recurring Invoice' },
];

const paymentModeOptions = [
  { value: PaymentMode.CASH, label: 'Cash' },
  { value: PaymentMode.BANK_TRANSFER, label: 'Bank Transfer' },
  { value: PaymentMode.UPI, label: 'UPI' },
  { value: PaymentMode.CARD, label: 'Card' },
  { value: PaymentMode.CHEQUE, label: 'Cheque' },
];

const PAYMENT_REFERENCE_META: Record<
  string,
  { label: string; placeholder: string; requiredMessage: string }
> = {
  [PaymentMode.CASH]: {
    label: 'Collected By (Name)',
    placeholder: 'Enter name of person who collected cash',
    requiredMessage: 'Enter who collected the cash payment.',
  },
  [PaymentMode.UPI]: {
    label: 'UPI ID / Transaction Ref',
    placeholder: 'e.g. name@upi or UTR',
    requiredMessage: 'Enter the UPI ID or transaction reference.',
  },
  [PaymentMode.BANK_TRANSFER]: {
    label: 'Transaction / UTR Number',
    placeholder: 'Enter bank reference or UTR number',
    requiredMessage: 'Enter the bank transfer reference / UTR number.',
  },
  [PaymentMode.CARD]: {
    label: 'Card Last 4 / Auth Code',
    placeholder: 'e.g. 4242 or approval code',
    requiredMessage: 'Enter the card last 4 digits or authorization code.',
  },
  [PaymentMode.CHEQUE]: {
    label: 'Cheque Number',
    placeholder: 'Enter cheque number',
    requiredMessage: 'Enter the cheque number.',
  },
};

function getPaymentReferenceMeta(mode: PaymentMode) {
  return (
    PAYMENT_REFERENCE_META[mode] || {
      label: 'Payment Reference',
      placeholder: 'Enter payment reference',
      requiredMessage: 'Enter the payment reference.',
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
  InvoiceType.PROFORMA,
  InvoiceType.DEBIT_NOTE,
]);

const DEFAULT_ADDITIONAL_CHARGES = [
  { id: 'def-1', name: 'Transportation Charges' },
  { id: 'def-2', name: 'Delivery Charges' },
  { id: 'def-3', name: 'Loading' },
  { id: 'def-4', name: 'Unloading' },
];

const today = () => new Date().toISOString().slice(0, 10);
const normalizeNumericInput = (value: string) => value.replace(/^0+(?=\d)/, '');
const formatNumericInput = (value: number) => (value === 0 ? '' : String(value));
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

export default function SalesPage() {
  const { t } = useI18n();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerOptions, setCustomerOptions] = useState<any[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState<string | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const [units, setUnits] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<any | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(PaymentMode.CASH);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [taxContext, setTaxContext] = useState<{
    stateCode: string;
    registered: boolean;
    businessName?: string;
    gstin?: string;
    address?: string;
  }>({
    stateCode: '',
    registered: false,
  });
  const [pdfInvoice, setPdfInvoice] = useState<any | null>(null);
  const [dueDate, setDueDate] = useState(today());
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState('');
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [shippingAddress, setShippingAddress] = useState('');
  const [selectedBillingAddress, setSelectedBillingAddress] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [sendWhatsapp, setSendWhatsapp] = useState(false);
  const [sellerRegistrationType, setSellerRegistrationType] = useState<
    'REGULAR' | 'COMPOSITION' | 'UNREGISTERED'
  >('REGULAR');
  const [blockedTaxablePrompt, setBlockedTaxablePrompt] = useState(false);
  const [requestedAdvance, setRequestedAdvance] = useState('');
  const [convertProformaTarget, setConvertProformaTarget] = useState<any | null>(null);
  const [convertTargetType, setConvertTargetType] = useState<
    InvoiceType.TAX_INVOICE | InvoiceType.BILL_OF_SUPPLY
  >(InvoiceType.TAX_INVOICE);
  const [convertSellerRegType, setConvertSellerRegType] = useState<
    'REGULAR' | 'COMPOSITION' | 'UNREGISTERED'
  >('REGULAR');
  const [convertingProforma, setConvertingProforma] = useState(false);
  const [quotationActionTarget, setQuotationActionTarget] = useState<any | null>(null);
  const [quotationTargetType, setQuotationTargetType] = useState<
    'ISSUE_ONLY' | InvoiceType.SALES_ORDER | InvoiceType.PROFORMA | InvoiceType.TAX_INVOICE | InvoiceType.BILL_OF_SUPPLY
  >(InvoiceType.PROFORMA);
  const [quotationDueDate, setQuotationDueDate] = useState(today());
  const [quotationPosCode, setQuotationPosCode] = useState('33');
  const [quotationBillingAddress, setQuotationBillingAddress] = useState('');
  const [quotationRequestedAdvance, setQuotationRequestedAdvance] = useState('');
  const [quotationSellerRegType, setQuotationSellerRegType] = useState<
    'REGULAR' | 'COMPOSITION' | 'UNREGISTERED'
  >('REGULAR');
  const [quotationPaymentAmount, setQuotationPaymentAmount] = useState('');
  const [quotationPaymentMode, setQuotationPaymentMode] = useState<PaymentMode>(PaymentMode.CASH);
  const [quotationPaymentReference, setQuotationPaymentReference] = useState('');
  const [quotationSubmitting, setQuotationSubmitting] = useState(false);

  // Form State
  const [customerId, setCustomerId] = useState('');
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(InvoiceType.TAX_INVOICE);
  const [invoiceTaxRate, setInvoiceTaxRate] = useState('');
  const [relatedInvoiceId, setRelatedInvoiceId] = useState('');
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<RecurrenceFrequency>(
    RecurrenceFrequency.MONTHLY
  );
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);
  const [invoiceDiscountPercent, setInvoiceDiscountPercent] = useState(0);
  const [invoiceDiscountAmountInput, setInvoiceDiscountAmountInput] = useState('');
  const [invoiceDiscountPercentInput, setInvoiceDiscountPercentInput] = useState('');
  const [invoiceDiscountInputMode, setInvoiceDiscountInputMode] = useState<'amount' | 'percent'>('percent');
  const [charges, setCharges] = useState<
    Array<{ name: string; amount: string; allocationMethod?: 'VALUE' | 'QUANTITY' | 'WEIGHT' }>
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
        name: chargeName || 'Additional Charge',
        amount: '0',
        allocationMethod: 'VALUE',
      },
    ]);
    setShowChargeMenu(false);
  };
  const [payments, setPayments] = useState<
    Array<{ amount: number; mode: PaymentMode; reference?: string }>
  >([
    { amount: 0, mode: PaymentMode.CASH, reference: '' },
  ]);
  const [paymentAmountManuallyChanged, setPaymentAmountManuallyChanged] = useState(false);
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('');
  const [items, setItems] = useState<
    Array<{
      variantId: string;
      name: string;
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
    }>
  >([]);

  const { toast } = useToast();
  const { user } = useAuth();

  const loadData = async () => {
    try {
      setLoading(true);
      const [invRes, custRes, prodRes, unitRes, taxRes, taxRateRes] = await Promise.all([
        apiFetch('/sales/invoices', { params: { search } }),
        apiFetch('/customers'),
        apiFetch('/products'),
        apiFetch('/products/meta/units'),
        apiFetch('/sales/tax-context'),
        apiFetch('/products/meta/tax-rates'),
      ]);

      setInvoices(invRes?.data || []);
      const loadedCustomers = custRes?.data || [];
      setCustomers((currentCustomers) => {
        const customersById = new Map(currentCustomers.map((customer) => [customer.id, customer]));
        loadedCustomers.forEach((customer: any) => customersById.set(customer.id, customer));
        return Array.from(customersById.values());
      });
      setProducts(prodRes?.data || []);
      setUnits(Array.isArray(unitRes) ? unitRes : unitRes?.data || []);
      setTaxRates(Array.isArray(taxRateRes) ? taxRateRes : taxRateRes?.data || []);
      setTaxContext(taxRes?.data || taxRes);
    } catch (err: any) {
      toast({ type: 'error', title: 'Error', message: err.message });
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

    const timer = window.setTimeout(async () => {
      try {
        const response = await apiFetch('/customers', {
          params: { search: customerSearch.trim() || undefined, limit: 100 },
        });
        const fetchedCustomers = Array.isArray(response?.data)
          ? response.data
          : Array.isArray(response)
          ? response
          : null;
        if (!fetchedCustomers) {
          throw new Error('Unexpected customer list response.');
        }
        if (!isCurrentRequest) return;

        setCustomerOptions(fetchedCustomers);
        setCustomers((currentCustomers) => {
          const customersById = new Map(currentCustomers.map((customer) => [customer.id, customer]));
          fetchedCustomers.forEach((customer: any) => customersById.set(customer.id, customer));
          return Array.from(customersById.values());
        });
      } catch (err: any) {
        if (!isCurrentRequest) return;
        setCustomerOptions([]);
        setCustomersError(err.message || 'Unable to load customers.');
      } finally {
        if (isCurrentRequest) setCustomersLoading(false);
      }
    }, customerSearch.trim() ? 250 : 0);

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
      sellerRegistrationType === 'REGULAR' &&
      variantGst > 0
    ) {
      setBlockedTaxablePrompt(true);
      toast({
        type: 'warning',
        title: 'Taxable Item Blocked',
        message: 'Taxable item not allowed on Bill of Supply. Use Tax Invoice.',
      });
      return;
    }
    setBlockedTaxablePrompt(false);

    const existingIdx = items.findIndex((i) => i.variantId === variant.id);
    if (existingIdx >= 0) {
      const copy = [...items];
      const quantity = copy[existingIdx].quantity + 1;
      const discountAmount =
        (quantity * copy[existingIdx].unitPrice * copy[existingIdx].discountPercent) / 100;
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
          unitName: prod.unit?.symbol || '',
          quantity: 1,
          quantityInput: '1',
          unitPrice,
          unitPriceInput: formatNumericInput(unitPrice),
          gstRate: Number(variant.taxRate?.rate ?? 18),
          isTaxInclusive: Boolean(variant.isTaxInclusive ?? prod.isTaxInclusive),
          discountPercent: 0,
          discountPercentInput: '',
          discountAmount: 0,
          discountAmountInput: '',
        },
      ]);
    }
  };

  const getCustomerBillingAddresses = (customer: any): Array<{ label: string; stateCode?: string }> => {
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
      .join(', ');
    if (primary) pushAddr(primary, customer.billingStateCode);

    if (Array.isArray(customer.billingAddresses)) {
      for (const addr of customer.billingAddresses) {
        if (typeof addr === 'string') {
          pushAddr(addr, customer.billingStateCode);
        } else if (addr && typeof addr === 'object') {
          const text = [
            addr.label ? `[${addr.label}]` : '',
            addr.street || addr.addressLine1 || addr.address,
            addr.city,
            addr.state,
            addr.pincode,
          ]
            .filter(Boolean)
            .join(', ');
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
  };

  const selectCustomer = (customer: any) => {
    setCustomerId(customer.id);
    setCustomerSearch('');
    setCustomerMenuOpen(false);
    const creditDays = Number(customer.creditPeriodDays ?? 30);
    const baseDate = new Date(invoiceDate || today());
    baseDate.setDate(baseDate.getDate() + creditDays);
    setDueDate(baseDate.toISOString().slice(0, 10));
    const addrs = getCustomerBillingAddresses(customer);
    const singleAddr = addrs.length === 1 ? addrs[0] : undefined;
    setSelectedBillingAddress(singleAddr?.label || '');
    setPlaceOfSupplyCode(
      singleAddr?.stateCode || customer.shippingStateCode || customer.billingStateCode || taxContext.stateCode || '33',
    );
    setShippingAddress(customer.shippingAddress || singleAddr?.label || '');
  };

  const selectProduct = (product: any) => {
    addItem(product);
    setProductSearch('');
    setProductMenuOpen(false);
  };

  const removeItem = (index: number) => {
    setItems(items.filter((_, idx) => idx !== index));
  };

  const updateQuantity = (index: number, input: string) => {
    const copy = [...items];
    const quantity = Math.max(0, parseNumericInput(input));
    const discountAmount =
      (quantity * copy[index].unitPrice * copy[index].discountPercent) / 100;
    copy[index] = {
      ...copy[index],
      quantity,
      quantityInput: input,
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
        enteredPercent > 100 ? '100' : enteredPercent < 0 ? '0' : input,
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
    const discountPercent = lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
    copy[index] = {
      ...copy[index],
      discountAmount,
      discountAmountInput:
        enteredAmount > lineTotal
          ? formatNumericInput(discountAmount)
          : enteredAmount < 0
            ? '0'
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

  const selectedCustomer = customers.find((customer) => customer.id === customerId);
  const customerBillingAddresses = getCustomerBillingAddresses(selectedCustomer);
  const customerSearchTerm = customerSearch.trim().toLowerCase();
  const matchingCustomerOptions = customerSearchTerm
    ? customerOptions.filter((customer) =>
        [customer.name, customer.companyName, customer.phone, customer.gstin].some((value) =>
          String(value || '').toLowerCase().includes(customerSearchTerm)
        )
      )
    : customerOptions;
  const productSearchTerm = productSearch.trim().toLowerCase();
  const isRegularBillOfSupply =
    invoiceType === InvoiceType.BILL_OF_SUPPLY && sellerRegistrationType === 'REGULAR';
  const productOptions = productSearchTerm
    ? products
        .filter((product) => {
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
          ].some((value) => String(value || '').toLowerCase().includes(productSearchTerm));
        })
        .slice(0, 20)
    : [];
  const canChangeItemTax = Boolean(
    user?.permissions.includes('sales_invoice:create') || user?.roles.includes('SUPER_ADMIN')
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
    if (invoiceType === InvoiceType.BILL_OF_SUPPLY || invoiceType === InvoiceType.NON_GST) {
      return 0;
    }
    return invoiceTaxRate === '' ? item.gstRate : Number(invoiceTaxRate);
  };
  const previewSellerRegistered =
    invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
    invoiceType !== InvoiceType.NON_GST &&
    (invoiceType === InvoiceType.TAX_INVOICE || taxContext.registered !== false);
  const invoiceDiscountableBase = items.reduce((total, item) => {
    const lineAmount = Math.max(0, item.quantity * item.unitPrice - item.discountAmount);
    return (
      total +
      (item.isTaxInclusive && previewSellerRegistered && getEffectiveGstRate(item) > 0
        ? lineAmount / (1 + getEffectiveGstRate(item) / 100)
        : lineAmount)
    );
  }, 0);
  useEffect(() => {
    if (invoiceDiscountInputMode === 'percent') {
      const amount = (invoiceDiscountableBase * invoiceDiscountPercent) / 100;
      if (amount !== invoiceDiscount) setInvoiceDiscount(amount);
      const amountText = formatNumericInput(amount);
      if (amountText !== invoiceDiscountAmountInput) setInvoiceDiscountAmountInput(amountText);
      return;
    }

    const amount = Math.max(0, invoiceDiscount);
    if (invoiceDiscountableBase > 0 && amount > invoiceDiscountableBase) {
      setInvoiceDiscount(invoiceDiscountableBase);
      setInvoiceDiscountAmountInput(formatNumericInput(invoiceDiscountableBase));
      setInvoiceDiscountPercent(100);
      setInvoiceDiscountPercentInput('100');
      return;
    }

    const percent = invoiceDiscountableBase > 0 ? (amount / invoiceDiscountableBase) * 100 : 0;
    if (percent !== invoiceDiscountPercent) setInvoiceDiscountPercent(percent);
    const percentText = formatNumericInput(percent);
    if (percentText !== invoiceDiscountPercentInput) setInvoiceDiscountPercentInput(percentText);
  }, [
    invoiceDiscountableBase,
    invoiceDiscountInputMode,
    invoiceDiscountPercent,
    invoiceDiscount,
    invoiceDiscountAmountInput,
    invoiceDiscountPercentInput,
  ]);
  const appliedInvoiceDiscount = Math.min(invoiceDiscountableBase, Math.max(0, invoiceDiscount));
  const selectedBillingAddressObj = customerBillingAddresses.find(
    (a) => a.label === selectedBillingAddress,
  );
  const effectiveCustomerStateCode =
    selectedBillingAddressObj?.stateCode ||
    (invoiceType === InvoiceType.TAX_INVOICE ? placeOfSupplyCode : '') ||
    selectedCustomer?.billingStateCode ||
    selectedCustomer?.shippingStateCode ||
    taxContext.stateCode ||
    '33';
  const gstCalculation = calculateGstInvoice(
    taxContext.stateCode || selectedCustomer?.billingStateCode || '33',
    effectiveCustomerStateCode,
    items.map((item) => ({
      id: item.variantId,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountAmount: item.discountAmount,
      gstRate: getEffectiveGstRate(item),
      isTaxInclusive: invoiceType === InvoiceType.BILL_OF_SUPPLY ? false : item.isTaxInclusive,
    })),
    appliedInvoiceDiscount,
    {
      pricesIncludeTax: false,
      sellerRegisteredForGst: previewSellerRegistered,
      otherCharges: additionalCharges,
      taxMode: invoiceType === InvoiceType.BILL_OF_SUPPLY ? 'NONE' : 'GST',
    }
  );
  const { totalTaxable, totalTax, totalCgst, totalSgst, totalIgst, roundOffAmount, netTotal: grandTotal } =
    gstCalculation;
  const subtotal = items.reduce((total, item) => total + item.quantity * item.unitPrice, 0);
  const totalDiscount =
    items.reduce((total, item) => total + item.discountAmount, 0) + appliedInvoiceDiscount;
  const paidAmount = paymentDocumentTypes.has(invoiceType)
    ? payments.reduce((total, payment) => total + payment.amount, 0)
    : 0;
  const outstandingAmount = Math.max(0, grandTotal - paidAmount);
  const hasExcessivePayment = paidAmount > grandTotal;

  useEffect(() => {
    if (!paymentDocumentTypes.has(invoiceType) || paymentAmountManuallyChanged) return;

    const amount = Math.max(0, grandTotal);
    setPayments((currentPayments) => {
      const currentPayment = currentPayments[0] || { amount: 0, mode: PaymentMode.CASH };
      if (currentPayments.length === 1 && currentPayment.amount === amount) {
        return currentPayments;
      }
      return [{ ...currentPayment, amount }];
    });
  }, [grandTotal, invoiceType, paymentAmountManuallyChanged]);

  const gstBreakdown = Array.from(
    gstCalculation.items.reduce(
      (rates, item) => {
        const breakdown = rates.get(item.gstRate) || { taxableValue: 0, taxAmount: 0 };
        breakdown.taxableValue += item.taxableValue;
        breakdown.taxAmount += item.cgstAmount + item.sgstAmount + item.igstAmount;
        rates.set(item.gstRate, breakdown);
        return rates;
      },
      new Map<number, { taxableValue: number; taxAmount: number }>()
    )
  ).sort(([firstRate], [secondRate]) => firstRate - secondRate);

  const scanBarcode = () => {
    const code = barcodeInput.trim().toLowerCase();
    if (!code) return;
    const product = products.find(
      (candidate) =>
        candidate.barcode?.toLowerCase() === code ||
        candidate.variants?.some(
          (variant: any) =>
            variant.barcode?.toLowerCase() === code || variant.sku?.toLowerCase() === code
        )
    );
    const variant = product?.variants?.find(
      (candidate: any) =>
        candidate.barcode?.toLowerCase() === code || candidate.sku?.toLowerCase() === code
    ) || product?.variants?.[0];
    if (!product || !variant) {
      toast({ type: 'warning', title: 'Not Found', message: `No item found for code: ${barcodeInput}` });
      return;
    }
    addItem(product, variant);
    setBarcodeInput('');
  };

  const handleRelatedInvoiceSelect = async (id: string) => {
    setRelatedInvoiceId(id);
    setInvoiceTaxRate('');
    if (!id) return;
    try {
      const response = await apiFetch(`/sales/invoices/${id}`);
      const originalInvoice = response?.data || response;
      setItems(
        (originalInvoice.items || []).map((item: any) => {
          const quantity = Number(item.quantity);
          const unitPrice = Number(item.unitPrice);
          const discountAmount = Number(item.discountAmount || 0);
          const lineTotal = quantity * unitPrice;
          const discountPercent = lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
          return {
            variantId: item.variantId,
            name: item.variant?.product?.name || item.description || 'Invoice item',
            unitName: item.unitName || item.variant?.product?.unit?.symbol || '',
            quantity,
            quantityInput: formatNumericInput(quantity),
            unitPrice,
            unitPriceInput: formatNumericInput(unitPrice),
            gstRate: Number(item.gstRate),
            isTaxInclusive: Boolean(
              item.variant?.isTaxInclusive ??
                item.variant?.product?.isTaxInclusive ??
                originalInvoice.pricesIncludeTax
            ),
            discountPercent,
            discountPercentInput: formatItemNumericInput(discountPercent),
            discountAmount,
            discountAmountInput: formatItemNumericInput(discountAmount),
          };
        })
      );
      setCustomerId(originalInvoice.customerId);
      if (originalInvoice.customer) {
        selectCustomer(originalInvoice.customer);
      }
      if (originalInvoice.notes) setNotes(originalInvoice.notes);
      if (originalInvoice.terms) setTerms(originalInvoice.terms);
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to load invoice', message: err.message });
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitSalesDocument(false);
  };

  const submitSalesDocument = async (saveAsDraft = false) => {
    if (!customerId) {
      toast({ type: 'warning', title: 'Customer Required', message: 'Please select a customer.' });
      return;
    }
    if (customerBillingAddresses.length > 1 && !selectedBillingAddress) {
      toast({
        type: 'warning',
        title: 'Billing Address Required',
        message: 'Please choose a billing address for this customer.',
      });
      return;
    }
    if (items.length === 0) {
      toast({ type: 'warning', title: 'Cart Empty', message: 'Add at least one item to the invoice.' });
      return;
    }
    if (invoiceType === InvoiceType.TAX_INVOICE) {
      if (dueDate && invoiceDate && dueDate < invoiceDate) {
        toast({
          type: 'warning',
          title: 'Invalid Due Date',
          message: 'Due Date cannot be earlier than Issue Date.',
        });
        return;
      }
      const gstinCheck = validateCustomerGstin(
        selectedCustomer?.gstin || '',
        placeOfSupplyCode || selectedCustomer?.billingStateCode,
      );
      if (!gstinCheck.valid) {
        toast({ type: 'warning', title: 'Invalid Customer GSTIN', message: gstinCheck.error });
        return;
      }
    }
    if (isRegularBillOfSupply && items.some((item) => item.gstRate > 0)) {
      setBlockedTaxablePrompt(true);
      toast({
        type: 'warning',
        title: 'Taxable Item Blocked',
        message: 'Bill of Supply (GST Reg: Regular) only allows GST nil (0%) products.',
      });
      return;
    }
    if (items.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)) {
      toast({
        type: 'warning',
        title: 'Invalid Quantity',
        message: 'Enter a quantity greater than 0 for every invoice item.',
      });
      return;
    }
    if (adjustmentDocumentTypes.has(invoiceType) && !relatedInvoiceId) {
      toast({ type: 'warning', title: 'Original Invoice Required', message: 'Select the invoice being adjusted.' });
      return;
    }
    if (hasExcessivePayment) {
      toast({
        type: 'warning',
        title: 'Payment Exceeds Total',
        message: 'Payments cannot exceed the invoice total.',
      });
      return;
    }
    if (paymentDocumentTypes.has(invoiceType)) {
      const missingPaymentDetail = payments.find(
        (payment) => payment.amount > 0 && !payment.reference?.trim()
      );
      if (missingPaymentDetail) {
        const meta = getPaymentReferenceMeta(missingPaymentDetail.mode);
        toast({
          type: 'warning',
          title: 'Payment Details Required',
          message: meta.requiredMessage,
        });
        return;
      }
    }

    try {
      setSubmitting(true);
      await apiFetch('/sales/invoices', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          invoiceType,
          relatedInvoiceId: relatedInvoiceId || undefined,
          recurrenceFrequency:
            invoiceType === InvoiceType.RECURRING_INVOICE ? recurrenceFrequency : undefined,
          invoiceDate,
          dueDate:
            invoiceType === InvoiceType.TAX_INVOICE || invoiceType === InvoiceType.BILL_OF_SUPPLY
              ? dueDate
              : undefined,
          saveAsDraft:
            invoiceType === InvoiceType.TAX_INVOICE || invoiceType === InvoiceType.BILL_OF_SUPPLY
              ? saveAsDraft
              : undefined,
          sellerRegistrationType:
            invoiceType === InvoiceType.BILL_OF_SUPPLY ? sellerRegistrationType : undefined,
          requestedAdvance:
            invoiceType === InvoiceType.PROFORMA
              ? Math.max(0, Number(requestedAdvance || 0))
              : undefined,
          pricesIncludeTax: false,
          placeOfSupplyCode: effectiveCustomerStateCode,
          billingAddress: selectedBillingAddress || selectedBillingAddressObj?.label || undefined,
          discountAmount: appliedInvoiceDiscount,
          additionalCharges,
          payments: paymentDocumentTypes.has(invoiceType)
            ? payments
                .filter((payment) => payment.amount > 0)
                .map((payment) => ({
                  amount: payment.amount,
                  mode: payment.mode,
                  reference: payment.reference?.trim() || undefined,
                }))
            : [],
          notes,
          terms,
          items: items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            gstRate: getEffectiveGstRate(i),
            discountAmount: i.discountAmount,
            unitName: i.unitName,
            isTaxInclusive: invoiceType === InvoiceType.BILL_OF_SUPPLY ? false : i.isTaxInclusive,
          })),
        }),
      });

      toast({
        type: 'success',
        title:
          draftDocumentTypes.has(invoiceType) || saveAsDraft
            ? 'Document Saved'
            : 'Invoice Issued',
        message:
          draftDocumentTypes.has(invoiceType) || saveAsDraft
            ? 'Draft document saved without posting accounting entries or changing stock.'
            : 'Invoice generated with ledger entry, payment allocation, and inventory update.',
      });
      setIsDrawerOpen(false);
      setItems([]);
      setRequestedAdvance('');
      setPayments([{ amount: 0, mode: PaymentMode.CASH }]);
      setPaymentAmountManuallyChanged(false);
      setCustomerId('');
      setCustomerSearch('');
      setCustomerMenuOpen(false);
      setProductSearch('');
      setProductMenuOpen(false);
      loadData();
    } catch (err: any) {
      const missingSalesAccounts =
        err.message === 'Accounts receivable and sales revenue accounts must be configured';
      toast({
        type: 'error',
        title: missingSalesAccounts ? 'Accounting setup required' : 'Failed to create invoice',
        message: missingSalesAccounts
          ? 'This business is missing Accounts Receivable (1030) and Sales Revenue (4010). Contact your administrator to configure these accounts, then try again.'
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
        type: 'warning',
        title: 'Payment Details Required',
        message: meta.requiredMessage,
      });
      return;
    }
    try {
      setPaymentSubmitting(true);
      const response = await apiFetch(`/sales/invoices/${paymentInvoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(paymentAmount),
          mode: paymentMode,
          reference: paymentReference.trim(),
        }),
      });
      const updatedInvoice = response?.data || response;
      if (updatedInvoice?.id) {
        setInvoices((currentInvoices) =>
          currentInvoices.map((invoice) =>
            invoice.id === updatedInvoice.id ? { ...invoice, ...updatedInvoice } : invoice
          )
        );
      }
      toast({ type: 'success', title: 'Payment Recorded', message: 'Invoice balance and payment status updated.' });
      setPaymentInvoice(null);
      setPaymentAmount('');
      setPaymentReference('');
      loadData();
    } catch (err: any) {
      toast({ type: 'error', title: 'Payment failed', message: err.message });
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleGenerateRecurring = async (id: string, templateNumber: string) => {
    try {
      await apiFetch(`/sales/invoices/${id}/generate`, { method: 'POST' });
      toast({
        type: 'success',
        title: 'Invoice Generated',
        message: `A new invoice was created from ${templateNumber}.`,
      });
      loadData();
    } catch (err: any) {
      toast({ type: 'error', title: 'Generation failed', message: err.message });
    }
  };

  const handleIssueDraft = async (id: string, documentNumber: string) => {
    try {
      await apiFetch(`/sales/invoices/${id}/issue`, { method: 'POST' });
      toast({
        type: 'success',
        title: 'Document Issued',
        message: `${documentNumber} was issued without posting accounting entries or changing stock.`,
      });
      loadData();
    } catch (err: any) {
      toast({ type: 'error', title: 'Issue failed', message: err.message });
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
    const defaultAddr = fullDoc.billingAddress || addrs[0]?.label || '';
    const defaultPos =
      addrs.find((a) => a.label === defaultAddr)?.stateCode ||
      fullDoc.customer?.billingStateCode ||
      taxContext.stateCode ||
      '33';
    setQuotationActionTarget(fullDoc);
    setQuotationTargetType(InvoiceType.PROFORMA);
    setQuotationDueDate(today());
    setQuotationPosCode(defaultPos);
    setQuotationBillingAddress(defaultAddr);
    setQuotationRequestedAdvance('');
    setQuotationSellerRegType('REGULAR');
    setQuotationPaymentAmount('');
    setQuotationPaymentMode(PaymentMode.CASH);
    setQuotationPaymentReference('');
  };

  const handleQuotationActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotationActionTarget) return;

    if (quotationTargetType === 'ISSUE_ONLY') {
      setQuotationSubmitting(true);
      try {
        await handleIssueDraft(quotationActionTarget.id, quotationActionTarget.invoiceNumber);
        setQuotationActionTarget(null);
      } finally {
        setQuotationSubmitting(false);
      }
      return;
    }

    const quotationItems: any[] = quotationActionTarget.items || [];
    if (quotationTargetType === InvoiceType.TAX_INVOICE) {
      const gstinCheck = validateCustomerGstin(
        quotationActionTarget.customer?.gstin || '',
        quotationPosCode,
      );
      if (!gstinCheck.valid) {
        toast({ type: 'warning', title: 'Invalid Customer GSTIN', message: gstinCheck.error });
        return;
      }
    }

    if (
      quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
      quotationSellerRegType === 'REGULAR' &&
      quotationItems.some((item) => Number(item.gstRate || 0) > 0)
    ) {
      toast({
        type: 'warning',
        title: 'Taxable Item Blocked',
        message:
          'Bill of Supply (GST Reg: Regular) only allows GST nil (0%) products. Choose Tax Invoice or Composition/Unregistered.',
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
      toast({ type: 'warning', title: 'Payment Details Required', message: meta.requiredMessage });
      return;
    }

    try {
      setQuotationSubmitting(true);
      const res = await apiFetch('/sales/invoices', {
        method: 'POST',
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
          additionalCharges: Number(quotationActionTarget.additionalCharges || 0),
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
      await apiFetch(`/sales/invoices/${quotationActionTarget.id}/issue`, { method: 'POST' }).catch(
        () => undefined,
      );
      const created = res?.data || res;
      toast({
        type: 'success',
        title: 'Quotation Converted',
        message: `${quotationActionTarget.invoiceNumber} converted to ${created?.invoiceNumber || quotationTargetType}.`,
      });
      setQuotationActionTarget(null);
      loadData();
    } catch (err: any) {
      toast({ type: 'error', title: 'Conversion failed', message: err.message });
    } finally {
      setQuotationSubmitting(false);
    }
  };

  const handleConvertProforma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertProformaTarget) return;
    if (
      convertTargetType === InvoiceType.BILL_OF_SUPPLY &&
      convertSellerRegType === 'REGULAR' &&
      (convertProformaTarget.items || []).some((item: any) => Number(item.gstRate || 0) > 0)
    ) {
      toast({
        type: 'warning',
        title: 'Taxable Item Blocked',
        message:
          'Bill of Supply (GST Reg: Regular) only allows non-GST (0%) products. Use Tax Invoice or Composition/Unregistered.',
      });
      return;
    }
    try {
      setConvertingProforma(true);
      const res = await apiFetch(`/sales/invoices/${convertProformaTarget.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          targetType: convertTargetType,
          sellerRegistrationType:
            convertTargetType === InvoiceType.BILL_OF_SUPPLY ? convertSellerRegType : undefined,
        }),
      });
      const created = res?.data || res;
      toast({
        type: 'success',
        title: 'Converted & Stock Dispatched',
        message: `Proforma ${convertProformaTarget.invoiceNumber} converted to ${created?.invoiceNumber || convertTargetType} with final stock deduction and accounting posting.`,
      });
      setConvertProformaTarget(null);
      loadData();
    } catch (err: any) {
      toast({ type: 'error', title: 'Conversion failed', message: err.message });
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
      if (originalInvoice.notes) setNotes(originalInvoice.notes);
      if (originalInvoice.terms) setTerms(originalInvoice.terms);
      setInvoiceType(
        adjustmentDocumentTypes.has(originalInvoice.invoiceType)
          ? InvoiceType.TAX_INVOICE
          : originalInvoice.invoiceType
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
          : ''
      );
      setInvoiceTaxRate('');
      setInvoiceDate(today());
      const duplicatedDiscount = Math.max(0, Number(originalInvoice.discountAmount || 0));
      setInvoiceDiscount(duplicatedDiscount);
      setInvoiceDiscountAmountInput(formatNumericInput(duplicatedDiscount));
      setInvoiceDiscountInputMode('amount');
      const taxableBeforeInvoiceDiscount =
        Number(originalInvoice.taxableAmount || 0) + Number(originalInvoice.discountAmount || 0);
      const duplicatedDiscountPercent =
        taxableBeforeInvoiceDiscount > 0
          ? (Number(originalInvoice.discountAmount || 0) / taxableBeforeInvoiceDiscount) * 100
          : 0;
      setInvoiceDiscountPercent(duplicatedDiscountPercent);
      setInvoiceDiscountPercentInput(formatNumericInput(duplicatedDiscountPercent));
      const duplicatedAdditionalCharges = Math.max(0, Number(originalInvoice.additionalCharges || 0));
      setCharges(
        duplicatedAdditionalCharges > 0
          ? [{ name: 'Additional Charge', amount: String(duplicatedAdditionalCharges), allocationMethod: 'VALUE' }]
          : [],
      );
      setRecurrenceFrequency(
        originalInvoice.recurrenceFrequency || RecurrenceFrequency.MONTHLY
      );
      setPayments([{ amount: 0, mode: PaymentMode.CASH }]);
      setPaymentAmountManuallyChanged(false);
      setNotes(originalInvoice.notes || '');
      setTerms(originalInvoice.terms || '');
      setItems(
        (originalInvoice.items || []).map((item: any) => {
          const quantity = Number(item.quantity);
          const unitPrice = Number(item.unitPrice);
          const discountAmount = Number(item.discountAmount || 0);
          const lineTotal = quantity * unitPrice;
          const discountPercent = lineTotal > 0 ? (discountAmount / lineTotal) * 100 : 0;
          return {
            variantId: item.variantId,
            name: item.variant?.product?.name || item.description || 'Invoice item',
            unitName: item.unitName || item.variant?.product?.unit?.symbol || '',
            quantity,
            quantityInput: formatNumericInput(quantity),
            unitPrice,
            unitPriceInput: formatNumericInput(unitPrice),
            gstRate: Number(item.gstRate),
            isTaxInclusive: Boolean(
              item.variant?.isTaxInclusive ??
                item.variant?.product?.isTaxInclusive ??
                originalInvoice.pricesIncludeTax
            ),
            discountPercent,
            discountPercentInput: formatItemNumericInput(discountPercent),
            discountAmount,
            discountAmountInput: formatItemNumericInput(discountAmount),
          };
        })
      );
      setIsDrawerOpen(true);
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to duplicate invoice', message: err.message });
    }
  };

  const handleCancelInvoice = async (id: string, num: string) => {
    if (!confirm(`Are you sure you want to cancel invoice ${num}? This will restore stock balance.`)) return;

    try {
      await apiFetch(`/sales/invoices/${id}/cancel`, { method: 'POST' });
      toast({ type: 'success', title: 'Invoice Cancelled', message: `${num} cancelled and stock reversed.` });
      loadData();
    } catch (err: any) {
      toast({ type: 'error', title: 'Cancellation failed', message: err.message });
    }
  };

  const openNewInvoice = () => {
    setCustomerId('');
    setCustomerSearch('');
    setCustomerMenuOpen(false);
    setProductSearch('');
    setProductMenuOpen(false);
    setInvoiceType(InvoiceType.TAX_INVOICE);
    setInvoiceTaxRate('');
    setRelatedInvoiceId('');
    setRecurrenceFrequency(RecurrenceFrequency.MONTHLY);
    setInvoiceDate(today());
    setInvoiceDiscount(0);
    setInvoiceDiscountPercent(0);
    setInvoiceDiscountAmountInput('');
    setInvoiceDiscountPercentInput('');
    setInvoiceDiscountInputMode('percent');
    setCharges([]);
    setShowChargeMenu(false);
    setPayments([{ amount: 0, mode: PaymentMode.CASH }]);
    setPaymentAmountManuallyChanged(false);
    setNotes('');
    setTerms('');
    setRequestedAdvance('');
    setItems([]);
    setIsDrawerOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">{t('page_salesTitle')}</h2>
          <p className="text-xs text-text-secondary mt-0.5">
            {t('page_salesSub')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={loadData} icon={<RefreshCw className="w-3.5 h-3.5" />}>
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

      {/* Filter / Search Bar */}
      <div className="flex items-center gap-2 max-w-sm">
        <Input
          placeholder="Filter by invoice # or customer..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          prefixIcon={<Search className="w-3.5 h-3.5" />}
        />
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
              <TableHead className="text-center">Status</TableHead>
              <TableHead className="text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoices.length === 0 ? (
              <TableEmptyState message="No sales documents found. Create your first sales document." />
            ) : (
              invoices.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell>
                    <div className="font-mono text-accent font-semibold">{inv.invoiceNumber}</div>
                    <div className="text-[10px] text-text-tertiary">{String(inv.invoiceType).replace(/_/g, ' ')}</div>
                  </TableCell>
                  <TableCell className="font-medium text-text-primary">
                    {inv.customer?.name || 'Walk-in Customer'}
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
                    <Badge
                      size="sm"
                      variant={
                        inv.status === 'PAID'
                          ? 'success'
                          : inv.status === 'POSTED' || inv.status === 'DRAFT'
                          ? 'accent'
                          : inv.status === 'PARTIALLY_PAID'
                          ? 'warning'
                          : 'danger'
                      }
                    >
                      {inv.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          try {
                            const res = await apiFetch(`/sales/invoices/${inv.id}`);
                            setPdfInvoice(res?.data || res);
                          } catch {
                            setPdfInvoice(inv);
                          }
                        }}
                        title="View / Download PDF"
                      >
                        <FileText className="w-3.5 h-3.5 text-accent" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDuplicateInvoice(inv.id)}
                        title="Duplicate document"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </Button>
                      {inv.status === 'DRAFT' && issuableDraftTypes.has(inv.invoiceType) && (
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
                              ? 'Issue or Convert Quotation'
                              : 'Issue document'
                          }
                        >
                          <CheckCircle className="w-3.5 h-3.5 text-accent" />
                        </Button>
                      )}
                      {inv.invoiceType === InvoiceType.RECURRING_INVOICE && inv.status === 'DRAFT' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleGenerateRecurring(inv.id, inv.invoiceNumber)}
                          title="Generate invoice from this recurring template"
                        >
                          <Repeat className="w-3.5 h-3.5 text-accent" />
                        </Button>
                      )}
                      {paymentDocumentTypes.has(inv.invoiceType) &&
                        !['CANCELLED', 'DRAFT', 'PAID'].includes(inv.status) &&
                        Number(inv.paidAmount) < Number(inv.grandTotal) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setPaymentInvoice(inv);
                              setPaymentAmount('');
                              setPaymentMode(PaymentMode.CASH);
                              setPaymentReference('');
                            }}
                            title="Record payment"
                          >
                            <CreditCard className="w-3.5 h-3.5 text-accent" />
                          </Button>
                        )}
                      {inv.invoiceType === InvoiceType.PROFORMA && inv.status !== 'CANCELLED' && (() => {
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
                        const advanceMet = paid > 0 && (reqAdv <= 0 || paid >= reqAdv);
                        return (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              if (!advanceMet) {
                                toast({
                                  type: 'warning',
                                  title: 'Advance Payment Required',
                                  message:
                                    reqAdv > 0
                                      ? `Record advance payment of at least ₹${reqAdv.toFixed(2)} to proceed with transfer of goods.`
                                      : 'Record customer advance payment to proceed with transfer of goods.',
                                });
                                setPaymentInvoice(inv);
                                setPaymentAmount(reqAdv > paid ? String(reqAdv - paid) : '');
                                setPaymentMode(PaymentMode.BANK_TRANSFER);
                                setPaymentReference('');
                                return;
                              }
                              setConvertTargetType(InvoiceType.TAX_INVOICE);
                              setConvertSellerRegType('REGULAR');
                              setConvertProformaTarget(inv);
                            }}
                            title={
                              advanceMet
                                ? 'Convert Proforma to Tax Invoice / Bill of Supply'
                                : 'Advance required before converting to Tax Invoice / BoS'
                            }
                          >
                            <ArrowRightLeft
                              className={`w-3.5 h-3.5 ${advanceMet ? 'text-emerald-600' : 'text-amber-500'}`}
                            />
                          </Button>
                        );
                      })()}
                      {inv.status !== 'CANCELLED' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleCancelInvoice(inv.id, inv.invoiceNumber)}
                          title="Cancel Document"
                        >
                          <XCircle className="w-3.5 h-3.5 text-red-500" />
                        </Button>
                      ) : (
                        <span className="text-[11px] text-text-tertiary">Reversed</span>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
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
      >
        <form
          onSubmit={handleCreateInvoice}
          className="max-h-[calc(100vh-8rem)] overflow-y-auto space-y-4 pr-2"
        >
          <Select
            label="Document Type *"
            value={invoiceType}
            onChange={(e) => {
              const nextType = e.target.value as InvoiceType;
              setInvoiceType(nextType);
              setBlockedTaxablePrompt(
                nextType === InvoiceType.BILL_OF_SUPPLY &&
                  sellerRegistrationType === 'REGULAR' &&
                  items.some((item) => item.gstRate > 0),
              );
            }}
            options={invoiceTypeOptions}
          />

          {invoiceType === InvoiceType.PROFORMA && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-border bg-surface-secondary/30 p-3">
              <Select
                label="Source Document (Optional: Quotation / Sales Order)"
                value={relatedInvoiceId}
                onChange={(e) => handleRelatedInvoiceSelect(e.target.value)}
                options={[
                  { value: '', label: 'None — Select Customer Directly' },
                  ...invoices
                    .filter(
                      (inv) =>
                        inv.status !== 'CANCELLED' &&
                        (inv.invoiceType === InvoiceType.QUOTATION ||
                          inv.invoiceType === InvoiceType.SALES_ORDER) &&
                        (!customerId || inv.customerId === customerId),
                    )
                    .map((inv) => ({
                      value: inv.id,
                      label: `${inv.invoiceNumber} (${inv.invoiceType.replace('_', ' ')}) — ${inv.customer?.name || ''} — ₹${Number(inv.grandTotal).toFixed(2)}`,
                    })),
                ]}
              />
              <Input
                label="Requested Advance (₹)"
                type="number"
                min="0"
                step="0.01"
                placeholder="Advance required before dispatch"
                value={requestedAdvance}
                onChange={(e) => setRequestedAdvance(e.target.value)}
                hint="Required to proceed with transfer of goods and convert to Tax Invoice / BoS."
              />
            </div>
          )}

          {invoiceType === InvoiceType.BILL_OF_SUPPLY && (
            <div className="rounded-lg border border-border bg-surface-secondary/40 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-text-primary">BILL OF SUPPLY</div>
                <select
                  value={sellerRegistrationType}
                  onChange={(e) => {
                    const nextReg = e.target.value as 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED';
                    setSellerRegistrationType(nextReg);
                    setBlockedTaxablePrompt(
                      nextReg === 'REGULAR' && items.some((item) => item.gstRate > 0),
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
                Declaration:{' '}
                {sellerRegistrationType === 'COMPOSITION'
                  ? 'Composition taxable person, not eligible to collect tax on supplies'
                  : 'Supply of exempted/nil-rated goods or services. No GST charged.'}
              </div>
              {blockedTaxablePrompt && (
                <div className="flex items-center justify-between gap-2 rounded bg-amber-500/10 px-2.5 py-1.5 text-amber-700 dark:text-amber-300">
                  <span>Taxable item not allowed on Bill of Supply. Use Tax Invoice.</span>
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
                    !['CANCELLED', 'DRAFT'].includes(invoice.status) &&
                    Number(invoice.grandTotal) > 0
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
              onChange={(e) => setRecurrenceFrequency(e.target.value as RecurrenceFrequency)}
              options={[
                { value: RecurrenceFrequency.WEEKLY, label: 'Weekly' },
                { value: RecurrenceFrequency.MONTHLY, label: 'Monthly' },
                { value: RecurrenceFrequency.QUARTERLY, label: 'Quarterly' },
                { value: RecurrenceFrequency.YEARLY, label: 'Yearly' },
              ]}
            />
          )}

          <div className={invoiceType === InvoiceType.TAX_INVOICE ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : ''}>
            <Input
              label={invoiceType === InvoiceType.TAX_INVOICE ? 'Issue Date *' : 'Document Date'}
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={invoiceDate}
              onChange={(e) => {
                const raw = e.target.value;
                const parts = raw.split('-');
                const next =
                  parts[0] && parts[0].length > 4
                    ? [parts[0].slice(0, 4), ...parts.slice(1)].join('-')
                    : raw;
                setInvoiceDate(next);
                if (next && dueDate && next > dueDate) {
                  setDueDate(next);
                }
              }}
              required
            />
            {invoiceType === InvoiceType.TAX_INVOICE && (
              <Input
                label="Due Date *"
                type="date"
                min={invoiceDate || '1900-01-01'}
                max="9999-12-31"
                value={dueDate}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parts = raw.split('-');
                  const next =
                    parts[0] && parts[0].length > 4
                      ? [parts[0].slice(0, 4), ...parts.slice(1)].join('-')
                      : raw;
                  setDueDate(next);
                }}
                required
              />
            )}
          </div>

          <div className="relative">
            <Input
              label="Bill To Customer *"
              placeholder="Search customers by name, company, phone, or GSTIN"
              value={customerSearch || (!customerMenuOpen ? selectedCustomer?.name || '' : '')}
              onFocus={() => {
                setCustomerSearch('');
                setCustomerMenuOpen(true);
              }}
              onBlur={() => setCustomerMenuOpen(false)}
              onChange={(e) => {
                setCustomerSearch(e.target.value);
                setCustomerId('');
                setCustomerMenuOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && customerMenuOpen) {
                  e.preventDefault();
                  if (matchingCustomerOptions[0]) selectCustomer(matchingCustomerOptions[0]);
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
                  <p role="status" className="px-3 py-2 text-xs text-text-tertiary">
                    Loading customers...
                  </p>
                ) : customersError ? (
                  <p role="alert" className="px-3 py-2 text-xs text-danger">
                    Unable to load customers: {customersError}
                  </p>
                ) : matchingCustomerOptions.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-text-tertiary">
                    {customerSearch.trim()
                      ? 'No customers match your search.'
                      : 'No customers have been added yet.'}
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
                        {customer.companyName ? ` · ${customer.companyName}` : ''}
                      </span>
                      <span className="block text-[10px] text-text-tertiary">
                        {[customer.phone, customer.gstin].filter(Boolean).join(' · ') ||
                          'No contact/GSTIN'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {selectedCustomer && customerBillingAddresses.length > 0 && (
            <div>
              {customerBillingAddresses.length === 1 ? (
                <div className="rounded-md border border-border/70 bg-surface-secondary/30 px-3 py-1.5 text-xs text-text-secondary">
                  <span className="font-medium text-text-primary">Billing Address:</span>{' '}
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
                    const matched = customerBillingAddresses.find((a) => a.label === val);
                    if (matched?.stateCode) setPlaceOfSupplyCode(matched.stateCode);
                    if (sameAsBilling) setShippingAddress(val);
                  }}
                  options={[
                    { value: '', label: 'Select billing address...' },
                    ...customerBillingAddresses.map((a) => ({
                      value: a.label,
                      label: a.label,
                    })),
                  ]}
                />
              )}
            </div>
          )}

          {/* Sleek Compact Product Picker */}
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
                  if (e.key === 'Enter' && productMenuOpen) {
                    e.preventDefault();
                    if (productOptions[0]) selectProduct(productOptions[0]);
                  }
                }}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={productMenuOpen && productSearchTerm.length > 0}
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
                            {product.sku || product.variants?.[0]?.sku || ''}
                          </span>
                        </span>
                        <span className="shrink-0 text-[10px] font-mono text-text-secondary">
                          Qty {product.totalStock ?? 0} · ₹{getProductUnitPrice(product)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <div className="w-36 sm:w-44">
              <Input
                aria-label="Scan barcode or SKU"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    scanBarcode();
                  }
                }}
                placeholder="Scan barcode..."
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={scanBarcode}
              className="h-8 w-8 shrink-0 !px-0"
              title="Add scanned product"
              aria-label="Add scanned product"
              icon={<Camera className="h-4 w-4" />}
            >
              <span className="sr-only">Add scanned product</span>
            </Button>
          </div>

          {/* Selected Line Items */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
              Invoice Line Items ({items.length})
            </p>
            {items.length === 0 ? (
              <div className="py-6 text-center text-xs text-text-tertiary border border-dashed border-border rounded">
                Click any catalog item above to add it to this invoice.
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
                          <p className="min-w-0 font-medium text-text-primary truncate">{item.name}</p>
                          <Select
                            aria-label={`GST rate for ${item.name}`}
                            value={String(getEffectiveGstRate(item))}
                            onChange={(e) => updateItemTaxRate(idx, Number(e.target.value))}
                            options={[
                              ...(!taxRateOptions.some(
                                (taxRate) =>
                                  Number(taxRate.value) === getEffectiveGstRate(item)
                              )
                                ? [{
                                    value: String(getEffectiveGstRate(item)),
                                    label: `${getEffectiveGstRate(item)}% (product rate)`,
                                  }]
                                : []),
                              ...taxRateOptions,
                            ]}
                            disabled={
                              !canChangeItemTax ||
                              taxRateOptions.length === 0 ||
                              invoiceTaxRate !== ''
                            }
                            className={`min-w-0 px-1 pr-5 ${
                              !canChangeItemTax ||
                              taxRateOptions.length === 0 ||
                              invoiceTaxRate !== ''
                                ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed'
                                : 'bg-white text-slate-900 dark:bg-surface dark:text-text-primary'
                            }`}
                          />
                          <input
                            type="text"
                            readOnly
                            disabled
                            aria-label={`Unit for ${item.name}`}
                            value={item.unitName || '—'}
                            className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary cursor-not-allowed text-xs"
                          />
                          <input
                            type="number"
                            min="0"
                            step={Number.isInteger(item.quantity) ? 1 : 'any'}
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
                            value={item.unitPriceInput}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => updateItemUnitPrice(idx, e.target.value)}
                            className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                            aria-label={`Unit price of ${item.name}`}
                          />
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={item.discountPercentInput}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => updateItemDiscountPercent(idx, e.target.value)}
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
                            onChange={(e) => updateItemDiscountAmount(idx, e.target.value)}
                            className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-white text-slate-900 dark:bg-surface dark:text-text-primary text-xs"
                            aria-label={`Discount amount on ${item.name}`}
                            title="Item discount amount"
                          />
                          <span className="h-7 px-1.5 flex items-center justify-end rounded border border-border bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-text-secondary font-mono font-medium whitespace-nowrap">
                            ₹{Math.max(0, item.quantity * item.unitPrice - item.discountAmount).toFixed(2)}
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

          {/* Invoice Summary Box */}
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Invoice Discount %"
              type="text"
              inputMode="decimal"
              value={invoiceDiscountPercentInput}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const enteredPercent = Math.max(0, parseNumericInput(e.target.value));
                const percent = Math.min(100, enteredPercent);
                setInvoiceDiscountPercentInput(
                  enteredPercent > 100 ? String(percent) : normalizeNumericInput(e.target.value)
                );
                setInvoiceDiscountInputMode('percent');
                setInvoiceDiscountPercent(percent);
                const amount = (invoiceDiscountableBase * percent) / 100;
                setInvoiceDiscount(amount);
                setInvoiceDiscountAmountInput(formatNumericInput(amount));
              }}
            />
            <Input
              label="Invoice Discount Amount"
              type="text"
              inputMode="decimal"
              value={invoiceDiscountAmountInput}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const enteredAmount = Math.max(0, parseNumericInput(e.target.value));
                const amount = invoiceDiscountableBase > 0
                  ? Math.min(invoiceDiscountableBase, enteredAmount)
                  : enteredAmount;
                const amountText =
                  invoiceDiscountableBase > 0 && amount < enteredAmount
                    ? String(amount)
                    : normalizeNumericInput(e.target.value);
                setInvoiceDiscountAmountInput(amountText);
                setInvoiceDiscountInputMode('amount');
                setInvoiceDiscount(amount);
                const percent = invoiceDiscountableBase > 0
                  ? (amount / invoiceDiscountableBase) * 100
                  : 0;
                setInvoiceDiscountPercent(percent);
                setInvoiceDiscountPercentInput(formatNumericInput(percent));
              }}
            />
          </div>

          {/* Additional Charges */}
          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-text-primary">Additional Charges</span>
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
              <div key={idx} className="grid grid-cols-12 gap-1.5 items-center text-xs">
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
                  onClick={() => setCharges(charges.filter((_, i) => i !== idx))}
                  className="col-span-1 text-danger flex justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="p-3 bg-surface-secondary border border-border rounded space-y-1.5 text-xs font-mono">
            <div className="flex justify-between text-text-secondary">
              <span>Subtotal:</span>
              <span>₹ {subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-text-secondary">
              <span>Total Discount:</span>
              <span>₹ {totalDiscount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-text-secondary">
              <span>Taxable Amount:</span>
              <span>₹ {totalTaxable.toFixed(2)}</span>
            </div>
            {invoiceType !== InvoiceType.BILL_OF_SUPPLY ? (
              <details className="group space-y-1">
                <summary className="flex cursor-pointer list-none items-center justify-between text-text-secondary">
                  <span className="flex items-center gap-1">
                    Tax (GST {gstCalculation.isInterState ? 'IGST' : 'CGST+SGST'}):
                    <ChevronRight className="h-3 w-3 transition-transform duration-150 group-open:rotate-90" />
                  </span>
                  <span>₹ {totalTax.toFixed(2)}</span>
                </summary>
                <div className="ml-3 space-y-1 border-l border-border pl-2">
                  {gstBreakdown.map(([rate, breakdown]) => (
                    <div key={rate} className="flex justify-between gap-2 text-text-secondary">
                      <span>
                        GST {rate}% — taxable ₹{breakdown.taxableValue.toFixed(2)}:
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
            {charges.length > 0 ? (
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
                      <span>₹ {Math.max(0, Number(ch.amount || 0)).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </details>
            ) : (
              <div className="flex justify-between text-text-secondary">
                <span>Additional Charges:</span>
                <span>₹ {additionalCharges.toFixed(2)}</span>
              </div>
            )}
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
                invoiceType === InvoiceType.BILL_OF_SUPPLY ? 'pt-1 border-t border-border' : ''
              }`}
            >
              <span>Round Off (Auto):</span>
              <span>₹ {roundOffAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-base font-semibold text-text-primary">
              <span>Grand Total:</span>
              <span className="text-accent">₹ {grandTotal.toFixed(2)}</span>
            </div>
            {invoiceType !== InvoiceType.QUOTATION && (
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
                          copy[index].reference = '';
                          setPayments(copy);
                        }}
                        options={paymentModeOptions}
                      />
                      <Input
                        label={referenceMeta.label}
                        placeholder={referenceMeta.placeholder}
                        value={payment.reference || ''}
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
                          copy[index].amount = Math.max(0, Number(e.target.value));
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

          <Input label="Invoice Notes / Terms" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <Input label="Terms and Conditions" value={terms} onChange={(e) => setTerms(e.target.value)} />

          {invoiceType === InvoiceType.TAX_INVOICE && selectedCustomer && (
            <div className="rounded-lg border border-border bg-surface-secondary/30 p-3 text-xs space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <span className="text-text-tertiary block">Customer GSTIN &amp; Billing Address</span>
                  <span className="font-mono font-medium text-text-primary">
                    {selectedCustomer.gstin || 'Unregistered (B2C)'}
                  </span>
                  <div className="text-text-secondary">{selectedCustomer.billingAddress || 'No billing address'}</div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-text-secondary">
                    Place of Supply (State)
                  </label>
                  <select
                    value={placeOfSupplyCode || selectedCustomer.billingStateCode || '33'}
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
                      if (e.target.checked) setShippingAddress(selectedCustomer.billingAddress || '');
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
                  E-Way Bill threshold exceeded (&gt; ₹50,000): capture transporter / vehicle details in Notes or GST Management.
                </div>
              )}
              <div className="flex flex-wrap gap-4 pt-1 text-text-secondary">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
                  Send PDF via Email
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={sendWhatsapp} onChange={(e) => setSendWhatsapp(e.target.checked)} />
                  Send PDF via WhatsApp
                </label>
              </div>
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsDrawerOpen(false)}>
              Cancel
            </Button>
            {invoiceType === InvoiceType.TAX_INVOICE || invoiceType === InvoiceType.BILL_OF_SUPPLY ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  loading={submitting}
                  onClick={() => submitSalesDocument(true)}
                >
                  Save as Draft
                </Button>
                <Button type="submit" variant="primary" loading={submitting}>
                  Finalize &amp; Post
                </Button>
              </>
            ) : (
              <Button type="submit" variant="primary" loading={submitting}>
                {draftDocumentTypes.has(invoiceType) ? 'Save Draft Document' : 'Issue & Post Document'}
              </Button>
            )}
          </div>
        </form>
      </Modal>

      <Drawer
        isOpen={Boolean(paymentInvoice)}
        onClose={() => setPaymentInvoice(null)}
        title={`Record Payment${paymentInvoice ? ` · ${paymentInvoice.invoiceNumber}` : ''}`}
        description={
          paymentInvoice
            ? `Outstanding: ₹${(Number(paymentInvoice.grandTotal) - Number(paymentInvoice.paidAmount)).toFixed(2)}`
            : ''
        }
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <Select
            label="Payment Mode"
            value={paymentMode}
            onChange={(e) => {
              setPaymentMode(e.target.value as PaymentMode);
              setPaymentReference('');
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
                ? Number(paymentInvoice.grandTotal) - Number(paymentInvoice.paidAmount)
                : undefined
            }
            value={paymentAmount}
            onChange={(e) => setPaymentAmount(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPaymentInvoice(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={paymentSubmitting}>
              Save Payment
            </Button>
          </div>
        </form>
      </Drawer>
      <Modal
        isOpen={Boolean(quotationActionTarget)}
        onClose={() => setQuotationActionTarget(null)}
        title={`Issue / Convert Quotation ${quotationActionTarget?.invoiceNumber || ''}`}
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
                  const origTotal = Number(quotationActionTarget.grandTotal || 0);
                  const isBosNoGst =
                    quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
                    quotationSellerRegType !== 'REGULAR';
                  const updatedTotal = isBosNoGst
                    ? calculateGstInvoice(
                        taxContext.stateCode || '33',
                        taxContext.stateCode || '33',
                        (quotationActionTarget.items || []).map((item: any) => ({
                          id: item.variantId,
                          name: 'Item',
                          quantity: Number(item.quantity),
                          unitPrice: Number(item.unitPrice),
                          discountAmount: Number(item.discountAmount || 0),
                          gstRate: 0,
                          isTaxInclusive: false,
                        })),
                        Number(quotationActionTarget.discountAmount || 0),
                        {
                          pricesIncludeTax: false,
                          sellerRegisteredForGst: false,
                          otherCharges: Number(quotationActionTarget.additionalCharges || 0),
                          taxMode: 'NONE',
                        },
                      ).netTotal
                    : origTotal;
                  return isBosNoGst && updatedTotal !== origTotal ? (
                    <span className="font-mono font-semibold space-x-2">
                      <span className="line-through text-text-tertiary">₹{origTotal.toFixed(2)}</span>
                      <span className="text-accent">₹{updatedTotal.toFixed(2)}</span>
                    </span>
                  ) : (
                    <span className="font-mono font-semibold">₹{origTotal.toFixed(2)}</span>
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
              { value: InvoiceType.PROFORMA, label: 'Convert to Proforma Invoice (PI-XXXX)' },
              { value: InvoiceType.SALES_ORDER, label: 'Convert to Sales Order' },
              { value: InvoiceType.TAX_INVOICE, label: 'Convert to Tax Invoice' },
              { value: InvoiceType.BILL_OF_SUPPLY, label: 'Convert to Bill of Supply' },
              { value: 'ISSUE_ONLY', label: 'Issue Quotation (as-is)' },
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
                <Input
                  label="Due Date *"
                  type="date"
                  value={quotationDueDate}
                  onChange={(e) => setQuotationDueDate(e.target.value)}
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
                        e.target.value as 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED',
                      )
                    }
                    options={[
                      { value: 'REGULAR', label: 'GST Reg: Regular' },
                      { value: 'COMPOSITION', label: 'GST Reg: Composition' },
                      { value: 'UNREGISTERED', label: 'GST Reg: Unregistered' },
                    ]}
                  />
                )}
              </div>

              {quotationActionTarget &&
                getCustomerBillingAddresses(quotationActionTarget.customer).length > 0 && (
                  <Select
                    label="Billing Address"
                    value={quotationBillingAddress}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuotationBillingAddress(val);
                      const matched = getCustomerBillingAddresses(
                        quotationActionTarget.customer,
                      ).find((a) => a.label === val);
                      if (matched?.stateCode) setQuotationPosCode(matched.stateCode);
                    }}
                    options={getCustomerBillingAddresses(quotationActionTarget.customer).map(
                      (a) => ({ value: a.label, label: a.label }),
                    )}
                  />
                )}

              {quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
                quotationSellerRegType === 'REGULAR' &&
                (quotationActionTarget?.items || []).some(
                  (item: any) => Number(item.gstRate || 0) > 0,
                ) && (
                  <p role="alert" className="rounded border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
                    This quotation contains GST products. Bill of Supply (GST Reg: Regular) only allows non-GST (0%) products — choose Tax Invoice or switch to Composition / Unregistered.
                  </p>
                )}
              {quotationTargetType === InvoiceType.BILL_OF_SUPPLY &&
                quotationSellerRegType !== 'REGULAR' && (
                  <p className="text-[11px] text-text-secondary">
                    Composition / Unregistered: GST prices will not be calculated on products.
                  </p>
                )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <Select
                  label="Initial Payment Mode"
                  value={quotationPaymentMode}
                  onChange={(e) => {
                    setQuotationPaymentMode(e.target.value as PaymentMode);
                    setQuotationPaymentReference('');
                  }}
                  options={paymentModeOptions}
                />
                <Input
                  label={getPaymentReferenceMeta(quotationPaymentMode).label}
                  placeholder={getPaymentReferenceMeta(quotationPaymentMode).placeholder}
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
                quotationSellerRegType === 'REGULAR' &&
                (quotationActionTarget?.items || []).some(
                  (item: any) => Number(item.gstRate || 0) > 0,
                )
              }
            >
              {quotationTargetType === 'ISSUE_ONLY' ? 'Issue Quotation' : 'Convert & Create'}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        isOpen={Boolean(convertProformaTarget)}
        onClose={() => setConvertProformaTarget(null)}
        title={`Convert Proforma ${convertProformaTarget?.invoiceNumber || ''}`}
        description="Finalize dispatch, deduct stock, and post double-entry accounting."
        maxWidth="md"
      >
        <form onSubmit={handleConvertProforma} className="space-y-4">
          {convertProformaTarget && (
            <div className="rounded-lg border border-border bg-surface-secondary/40 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-text-secondary">Customer:</span>
                <span className="font-semibold text-text-primary">{convertProformaTarget.customer?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">Proforma Total:</span>
                {(() => {
                  const origTotal = Number(convertProformaTarget.grandTotal || 0);
                  const isBosNoGst =
                    convertTargetType === InvoiceType.BILL_OF_SUPPLY &&
                    convertSellerRegType !== 'REGULAR';
                  const updatedTotal = isBosNoGst
                    ? calculateGstInvoice(
                        taxContext.stateCode || '33',
                        taxContext.stateCode || '33',
                        (convertProformaTarget.items || []).map((item: any) => ({
                          id: item.variantId,
                          name: 'Item',
                          quantity: Number(item.quantity),
                          unitPrice: Number(item.unitPrice),
                          discountAmount: Number(item.discountAmount || 0),
                          gstRate: 0,
                          isTaxInclusive: false,
                        })),
                        Number(convertProformaTarget.discountAmount || 0),
                        {
                          pricesIncludeTax: false,
                          sellerRegisteredForGst: false,
                          otherCharges: Number(convertProformaTarget.additionalCharges || 0),
                          taxMode: 'NONE',
                        },
                      ).netTotal
                    : origTotal;
                  return isBosNoGst && updatedTotal !== origTotal ? (
                    <span className="font-mono font-semibold space-x-2">
                      <span className="line-through text-text-tertiary">₹{origTotal.toFixed(2)}</span>
                      <span className="text-accent">₹{updatedTotal.toFixed(2)}</span>
                    </span>
                  ) : (
                    <span className="font-mono font-semibold">₹{origTotal.toFixed(2)}</span>
                  );
                })()}
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Advance Paid:</span>
                <span className="font-mono font-semibold">₹{Number(convertProformaTarget.paidAmount || 0).toFixed(2)}</span>
              </div>
            </div>
          )}
          <Select
            label="Convert To *"
            value={convertTargetType}
            onChange={(e) =>
              setConvertTargetType(e.target.value as InvoiceType.TAX_INVOICE | InvoiceType.BILL_OF_SUPPLY)
            }
            options={[
              { value: InvoiceType.TAX_INVOICE, label: 'Tax Invoice' },
              { value: InvoiceType.BILL_OF_SUPPLY, label: 'Bill of Supply' },
            ]}
          />
          {convertTargetType === InvoiceType.BILL_OF_SUPPLY && (
            <div className="space-y-2">
              <Select
                label="Seller GST Registration"
                value={convertSellerRegType}
                onChange={(e) =>
                  setConvertSellerRegType(e.target.value as 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED')
                }
                options={[
                  { value: 'REGULAR', label: 'GST Reg: Regular' },
                  { value: 'COMPOSITION', label: 'GST Reg: Composition' },
                  { value: 'UNREGISTERED', label: 'GST Reg: Unregistered' },
                ]}
              />
              <p className="text-[11px] text-text-secondary">
                {convertSellerRegType === 'REGULAR'
                  ? 'Regular: only non-GST (0%) products are allowed on Bill of Supply.'
                  : 'Composition / Unregistered: GST prices will not be calculated on products.'}
              </p>
              {convertSellerRegType === 'REGULAR' &&
                (convertProformaTarget?.items || []).some(
                  (item: any) => Number(item.gstRate || 0) > 0,
                ) && (
                  <p role="alert" className="rounded border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
                    This proforma contains GST products. Bill of Supply (GST Reg: Regular) only allows non-GST (0%) products — choose Tax Invoice or switch to Composition / Unregistered.
                  </p>
                )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setConvertProformaTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={convertingProforma}
              disabled={
                convertTargetType === InvoiceType.BILL_OF_SUPPLY &&
                convertSellerRegType === 'REGULAR' &&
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
              ? sellerRegistrationType === 'COMPOSITION'
                ? 'Composition taxable person, not eligible to collect tax on supplies'
                : 'Supply of exempted/nil-rated goods or services. No GST charged.'
              : undefined,
        }}
      />
    </div>
  );
}
