export type PosPaymentMode = 'CASH' | 'UPI' | 'CARD';
export type PosPaperSize = '80mm' | '58mm' | 'A4';
export type PosDiscountType = 'FLAT' | 'PERCENT';

export interface PosProduct {
  id: string;
  parentProductId?: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  price: number;
  taxRate: number;
  stock: number;
  lowStockThreshold: number;
  unit: string;
  unitDecimalPlaces?: number;
  unitQuantityType?: string;
  isTaxInclusive?: boolean;
}

export interface PosCustomer {
  id: string;
  name: string;
  phone: string;
  isWalkIn?: boolean;
  balanceDue: number;
  stateCode?: string;
}

export interface PosCartItem {
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  price: number;
  taxRate: number;
  unit: string;
  unitDecimalPlaces?: number;
  unitQuantityType?: string;
  qty: number;
  discountType: PosDiscountType;
  discountValue: number;
  isTaxInclusive?: boolean;
}

export interface PosHeldBill {
  id: string;
  label: string;
  createdAt: string;
  customerId: string;
  items: PosCartItem[];
  billDiscountType: PosDiscountType;
  billDiscountValue: number;
  total: number;
}

export interface PosPaymentLine {
  id: string;
  mode: PosPaymentMode;
  amount: number;
  referenceId?: string;
}

export interface PosBillGstSlab {
  rate: number;
  taxableValue: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export interface PosBillItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  unit: string;
  rate: number;
  taxRate: number;
  taxableValue?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  discountAmount: number;
  lineTotal: number;
  returnedQty?: number;
}

export interface PosBill {
  id: string;
  billNumber: string;
  createdAt: string;
  cashierName: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  items: PosBillItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  isInterState?: boolean;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  gstSlabs?: PosBillGstSlab[];
  roundOff: number;
  grandTotal: number;
  payments: PosPaymentLine[];
  totalPaid: number;
  changeReturned: number;
  balanceDue: number;
  isRefund?: boolean;
  originalBillNumber?: string;
  refundReason?: string;
  shiftId?: string;
  storeName?: string;
  storePhone?: string;
  gstin?: string;
  storeAddress?: string;
}

export interface PosShift {
  id: string;
  cashierName: string;
  openedAt: string;
  openingCash: number;
  status: 'OPEN' | 'CLOSED';
  closedAt?: string;
  countedCash?: number;
}

export interface PosSettings {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  gstin: string;
  paperSize: PosPaperSize;
  receiptHeader: string;
  receiptFooter: string;
  defaultTaxRate: number;
  soundEnabled: boolean;
  cashDrawerEnabled: boolean;
}
