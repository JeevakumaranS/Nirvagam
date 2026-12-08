import { BadRequestException } from '@nestjs/common';
import { PurchaseSettings } from '@prisma/client';
import { PaymentMode } from '@nirvagam/shared';
import { generateUuidV7 } from '../../common/uuidv7';
import { AccountingService } from '../accounting/accounting.service';
import { BooksService } from '../accounting/books.service';
import { PurchaseCoreService } from './services/purchase-core.service';
import { PurchaseProcurementService } from './services/purchase-procurement.service';
import { PurchaseBillingService } from './services/purchase-billing.service';

function createIntegratedInMemoryPrisma() {
  const businessId = generateUuidV7();
  const branchId = generateUuidV7();
  const supplierId = generateUuidV7();
  const variantId = generateUuidV7();
  const userId = generateUuidV7();

  const accounts: any[] = [
    { id: generateUuidV7(), businessId, code: '1001', name: 'Cash', group: 'ASSET', isCash: true, isBank: false, isActive: true, systemKey: 'CASH_DEFAULT' },
    { id: generateUuidV7(), businessId, code: '1010', name: 'Bank', group: 'ASSET', isCash: false, isBank: true, isActive: true, systemKey: 'BANK_DEFAULT' },
    { id: generateUuidV7(), businessId, code: '1020', name: 'Inventory', group: 'ASSET', isCash: false, isBank: false, isActive: true, systemKey: 'INVENTORY' },
    { id: generateUuidV7(), businessId, code: '1051', name: 'Input CGST', group: 'ASSET', isCash: false, isBank: false, isActive: true, systemKey: 'INPUT_CGST' },
    { id: generateUuidV7(), businessId, code: '1052', name: 'Input SGST', group: 'ASSET', isCash: false, isBank: false, isActive: true, systemKey: 'INPUT_SGST' },
    { id: generateUuidV7(), businessId, code: '1053', name: 'Input IGST', group: 'ASSET', isCash: false, isBank: false, isActive: true, systemKey: 'INPUT_IGST' },
    { id: generateUuidV7(), businessId, code: '2010', name: 'Accounts Payable', group: 'LIABILITY', isCash: false, isBank: false, isActive: true, systemKey: 'AP_CONTROL' },
    { id: generateUuidV7(), businessId, code: '2015', name: 'GRN Clearing', group: 'LIABILITY', isCash: false, isBank: false, isActive: true, systemKey: 'GRN_CLEARING' },
    { id: generateUuidV7(), businessId, code: '5020', name: 'Purchase Expense', group: 'EXPENSE', isCash: false, isBank: false, isActive: true, systemKey: 'PURCHASES' },
  ];

  const state = {
    business: { id: businessId, tenantId: generateUuidV7() },
    branch: { id: branchId, businessId, stateCode: '33', isActive: true, business: { id: businessId, tenantId: generateUuidV7() } },
    supplier: { id: supplierId, businessId, name: 'Apex Textiles', stateCode: '33', creditPeriodDays: 30, isActive: true },
    variant: { id: variantId, sku: 'SKU-1', product: { id: generateUuidV7(), businessId, name: 'Cotton Yarn', unit: { symbol: 'KG' } } },
    stockBalances: new Map<string, any>(),
    stockMovements: [] as any[],
    pos: new Map<string, any>(),
    poItems: new Map<string, any>(),
    grns: new Map<string, any>(),
    grnItems: new Map<string, any>(),
    invoices: new Map<string, any>(),
    invoiceItems: new Map<string, any>(),
    payments: new Map<string, any>(),
    allocations: [] as any[],
    journals: [] as any[],
    journalLines: [] as any[],
    counters: new Map<string, number>(),
  };

  const prisma: any = {
    $transaction: async (fn: any) => fn(prisma),
    $executeRawUnsafe: async () => 1,
    $queryRawUnsafe: async (_sql: string, docType: string, fy: string) => {
      const k = `${docType}:${fy}`;
      const next = (state.counters.get(k) || 0) + 1;
      state.counters.set(k, next);
      return [{ last_no: next }];
    },
    branch: {
      findFirst: async () => state.branch,
      findUnique: async () => state.branch,
    },
    supplier: {
      findFirst: async ({ where }: any) => (where?.id === supplierId ? state.supplier : null),
      findUnique: async ({ where }: any) => (where?.id === supplierId ? state.supplier : null),
    },
    fiscalPeriod: { findFirst: async () => ({ id: generateUuidV7(), name: 'FY 2026-27', isLocked: false }) },
    accountingSettings: {
      findUnique: async () => ({ businessId, allowBackdatedPosting: true, inventoryMethod: 'PERPETUAL' }),
      upsert: async () => ({ businessId, allowBackdatedPosting: true, inventoryMethod: 'PERPETUAL' }),
    },
    purchaseSettings: {
      findUnique: async () => ({
        businessId,
        enableGrnAccrual: true,
        allowOverReceipt: true,
        overReceiptTolerancePercent: 5,
        costingMethod: 'WAC',
        taxRegime: 'GST',
      } as unknown as PurchaseSettings),
    },
    chartOfAccount: {
      findFirst: async ({ where }: any) => {
        if (where?.id) return accounts.find((a) => a.id === where.id) || null;
        if (where?.systemKey) return accounts.find((a) => a.systemKey === where.systemKey) || null;
        if (where?.code) return accounts.find((a) => a.code === where.code) || null;
        if (Array.isArray(where?.OR)) {
          for (const cond of where.OR) {
            const hit = accounts.find(
              (a) =>
                (cond.systemKey && a.systemKey === cond.systemKey) ||
                (cond.code && a.code === cond.code) ||
                (cond.isCash !== undefined && a.isCash === cond.isCash) ||
                (cond.isBank !== undefined && a.isBank === cond.isBank),
            );
            if (hit) return hit;
          }
        }
        return accounts[0];
      },
      findMany: async ({ where }: any) => {
        if (where?.id?.in) return accounts.filter((a) => where.id.in.includes(a.id));
        return accounts;
      },
    },
    documentSequence: {
      upsert: async ({ where }: any) => {
        const k = `docseq:${where.businessId_branchId_documentType.documentType}`;
        const next = (state.counters.get(k) || 0) + 1;
        state.counters.set(k, next);
        return { prefix: 'PAY-', currentValue: next };
      },
    },
    documentNumberSeries: {
      findFirst: async () => null,
      findUnique: async () => null,
      create: async ({ data }: any) => data,
      update: async ({ data }: any) => data,
      upsert: async ({ where }: any) => {
        const k = `${where.branchId_documentType.documentType}`;
        const next = (state.counters.get(k) || 0) + 1;
        state.counters.set(k, next);
        return { prefix: k, currentSequence: next, paddingLength: 4 };
      },
    },
    auditLog: { create: async ({ data }: any) => data },
    purchaseAttachment: { count: async () => 1 },
    journalEntry: {
      findFirst: async ({ where, include }: any) => {
        const found = where?.id
          ? state.journals.find((j) => j.id === where.id) || null
          : where?.idempotencyKey
            ? state.journals.find((j) => j.idempotencyKey === where.idempotencyKey) || null
            : null;
        if (!found) return null;
        return include?.lines
          ? { ...found, lines: state.journalLines.filter((l) => l.journalEntryId === found.id) }
          : found;
      },
      create: async ({ data }: any) => {
        const j = { id: generateUuidV7(), status: 'POSTED', isPosted: true, ...data };
        state.journals.push(j);
        return j;
      },
      update: async ({ where, data }: any) => {
        const j = state.journals.find((x) => x.id === where.id);
        Object.assign(j, data);
        return j;
      },
    },
    journalLine: {
      create: async ({ data }: any) => {
        const l = { id: generateUuidV7(), ...data };
        state.journalLines.push(l);
        return l;
      },
      createMany: async ({ data }: any) => {
        for (const row of data) {
          state.journalLines.push({ id: generateUuidV7(), ...row });
        }
        return { count: data.length };
      },
    },
    stockBalance: {
      findUnique: async ({ where }: any) => state.stockBalances.get(where.branchId_variantId.variantId) || null,
      upsert: async ({ where, create, update }: any) => {
        const k = where.branchId_variantId.variantId;
        const cur = state.stockBalances.get(k);
        const next = cur ? { ...cur, ...update } : create;
        state.stockBalances.set(k, next);
        return next;
      },
    },
    stockMovement: {
      findUnique: async () => null,
      create: async ({ data }: any) => {
        state.stockMovements.push(data);
        return data;
      },
    },
    purchaseOrder: {
      create: async ({ data }: any) => {
        const id = data.id || generateUuidV7();
        const items = (data.items?.create || []).map((i: any) => {
          const item = { id: generateUuidV7(), purchaseOrderId: id, receivedQuantity: 0, invoicedQuantity: 0, ...i };
          state.poItems.set(item.id, item);
          return item;
        });
        const po = { id, version: 1, ...data, items, supplier: state.supplier };
        state.pos.set(id, po);
        return po;
      },
      findFirst: async ({ where }: any) => (where?.id ? state.pos.get(where.id) || null : null),
      findUnique: async ({ where }: any) => (where?.id ? state.pos.get(where.id) || null : null),
      update: async ({ where, data }: any) => {
        const cur = state.pos.get(where.id);
        const next = { ...cur, ...data, version: (cur.version || 1) + 1 };
        state.pos.set(where.id, next);
        return next;
      },
    },
    purchaseOrderItem: {
      findUnique: async ({ where }: any) => state.poItems.get(where.id) || null,
      findMany: async ({ where }: any) =>
        Array.from(state.poItems.values()).filter((i) => i.purchaseOrderId === where.purchaseOrderId),
      update: async ({ where, data }: any) => {
        const cur = state.poItems.get(where.id);
        const next = { ...cur, ...data };
        state.poItems.set(where.id, next);
        const po = state.pos.get(cur.purchaseOrderId);
        if (po) po.items = po.items.map((x: any) => (x.id === where.id ? next : x));
        return next;
      },
    },
    grn: {
      create: async ({ data }: any) => {
        const id = data.id || generateUuidV7();
        const items = (data.items?.create || []).map((i: any) => {
          const item = { id: generateUuidV7(), grnId: id, invoicedQuantity: 0, ...i };
          state.grnItems.set(item.id, item);
          return item;
        });
        const grn = { id, version: 1, ...data, items, supplier: state.supplier, purchaseOrder: state.pos.get(data.purchaseOrderId) };
        state.grns.set(id, grn);
        return grn;
      },
      findFirst: async ({ where }: any) => (where?.id ? state.grns.get(where.id) || null : null),
      update: async ({ where, data }: any) => {
        const cur = state.grns.get(where.id);
        const next = { ...cur, ...data, version: (cur.version || 1) + 1 };
        state.grns.set(where.id, next);
        return next;
      },
    },
    grnItem: {
      findUnique: async ({ where }: any) => state.grnItems.get(where.id) || null,
      findMany: async ({ where }: any) =>
        Array.from(state.grnItems.values()).filter((gi) =>
          where?.id?.in ? where.id.in.includes(gi.id) : true,
        ),
      update: async ({ where, data }: any) => {
        const cur = state.grnItems.get(where.id);
        const next = { ...cur, ...data };
        state.grnItems.set(where.id, next);
        return next;
      },
    },
    purchaseInvoice: {
      create: async ({ data }: any) => {
        const id = data.id || generateUuidV7();
        const items = (data.items?.create || []).map((i: any) => {
          const item = { id: generateUuidV7(), purchaseInvoiceId: id, ...i };
          state.invoiceItems.set(item.id, item);
          return item;
        });
        const inv = {
          id,
          version: 1,
          paidAmount: '0.00',
          balanceAmount: data.grandTotal || '0.00',
          ...data,
          supplier: state.supplier,
          items,
          charges: [],
          grnLinks: [],
        };
        state.invoices.set(id, inv);
        return inv;
      },
      findFirst: async ({ where }: any) => {
        const inv = where?.id ? state.invoices.get(where.id) : null;
        if (!inv) return null;
        if (where?.status?.in && !where.status.in.includes(inv.status)) return null;
        return inv;
      },
      findUnique: async ({ where }: any) => {
        const inv = state.invoices.get(where.id);
        if (!inv) return null;
        return {
          ...inv,
          paymentAllocations: state.allocations
            .filter((a) => a.purchaseInvoiceId === inv.id)
            .map((a) => ({ ...a, purchasePayment: state.payments.get(a.purchasePaymentId) })),
        };
      },
      findMany: async () =>
        Array.from(state.invoices.values())
          .filter((inv) => !inv.isDeleted && !['DRAFT', 'CANCELLED'].includes(inv.status))
          .map((inv) => ({
            ...inv,
            items: inv.items.map((it: any) => ({
              ...it,
              grnItem: it.grnItemId ? state.grnItems.get(it.grnItemId) || null : null,
            })),
            journalEntry: inv.journalEntryId
              ? state.journals.find((j) => j.id === inv.journalEntryId) || null
              : null,
            journalLines: state.journalLines
              .filter((jl) => jl.purchaseInvoiceId === inv.id)
              .map((jl) => ({
                ...jl,
                journalEntry: state.journals.find((j) => j.id === jl.journalEntryId),
              }))
              .filter(
                (jl) =>
                  jl.journalEntry?.status === 'POSTED' &&
                  jl.journalEntry?.sourceType !== 'REVERSAL',
              ),
            paymentAllocations: state.allocations
              .filter((a) => a.purchaseInvoiceId === inv.id)
              .map((a) => ({ ...a, purchasePayment: state.payments.get(a.purchasePaymentId) })),
          })),
      update: async ({ where, data }: any) => {
        const cur = state.invoices.get(where.id);
        const next = { ...cur, ...data, version: (cur.version || 1) + 1 };
        state.invoices.set(where.id, next);
        return next;
      },
      updateMany: async ({ where, data }: any) => {
        const cur = state.invoices.get(where.id);
        if (!cur) return { count: 0 };
        if (where.version !== undefined && cur.version !== where.version) return { count: 0 };
        const next = {
          ...cur,
          ...data,
          version: typeof data.version === 'object' ? cur.version + 1 : cur.version,
        };
        state.invoices.set(where.id, next);
        return { count: 1 };
      },
    },
    purchasePayment: {
      findFirst: async ({ where }: any) => {
        for (const p of state.payments.values()) {
          if (where?.journalEntryId && p.journalEntryId === where.journalEntryId) {
            return {
              ...p,
              allocations: state.allocations.filter((a) => a.purchasePaymentId === p.id),
            };
          }
        }
        return null;
      },
      findUnique: async () => null,
      create: async ({ data }: any) => {
        const id = generateUuidV7();
        const p = { id, version: 1, isDeleted: false, ...data };
        state.payments.set(id, p);
        for (const a of data.allocations?.create || []) {
          state.allocations.push({ id: generateUuidV7(), purchasePaymentId: id, ...a });
        }
        return p;
      },
      update: async ({ where, data }: any) => {
        const cur = state.payments.get(where.id);
        const next = { ...cur, ...data, version: cur.version + 1 };
        state.payments.set(where.id, next);
        return next;
      },
    },
    purchasePaymentAllocation: {
      create: async ({ data }: any) => {
        const a = { id: generateUuidV7(), ...data };
        state.allocations.push(a);
        return a;
      },
      deleteMany: async ({ where }: any) => {
        state.allocations = state.allocations.filter((a) => a.purchasePaymentId !== where.purchasePaymentId);
        return { count: 1 };
      },
    },
  };

  return { prisma, state, accounts, user: { id: userId, businessId, branchId }, supplierId, variantId };
}

