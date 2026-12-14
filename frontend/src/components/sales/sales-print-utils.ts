import { INDIAN_STATES } from '@/lib/indian-states';
import { validateGstin, validatePincodeForState } from '@/lib/indian-validation';
import { buildFreightChargeRows } from './sales-tax-breakdown';

export interface PrintSellerInfo {
  name?: string;
  gstin?: string;
  pan?: string;
  address?: string;
  stateCode?: string;
  pincode?: string;
  city?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  signatureUrl?: string;
  stampUrl?: string;
  bankDetails?: string;
  upiId?: string;
  showUpiQr?: boolean;
  declaration?: string;
  seriesPrefixes?: Record<string, string>;
}

export const DOCUMENT_TITLES: Record<string, string> = {
  TAX_INVOICE: 'TAX INVOICE',
  BILL_OF_SUPPLY: 'BILL OF SUPPLY',
  NON_GST: 'NON-GST INVOICE',
  PROFORMA: 'PROFORMA INVOICE',
  QUOTATION: 'QUOTATION',
  ESTIMATE: 'ESTIMATE',
  SALES_ORDER: 'SALES ORDER',
  DELIVERY_CHALLAN: 'DELIVERY CHALLAN',
  CREDIT_NOTE: 'CREDIT NOTE',
  DEBIT_NOTE: 'DEBIT NOTE',
  SALES_RETURN: 'SALES RETURN',
  RECURRING_INVOICE: 'RECURRING INVOICE',
  POS_RECEIPT: 'POS RECEIPT',
};

export const DOCUMENT_NUMBER_LABELS: Record<string, string> = {
  TAX_INVOICE: 'Invoice No.',
  BILL_OF_SUPPLY: 'Invoice No.',
  NON_GST: 'Invoice No.',
  PROFORMA: 'Proforma No.',
  QUOTATION: 'Quotation No.',
  ESTIMATE: 'Estimate No.',
  SALES_ORDER: 'Order No.',
  DELIVERY_CHALLAN: 'Challan No.',
  CREDIT_NOTE: 'Credit Note No.',
  DEBIT_NOTE: 'Debit Note No.',
  SALES_RETURN: 'Return No.',
  RECURRING_INVOICE: 'Invoice No.',
  POS_RECEIPT: 'Receipt No.',
};

const DEFAULT_SERIES_PREFIXES: Record<string, string> = {
  QUOTATION: 'QT-',
  ESTIMATE: 'EST-',
  PROFORMA: 'PI-',
  SALES_ORDER: 'SO-',
  DELIVERY_CHALLAN: 'DC-',
  TAX_INVOICE: 'INV-',
  BILL_OF_SUPPLY: 'BOS-',
  NON_GST: 'NGST-',
  CREDIT_NOTE: 'CN-',
  DEBIT_NOTE: 'DN-',
  SALES_RETURN: 'SR-',
};

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const roundHalfUp = (v: number) =>
  Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

export const fmtINR = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n || 0));

export const fmtPct = (r: number) => {
  const n = Number(r || 0);
  return Number.isInteger(n) ? `${n}%` : `${Number(n.toFixed(2))}%`;
};

