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
  Camera,
  ChevronDown,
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
  { value: InvoiceType.NON_GST, label: 'Non-GST Invoice' },
  { value: InvoiceType.PROFORMA, label: 'Proforma Invoice' },
  { value: InvoiceType.QUOTATION, label: 'Quotation' },
  { value: InvoiceType.ESTIMATE, label: 'Estimate' },
  { value: InvoiceType.SALES_ORDER, label: 'Sales Order' },
  { value: InvoiceType.DELIVERY_CHALLAN, label: 'Delivery Challan' },
  { value: InvoiceType.CREDIT_NOTE, label: 'Credit Note' },
  { value: InvoiceType.DEBIT_NOTE, label: 'Debit Note' },
  { value: InvoiceType.SALES_RETURN, label: 'Sales Return' },
  { value: InvoiceType.RECURRING_INVOICE, label: 'Recurring Invoice' },
  { value: InvoiceType.POS_RECEIPT, label: 'POS Receipt' },
];

const paymentModeOptions = [
  { value: PaymentMode.CASH, label: 'Cash' },
  { value: PaymentMode.BANK_TRANSFER, label: 'Bank Transfer' },
  { value: PaymentMode.UPI, label: 'UPI' },
  { value: PaymentMode.CARD, label: 'Card' },
  { value: PaymentMode.CHEQUE, label: 'Cheque' },
];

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
  const [sendEmail, setSendEmail] = useState(false);
  const [sendWhatsapp, setSendWhatsapp] = useState(false);
  const [sellerRegistrationType, setSellerRegistrationType] = useState<
    'REGULAR' | 'COMPOSITION' | 'UNREGISTERED'
  >('REGULAR');
  const [blockedTaxablePrompt, setBlockedTaxablePrompt] = useState(false);

  // Form State
  const [customerId, setCustomerId] = useState('');
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(InvoiceType.TAX_INVOICE);
  const [invoiceTaxRate, setInvoiceTaxRate] = useState('');
  const [relatedInvoiceId, setRelatedInvoiceId] = useState('');
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<RecurrenceFrequency>(
    RecurrenceFrequency.MONTHLY
  );
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [pricesIncludeTax, setPricesIncludeTax] = useState(false);
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);
  const [invoiceDiscountPercent, setInvoiceDiscountPercent] = useState(0);
  const [invoiceDiscountAmountInput, setInvoiceDiscountAmountInput] = useState('');
  const [invoiceDiscountPercentInput, setInvoiceDiscountPercentInput] = useState('');
  const [invoiceDiscountInputMode, setInvoiceDiscountInputMode] = useState<'amount' | 'percent'>('percent');
  const [additionalCharges, setAdditionalCharges] = useState(0);
  const [additionalChargesInput, setAdditionalChargesInput] = useState('');
  const [payments, setPayments] = useState<Array<{ amount: number; mode: PaymentMode }>>([
    { amount: 0, mode: PaymentMode.CASH },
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
          discountPercent: 0,
          discountPercentInput: '',
          discountAmount: 0,
          discountAmountInput: '',
        },
      ]);
    }
  };

  const selectCustomer = (customer: any) => {
    setCustomerId(customer.id);
    setCustomerSearch('');
    setCustomerMenuOpen(false);
    const creditDays = Number(customer.creditPeriodDays ?? 30);
    const baseDate = new Date(invoiceDate || today());
    baseDate.setDate(baseDate.getDate() + creditDays);
    setDueDate(baseDate.toISOString().slice(0, 10));
    setPlaceOfSupplyCode(
      customer.shippingStateCode || customer.billingStateCode || taxContext.stateCode || '33',
    );
    setShippingAddress(customer.shippingAddress || customer.billingAddress || '');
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
  const customerSearchTerm = customerSearch.trim().toLowerCase();
  const matchingCustomerOptions = customerSearchTerm
    ? customerOptions.filter((customer) =>
        [customer.name, customer.companyName, customer.phone, customer.gstin].some((value) =>
          String(value || '').toLowerCase().includes(customerSearchTerm)
        )
      )
    : customerOptions;
  const productSearchTerm = productSearch.trim().toLowerCase();
  const productOptions = productSearchTerm
    ? products
        .filter((product) =>
          [
            product.name,
            product.sku,
            product.barcode,
            ...(product.variants || []).flatMap((variant: any) => [
              variant.name,
              variant.sku,
              variant.barcode,
            ]),
          ].some((value) => String(value || '').toLowerCase().includes(productSearchTerm))
        )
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
    taxContext.registered &&
    invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
    invoiceType !== InvoiceType.NON_GST;
  const invoiceDiscountableBase = items.reduce((total, item) => {
    const lineAmount = Math.max(0, item.quantity * item.unitPrice - item.discountAmount);
    return (
      total +
      (pricesIncludeTax && previewSellerRegistered && getEffectiveGstRate(item) > 0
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
  const gstCalculation = calculateGstInvoice(
    taxContext.stateCode || selectedCustomer?.billingStateCode || '',
    (invoiceType === InvoiceType.TAX_INVOICE && placeOfSupplyCode) ||
      selectedCustomer?.shippingStateCode ||
      selectedCustomer?.billingStateCode ||
      '',
    items.map((item) => ({
      id: item.variantId,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountAmount: item.discountAmount,
      gstRate: getEffectiveGstRate(item),
    })),
    appliedInvoiceDiscount,
    {
      pricesIncludeTax: invoiceType === InvoiceType.BILL_OF_SUPPLY ? false : pricesIncludeTax,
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
            discountPercent,
            discountPercentInput: formatItemNumericInput(discountPercent),
            discountAmount,
            discountAmountInput: formatItemNumericInput(discountAmount),
          };
        })
      );
      setCustomerId(originalInvoice.customerId);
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
          pricesIncludeTax: invoiceType === InvoiceType.BILL_OF_SUPPLY ? false : pricesIncludeTax,
          placeOfSupplyCode:
            (invoiceType === InvoiceType.TAX_INVOICE && placeOfSupplyCode) ||
            selectedCustomer?.shippingStateCode ||
            selectedCustomer?.billingStateCode,
          discountAmount: appliedInvoiceDiscount,
          additionalCharges,
          payments: paymentDocumentTypes.has(invoiceType)
            ? payments.filter((payment) => payment.amount > 0)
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
    try {
      setPaymentSubmitting(true);
      const response = await apiFetch(`/sales/invoices/${paymentInvoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(paymentAmount), mode: paymentMode }),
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

  const handleDuplicateInvoice = async (id: string) => {
    try {
      const response = await apiFetch(`/sales/invoices/${id}`);
      const originalInvoice = response?.data || response;
      setCustomerId(originalInvoice.customerId);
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
      setPricesIncludeTax(Boolean(originalInvoice.pricesIncludeTax));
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
      setAdditionalCharges(duplicatedAdditionalCharges);
      setAdditionalChargesInput(formatNumericInput(duplicatedAdditionalCharges));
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
    setPricesIncludeTax(false);
    setInvoiceDiscount(0);
    setInvoiceDiscountPercent(0);
    setInvoiceDiscountAmountInput('');
    setInvoiceDiscountPercentInput('');
    setInvoiceDiscountInputMode('percent');
    setAdditionalCharges(0);
    setAdditionalChargesInput('');
    setPayments([{ amount: 0, mode: PaymentMode.CASH }]);
    setPaymentAmountManuallyChanged(false);
    setNotes('');
    setTerms('');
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
                      {(inv.invoiceType === InvoiceType.TAX_INVOICE ||
                        inv.invoiceType === InvoiceType.BILL_OF_SUPPLY) && (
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
                      )}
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
                          onClick={() => handleIssueDraft(inv.id, inv.invoiceNumber)}
                          title="Issue document"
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
                            }}
                            title="Record payment"
                          >
                            <CreditCard className="w-3.5 h-3.5 text-accent" />
                          </Button>
                        )}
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
        maxWidth="3xl"
      >
        <form
          onSubmit={handleCreateInvoice}
          className="max-h-[calc(100vh-8rem)] overflow-y-auto space-y-4 pr-2"
        >
          <Select
            label="Document Type *"
            value={invoiceType}
            onChange={(e) => {
              setInvoiceType(e.target.value as InvoiceType);
              setBlockedTaxablePrompt(false);
            }}
            options={invoiceTypeOptions}
          />

          {invoiceType === InvoiceType.BILL_OF_SUPPLY && (
            <div className="rounded-lg border border-border bg-surface-secondary/40 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-text-primary">BILL OF SUPPLY</div>
                <select
                  value={sellerRegistrationType}
                  onChange={(e) => {
                    setSellerRegistrationType(
                      e.target.value as 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED',
                    );
                    setBlockedTaxablePrompt(false);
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
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              required
            />
            {invoiceType === InvoiceType.TAX_INVOICE && (
              <Input
                label="Due Date *"
                type="date"
                min={invoiceDate}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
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

          {/* Catalog Item Picker */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-text-primary uppercase tracking-wider font-mono">
              Add Products
            </p>
            <div className="flex items-end gap-2">
              <div className="relative flex-1">
                <Input
                  label="Product"
                  placeholder="Search products by name, SKU, or barcode"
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
                    className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-md border border-border bg-surface shadow-lg"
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
                          className="flex w-full items-center justify-between gap-3 border-b border-border/60 px-3 py-2 text-left last:border-0 hover:bg-surface-secondary"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-medium text-text-primary">
                              {product.name}
                            </span>
                            <span className="block truncate text-[10px] text-text-tertiary">
                              {[product.sku || product.variants?.[0]?.sku, product.unit?.symbol]
                                .filter(Boolean)
                                .concat(
                                  product.taxRate?.rate !== undefined &&
                                    product.taxRate?.rate !== null
                                    ? `GST ${Number(product.taxRate.rate)}%`
                                    : 'GST not configured'
                                )
                                .join(' · ')}
                            </span>
                          </span>
                          <span className="shrink-0 text-[10px] font-mono text-text-secondary">
                            Stock: {product.totalStock ?? 0}
                          </span>
                          <span className="shrink-0 text-xs font-mono text-accent">
                            ₹{getProductUnitPrice(product)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <div className="flex-1">
                <Input
                  label="Barcode / SKU"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      scanBarcode();
                    }
                  }}
                  placeholder="Scan or enter code"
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
                  <div className="overflow-x-auto">
                    <div className="min-w-[640px] space-y-2">
                      <div className="grid grid-cols-[minmax(120px,1fr)_78px_58px_58px_72px_58px_68px_76px_20px] gap-1 px-2 text-[9px] font-semibold uppercase tracking-wide text-text-tertiary">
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
                          className="grid grid-cols-[minmax(120px,1fr)_78px_58px_58px_72px_58px_68px_76px_20px] items-center gap-1 p-2 bg-surface-secondary border border-border rounded text-xs"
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
                            className="min-w-0 px-1 pr-5"
                          />
                          <Select
                            aria-label={`Unit for ${item.name}`}
                            value={item.unitName}
                            onChange={(e) => {
                              const copy = [...items];
                              copy[idx].unitName = e.target.value;
                              setItems(copy);
                            }}
                            options={units.map((unit) => ({
                              value: unit.symbol,
                              label: unit.symbol,
                            }))}
                            className="min-w-0 px-1 pr-5"
                          />
                          <input
                            type="number"
                            min="0"
                            step={Number.isInteger(item.quantity) ? 1 : 'any'}
                            value={item.quantityInput}
                            onChange={(e) => updateQuantity(idx, e.target.value)}
                            className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-background text-xs"
                            aria-label={`Quantity of ${item.name}`}
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unitPriceInput}
                            onChange={(e) => updateItemUnitPrice(idx, e.target.value)}
                            className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-background text-xs"
                            aria-label={`Unit price of ${item.name}`}
                          />
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={item.discountPercentInput}
                            onChange={(e) => updateItemDiscountPercent(idx, e.target.value)}
                            className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-background text-xs"
                            aria-label={`Discount percentage on ${item.name}`}
                            title="Discount percentage"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.discountAmountInput}
                            onChange={(e) => updateItemDiscountAmount(idx, e.target.value)}
                            className="w-full min-w-0 h-7 text-center font-mono border border-border rounded bg-background text-xs"
                            aria-label={`Discount amount on ${item.name}`}
                            title="Item discount amount"
                          />
                          <span className="text-right font-mono font-medium whitespace-nowrap">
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
                  </div>
            )}
          </div>

          {/* Invoice Summary Box */}
          <div className="grid grid-cols-3 gap-3">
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
            <Input
              label="Other Charges"
              type="text"
              inputMode="decimal"
              value={additionalChargesInput}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const value = normalizeNumericInput(e.target.value);
                setAdditionalChargesInput(value);
                setAdditionalCharges(Math.max(0, parseNumericInput(value)));
              }}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-text-secondary">
            <input
              type="checkbox"
              checked={pricesIncludeTax}
              onChange={(e) => setPricesIncludeTax(e.target.checked)}
              className="accent-accent"
            />
            Product prices include GST
          </label>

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
            <div className="flex justify-between text-text-secondary">
              <span>Tax (GST CGST+SGST):</span>
              <span>₹ {totalTax.toFixed(2)}</span>
            </div>
            {invoiceType !== InvoiceType.BILL_OF_SUPPLY && (
            <details open className="space-y-1">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-text-secondary">
                <ChevronDown className="h-3 w-3" />
                Tax breakdown
              </summary>
              <div className="ml-3 space-y-1 border-l border-border pl-2">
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
            )}
            <div className="flex justify-between text-text-secondary">
              <span>Other Charges:</span>
              <span>₹ {additionalCharges.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-text-secondary">
              <span>Round Off (Auto):</span>
              <span>₹ {roundOffAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-base font-semibold text-text-primary pt-1 border-t border-border">
              <span>Grand Total:</span>
              <span className="text-accent">₹ {grandTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-text-secondary">
              <span>Paid Amount:</span>
              <span>₹ {paidAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-text-secondary">
              <span>Outstanding Amount:</span>
              <span>₹ {outstandingAmount.toFixed(2)}</span>
            </div>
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
              {payments.map((payment, index) => (
                <div key={index} className="grid grid-cols-3 items-end gap-2">
                  <Select
                    label="Payment Mode"
                    value={payment.mode}
                    onChange={(e) => {
                      const copy = [...payments];
                      copy[index].mode = e.target.value as PaymentMode;
                      setPayments(copy);
                    }}
                    options={paymentModeOptions}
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
                  />
                </div>
              ))}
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
            onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
            options={paymentModeOptions}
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
