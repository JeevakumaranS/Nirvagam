import { apiFetch } from '@/lib/api';
import { DEFAULT_POS_SETTINGS } from './mock-data';
import { round2 } from './calculations';
import {
  PosBill,
  PosBillItem,
  PosCartItem,
  PosCustomer,
  PosDiscountType,
  PosHeldBill,
  PosPaymentLine,
  PosPaymentMode,
  PosProduct,
  PosSettings,
  PosShift,
} from './types';

const STORAGE_KEYS = {
  bills: 'nirvagam_pos_bills_v2',
  heldBills: 'nirvagam_pos_held_v2',
  shift: 'nirvagam_pos_shift_v2',
  settings: 'nirvagam_pos_settings_v2',
};

const WALK_IN_CUSTOMER: PosCustomer = {
  id: 'cust-walkin',
  name: 'Walk-in Customer',
  phone: '',
  isWalkIn: true,
  balanceDue: 0,
};

function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

export const PosService = {
  async getProducts(): Promise<PosProduct[]> {
    const res = await apiFetch('/products?limit=200');
    const rawProducts: any[] = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
    const mapped: PosProduct[] = [];

    for (const p of rawProducts) {
      const variants: any[] = Array.isArray(p.variants) ? p.variants : [];
      const categoryName = p.category?.name || 'General';
      const unitSymbol = p.unit?.symbol || 'PCS';

      if (variants.length === 0) {
        mapped.push({
          id: p.id,
          name: p.name,
          sku: p.sku || '',
          barcode: p.barcode || p.sku || '',
          category: categoryName,
          price: Number(p.retailPrice ?? p.mrp ?? 0),
          taxRate: Number(p.taxRate?.rate ?? 0),
          stock: 0,
          lowStockThreshold: Number(p.minStockLevel ?? 5),
          unit: unitSymbol,
        });
      } else {
        for (const v of variants) {
          const stock = Array.isArray(v.stockBalances)
            ? v.stockBalances.reduce((sum: number, b: any) => sum + Number(b.quantity || 0), 0)
            : 0;
          const displayName =
            v.name && v.name !== 'Standard' ? `${p.name} — ${v.name}` : p.name;
          mapped.push({
            id: v.id,
            name: displayName,
            sku: v.sku || p.sku || '',
            barcode: v.barcode || p.barcode || v.sku || p.sku || '',
            category: categoryName,
            price: Number(v.retailPrice ?? v.salesPrice ?? p.retailPrice ?? p.mrp ?? 0),
            taxRate: Number(v.taxRate?.rate ?? p.taxRate?.rate ?? 0),
            stock: round2(stock),
            lowStockThreshold: Number(v.minStockLevel ?? p.minStockLevel ?? 5),
            unit: unitSymbol,
          });
        }
      }
    }

    return mapped;
  },

  async getCustomers(): Promise<PosCustomer[]> {
    try {
      const res = await apiFetch('/customers?limit=200');
      const list: any[] = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      const mapped: PosCustomer[] = list.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone || '',
        balanceDue: Number(c.outstandingBalance ?? c.balanceDue ?? 0),
      }));
      return [WALK_IN_CUSTOMER, ...mapped];
    } catch {
      return [WALK_IN_CUSTOMER];
    }
  },

  async createCustomer(input: { name: string; phone: string }): Promise<PosCustomer> {
    const cleanName = input.name.trim();
    const cleanPhone = input.phone.replace(/\D/g, '');
    if (cleanName.length < 2 || cleanName.length > 30) {
      throw new Error('Customer name must be between 2 and 30 characters.');
    }
    if (!/^[a-zA-Z\s.'-]+$/.test(cleanName)) {
      throw new Error('Customer name can only contain letters, spaces, dots, hyphens, or apostrophes.');
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      throw new Error('Enter a valid 10-digit mobile number starting with 6–9.');
    }

    const created = await apiFetch('/customers', {
      method: 'POST',
      body: JSON.stringify({ name: cleanName, phone: cleanPhone }),
    });

    return {
      id: created.id,
      name: created.name,
      phone: created.phone || cleanPhone,
      balanceDue: Number(created.outstandingBalance ?? 0),
    };
  },

  async getBills(): Promise<PosBill[]> {
    return readStorage<PosBill[]>(STORAGE_KEYS.bills, []);
  },

  async completeBill(payload: {
    cashierName: string;
    customer: PosCustomer;
    items: PosCartItem[];
    products: PosProduct[];
    customers: PosCustomer[];
    subtotal: number;
    discountTotal: number;
    taxTotal: number;
    roundOff: number;
    grandTotal: number;
    payments: PosPaymentLine[];
    totalPaid: number;
    changeReturned: number;
    balanceDue: number;
  }): Promise<{ bill: PosBill; products: PosProduct[]; customers: PosCustomer[] }> {
    const bills = await this.getBills();
    const nextNumber = 1001 + bills.length;
    const bill: PosBill = {
      id: `bill-${Date.now()}`,
      billNumber: `INV-${nextNumber}`,
      createdAt: new Date().toISOString(),
      cashierName: payload.cashierName,
      customerId: payload.customer.id,
      customerName: payload.customer.name,
      customerPhone: payload.customer.phone || undefined,
      items: payload.items.map((item) => {
        const gross = round2(item.qty * item.price);
        const disc =
          item.discountType === 'PERCENT'
            ? round2((gross * Math.min(100, Math.max(0, item.discountValue))) / 100)
            : round2(Math.min(gross, Math.max(0, item.discountValue)));
        return {
          productId: item.productId,
          name: item.name,
          sku: item.sku,
          qty: item.qty,
          unit: item.unit,
          rate: item.price,
          taxRate: item.taxRate,
          discountAmount: disc,
          lineTotal: round2(Math.max(0, gross - disc)),
          returnedQty: 0,
        };
      }),
      subtotal: payload.subtotal,
      discountTotal: payload.discountTotal,
      taxTotal: payload.taxTotal,
      roundOff: payload.roundOff,
      grandTotal: payload.grandTotal,
      payments: payload.payments,
      totalPaid: payload.totalPaid,
      changeReturned: payload.changeReturned,
      balanceDue: payload.balanceDue,
    };

    const updatedProducts = payload.products.map((p) => {
      const soldQty = payload.items
        .filter((i) => i.productId === p.id)
        .reduce((s, i) => s + i.qty, 0);
      if (soldQty <= 0) return p;
      return { ...p, stock: Math.max(0, round2(p.stock - soldQty)) };
    });

    const updatedCustomers =
      payload.balanceDue > 0
        ? payload.customers.map((c) =>
            c.id === payload.customer.id
              ? { ...c, balanceDue: round2((c.balanceDue || 0) + payload.balanceDue) }
              : c,
          )
        : payload.customers;

    writeStorage(STORAGE_KEYS.bills, [bill, ...bills]);
    return { bill, products: updatedProducts, customers: updatedCustomers };
  },

  async processReturn(payload: {
    originalBill: PosBill;
    cashierName: string;
    products: PosProduct[];
    returnItems: Array<{ productId: string; qty: number }>;
    refundMode: PosPaymentMode;
    reason?: string;
  }): Promise<{ refundBill: PosBill; products: PosProduct[]; bills: PosBill[] }> {
    const bills = await this.getBills();
    const targetBill = bills.find((b) => b.id === payload.originalBill.id);
    if (!targetBill) throw new Error('Original bill not found');

    const refundLines: PosBillItem[] = [];
    let subtotal = 0;
    let taxTotal = 0;

    for (const reqItem of payload.returnItems) {
      if (reqItem.qty <= 0) continue;
      const soldItem = targetBill.items.find((i) => i.productId === reqItem.productId);
      if (!soldItem) continue;
      const maxReturnable = round2(soldItem.qty - (soldItem.returnedQty || 0));
      if (reqItem.qty > maxReturnable) {
        throw new Error(`Return quantity for ${soldItem.name} exceeds remaining returnable qty (${maxReturnable}).`);
      }
      const unitNet = soldItem.qty > 0 ? soldItem.lineTotal / soldItem.qty : soldItem.rate;
      const lineTotal = round2(unitNet * reqItem.qty);
      const lineTax = round2((lineTotal * soldItem.taxRate) / 100);
      subtotal = round2(subtotal + lineTotal);
      taxTotal = round2(taxTotal + lineTax);
      refundLines.push({
        productId: soldItem.productId,
        name: soldItem.name,
        sku: soldItem.sku,
        qty: reqItem.qty,
        unit: soldItem.unit,
        rate: round2(unitNet),
        taxRate: soldItem.taxRate,
        discountAmount: 0,
        lineTotal,
      });
    }

    if (!refundLines.length) {
      throw new Error('Select at least one item to return.');
    }

    const rawRefund = round2(subtotal + taxTotal);
    const grandTotal = Math.round(rawRefund);
    const roundOff = round2(grandTotal - rawRefund);

    const refundBill: PosBill = {
      id: `refund-${Date.now()}`,
      billNumber: `RET-${1001 + bills.length}`,
      createdAt: new Date().toISOString(),
      cashierName: payload.cashierName,
      customerId: targetBill.customerId,
      customerName: targetBill.customerName,
      customerPhone: targetBill.customerPhone,
      items: refundLines,
      subtotal,
      discountTotal: 0,
      taxTotal,
      roundOff,
      grandTotal,
      payments: [{ id: `refpay-${Date.now()}`, mode: payload.refundMode, amount: grandTotal }],
      totalPaid: grandTotal,
      changeReturned: 0,
      balanceDue: 0,
      isRefund: true,
      originalBillNumber: targetBill.billNumber,
      refundReason: payload.reason?.trim() || undefined,
    };

    const updatedBills = bills.map((b) => {
      if (b.id !== targetBill.id) return b;
      return {
        ...b,
        items: b.items.map((item) => {
          const ret = payload.returnItems.find((r) => r.productId === item.productId);
          return ret ? { ...item, returnedQty: round2((item.returnedQty || 0) + ret.qty) } : item;
        }),
      };
    });
    const allBills = [refundBill, ...updatedBills];

    const updatedProducts = payload.products.map((p) => {
      const retQty = payload.returnItems
        .filter((r) => r.productId === p.id)
        .reduce((s, r) => s + r.qty, 0);
      return retQty > 0 ? { ...p, stock: round2(p.stock + retQty) } : p;
    });

    writeStorage(STORAGE_KEYS.bills, allBills);
    return { refundBill, products: updatedProducts, bills: allBills };
  },

  getHeldBills(): PosHeldBill[] {
    return readStorage<PosHeldBill[]>(STORAGE_KEYS.heldBills, []);
  },

  saveHeldBills(heldBills: PosHeldBill[]): void {
    writeStorage(STORAGE_KEYS.heldBills, heldBills);
  },

  getActiveShift(): PosShift | null {
    const shift = readStorage<PosShift | null>(STORAGE_KEYS.shift, null);
    return shift && shift.status === 'OPEN' ? shift : null;
  },

  openShift(cashierName: string, openingCash: number): PosShift {
    const shift: PosShift = {
      id: `shift-${Date.now()}`,
      cashierName: cashierName.trim(),
      openedAt: new Date().toISOString(),
      openingCash: round2(openingCash),
      status: 'OPEN',
    };
    writeStorage(STORAGE_KEYS.shift, shift);
    return shift;
  },

  closeShift(countedCash: number): void {
    const shift = this.getActiveShift();
    if (shift) {
      writeStorage(STORAGE_KEYS.shift, {
        ...shift,
        status: 'CLOSED',
        closedAt: new Date().toISOString(),
        countedCash: round2(countedCash),
      });
    }
  },

  getSettings(): PosSettings {
    return {
      ...DEFAULT_POS_SETTINGS,
      ...readStorage<Partial<PosSettings>>(STORAGE_KEYS.settings, {}),
    };
  },

  saveSettings(settings: PosSettings): PosSettings {
    writeStorage(STORAGE_KEYS.settings, settings);
    return settings;
  },
};

export type { PosDiscountType };