export const formatPrintDate = (value: unknown): string => {
  if (!value) return '—';
  const raw = String(value).slice(0, 10);
  const parts = raw.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    const year = Number(parts[0]);
    const monthIdx = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${String(day).padStart(2, '0')} ${MONTHS_SHORT[monthIdx]} ${year}`;
    }
  }
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
};

export function formatSeriesDocumentNumber(
  rawNumber: unknown,
  invoiceType: string,
  customPrefixes?: Record<string, string>,
): string {
  const num = String(rawNumber || '').trim();
  if (!num) return '—';
  const targetPrefix =
    customPrefixes?.[invoiceType] || DEFAULT_SERIES_PREFIXES[invoiceType];
  if (!targetPrefix) return num;

  // Replace redundant verbose prefixes (e.g. QUOTATION-1002 -> QT-1002)
  const verbosePrefixes = [
    `${invoiceType}-`,
    `${invoiceType.replace(/_/g, '')}-`,
  ];
  for (const vp of verbosePrefixes) {
    if (num.toUpperCase().startsWith(vp.toUpperCase())) {
      return `${targetPrefix}${num.slice(vp.length)}`;
    }
  }
  return num;
}

export function getPrintDocumentConfig(invoiceType: string, validUntilFormatted: string) {
  const isBillOfSupply = invoiceType === 'BILL_OF_SUPPLY' || invoiceType === 'NON_GST';
  const isQuotation = invoiceType === 'QUOTATION' || invoiceType === 'ESTIMATE';
  const isProforma = invoiceType === 'PROFORMA';
  const isSalesOrder = invoiceType === 'SALES_ORDER';
  const isDeliveryChallan = invoiceType === 'DELIVERY_CHALLAN';
  const isTaxInvoice = invoiceType === 'TAX_INVOICE';
  const isInvoiceKind =
    isTaxInvoice ||
    isBillOfSupply ||
    invoiceType === 'CREDIT_NOTE' ||
    invoiceType === 'DEBIT_NOTE' ||
    invoiceType === 'SALES_RETURN' ||
    invoiceType === 'RECURRING_INVOICE' ||
    invoiceType === 'POS_RECEIPT';

  const dueDateLabel = isQuotation
    ? 'Valid Until'
    : isSalesOrder
      ? 'Delivery Date'
      : isProforma
        ? 'Valid Until'
        : 'Due Date';

  const showDueDate = !isDeliveryChallan;
  const showReverseCharge = isInvoiceKind && !isBillOfSupply;
  const showTaxColumns = !isBillOfSupply && !isDeliveryChallan;
  const showPaymentBlock = isInvoiceKind;
  const showAdvanceBlock = isProforma;
  const showBankSection = !isDeliveryChallan;
  const totalLabel = isProforma ? 'ESTIMATED TOTAL' : 'GRAND TOTAL';

  let defaultDeclaration = '';
  if (isQuotation) {
    defaultDeclaration = `This is a quotation and not a tax invoice. Prices and taxes are valid until ${
      validUntilFormatted !== '—' ? validUntilFormatted : 'the validity date'
    } and are subject to change thereafter.`;
  } else if (isProforma) {
    defaultDeclaration = 'This is a proforma invoice and not a tax invoice.';
  } else if (isBillOfSupply) {
    defaultDeclaration = 'Supply of exempted/nil-rated goods or services. No GST charged.';
  } else if (isTaxInvoice) {
    defaultDeclaration =
      'Declaration: We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.';
  } else if (isSalesOrder) {
    defaultDeclaration = 'Order confirmation subject to stock availability and agreed terms.';
  }

  return {
    isBillOfSupply,
    isQuotation,
    isProforma,
    isSalesOrder,
    isDeliveryChallan,
    isTaxInvoice,
    isInvoiceKind,
    dueDateLabel,
    showDueDate,
    showReverseCharge,
    showTaxColumns,
    showPaymentBlock,
    showAdvanceBlock,
    showBankSection,
    totalLabel,
    defaultDeclaration,
  };
}

export function computePrintDocumentData(invoice: any, seller?: PrintSellerInfo) {
  const invoiceType = String(invoice.invoiceType || 'TAX_INVOICE');
  const dueDateFormatted = formatPrintDate(invoice.dueDate);
  const config = getPrintDocumentConfig(invoiceType, dueDateFormatted);

  const docTitle =
    DOCUMENT_TITLES[invoiceType] || invoiceType.replace(/_/g, ' ');
  const displayDocNumber = formatSeriesDocumentNumber(
    invoice.invoiceNumber,
    invoiceType,
    seller?.seriesPrefixes,
  );
  const rawItems: any[] = invoice.items || [];

  const sellerStateCode = String(
    seller?.stateCode || invoice.branch?.stateCode || '33',
  ).padStart(2, '0');
  const sellerStateName =
    INDIAN_STATES.find((s) => s.code === sellerStateCode)?.name || sellerStateCode;
  const posCode = String(
    invoice.placeOfSupplyCode ||
      invoice.customer?.shippingStateCode ||
      invoice.customer?.billingStateCode ||
      sellerStateCode,
  ).padStart(2, '0');
  const posName = INDIAN_STATES.find((s) => s.code === posCode)?.name || posCode;
  const isInterState =
    !config.isBillOfSupply &&
    (Number(invoice.igstAmount || 0) > 0 || sellerStateCode !== posCode);

  const rawSellerGstin = String(seller?.gstin || invoice.branch?.gstin || '').trim();
  const sellerGstinDisplay =
    rawSellerGstin && !rawSellerGstin.toLowerCase().includes('configured in')
      ? rawSellerGstin.toUpperCase()
      : '';
  const sellerPan = String(
    seller?.pan ||
      (sellerGstinDisplay.length === 15 ? sellerGstinDisplay.slice(2, 12) : ''),
  ).trim();
  const sellerAddress =
    seller?.address ||
    [
      invoice.branch?.addressLine1,
      invoice.branch?.city,
      invoice.branch?.state,
      invoice.branch?.pincode,
    ]
      .filter(Boolean)
      .join(', ');

  const firstCustomerAddress = Array.isArray(invoice.customer?.billingAddresses)
    ? invoice.customer.billingAddresses[0]
    : null;
  const fallbackBillingAddress =
    invoice.customer?.billingAddress ||
    [
      invoice.customer?.billingStreet ||
        firstCustomerAddress?.street ||
        firstCustomerAddress?.addressLine1 ||
        firstCustomerAddress?.address,
      invoice.customer?.billingCity || firstCustomerAddress?.city,
      invoice.customer?.billingState || firstCustomerAddress?.state,
      invoice.customer?.billingPincode || firstCustomerAddress?.pincode,
    ]
      .filter(Boolean)
      .join(', ');
  const displayBillingAddress = (invoice.billingAddress || fallbackBillingAddress || '').trim();
  const deliveryMeta = (invoice.deliveryMetadata || {}) as Record<string, any>;
  const rawShippingAddress = (
    invoice.shippingAddress ||
    deliveryMeta.deliveryAddress ||
    invoice.customer?.shippingAddress ||
    ''
  ).trim();
  const showShipTo =
    Boolean(rawShippingAddress) &&
    rawShippingAddress.toLowerCase() !== displayBillingAddress.toLowerCase();

  let principalSupplyRate = 0;
  let principalSupplyTaxable = -1;
  const invoiceDiscount = roundHalfUp(Number(invoice.discountAmount || 0));

  const itemRows = rawItems.map((item, idx) => {
    const qty = Number(item.quantity || 0);
    const unitPrice = Number(item.unitPrice || 0);
    const lineDiscRaw = roundHalfUp(Number(item.discountAmount || 0));
    const gstRate = config.isBillOfSupply ? 0 : Number(item.gstRate || 0);
    const isInclusive = Boolean(
      item.isTaxInclusive ??
        item.variant?.isTaxInclusive ??
        invoice.pricesIncludeTax,
    );

    // Always derive GST-exclusive base rate per unit so Rate × Qty − Disc = Taxable to the paisa
    const grossTaxableBeforeDisc =
      isInclusive && gstRate > 0
        ? roundHalfUp((qty * unitPrice) / (1 + gstRate / 100))
        : roundHalfUp(qty * unitPrice);
    const baseRate =
      qty > 0
        ? roundHalfUp(grossTaxableBeforeDisc / qty)
        : isInclusive && gstRate > 0
          ? roundHalfUp(unitPrice / (1 + gstRate / 100))
          : roundHalfUp(unitPrice);
    const grossAtBaseRate = roundHalfUp(baseRate * qty);
    const lineDiscExcl =
      isInclusive && gstRate > 0
        ? roundHalfUp(lineDiscRaw / (1 + gstRate / 100))
        : lineDiscRaw;
    const preBillDiscTaxable = roundHalfUp(Math.max(0, grossAtBaseRate - lineDiscExcl));

    const storedTaxable = Math.abs(Number(item.taxableValue ?? 0));
    const computedTaxable =
      storedTaxable > 0 ? roundHalfUp(storedTaxable) : preBillDiscTaxable;

    if (computedTaxable > principalSupplyTaxable) {
      principalSupplyTaxable = computedTaxable;
      principalSupplyRate = gstRate;
    }

    // Guarantee Rate × Qty − Disc = Taxable to the paisa
    const totalLineDisc = roundHalfUp(Math.max(0, grossAtBaseRate - computedTaxable));
    const discPct =
      grossAtBaseRate > 0 && totalLineDisc > 0
        ? Number(((totalLineDisc / grossAtBaseRate) * 100).toFixed(2))
        : 0;

    const cgstRate = isInterState || config.isBillOfSupply ? 0 : gstRate / 2;
    const sgstRate = isInterState || config.isBillOfSupply ? 0 : gstRate / 2;
    const igstRate = isInterState && !config.isBillOfSupply ? gstRate : 0;
    const cgst =
      isInterState || config.isBillOfSupply
        ? 0
        : roundHalfUp(
            item.cgstAmount !== undefined
              ? Math.abs(Number(item.cgstAmount))
              : (computedTaxable * cgstRate) / 100,
          );
    const sgst =
      isInterState || config.isBillOfSupply
        ? 0
        : roundHalfUp(
            item.sgstAmount !== undefined
              ? Math.abs(Number(item.sgstAmount))
              : (computedTaxable * sgstRate) / 100,
          );
    const igst =
      isInterState && !config.isBillOfSupply
        ? roundHalfUp(
            item.igstAmount !== undefined
              ? Math.abs(Number(item.igstAmount))
              : (computedTaxable * igstRate) / 100,
          )
        : 0;
    const cessAmount = roundHalfUp(Math.abs(Number(item.cessAmount || 0)));
    const lineTotal = roundHalfUp(computedTaxable + cgst + sgst + igst + cessAmount);

    return {
      key: item.id || idx,
      name: item.variant?.product?.name || item.variant?.name || item.description || 'Item',
      sku: item.variant?.sku || '',
      hsn: item.variant?.product?.hsnCode || item.hsnCode || '—',
      qty,
      unit: item.unitName || item.variant?.product?.unit?.symbol || 'PCS',
      unitPrice,
      baseRate,
      grossAtBaseRate,
      isInclusive,
      preBillDiscTaxable,
      disc: totalLineDisc,
      discPct,
      taxable: computedTaxable,
      gstRate,
      cgstRate,
      cgst,
      sgstRate,
      sgst,
      igstRate,
      igst,
      cessAmount,
      lineTotal,
    };
  });

  const freightCharges = buildFreightChargeRows(invoice, {
    isInterState,
    isTaxExempt: config.isBillOfSupply,
    principalSupplyRate,
  });
  const hasAnyChargeDiscount = freightCharges.some(
    (c) => Number(c.discountAmount || 0) > 0,
  );

  // Group quantities by unit so mixed units (e.g. 1 BOX + 1 LTR) are never added into "2"
  const unitQtyMap = new Map<string, number>();
  for (const r of itemRows) {
    const unitKey = String(r.unit || 'PCS').toUpperCase();
    unitQtyMap.set(unitKey, Number(((unitQtyMap.get(unitKey) || 0) + r.qty).toFixed(3)));
  }
  const groupedUnitQtySummary = Array.from(unitQtyMap.entries())
    .map(([unit, qty]) => `${qty} ${unit}`)
    .join(', ');

  const slabMap = new Map<
    number,
    {
      gstRate: number;
      taxable: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }
  >();
  const addSlab = (
    rate: number,
    taxable: number,
    cgst: number,
    sgst: number,
    igst: number,
    cess: number,
  ) => {
    const prev = slabMap.get(rate) || {
      gstRate: rate,
      taxable: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0,
    };
    prev.taxable = roundHalfUp(prev.taxable + taxable);
    prev.cgst = roundHalfUp(prev.cgst + cgst);
    prev.sgst = roundHalfUp(prev.sgst + sgst);
    prev.igst = roundHalfUp(prev.igst + igst);
    prev.cess = roundHalfUp(prev.cess + cess);
    prev.totalTax = roundHalfUp(prev.cgst + prev.sgst + prev.igst);
    slabMap.set(rate, prev);
  };
  itemRows.forEach((r) => addSlab(r.gstRate, r.taxable, r.cgst, r.sgst, r.igst, r.cessAmount));
  freightCharges.forEach((c) =>
    addSlab(c.gstRate, c.taxableAmount, c.cgstAmount, c.sgstAmount, c.igstAmount, Number(c.cessAmount || 0)),
  );
  const isCreditNote =
    invoiceType === 'CREDIT_NOTE' || invoiceType === 'SALES_RETURN';
  const sign = isCreditNote ? -1 : 1;

  const taxSlabs = Array.from(slabMap.values())
    .filter((s) => s.taxable > 0 || s.totalTax > 0)
    .sort((a, b) => a.gstRate - b.gstRate)
    .map((s) => ({
      ...s,
      taxable: roundHalfUp(s.taxable * sign),
      cgst: roundHalfUp(s.cgst * sign),
      sgst: roundHalfUp(s.sgst * sign),
      igst: roundHalfUp(s.igst * sign),
      cess: roundHalfUp(s.cess * sign),
      totalTax: roundHalfUp(s.totalTax * sign),
    }));

  const itemsSubtotalBeforeDiscountAbs = roundHalfUp(
    itemRows.reduce((s, r) => s + r.grossAtBaseRate, 0),
  );
  const itemsTaxableAfterDiscountAbs = roundHalfUp(
    itemRows.reduce((s, r) => s + r.taxable, 0),
  );
  const chargesTaxableSumAbs = roundHalfUp(
    freightCharges.reduce((s, c) => s + c.taxableAmount, 0),
  );
  const itemsSubtotalBeforeDiscount = roundHalfUp(itemsSubtotalBeforeDiscountAbs * sign);
  const chargesTaxableSum = roundHalfUp(chargesTaxableSumAbs * sign);
  const grossTaxableValue = roundHalfUp(
    (itemsSubtotalBeforeDiscountAbs + chargesTaxableSumAbs) * sign,
  );
  const effectiveDiscount = roundHalfUp(
    Math.max(
      invoiceDiscount,
      Math.max(0, itemsSubtotalBeforeDiscountAbs - itemsTaxableAfterDiscountAbs),
    ),
  );
  const discountPctLabel =
    itemsSubtotalBeforeDiscountAbs > 0 && effectiveDiscount > 0
      ? `${Number(((effectiveDiscount / itemsSubtotalBeforeDiscountAbs) * 100).toFixed(2))}%`
      : '';
  const totalTaxableValueAbs = roundHalfUp(
    taxSlabs.reduce((s, slab) => s + Math.abs(slab.taxable), 0),
  );
  const totalCgstAbs = roundHalfUp(taxSlabs.reduce((s, slab) => s + Math.abs(slab.cgst), 0));
  const totalSgstAbs = roundHalfUp(taxSlabs.reduce((s, slab) => s + Math.abs(slab.sgst), 0));
  const totalIgstAbs = roundHalfUp(taxSlabs.reduce((s, slab) => s + Math.abs(slab.igst), 0));
  const totalCessAbs = roundHalfUp(taxSlabs.reduce((s, slab) => s + Math.abs(slab.cess), 0));
  const totalTaxAbs = roundHalfUp(totalCgstAbs + totalSgstAbs + totalIgstAbs);

  const totalTaxableValue = roundHalfUp(totalTaxableValueAbs * sign);
  const totalCgst = roundHalfUp(totalCgstAbs * sign);
  const totalSgst = roundHalfUp(totalSgstAbs * sign);
  const totalIgst = roundHalfUp(totalIgstAbs * sign);
  const totalCess = roundHalfUp(totalCessAbs * sign);
  const totalTax = roundHalfUp(totalTaxAbs * sign);

  const itemsLineTotalSum = roundHalfUp(itemRows.reduce((s, r) => s + r.lineTotal, 0) * sign);
  const chargesLineTotalSum = roundHalfUp(
    freightCharges.reduce((s, c) => s + c.totalAmount, 0) * sign,
  );
  const rawTotalAbs = roundHalfUp(totalTaxableValueAbs + totalTaxAbs + totalCessAbs);
  const grandTotalAbs = roundHalfUp(
    Math.abs(
      invoice.grandTotal !== undefined && invoice.grandTotal !== null
        ? Number(invoice.grandTotal)
        : Math.round(rawTotalAbs),
    ),
  );
  const roundOffAbs = roundHalfUp(grandTotalAbs - rawTotalAbs);
  const grandTotal = roundHalfUp(grandTotalAbs * sign);
  const roundOff = roundHalfUp(roundOffAbs * sign);

  const isCancelled =
    invoice.documentStatus === 'CANCELLED' ||
    invoice.status === 'CANCELLED' ||
    Boolean(invoice.cancelledAt);
  const paidAmount = roundHalfUp(Number(invoice.paidAmount || 0));
  const settledAmount = roundHalfUp(Number(invoice.settledAmount || 0));
  const availableCreditBalance = isCancelled
    ? 0
    : roundHalfUp(Math.max(0, grandTotalAbs - settledAmount));
  const balanceDue = isCancelled
    ? 0
    : isCreditNote
      ? availableCreditBalance
      : roundHalfUp(Math.max(0, grandTotalAbs - paidAmount));
  const requestedAdvance = roundHalfUp(Number(invoice.requestedAdvance || 0));
  const balanceAfterAdvance = isCancelled
    ? 0
    : roundHalfUp(Math.max(0, grandTotalAbs - paidAmount));
  const isDebitNote = invoiceType === 'DEBIT_NOTE';
  const adjustmentReason =
    String(
      invoice.reasonCode ||
        deliveryMeta.debitNoteReason ||
        deliveryMeta.creditNoteReason ||
        '',
    ).trim();
  const originalInvoiceNumber =
    invoice.relatedInvoice?.invoiceNumber ||
    deliveryMeta.referenceInvoiceNumber ||
    '';
  const originalInvoiceDateFormatted =
    invoice.relatedInvoice?.invoiceDate
      ? formatPrintDate(invoice.relatedInvoice.invoiceDate)
      : deliveryMeta.originalInvoiceDate
        ? formatPrintDate(deliveryMeta.originalInvoiceDate)
        : '';

  // Screen-only validation warnings (never printed)
  const validationWarnings: string[] = [];
  if (!config.isBillOfSupply) {
    if (!sellerGstinDisplay) {
      validationWarnings.push(
        'Company GSTIN is missing — configure a valid GSTIN in Business Settings or issue a Bill of Supply / Non-GST document.',
      );
    } else {
      const sellerGstinErr = validateGstin(
        rawSellerGstin,
        sellerStateCode,
        'Seller GSTIN',
      );
      if (sellerGstinErr) validationWarnings.push(sellerGstinErr);
    }
    const buyerGstinErr = validateGstin(
      invoice.customer?.gstin,
      posCode,
      'Customer GSTIN',
    );
    if (buyerGstinErr) validationWarnings.push(buyerGstinErr);
  }
  const sellerPinErr = validatePincodeForState(
    seller?.pincode || invoice.branch?.pincode || sellerAddress.match(/\b(\d{6})\b/)?.[1],
    sellerStateCode,
    seller?.city || invoice.branch?.city || sellerAddress,
    'Seller pincode',
  );
  if (sellerPinErr) validationWarnings.push(sellerPinErr);

  const buyerPinErr = validatePincodeForState(
    invoice.customer?.billingPincode ||
      firstCustomerAddress?.pincode ||
      displayBillingAddress.match(/\b(\d{6})\b/)?.[1],
    posCode,
    invoice.customer?.billingCity || firstCustomerAddress?.city || displayBillingAddress,
    'Customer pincode',
  );
  if (buyerPinErr) validationWarnings.push(buyerPinErr);

  if (
    !config.isDeliveryChallan &&
    (!displayBillingAddress || displayBillingAddress.trim().length < 10)
  ) {
    validationWarnings.push(
      'Customer billing address appears incomplete (missing street, city, or PIN).',
    );
  }

  return {
    invoiceType,
    isCreditNote,
    isDebitNote,
    adjustmentReason,
    config,
    originalInvoiceNumber,
    originalInvoiceDateFormatted,
    settledAmount,
    availableCreditBalance,
    docTitle,
    displayDocNumber,
    dueDateFormatted,
    invoiceDateFormatted: formatPrintDate(invoice.invoiceDate),
    sellerStateCode,
    sellerStateName,
    posCode,
    posName,
    isInterState,
    sellerGstinDisplay,
    sellerPan,
    sellerAddress,
    displayBillingAddress,
    rawShippingAddress,
    showShipTo,
    itemRows,
    freightCharges,
    hasAnyChargeDiscount,
    groupedUnitQtySummary,
    taxSlabs,
    itemsSubtotalBeforeDiscount,
    chargesTaxableSum,
    grossTaxableValue,
    effectiveDiscount,
    discountPctLabel,
    totalTaxableValue,
    totalCgst,
    totalSgst,
    totalIgst,
    totalCess,
    totalTax,
    itemsLineTotalSum,
    chargesLineTotalSum,
    grandTotal,
    roundOff,
    paidAmount,
    balanceDue,
    requestedAdvance,
    balanceAfterAdvance,
    validationWarnings,
  };
}
