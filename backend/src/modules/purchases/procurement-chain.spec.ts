import { BadRequestException } from '@nestjs/common';
import { generateUuidV7, getIndianFinancialYear, isValidUuid } from '../../common/uuidv7';
import { PurchaseCoreService } from './services/purchase-core.service';
import { PurchaseProcurementService } from './services/purchase-procurement.service';
import { PurchaseBillingService } from './services/purchase-billing.service';
import { PurchaseFinancialsReportsService } from './services/purchase-financials-reports.service';

function createInMemoryPrisma() {
  const state = {
    settings: {
      id: generateUuidV7(),
      businessId: '01950000-0000-7000-8000-000000000001',
      taxRegime: 'GST',
      costingMethod: 'WAC',
      enableGrnAccrual: false,
      blockReturnOnInsufficientStock: true,
      defaultOverReceiptTolerance: 5,
    },
    branch: {
      id: '01950000-0000-7000-8000-000000000002',
      businessId: '01950000-0000-7000-8000-000000000001',
      name: 'HQ',
      stateCode: '33',
    },
    supplier: {
      id: '01950000-0000-7000-8000-000000000003',
      businessId: '01950000-0000-7000-8000-000000000001',
      name: 'Mill Co',
      stateCode: '33',
      creditPeriodDays: 30,
    },
    accounts: [
      { id: 'coa-ap', code: '2010', businessId: '01950000-0000-7000-8000-000000000001', isActive: true },
      { id: 'coa-inv', code: '1020', businessId: '01950000-0000-7000-8000-000000000001', isActive: true },
      { id: 'coa-pur', code: '5020', businessId: '01950000-0000-7000-8000-000000000001', isActive: true },
      { id: 'coa-grn', code: '2015', businessId: '01950000-0000-7000-8000-000000000001', isActive: true },
      { id: 'coa-ppv', code: '5025', businessId: '01950000-0000-7000-8000-000000000001', isActive: true },
      { id: 'coa-cgst', code: '1051', businessId: '01950000-0000-7000-8000-000000000001', isActive: true },
      { id: 'coa-sgst', code: '1052', businessId: '01950000-0000-7000-8000-000000000001', isActive: true },
      { id: 'coa-igst', code: '1053', businessId: '01950000-0000-7000-8000-000000000001', isActive: true },
    ],
    prs: new Map<string, any>(),
    pos: new Map<string, any>(),
    poItems: new Map<string, any>(),
    grns: new Map<string, any>(),
    grnItems: new Map<string, any>(),
    invoices: new Map<string, any>(),
    invoiceItems: new Map<string, any>(),
    docSeqs: new Map<string, number>(),
    legacySeq: 1,
    stockBalances: new Map<string, any>(),
    stockMovements: [] as any[],
    journals: [] as any[],
  };

  const prisma: any = {
    $transaction: async (fn: any) => fn(prisma),
    purchaseSettings: { findUnique: async () => state.settings },
    fiscalPeriod: { findFirst: async () => null },
    branch: { findUnique: async () => state.branch },
    supplier: { findUnique: async () => state.supplier },
    chartOfAccount: { findMany: async () => state.accounts },
    productVariant: { findUnique: async () => null },
    stockBalance: {
      findUnique: async () => null,
      create: async ({ data }: any) => {
        state.stockBalances.set(data.variantId, data);
        return data;
      },
      update: async ({ data }: any) => data,
    },
    stockMovement: {
      findFirst: async () => null,
      create: async ({ data }: any) => {
        state.stockMovements.push(data);
        return data;
      },
    },
    journalEntry: {
      findFirst: async () => null,
      create: async ({ data }: any) => {
        const j = { id: generateUuidV7(), ...data };
        state.journals.push(j);
        return j;
      },
    },
    journalLine: {
      create: async ({ data }: any) => data,
    },
    documentNumberSeries: {
      findFirst: async () => null,
      create: async () => ({
        prefix: 'DOC-',
        padding: 4,
        suffix: '',
        currentNumber: state.legacySeq++,
      }),
    },
    docSequence: {
      upsert: async ({ where }: any) => {
        const key = `${where.businessId_branchId_docType_fy.docType}:${where.businessId_branchId_docType_fy.fy}`;
        const next = (state.docSeqs.get(key) || 0) + 1;
        state.docSeqs.set(key, next);
        return { lastNo: next };
      },
    },
    purchaseRequest: {
      create: async ({ data }: any) => {
        const id = data.id || generateUuidV7();
        if (state.prs.has(id)) {
          const err: any = new Error('Unique constraint failed on the fields: (`id`)');
          err.code = 'P2002';
          throw err;
        }
        const items = (data.items?.create || []).map((i: any) => ({ id: generateUuidV7(), ...i }));
        const pr = { ...data, id, items, version: 1, isDeleted: false, createdAt: new Date() };
        state.prs.set(id, pr);
        return pr;
      },
      findFirst: async ({ where }: any) => {
        if (where?.id) return state.prs.get(where.id) || null;
        if (where?.chainId) {
          return Array.from(state.prs.values()).find((p) => p.chainId === where.chainId && !p.isDeleted) || null;
        }
        return null;
      },
      update: async ({ where, data }: any) => {
        const cur = state.prs.get(where.id);
        const next = { ...cur, ...data, version: (cur.version || 1) + 1 };
        state.prs.set(where.id, next);
        return next;
      },
    },
    purchaseOrder: {
      create: async ({ data }: any) => {
        const id = data.id || generateUuidV7();
        if (state.pos.has(id)) {
          const err: any = new Error('Unique constraint failed on the fields: (`id`)');
          err.code = 'P2002';
          throw err;
        }
        const items = (data.items?.create || []).map((i: any) => {
          const item = { id: generateUuidV7(), purchaseOrderId: id, receivedQuantity: 0, ...i };
          state.poItems.set(item.id, item);
          return item;
        });
        const po = { ...data, id, items, version: 1, isDeleted: false, createdAt: new Date() };
        state.pos.set(id, po);
        return po;
      },
      findFirst: async ({ where }: any) => (where?.id ? state.pos.get(where.id) || null : null),
      findUnique: async ({ where }: any) => (where?.id ? state.pos.get(where.id) || null : null),
      findMany: async ({ where }: any) =>
        Array.from(state.pos.values()).filter((p) => !where?.chainId || p.chainId === where.chainId),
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
        if (po) {
          po.items = po.items.map((x: any) => (x.id === where.id ? next : x));
        }
        return next;
      },
    },
    grn: {
      create: async ({ data }: any) => {
        const id = data.id || generateUuidV7();
        if (state.grns.has(id)) {
          const err: any = new Error('Unique constraint failed on the fields: (`id`)');
          err.code = 'P2002';
          throw err;
        }
        const items = (data.items?.create || []).map((i: any) => {
          const item = { id: generateUuidV7(), grnId: id, invoicedQuantity: 0, ...i };
          state.grnItems.set(item.id, item);
          return item;
        });
        const grn = { ...data, id, items, version: 1, isDeleted: false, createdAt: new Date() };
        state.grns.set(id, grn);
        return grn;
      },
      findFirst: async ({ where }: any) => {
        const g = where?.id ? state.grns.get(where.id) || null : null;
        if (!g) return null;
        return {
          ...g,
          purchaseOrder: g.purchaseOrderId ? state.pos.get(g.purchaseOrderId) || null : null,
          supplier: state.supplier,
        };
      },
      findMany: async ({ where }: any) =>
        Array.from(state.grns.values()).filter((g) => !where?.chainId || g.chainId === where.chainId),
      count: async ({ where }: any) =>
        Array.from(state.grns.values()).filter(
          (g) => g.purchaseOrderId === where.purchaseOrderId && g.status === where.status,
        ).length,
      update: async ({ where, data }: any) => {
        const cur = state.grns.get(where.id);
        const next = { ...cur, ...data, version: (cur.version || 1) + 1 };
        state.grns.set(where.id, next);
        return next;
      },
    },
    grnItem: {
      findUnique: async ({ where }: any) => state.grnItems.get(where.id) || null,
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
        if (state.invoices.has(id)) {
          const err: any = new Error('Unique constraint failed on the fields: (`id`)');
          err.code = 'P2002';
          throw err;
        }
        const items = (data.items?.create || []).map((i: any) => {
          const item = { id: generateUuidV7(), purchaseInvoiceId: id, ...i };
          state.invoiceItems.set(item.id, item);
          return item;
        });
        const inv = {
          ...data,
          id,
          items,
          charges: [],
          grnLinks: data.grnLinks?.create || [],
          supplier: state.supplier,
          version: 1,
          isDeleted: false,
          createdAt: new Date(),
        };
        state.invoices.set(id, inv);
        return inv;
      },
      findFirst: async ({ where }: any) => (where?.id ? state.invoices.get(where.id) || null : null),
      findMany: async ({ where }: any) =>
        Array.from(state.invoices.values()).filter((i) => !where?.chainId || i.chainId === where.chainId),
      update: async ({ where, data }: any) => {
        const cur = state.invoices.get(where.id);
        const next = { ...cur, ...data, version: (cur.version || 1) + 1 };
        state.invoices.set(where.id, next);
        return next;
      },
    },
    purchaseInvoiceItem: {
      findMany: async ({ where }: any) =>
        Array.from(state.invoiceItems.values()).filter((i) =>
          where?.grnItemId?.in ? where.grnItemId.in.includes(i.grnItemId) : true,
        ),
    },
    purchaseAttachment: { count: async () => 1 },
    purchaseReturn: { count: async () => 0 },
    approvalRule: { findFirst: async () => null },
  };

  return { prisma, state };
}

