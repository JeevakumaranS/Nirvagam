import { apiFetch } from '@/lib/api';
import { DEFAULT_POS_SETTINGS } from './default-settings';
import { computeLineDiscount, round2 } from './calculations';
import {
  PosBill,
  PosBillGstSlab,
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

function mapSalesInvoiceToPosBill(invoice: any): PosBill {
  const customer = invoice.customer || {};
  const branch = invoice.branch || {};
  const business = branch.business || {};
  const grandTotal = Number(invoice.grandTotal || 0);
  const paid = Number(invoice.paidAmount || 0);
  const metaCashier =
    typeof invoice.deliveryMetadata?.cashierName === 'string'
      ? invoice.deliveryMetadata.cashierName.trim()
      : '';
  const createdByName = [invoice.createdBy?.firstName, invoice.createdBy?.lastName]
    .filter((s: unknown) => typeof s === 'string' && s.trim().length > 0)
    .join(' ')
    .trim();
  const tradeName =
    business.tradeName?.trim() || business.legalName?.trim() || branch.name?.trim() || undefined;
  const branchOrBizPhone = branch.phone?.trim() || business.phone?.trim() || undefined;
  const resolvedGstin =
    branch.gstin?.trim() || business.gstRegistrations?.[0]?.gstin?.trim() || undefined;
  const resolvedAddress = [
    branch.addressLine1 || business.addressLine1,
    branch.addressLine2 || business.addressLine2,
    branch.city || business.city,
    branch.state || business.state,
    branch.pincode || business.pincode,
  ]
    .filter((part) => typeof part === 'string' && part.trim().length > 0)
    .join(', ') || undefined;

  const metaShiftId =
    typeof invoice.deliveryMetadata?.shiftId === 'string'
      ? invoice.deliveryMetadata.shiftId.trim() || undefined
      : undefined;
  const isRefund = invoice.invoiceType === 'SALES_RETURN';
  const refundModeRaw = String(invoice.deliveryMetadata?.refundMode || 'CASH').toUpperCase();
  const refundMode: PosPaymentMode =
    refundModeRaw === 'UPI' ? 'UPI' : refundModeRaw === 'CARD' ? 'CARD' : 'CASH';
  const absGrandTotal = Math.abs(grandTotal);
  const absTaxable = Math.abs(Number(invoice.taxableAmount || 0));
  const absDiscount = Math.abs(Number(invoice.discountAmount || 0));
  const absCgst = Math.abs(Number(invoice.cgstAmount || 0));
  const absSgst = Math.abs(Number(invoice.sgstAmount || 0));
  const absIgst = Math.abs(Number(invoice.igstAmount || 0));
  const absTax = Math.abs(Number(invoice.totalTax || 0));
  const absRoundOff = Number(invoice.roundOff || 0);
  const isInterState = absIgst > 0 && absCgst === 0 && absSgst === 0;
  const slabMap = new Map<number, PosBillGstSlab>();
  const mappedItems: PosBillItem[] = (invoice.items || []).map((item: any) => {
    const productName = item.variant?.product?.name || item.variant?.name || 'Item';
    const variantName = item.variant?.name;
    const displayName =
      variantName && variantName !== 'Standard' && item.variant?.product?.name
        ? `${item.variant.product.name} — ${variantName}`
        : productName;
    const rate = Math.max(0, Number(item.gstRate || 0));
    const itemTaxable = Math.abs(Number(item.taxableValue || 0));
    const itemCgst = Math.abs(Number(item.cgstAmount || 0));
    const itemSgst = Math.abs(Number(item.sgstAmount || 0));
    const itemIgst = Math.abs(Number(item.igstAmount || 0));
    if (rate > 0) {
      const cur = slabMap.get(rate) || {
        rate,
        taxableValue: 0,
        taxAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
      };
      cur.taxableValue = round2(cur.taxableValue + itemTaxable);
      cur.cgstAmount = round2(cur.cgstAmount + itemCgst);
      cur.sgstAmount = round2(cur.sgstAmount + itemSgst);
      cur.igstAmount = round2(cur.igstAmount + itemIgst);
      cur.taxAmount = round2(cur.taxAmount + itemCgst + itemSgst + itemIgst);
      slabMap.set(rate, cur);
    }
    return {
      productId: item.variantId,
      name: displayName,
      sku: item.variant?.sku || item.variant?.product?.sku || '',
      qty: Number(item.quantity || 0),
      unit: item.unitName || item.variant?.product?.unit?.symbol || 'PCS',
      rate: Number(item.unitPrice || 0),
      taxRate: rate,
      taxableValue: itemTaxable,
      cgstAmount: itemCgst,
      sgstAmount: itemSgst,
      igstAmount: itemIgst,
      discountAmount: Number(item.discountAmount || 0),
      lineTotal: Math.abs(Number(item.totalAmount || 0)),
      returnedQty: 0,
    };
  });
  const gstSlabs = Array.from(slabMap.values()).sort((a, b) => a.rate - b.rate);
  const mappedPayments: PosPaymentLine[] = Array.isArray(invoice.allocations) && invoice.allocations.length > 0
    ? invoice.allocations
        .filter((alloc: any) => Number(alloc?.amount || 0) > 0)
        .map((alloc: any, idx: number) => {
          const rawMode = String(alloc.payment?.mode || 'CASH').toUpperCase();
          const mode: PosPaymentMode =
            rawMode === 'UPI' ? 'UPI' : rawMode === 'CARD' ? 'CARD' : 'CASH';
          return {
            id: alloc.id || alloc.paymentId || `alloc-${idx}`,
            mode,
            amount: Number(alloc.amount || 0),
            referenceId: alloc.payment?.reference || undefined,
          };
        })
    : isRefund
      ? [{ id: `refpay-${invoice.id}`, mode: refundMode, amount: absGrandTotal }]
      : [];

  return {
    id: invoice.id,
    billNumber: invoice.invoiceNumber,
    createdAt: invoice.createdAt || invoice.invoiceDate,
    cashierName: metaCashier || createdByName || 'Cashier',
    customerId: invoice.customerId,
    customerName: customer.name || 'Walk-in Customer',
    customerPhone: customer.phone || undefined,
    shiftId: metaShiftId,
    storeName: tradeName,
    storePhone: branchOrBizPhone,
    gstin: resolvedGstin,
    storeAddress: resolvedAddress,
    items: mappedItems,
    subtotal: absTaxable + absDiscount,
    discountTotal: absDiscount,
    taxTotal: absTax,
    isInterState,
    cgstTotal: absCgst,
    sgstTotal: absSgst,
    igstTotal: absIgst,
    gstSlabs,
    roundOff: isRefund ? Math.abs(absRoundOff) : absRoundOff,
    grandTotal: absGrandTotal,
    payments: mappedPayments,
    totalPaid: isRefund ? absGrandTotal : paid,
    changeReturned: 0,
    balanceDue: isRefund ? 0 : Math.max(0, absGrandTotal - paid),
    isRefund,
    refundReason: isRefund ? invoice.notes || undefined : undefined,
  };
}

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

function computeVariantStock(variant: any, fallbackTotal = 0): number {
  if (Array.isArray(variant?.stockBalances) && variant.stockBalances.length > 0) {
    const sum = variant.stockBalances.reduce(
      (acc: number, balance: any) => acc + Number(balance?.quantity || 0),
      0,
    );
    return round2(sum);
  }
  return round2(Number(variant?.totalStock ?? fallbackTotal ?? 0));
}

export const PosService = {
  async getTaxContext(): Promise<{
    branchId: string;
    branchName?: string;
    stateCode?: string;
    registered: boolean;
    tradeName?: string;
    businessName?: string;
    phone?: string;
    gstin?: string;
    address?: string;
  }> {
    return apiFetch('/sales/pos-tax-context');
  },

  async getProducts(): Promise<PosProduct[]> {
    const [firstRes, taxContext] = await Promise.all([
      apiFetch('/products/pos-catalog?limit=200&page=1'),
      this.getTaxContext(),
    ]);
    const taxRate = (rate: unknown) =>
      taxContext.registered ? Number(rate ?? 0) : 0;
    const rawProducts: any[] = Array.isArray(firstRes?.data)
      ? [...firstRes.data]
      : Array.isArray(firstRes)
        ? [...firstRes]
        : [];
    const totalPages = Math.max(1, Number(firstRes?.meta?.totalPages) || 1);
    for (let page = 2; page <= totalPages; page++) {
      const pageRes = await apiFetch(`/products/pos-catalog?limit=200&page=${page}`);
      const pageItems = Array.isArray(pageRes?.data) ? pageRes.data : [];
      rawProducts.push(...pageItems);
    }
    const mapped: PosProduct[] = [];

    for (const p of rawProducts) {
      const variants: any[] = Array.isArray(p.variants) ? p.variants : [];
      const categoryName = p.category?.name || 'General';
      const unitSymbol = p.unit?.symbol || 'PCS';

      if (variants.length === 0) {
        mapped.push({
          id: p.id,
          parentProductId: p.id,
          name: p.name,
          sku: (p.sku || '').trim(),
          barcode: (p.barcode || p.sku || '').trim(),
          category: categoryName,
          price: Number(p.retailPrice ?? p.mrp ?? 0),
          taxRate: taxRate(p.taxRate?.rate),
          stock: round2(Number(p.totalStock ?? 0)),
          lowStockThreshold: Number(p.minStockLevel ?? 5),
          unit: unitSymbol,
          unitDecimalPlaces: p.unit?.decimalPlaces,
          unitQuantityType: p.unit?.quantityType,
          isTaxInclusive: Boolean(p.isTaxInclusive),
        });
      } else {
        for (const v of variants) {
          const stock = computeVariantStock(v, p.totalStock);
          const displayName =
            v.name && v.name !== 'Standard' ? `${p.name} — ${v.name}` : p.name;
          mapped.push({
            id: v.id,
            parentProductId: p.id,
            name: displayName,
            sku: (v.sku || p.sku || '').trim(),
            barcode: (v.barcode || p.barcode || v.sku || p.sku || '').trim(),
            category: categoryName,
            price: Number(v.retailPrice ?? v.salesPrice ?? p.retailPrice ?? p.mrp ?? 0),
            taxRate: taxRate(v.taxRate?.rate ?? p.taxRate?.rate),
            stock: round2(stock),
            lowStockThreshold: Number(v.minStockLevel ?? p.minStockLevel ?? 5),
            unit: unitSymbol,
            unitDecimalPlaces: p.unit?.decimalPlaces,
            unitQuantityType: p.unit?.quantityType,
            isTaxInclusive: Boolean(v.isTaxInclusive ?? p.isTaxInclusive),
          });
        }
      }
    }

    return mapped;
  },

  async findProductByBarcode(code: string): Promise<PosProduct | null> {
    const q = code.trim();
    if (!q) return null;
    try {
      const [res, taxContext] = await Promise.all([
        apiFetch(`/products/pos-catalog?search=${encodeURIComponent(q)}&limit=50`),
        this.getTaxContext(),
      ]);
      const taxRate = (rate: unknown) =>
        taxContext.registered ? Number(rate ?? 0) : 0;
      const rawProducts: any[] = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res)
          ? res
          : [];
      const lowerQ = q.toLowerCase();
      for (const p of rawProducts) {
        const variants: any[] = Array.isArray(p.variants) ? p.variants : [];
        const categoryName = p.category?.name || 'General';
        const unitSymbol = p.unit?.symbol || 'PCS';
        if (variants.length === 0) {
          const b = (p.barcode || '').trim().toLowerCase();
          const s = (p.sku || '').trim().toLowerCase();
          if (b === lowerQ || s === lowerQ) {
            return {
              id: p.id,
              name: p.name,
              sku: (p.sku || '').trim(),
              barcode: (p.barcode || p.sku || '').trim(),
              category: categoryName,
              price: Number(p.retailPrice ?? p.mrp ?? 0),
              taxRate: taxRate(p.taxRate?.rate),
              stock: round2(Number(p.totalStock ?? 0)),
              lowStockThreshold: Number(p.minStockLevel ?? 5),
              unit: unitSymbol,
              unitDecimalPlaces: p.unit?.decimalPlaces,
              unitQuantityType: p.unit?.quantityType,
              isTaxInclusive: Boolean(p.isTaxInclusive),
            };
          }
        } else {
          for (const v of variants) {
            const vb = (v.barcode || '').trim().toLowerCase();
            const pb = (p.barcode || '').trim().toLowerCase();
            const vs = (v.sku || '').trim().toLowerCase();
            const ps = (p.sku || '').trim().toLowerCase();
            if (vb === lowerQ || pb === lowerQ || vs === lowerQ || ps === lowerQ) {
              const stock = computeVariantStock(v, p.totalStock);
              const displayName =
                v.name && v.name !== 'Standard' ? `${p.name} — ${v.name}` : p.name;
              return {
                id: v.id,
                name: displayName,
                sku: (v.sku || p.sku || '').trim(),
                barcode: (v.barcode || p.barcode || v.sku || p.sku || '').trim(),
                category: categoryName,
                price: Number(v.retailPrice ?? v.salesPrice ?? p.retailPrice ?? p.mrp ?? 0),
                taxRate: taxRate(v.taxRate?.rate ?? p.taxRate?.rate),
                stock: round2(stock),
                lowStockThreshold: Number(v.minStockLevel ?? p.minStockLevel ?? 5),
                unit: unitSymbol,
                unitDecimalPlaces: p.unit?.decimalPlaces,
                unitQuantityType: p.unit?.quantityType,
                isTaxInclusive: Boolean(v.isTaxInclusive ?? p.isTaxInclusive),
              };
            }
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  },

  async getCustomers(): Promise<PosCustomer[]> {
    try {
      const res = await apiFetch('/customers/pos?limit=200');
      const list: any[] = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      const mapped: PosCustomer[] = list
        .filter((c) => !(c.name === 'Walk-in Customer' && c.phone === '0000000000'))
        .map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone || '',
          balanceDue: Number(c.outstandingBalance ?? c.balanceDue ?? 0),
          stateCode: c.shippingStateCode || c.billingStateCode || c.stateCode || undefined,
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

    const created = await apiFetch('/customers/pos', {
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

  async getBills(shiftId?: string): Promise<PosBill[]> {
    const query = shiftId
      ? `/sales/pos-invoices?limit=200&shiftId=${encodeURIComponent(shiftId)}`
      : '/sales/pos-invoices?limit=200';
    const response = await apiFetch<{ data?: any[] }>(query);
    const invoices = response?.data || [];
    const returnedByInvoice = new Map<string, Map<string, number>>();
    invoices
      .filter((invoice: any) => invoice.invoiceType === 'SALES_RETURN' && invoice.relatedInvoiceId)
      .forEach((invoice: any) => {
        const returnedItems = returnedByInvoice.get(invoice.relatedInvoiceId) || new Map<string, number>();
        (invoice.items || []).forEach((item: any) => {
          returnedItems.set(item.variantId, round2((returnedItems.get(item.variantId) || 0) + Number(item.quantity || 0)));
        });
        returnedByInvoice.set(invoice.relatedInvoiceId, returnedItems);
      });
    return invoices
      .filter(
        (invoice: any) =>
          invoice.invoiceType === 'POS_RECEIPT' ||
          (Boolean(shiftId) && invoice.invoiceType === 'SALES_RETURN'),
      )
      .map(mapSalesInvoiceToPosBill)
      .map((bill) => {
        const returnedItems = returnedByInvoice.get(bill.id);
        if (!returnedItems) return bill;
        return {
          ...bill,
          items: bill.items.map((item) => ({ ...item, returnedQty: returnedItems.get(item.productId) || 0 })),
        };
      });
  },

  async searchSaleBills(search: string): Promise<PosBill[]> {
    const q = search.trim();
    if (!q) return [];
    const response = await apiFetch<{ data?: any[] }>(
      `/sales/pos-invoices?limit=20&search=${encodeURIComponent(q)}`,
    );
    const invoices = response?.data || [];
    return invoices
      .filter((invoice: any) => invoice.invoiceType === 'POS_RECEIPT')
      .map(mapSalesInvoiceToPosBill);
  },

  async completeBill(payload: {
    shiftId?: string;
    cashierName: string;
    customer: PosCustomer;
    items: PosCartItem[];
    products: PosProduct[];
    customers: PosCustomer[];
    subtotal: number;
    discountTotal: number;
    taxTotal: number;
    roundOff: number;
    billDiscountAmount: number;
    grandTotal: number;
    payments: PosPaymentLine[];
    totalPaid: number;
    changeReturned: number;
    balanceDue: number;
  }): Promise<{ bill: PosBill; products: PosProduct[]; customers: PosCustomer[] }> {
    const productsById = new Map<string, PosProduct>();
    payload.products.forEach((product) =>
      productsById.set(product.id, product),
    );
    const unavailableItems = payload.items.filter(
      (item) => !productsById.has(item.productId),
    );
    if (unavailableItems.length > 0) {
      const itemNames = [...new Set(unavailableItems.map((item) => item.name))].join(', ');
      throw new Error(
        `Cannot checkout ${itemNames}: it is not available at this branch. Remove it or select another branch.`,
      );
    }
    const insufficientStockItems = payload.items.filter((item) => {
      const product = productsById.get(item.productId);
      return product && item.qty > product.stock;
    });
    if (insufficientStockItems.length > 0) {
      const stockMessages = insufficientStockItems.map((item) => {
        const available = productsById.get(item.productId)?.stock || 0;
        return `${item.name} (available: ${available}, requested: ${item.qty})`;
      });
      throw new Error(`Insufficient branch stock: ${stockMessages.join(', ')}.`);
    }

    let remainingToApply = payload.grandTotal;
    // Apply non-cash (UPI/CARD) payments first so any cash overage is treated as change returned
    const orderedForAllocation = [...payload.payments].sort((a, b) =>
      a.mode === 'CASH' && b.mode !== 'CASH' ? 1 : a.mode !== 'CASH' && b.mode === 'CASH' ? -1 : 0,
    );
    const payments = orderedForAllocation.map((payment) => {
      const applied = round2(Math.min(payment.amount, Math.max(0, remainingToApply)));
      remainingToApply = round2(remainingToApply - applied);
      return {
        amount: applied,
        mode: payment.mode === 'CASH' ? 'CASH' : payment.mode === 'UPI' ? 'UPI' : 'CARD',
        reference: payment.referenceId,
      };
    }).filter((payment) => payment.amount > 0);
    const invoice = await apiFetch<any>('/sales/pos-checkout', {
      method: 'POST',
      body: JSON.stringify({
        customerId: payload.customer.isWalkIn ? undefined : payload.customer.id,
        invoiceType: 'POS_RECEIPT',
        items: payload.items.map((item) => ({
          variantId: item.productId,
          quantity: item.qty,
          unitPrice: item.price,
          discountAmount: computeLineDiscount(item),
          gstRate: item.taxRate,
          isTaxInclusive: Boolean(item.isTaxInclusive),
          unitName: item.unit,
        })),
        discountAmount: payload.billDiscountAmount,
        pricesIncludeTax: false,
        deliveryMetadata: {
          cashierName: payload.cashierName,
          ...(payload.shiftId ? { shiftId: payload.shiftId } : {}),
        },
        payments,
      }),
    });
    const bill = mapSalesInvoiceToPosBill({ ...invoice, customer: payload.customer, paidAmount: payload.totalPaid });
    bill.cashierName = payload.cashierName || bill.cashierName;
    bill.shiftId = payload.shiftId || bill.shiftId;
    bill.payments = payload.payments;
    bill.totalPaid = payload.totalPaid;
    bill.changeReturned = payload.changeReturned;
    bill.balanceDue = payload.balanceDue;
    const [products, customers] = await Promise.all([
      this.getProducts().catch(() => payload.products),
      this.getCustomers().catch(() => payload.customers),
    ]);
    return { bill, products, customers };
  },

  async processReturn(payload: {
    originalBill: PosBill;
    cashierName: string;
    shiftId?: string;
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
      // soldItem.lineTotal is already GST-inclusive from the saved SalesInvoiceItem
      const unitInclusive =
        soldItem.qty > 0
          ? soldItem.lineTotal / soldItem.qty
          : soldItem.rate * (1 + (soldItem.taxRate || 0) / 100);
      const lineTotal = round2(unitInclusive * reqItem.qty);
      const lineTaxable =
        soldItem.taxRate > 0
          ? round2(lineTotal / (1 + soldItem.taxRate / 100))
          : lineTotal;
      const lineTax = round2(lineTotal - lineTaxable);
      subtotal = round2(subtotal + lineTaxable);
      taxTotal = round2(taxTotal + lineTax);
      refundLines.push({
        productId: soldItem.productId,
        name: soldItem.name,
        sku: soldItem.sku,
        qty: reqItem.qty,
        unit: soldItem.unit,
        rate: round2(unitInclusive),
        taxRate: soldItem.taxRate,
        discountAmount: 0,
        lineTotal,
      });
    }

    if (!refundLines.length) {
      throw new Error('Select at least one item to return.');
    }

    const invoice = await apiFetch<any>('/sales/pos-return', {
      method: 'POST',
      body: JSON.stringify({
        customerId: targetBill.customerId,
        invoiceType: 'SALES_RETURN',
        relatedInvoiceId: targetBill.id,
        pricesIncludeTax: true,
        notes: payload.reason?.trim() || undefined,
        deliveryMetadata: {
          stockTreatment: 'Restock',
          refundMode: payload.refundMode,
          cashierName: payload.cashierName,
          ...(payload.shiftId ? { shiftId: payload.shiftId } : {}),
        },
        items: refundLines.map((line) => ({
          variantId: line.productId,
          quantity: line.qty,
          unitPrice: line.rate,
          discountAmount: line.discountAmount,
          gstRate: line.taxRate,
          isTaxInclusive: true,
          unitName: line.unit,
        })),
      }),
    });
    const refundTotal = Math.abs(Number(invoice.grandTotal || 0));
    const refundBill: PosBill = {
      id: invoice.id,
      billNumber: invoice.invoiceNumber,
      createdAt: invoice.createdAt || new Date().toISOString(),
      cashierName: payload.cashierName,
      customerId: targetBill.customerId,
      customerName: targetBill.customerName,
      customerPhone: targetBill.customerPhone,
      items: refundLines,
      subtotal,
      discountTotal: 0,
      taxTotal,
      roundOff: round2(refundTotal - subtotal - taxTotal),
      grandTotal: refundTotal,
      payments: [{ id: `refpay-${invoice.id}`, mode: payload.refundMode, amount: refundTotal }],
      totalPaid: refundTotal,
      changeReturned: 0,
      balanceDue: 0,
      isRefund: true,
      shiftId: payload.shiftId,
      originalBillNumber: targetBill.billNumber,
      refundReason: payload.reason?.trim() || undefined,
    };
    const shiftBills = await this.getBills(payload.shiftId);
    const hasCurrent = shiftBills.some((b) => b.id === refundBill.id);
    const allBills = hasCurrent ? shiftBills : [refundBill, ...shiftBills];
    return { refundBill, products: await this.getProducts(), bills: allBills };
  },

  getHeldBills(businessId: string): PosHeldBill[] {
    return readStorage<PosHeldBill[]>(`${STORAGE_KEYS.heldBills}_${businessId}`, []);
  },

  saveHeldBills(businessId: string, heldBills: PosHeldBill[]): void {
    writeStorage(`${STORAGE_KEYS.heldBills}_${businessId}`, heldBills);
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