describe('Purchase, GRN & Accounting Single Invoice UUIDv7 Reconciliation', () => {
  it('links PO -> partial GRNs -> Purchase Invoice -> Accounting entries -> Books payment -> Reversal -> Reconciliation', async () => {
    const { prisma, state, accounts, user, supplierId, variantId } = createIntegratedInMemoryPrisma();
    const accounting = new AccountingService(prisma);
    const books = new BooksService(prisma, accounting);
    const core = new PurchaseCoreService(prisma, accounting);
    const procurement = new PurchaseProcurementService(prisma, core);
    const billing = new PurchaseBillingService(prisma, core);

    // 1. Place PO for 10 units @ ₹100 + 18% GST
    const po = await procurement.createOrder(user, {
      id: generateUuidV7(),
      supplierId,
      orderDate: '2026-12-01',
      items: [{ variantId, itemName: 'Cotton Yarn', unit: 'KG', quantity: 10, unitRate: 100, taxRate: 18 }],
    } as any);
    await procurement.submitOrder(user, po.id);

    // 2. Partial GRN 1 (4 units) & Partial GRN 2 (6 units)
    const grn1 = await procurement.createGrnFromPo(user, po.id, {
      id: generateUuidV7(),
      grnDate: '2026-12-02',
      post: true,
      items: [{ purchaseOrderItemId: po.items[0].id, itemName: 'Cotton Yarn', unit: 'KG', quantity: 4, unitCost: 100, taxRate: 18 }],
    } as any);

    const grn2 = await procurement.createGrnFromPo(user, po.id, {
      id: generateUuidV7(),
      grnDate: '2026-12-03',
      post: true,
      items: [{ purchaseOrderItemId: po.items[0].id, itemName: 'Cotton Yarn', unit: 'KG', quantity: 6, unitCost: 100, taxRate: 18 }],
    } as any);

    // Assert GRN journals reference grn.id via FK
    const grn1Journal = state.journals.find((j) => j.sourceType === 'GRN' && j.sourceId === grn1.id);
    expect(grn1Journal.grnId).toBe(grn1.id);

    // 3. Create & Post Purchase Invoice from GRN 1 + GRN 2 (total ₹1180.00)
    const invoiceId = generateUuidV7();
    const inv = await billing.createInvoice(user, {
      id: invoiceId,
      mode: 'AGAINST_PO_GRN',
      supplierId,
      supplierBillNumber: 'SUP-901',
      purchaseOrderId: po.id,
      grnIds: [grn1.id, grn2.id],
      invoiceDate: '2026-12-04',
      post: true,
      items: [
        { variantId, itemName: 'Cotton Yarn', unit: 'KG', quantity: 4, unitRate: 100, taxRate: 18, grnItemId: grn1.items[0].id, purchaseOrderItemId: po.items[0].id },
        { variantId, itemName: 'Cotton Yarn', unit: 'KG', quantity: 6, unitRate: 100, taxRate: 18, grnItemId: grn2.items[0].id, purchaseOrderItemId: po.items[0].id },
      ],
    } as any);

    expect(inv.id).toBe(invoiceId);
    expect(inv.status).toBe('APPROVED');
    expect(Number(inv.grandTotal)).toBe(1180);

    // Editing posted invoice must fail
    await expect(
      billing.updateInvoice(user, inv.id, { supplierBillNumber: 'MODIFIED', items: [] } as any),
    ).rejects.toThrow(BadRequestException);

    // Accounting JournalEntry & JournalLines must reference inv.id directly via purchaseInvoiceId FK
    const invJournal = state.journals.find((j) => j.id === inv.journalEntryId);
    expect(invJournal.purchaseInvoiceId).toBe(inv.id);
    const invLines = state.journalLines.filter((l) => l.journalEntryId === invJournal.id);
    expect(invLines.every((l) => l.purchaseInvoiceId === inv.id)).toBe(true);

    // 4. Partial Payment via Accounting BooksService (₹500.00) with idempotency key
    const bankAccount = accounts.find((a) => a.isBank);
    const payIdem = `books-pay-${generateUuidV7()}`;
    await books.createPayment(user.businessId, user.branchId, user.id, {
      paymentType: 'SUPPLIER_PAYMENT',
      date: '2026-12-05',
      amount: 500,
      fromAccountId: bankAccount.id,
      mode: PaymentMode.BANK_TRANSFER,
      supplierId,
      allocations: [{ billId: inv.id, amount: 500 }],
      idempotencyKey: payIdem,
    });
    // Retry with same idempotencyKey must NOT duplicate payment
    await books.createPayment(user.businessId, user.branchId, user.id, {
      paymentType: 'SUPPLIER_PAYMENT',
      date: '2026-12-05',
      amount: 500,
      fromAccountId: bankAccount.id,
      mode: PaymentMode.BANK_TRANSFER,
      supplierId,
      allocations: [{ billId: inv.id, amount: 500 }],
      idempotencyKey: payIdem,
    });

    const afterPartial = state.invoices.get(inv.id);
    expect(afterPartial.status).toBe('PARTIALLY_PAID');
    expect(Number(afterPartial.paidAmount)).toBe(500);
    expect(Number(afterPartial.balanceAmount)).toBe(680);

    const payJournal = state.journals.find((j) => j.sourceType === 'BOOKS_PAYMENT_SUPPLIER');
    expect(payJournal.purchaseInvoiceId).toBe(inv.id);
    expect(payJournal.sourceId).toBe(inv.id);

    // 5. Final Payment via PurchaseBillingService (₹680.00)
    await billing.recordInvoicePayment(user, inv.id, {
      amount: 680,
      mode: PaymentMode.BANK_TRANSFER,
      paymentDate: '2026-12-06',
    });

    const afterFull = state.invoices.get(inv.id);
    expect(afterFull.status).toBe('PAID');
    expect(Number(afterFull.paidAmount)).toBe(1180);
    expect(Number(afterFull.balanceAmount)).toBe(0);

    // Reconciliation must report 0 mismatches
    const reconFull = await accounting.getPurchaseReconciliation(user.businessId);
    expect(reconFull.totalInvoices).toBe(1);
    expect(reconFull.rows[0].mismatches).toEqual([]);
    expect(reconFull.mismatchCount).toBe(0);
    expect(reconFull.rows[0].reconciled).toBe(true);
    expect(reconFull.rows[0].purchaseTotal).toBe('1180.00');
    expect(reconFull.rows[0].accountingPaid).toBe('1180.00');
    expect(reconFull.rows[0].accountingPayable).toBe('0.00');

    // 6. Reverse the ₹500 Books Payment -> invoice must revert to PARTIALLY_PAID (₹680 paid, ₹500 balance)
    await books.reverseVoucher(user.businessId, user.branchId, user.id, payJournal.id);

    const afterReversal = state.invoices.get(inv.id);
    expect(afterReversal.status).toBe('PARTIALLY_PAID');
    expect(Number(afterReversal.paidAmount)).toBe(680);
    expect(Number(afterReversal.balanceAmount)).toBe(500);

    // getPayables() must exclude cancelled payment and show exact ₹500 balance
    const payables = await accounting.getPayables(user.businessId);
    expect(payables).toHaveLength(1);
    expect(payables[0].id).toBe(inv.id);
    expect(payables[0].paid).toBe('680.00');
    expect(payables[0].balance).toBe('500.00');

    // Reconciliation still matched after reversal!
    const reconAfterReversal = await accounting.getPurchaseReconciliation(user.businessId);
    expect(reconAfterReversal.mismatchCount).toBe(0);
    expect(reconAfterReversal.rows[0].accountingPaid).toBe('680.00');
    expect(reconAfterReversal.rows[0].accountingPayable).toBe('500.00');
  });

  it('flags mismatched invoice balances or missing journal FK in reconciliation', async () => {
    const { prisma, state, user, supplierId, variantId } = createIntegratedInMemoryPrisma();
    const accounting = new AccountingService(prisma);
    const core = new PurchaseCoreService(prisma, accounting);
    const billing = new PurchaseBillingService(prisma, core);

    const inv = await billing.createInvoice(user, {
      id: generateUuidV7(),
      mode: 'DIRECT',
      supplierId,
      supplierBillNumber: 'SUP-DRIFT',
      invoiceDate: '2026-12-04',
      post: true,
      items: [{ variantId, itemName: 'Cotton Yarn', unit: 'KG', quantity: 2, unitRate: 100, taxRate: 18 }],
    } as any);

    // Simulate legacy drift on stored balanceAmount
    state.invoices.get(inv.id).balanceAmount = '100.00';

    const recon = await accounting.getPurchaseReconciliation(user.businessId);
    expect(recon.mismatchCount).toBe(1);
    expect(recon.rows[0].reconciled).toBe(false);
    expect(recon.rows[0].mismatches).toContain('INVOICE_BALANCE_DRIFT');
  });
});
