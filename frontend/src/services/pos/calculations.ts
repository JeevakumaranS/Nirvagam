import { PosCartItem, PosDiscountType } from './types';

export interface CartTotals {
  subtotal: number;
  itemDiscountTotal: number;
  billDiscountAmount: number;
  discountTotal: number;
  taxTotal: number;
  rawTotal: number;
  roundOff: number;
  grandTotal: number;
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

export function computeLineNet(item: PosCartItem): number {
  return round2(Math.max(0, item.qty * item.price - computeLineDiscount(item)));
}

export function calculateCartTotals(
  items: PosCartItem[],
  billDiscountType: PosDiscountType,
  billDiscountValue: number,
): CartTotals {
  let subtotal = 0;
  let itemDiscountTotal = 0;

  const lineNets = items.map((item) => {
    const gross = round2(item.qty * item.price);
    const disc = computeLineDiscount(item);
    const net = round2(Math.max(0, gross - disc));
    subtotal += gross;
    itemDiscountTotal += disc;
    return { net, taxRate: item.taxRate };
  });

  subtotal = round2(subtotal);
  itemDiscountTotal = round2(itemDiscountTotal);

  const afterItemDiscounts = round2(Math.max(0, subtotal - itemDiscountTotal));
  let billDiscountAmount = 0;
  if (billDiscountValue > 0 && afterItemDiscounts > 0) {
    if (billDiscountType === 'PERCENT') {
      const pct = Math.min(100, Math.max(0, billDiscountValue));
      billDiscountAmount = round2((afterItemDiscounts * pct) / 100);
    } else {
      billDiscountAmount = round2(Math.min(afterItemDiscounts, Math.max(0, billDiscountValue)));
    }
  }

  let taxTotal = 0;
  if (afterItemDiscounts > 0) {
    const billDiscountRatio = 1 - billDiscountAmount / afterItemDiscounts;
    for (const line of lineNets) {
      const taxable = line.net * billDiscountRatio;
      taxTotal += (taxable * line.taxRate) / 100;
    }
  }
  taxTotal = round2(taxTotal);

  const rawTotal = round2(afterItemDiscounts - billDiscountAmount + taxTotal);
  const grandTotal = Math.round(rawTotal);
  const roundOff = round2(grandTotal - rawTotal);

  return {
    subtotal,
    itemDiscountTotal,
    billDiscountAmount,
    discountTotal: round2(itemDiscountTotal + billDiscountAmount),
    taxTotal,
    rawTotal,
    roundOff,
    grandTotal,
  };
}
