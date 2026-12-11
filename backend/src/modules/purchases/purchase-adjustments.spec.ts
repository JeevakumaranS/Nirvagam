import { BadRequestException, NotFoundException } from "@nestjs/common";
jest.mock("../accounting/accounting.service", () => ({
  AccountingService: class {},
}));
jest.mock("./services/purchase-core.service", () => ({
  PurchaseCoreService: class {},
}));
import { PurchaseAdjustmentsService } from "./services/purchase-adjustments.service";

describe("Purchase Debit Note & Supplier Credit Note Workflows", () => {
  const user = { id: "u1", businessId: "biz-1", branchId: "br-1" };

  const makeHarness = (overrides?: {
    invoice?: any;
    adjustment?: any;
  }) => {
    const invoice = overrides?.invoice ?? {
      id: "pinv-1",
      businessId: "biz-1",
      branchId: "br-1",
      supplierId: "sup-1",
      invoiceNumber: "PI-0001",
      supplierBillNumber: "SUP-901",
      invoiceDate: new Date("2026-12-01"),
      status: "APPROVED",
      taxableAmount: 1000,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalTax: 180,
      grandTotal: 1180,
      paidAmount: 0,
      balanceAmount: 1180,
      journalEntryId: "je-orig",
      supplier: { id: "sup-1", name: "Acme Traders", openingBalance: 0 },
      branch: { id: "br-1", name: "Main Branch" },
      items: [
        {
          id: "pii-1",
          variantId: "var-1",
          itemName: "Raw Material",
          unit: "PCS",
          hsnCode: "3901",
          quantity: 10,
          unitRate: 100,
          discountAmount: 0,
          taxRate: 18,
          taxableValue: 1000,
          cgstAmount: 90,
          sgstAmount: 90,
          igstAmount: 0,
          landedCost: 100,
          totalAmount: 1180,
          variant: { id: "var-1", sku: "RM-1", product: { name: "Raw Material", hsnCode: "3901", unit: { symbol: "PCS" } } },
        },
      ],
      returns: [],
    };

    const mockTx: any = {
      purchaseInvoice: {
        findFirst: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where?.id === "pinv-1" && where?.businessId === "biz-1") return invoice;
          return null;
        }),
        findMany: jest.fn().mockResolvedValue([invoice]),
        update: jest.fn().mockImplementation(async ({ data }: any) => ({ ...invoice, ...data })),
      },
      purchaseReturn: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where?.returnNumber) return null;
          if (where?.id === "adj-new" && mockTx._lastCreated) {
            return mockTx._lastCreated;
          }
          if (where?.id === "adj-1") {
            return (
              overrides?.adjustment ?? {
                id: "adj-1",
                businessId: "biz-1",
                branchId: "br-1",
                supplierId: "sup-1",
                purchaseInvoiceId: "pinv-1",
                returnNumber: "PDN-0001",
                noteType: "PURCHASE_DEBIT_NOTE",
                status: "POSTED",
                physicalReturn: true,
                gstAdjustmentEligible: true,
                subtotal: 200,
                taxableAmount: 200,
                cgstAmount: 18,
                sgstAmount: 18,
                igstAmount: 0,
                totalTax: 36,
                grandTotal: 236,
                settledAmount: 0,
                settlementStatus: "UNSETTLED",
                items: [{ id: "pri-1", variantId: "var-1", quantity: 2, unitRate: 100 }],
                supplier: invoice.supplier,
                purchaseInvoice: invoice,
              }
            );
          }
          return null;
        }),
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          const rec = {
            id: "adj-new",
            ...data,
            items: data.items?.create || [],
            supplier: invoice.supplier,
            purchaseInvoice: invoice,
          };
          mockTx._lastCreated = rec;
          return rec;
        }),
        update: jest.fn().mockImplementation(async ({ where, data }: any) => {
          if (where?.id === "adj-new" && mockTx._lastCreated) {
            mockTx._lastCreated = { ...mockTx._lastCreated, ...data };
            return mockTx._lastCreated;
          }
          return { id: where?.id || "adj-1", ...data };
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      purchaseReturnItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      supplierPayment: {
        create: jest.fn().mockResolvedValue({ id: "sp-1" }),
      },
      supplierPaymentAllocation: {
        create: jest.fn().mockResolvedValue({ id: "spa-1" }),
      },
      journalEntry: {
        findFirst: jest.fn().mockResolvedValue({
          id: "je-orig",
          date: new Date("2026-12-01"),
          lines: [
            { accountId: "acc-inv", debit: 1000, credit: 0, description: "Inv" },
            { accountId: "acc-cgst", debit: 90, credit: 0, description: "CGST" },
            { accountId: "acc-sgst", debit: 90, credit: 0, description: "SGST" },
            { accountId: "acc-ap", debit: 0, credit: 1180, description: "AP" },
          ],
        }),
      },
    };

    const prisma: any = {
      ...mockTx,
      $transaction: jest.fn(async (cb: any) => cb(mockTx)),
    };

    const core: any = {
      applyStockOut: jest.fn().mockResolvedValue(undefined),
      createBalancedJournal: jest.fn().mockResolvedValue({ id: "je-adj", entryNumber: "JRN-ADJ" }),
      assertOpenPeriod: jest.fn().mockResolvedValue(undefined),
      getSettings: jest.fn().mockResolvedValue({ costingMethod: "WAC" }),
      reverseJournal: jest.fn().mockResolvedValue({ id: "je-rev" }),
    };

    const accounting: any = {
      resolveSystemAccount: jest.fn().mockImplementation(async (_tx: any, _biz: string, code: string) => ({
        id: `acc-${code}`,
        code,
        name: code,
      })),
      resolveSettlementAccount: jest.fn().mockResolvedValue({ id: "acc-bank", code: "1010", name: "Bank" }),
    };

    const service = new PurchaseAdjustmentsService(prisma, core, accounting);
    return { service, mockTx, core, accounting };
  };

  it("enforces tenant isolation and rejects excess return quantity", async () => {
    const { service } = makeHarness();

    await expect(
      service.createDebitNote(
        { id: "u2", businessId: "other-biz", branchId: "br-x" },
        {
          purchaseInvoiceId: "pinv-1",
          reasonCode: "Purchase Return",
          items: [{ invoiceItemId: "pii-1", variantId: "var-1", quantity: 1, unitRate: 100 }],
        },
      ),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.createDebitNote(user, {
        purchaseInvoiceId: "pinv-1",
        reasonCode: "Purchase Return",
        items: [{ invoiceItemId: "pii-1", variantId: "var-1", quantity: 12, unitRate: 100 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("creates and posts Purchase Debit Note with stock out and ITC reversal", async () => {
    const { service, core } = makeHarness();

    const created = await service.createDebitNote(user, {
      purchaseInvoiceId: "pinv-1",
      reasonCode: "Purchase Return",
      physicalReturn: true,
      gstAdjustmentEligible: true,
      postImmediately: true,
      items: [
        {
          invoiceItemId: "pii-1",
          variantId: "var-1",
          quantity: 2,
          unitRate: 100,
          taxRate: 18,
        },
      ],
    });

    expect(Number(created.grandTotal)).toBe(236);
    expect(core.applyStockOut).toHaveBeenCalledTimes(1);
    expect(core.createBalancedJournal).toHaveBeenCalledTimes(1);
    const journalArgs = core.createBalancedJournal.mock.calls[0][1];
    const totalDebit = journalArgs.lines.reduce((s: number, l: any) => s + Number(l.debit || 0), 0);
    const totalCredit = journalArgs.lines.reduce((s: number, l: any) => s + Number(l.credit || 0), 0);
    expect(totalDebit).toBe(236);
    expect(totalCredit).toBe(236);
  });

  it("creates Supplier Credit Note Received without stock movement and settles against AP", async () => {
    const { service, core, mockTx } = makeHarness();

    const scn = await service.createSupplierCreditNote(user, {
      purchaseInvoiceId: "pinv-1",
      supplierNoteNumber: "SCN-77",
      supplierNoteDate: "2026-12-10",
      reasonCode: "Supplier Discount",
      taxableAmount: 100,
      cgstAmount: 9,
      sgstAmount: 9,
      gstAdjustmentEligible: true,
      postImmediately: true,
    });

    expect(scn.noteType).toBe("SUPPLIER_CREDIT_NOTE");
    expect(Number(scn.grandTotal)).toBe(118);
    expect(core.applyStockOut).not.toHaveBeenCalled();
    expect(core.createBalancedJournal).toHaveBeenCalledTimes(1);

    const settled = await service.settleAdjustment(user, "adj-1", {
      settlementMethod: "ADJUST_OUTSTANDING",
      amount: 236,
      allocateToInvoiceId: "pinv-1",
    });

    expect(settled.settlementStatus).toBe("SETTLED");
    expect(mockTx.purchaseInvoice.update).toHaveBeenCalled();
  });

  it("blocks reversing a paid purchase invoice and reverses a clean invoice with balanced journal", async () => {
    const paidHarness = makeHarness({
      invoice: {
        id: "pinv-1",
        businessId: "biz-1",
        status: "PARTIALLY_PAID",
        paidAmount: 100,
        returns: [],
      },
    });
    await expect(
      paidHarness.service.reversePostedInvoice(user, "pinv-1", "Duplicate entry"),
    ).rejects.toThrow(BadRequestException);

    const cleanHarness = makeHarness();
    const reversed = await cleanHarness.service.reversePostedInvoice(
      user,
      "pinv-1",
      "Wrong supplier bill",
    );
    expect(reversed.status).toBe("CANCELLED");
    expect(cleanHarness.core.reverseJournal).toHaveBeenCalledTimes(1);
  });
});
