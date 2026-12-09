import { calculateGstInvoice } from '@nirvagam/shared';
import { PosCartItem, PosDiscountType } from './types';

export interface GstSlabBreakdown {
  rate: number;
  taxableValue: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export interface CartTotals {
  subtotal: number;
  itemDiscountTotal: number;
  billDiscountAmount: number;
  discountTotal: number;
  taxTotal: number;
  isInterState: boolean;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  gstSlabs: GstSlabBreakdown[];
  rawTotal: number;
  roundOff: number;
  grandTotal: number;
}

export interface LinePriceBreakdown {
  unitTaxable: number;
  unitGst: number;
  unitFinal: number;
  lineTaxable: number;
  lineGst: number;
  lineDiscount: number;
  lineFinal: number;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function computeLineDiscount(item: PosCartItem): number {
  const gross = item.qty * item.price;
  if (item.discountValue <= 0) return 0;
  if (item.discountType === 'PERCENT') {
    const pct = Math.min(100, Math.max(0, item.discountValue));
    return round2((gross * pct) / 100);
  }
  return round2(Math.min(gross, Math.max(0, item.discountValue)));
}

export function computeLineBreakdown(item: PosCartItem): LinePriceBreakdown {
  const rate = Math.max(0, Number(item.taxRate || 0));
  const inclusive = Boolean(item.isTaxInclusive);

  const unitTaxable =
    inclusive && rate > 0 ? round2(item.price / (1 + rate / 100)) : round2(item.price);
  const unitGst =
    inclusive && rate > 0
      ? round2(item.price - unitTaxable)
      : round2((unitTaxable * rate) / 100);
  const unitFinal = inclusive ? round2(item.price) : round2(unitTaxable + unitGst);

  const lineDiscount = computeLineDiscount(item);
  const discountedPrice = Math.max(0, item.qty * item.price - lineDiscount);
  const lineTaxable =
    inclusive && rate > 0
      ? round2(discountedPrice / (1 + rate / 100))
      : round2(discountedPrice);
  const lineGst = round2((lineTaxable * rate) / 100);
  const lineFinal = round2(lineTaxable + lineGst);

  return {
    unitTaxable,
    unitGst,
    unitFinal,
    lineTaxable,
    lineGst,
    lineDiscount,
    lineFinal,
  };
}

export function computeLineNet(item: PosCartItem): number {
  return computeLineBreakdown(item).lineFinal;
}

export function calculateCartTotals(
  items: PosCartItem[],
  billDiscountType: PosDiscountType,
  billDiscountValue: number,
  taxOptions?: {
    businessStateCode?: string;
    customerStateCode?: string;
  },
): CartTotals {
  let subtotal = 0;
  let itemDiscountTotal = 0;
  let afterItemDiscountsTaxable = 0;

  for (const item of items) {
    const rate = Math.max(0, Number(item.taxRate || 0));
    const inclusive = Boolean(item.isTaxInclusive);
    const gross = item.qty * item.price;
    const grossTaxable =
      inclusive && rate > 0 ? round2(gross / (1 + rate / 100)) : round2(gross);
    const { lineTaxable } = computeLineBreakdown(item);
    subtotal += grossTaxable;
    afterItemDiscountsTaxable += lineTaxable;
    itemDiscountTotal += round2(Math.max(0, grossTaxable - lineTaxable));
  }

  subtotal = round2(subtotal);
  itemDiscountTotal = round2(itemDiscountTotal);
  afterItemDiscountsTaxable = round2(afterItemDiscountsTaxable);

  let billDiscountAmount = 0;
  if (billDiscountValue > 0 && afterItemDiscountsTaxable > 0) {
    if (billDiscountType === 'PERCENT') {
      const pct = Math.min(100, Math.max(0, billDiscountValue));
      billDiscountAmount = round2((afterItemDiscountsTaxable * pct) / 100);
    } else {
      billDiscountAmount = round2(
        Math.min(afterItemDiscountsTaxable, Math.max(0, billDiscountValue)),
      );
    }
  }

  const businessStateCode = taxOptions?.businessStateCode || '';
  const customerStateCode = taxOptions?.customerStateCode || businessStateCode;

  const invoiceTotals = calculateGstInvoice(
    businessStateCode,
    customerStateCode,
    items.map((item) => ({
      id: item.productId,
      name: item.name,
      quantity: item.qty,
      unitPrice: item.price,
      discountAmount: computeLineDiscount(item),
      gstRate: item.taxRate,
      isTaxInclusive: Boolean(item.isTaxInclusive),
    })),
    billDiscountAmount,
    { pricesIncludeTax: false },
  );

  const slabMap = new Map<number, GstSlabBreakdown>();
  for (const calcItem of invoiceTotals.items) {
    const rate = Math.max(0, Number(calcItem.gstRate || 0));
    if (rate <= 0) continue;
    const existing = slabMap.get(rate) || {
      rate,
      taxableValue: 0,
      taxAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
    };
    const itemTax = round2(
      calcItem.cgstAmount + calcItem.sgstAmount + calcItem.igstAmount,
    );
    existing.taxableValue = round2(existing.taxableValue + calcItem.taxableValue);
    existing.cgstAmount = round2(existing.cgstAmount + calcItem.cgstAmount);
    existing.sgstAmount = round2(existing.sgstAmount + calcItem.sgstAmount);
    existing.igstAmount = round2(existing.igstAmount + calcItem.igstAmount);
    existing.taxAmount = round2(existing.taxAmount + itemTax);
    slabMap.set(rate, existing);
  }
  const gstSlabs = Array.from(slabMap.values()).sort((a, b) => a.rate - b.rate);

  const taxTotal = invoiceTotals.totalTax;
  const grandTotal = invoiceTotals.netTotal;
  const roundOff = invoiceTotals.roundOffAmount;
  const rawTotal = round2(grandTotal - roundOff);

  return {
    subtotal,
    itemDiscountTotal,
    billDiscountAmount,
    discountTotal: round2(itemDiscountTotal + billDiscountAmount),
    taxTotal,
    isInterState: invoiceTotals.isInterState,
    cgstTotal: invoiceTotals.totalCgst,
    sgstTotal: invoiceTotals.totalSgst,
    igstTotal: invoiceTotals.totalIgst,
    gstSlabs,
    rawTotal,
    roundOff,
    grandTotal,
  };
}