describe('Procurement UUIDv7, chain_id, FY doc_no & business rules', () => {
  const user = {
    id: '01950000-0000-7000-8000-000000000099',
    businessId: '01950000-0000-7000-8000-000000000001',
    branchId: '01950000-0000-7000-8000-000000000002',
  };

  it('generates valid UUIDv7 and India FY (Apr-Mar)', () => {
    const id = generateUuidV7();
    expect(isValidUuid(id)).toBe(true);
    expect(id[14]).toBe('7');
    expect(getIndianFinancialYear(new Date('2026-04-01T00:00:00Z'))).toBe('2026-27');
    expect(getIndianFinancialYear(new Date('2027-03-31T00:00:00Z'))).toBe('2026-27');
    expect(getIndianFinancialYear(new Date('2026-03-31T00:00:00Z'))).toBe('2025-26');
  });

  it('enforces idempotent retry when same UUID is sent twice', async () => {
    const { prisma, state } = createInMemoryPrisma();
    const core = new PurchaseCoreService(prisma);
    const proc = new PurchaseProcurementService(prisma, core);

    const clientId = generateUuidV7();
    const first = await proc.createRequest(user, {
      id: clientId,
      requestDate: '2026-12-07',
      items: [{ itemName: 'Sugar', unit: 'KG', quantity: 10 }],
    });
    const second = await proc.createRequest(user, {
      id: clientId,
      requestDate: '2026-12-07',
      items: [{ itemName: 'Sugar', unit: 'KG', quantity: 10 }],
    });

    expect(first.id).toBe(clientId);
    expect(second.id).toBe(clientId);
    expect(state.prs.size).toBe(1);
  });

  it('does not assign docNo on DRAFT, and assigns unique FY docNo concurrently on submit', async () => {
    const { prisma } = createInMemoryPrisma();
    const core = new PurchaseCoreService(prisma);
    const proc = new PurchaseProcurementService(prisma, core);

    const po1 = await proc.createDirectPo(user, {
      supplierId: '01950000-0000-7000-8000-000000000003',
      orderDate: '2026-12-07',
      items: [{ itemName: 'Item A', unit: 'PCS', quantity: 10, unitRate: 100, taxRate: 18 }],
    });
    const po2 = await proc.createDirectPo(user, {
      supplierId: '01950000-0000-7000-8000-000000000003',
      orderDate: '2026-12-07',
      items: [{ itemName: 'Item B', unit: 'PCS', quantity: 5, unitRate: 200, taxRate: 18 }],
    });

    expect(po1.docNo).toBeNull();
    expect(po2.docNo).toBeNull();

    const [sub1, sub2] = await Promise.all([
      proc.submitOrder(user, po1.id),
      proc.submitOrder(user, po2.id),
    ]);

    expect(sub1.docNo).toMatch(/^PO-2026-27-\d{4}$/);
    expect(sub2.docNo).toMatch(/^PO-2026-27-\d{4}$/);
    expect(sub1.docNo).not.toBe(sub2.docNo);
  });

  it('propagates chainId across full PR -> PO -> partial GRNs -> Invoice and enforces 5% over-receipt tolerance', async () => {
    const { prisma, state } = createInMemoryPrisma();
    const core = new PurchaseCoreService(prisma);
    const proc = new PurchaseProcurementService(prisma, core);
    const billing = new PurchaseBillingService(prisma, core);
    const reports = new PurchaseFinancialsReportsService(prisma);

    const pr = await proc.createRequest(user, {
      requestDate: '2026-12-07',
      items: [{ itemName: 'Rice 25kg', unit: 'BAG', quantity: 100 }],
    });
    await proc.submitRequest(user, pr.id);

    const po = await proc.createOrder(user, {
      supplierId: '01950000-0000-7000-8000-000000000003',
      purchaseRequestId: pr.id,
      orderDate: '2026-12-07',
      items: [{ itemName: 'Rice 25kg', unit: 'BAG', quantity: 100, unitRate: 500, taxRate: 5 }],
    });
    expect(po.chainId).toBe(pr.chainId);
    await proc.submitOrder(user, po.id);

    // Partial GRN 1: 60 bags
    const grn1 = await proc.createGrnFromPo(user, po.id, {
      grnDate: '2026-12-07',
      post: true,
      items: [{ purchaseOrderItemId: po.items[0].id, itemName: 'Rice 25kg', unit: 'BAG', quantity: 60, unitCost: 500, taxRate: 5 }],
    });
    expect(grn1.chainId).toBe(pr.chainId);
    expect(state.pos.get(po.id).status).toBe('PARTIALLY_RECEIVED');

    // Over-receipt check: ordered 100, received 60 -> remaining 40.
    // 103 total (43 now) is within 5% (105 max) -> succeeds.
    // 110 total (50 now) exceeds 5% (105 max) -> fails with BadRequestException.
    const badGrn = await proc.createGrnFromPo(user, po.id, {
      grnDate: '2026-12-07',
      post: false,
      items: [{ purchaseOrderItemId: po.items[0].id, itemName: 'Rice 25kg', unit: 'BAG', quantity: 50, unitCost: 500, taxRate: 5 }],
    });
    await expect(proc.postGrn(user, badGrn.id)).rejects.toThrow(BadRequestException);

    const grn2 = await proc.createGrnFromPo(user, po.id, {
      grnDate: '2026-12-07',
      post: true,
      items: [{ purchaseOrderItemId: po.items[0].id, itemName: 'Rice 25kg', unit: 'BAG', quantity: 43, unitCost: 500, taxRate: 5 }],
    });
    expect(grn2.chainId).toBe(pr.chainId);
    expect(state.pos.get(po.id).status).toBe('FULLY_RECEIVED');

    // Invoice from GRN 1 (should NOT add stock)
    const inv = await billing.createInvoiceFromGrn(user, grn1.id, {
      supplierId: '01950000-0000-7000-8000-000000000003',
      purchaseOrderId: po.id,
      mode: 'AGAINST_PO_GRN',
      supplierBillNumber: 'BILL-001',
      invoiceDate: '2026-12-07',
      post: true,
      items: [
        {
          grnItemId: grn1.items[0].id,
          purchaseOrderItemId: po.items[0].id,
          itemName: 'Rice 25kg',
          unit: 'BAG',
          quantity: 60,
          unitRate: 500,
          taxRate: 5,
        },
      ],
    });
    expect(inv.chainId).toBe(pr.chainId);
    expect(inv.docNo).toMatch(/^PI-2026-27-\d{4}$/);

    // Cancel blocked after post
    await expect(billing.cancelInvoice(user, inv.id, 'Mistake')).rejects.toThrow(BadRequestException);
    await expect(proc.cancelGrn(user, grn1.id, 'Mistake')).rejects.toThrow(BadRequestException);

    // Chain query returns full connected trail
    const chain = await reports.getChain(user, pr.chainId);
    expect(chain.purchaseRequest?.id).toBe(pr.id);
    expect(chain.purchaseOrders).toHaveLength(1);
    expect(chain.grns).toHaveLength(3);
    expect(chain.invoices).toHaveLength(1);
  });

  it('supports Direct PO and Direct Invoice chains with empty upstream stages', async () => {
    const { prisma } = createInMemoryPrisma();
    const core = new PurchaseCoreService(prisma);
    const proc = new PurchaseProcurementService(prisma, core);
    const billing = new PurchaseBillingService(prisma, core);
    const reports = new PurchaseFinancialsReportsService(prisma);

    const directPo = await proc.createDirectPo(user, {
      supplierId: '01950000-0000-7000-8000-000000000003',
      orderDate: '2026-12-07',
      items: [{ itemName: 'Oil', unit: 'LTR', quantity: 10, unitRate: 150, taxRate: 5 }],
    });
    const poChain = await reports.getChain(user, directPo.chainId);
    expect(poChain.purchaseRequest).toBeNull();
    expect(poChain.purchaseOrders).toHaveLength(1);

    const directInv = await billing.createDirectInvoice(user, {
      supplierId: '01950000-0000-7000-8000-000000000003',
      mode: 'DIRECT',
      supplierBillNumber: 'DIR-001',
      invoiceDate: '2026-12-07',
      post: true,
      items: [{ itemName: 'Packaging', unit: 'PCS', quantity: 20, unitRate: 50, taxRate: 18 }],
    });
    const invChain = await reports.getChain(user, directInv.chainId);
    expect(invChain.purchaseRequest).toBeNull();
    expect(invChain.purchaseOrders).toHaveLength(0);
    expect(invChain.grns).toHaveLength(0);
    expect(invChain.invoices).toHaveLength(1);
  });
});
