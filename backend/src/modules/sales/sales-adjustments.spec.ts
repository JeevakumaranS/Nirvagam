import { BadRequestException } from "@nestjs/common";
import {
  CREDIT_NOTE_FULL_REVERSAL_ERROR,
  DocumentStatus,
  InvoiceType,
  calculateGstInvoice,
  validateCreditNoteRemainingQuantity,
} from "@nirvagam/shared";
import { SalesService } from "./sales.service";

describe("Sales Credit Note & Debit Note Adjustment Workflows", () => {
  const createHarness = (overrides?: {
    origInvoice?: any;
    stockLevel?: any;
    creditNote?: any;
    targetInvoice?: any;
  }) => {
    const origInvoice = overrides?.origInvoice ?? {
      id: "inv-orig",
      businessId: "biz-1",
      branchId: "br-1",
      customerId: "cust-1",
      invoiceNumber: "TI-1001",
      invoiceType: InvoiceType.TAX_INVOICE,
      status: "POSTED",
      documentStatus: DocumentStatus.POSTED,
      invoiceDate: new Date("2026-12-01"),
      grandTotal: 1180,
      taxableAmount: 1000,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalTax: 180,
      paidAmount: 0,
      balanceAmount: 1180,
      pricesIncludeTax: false,
      customer: { id: "cust-1", name: "Acme", stateCode: "33", openingBalance: 0 },
      items: [
        {
          id: "orig-item-1",
          variantId: "var-1",
          quantity: 10,
          unitPrice: 100,
          discountAmount: 0,
          gstRate: 18,
          taxRate: 18,
          taxableValue: 1000,
          cgstAmount: 90,
          sgstAmount: 90,
          igstAmount: 0,
          totalAmount: 1180,
          variant: {
            id: "var-1",
            sku: "SKU-1",
            costPrice: 60,
            product: { id: "p-1", name: "Widget", hsnCode: "8471", unit: { symbol: "PCS" } },
          },
        },
      ],
      adjustments: [],
    };

    const mockTx: any = {
      documentSequence: {
        upsert: jest.fn().mockResolvedValue({ prefix: "CN-", nextNumber: 1002, padding: 4, suffix: "" }),
      },
      salesInvoice: {
        findFirst: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where?.id === "inv-orig") return origInvoice;
          if (where?.id === "cn-1") {
            return (
              overrides?.creditNote ?? {
                id: "cn-1",
                businessId: "biz-1",
                branchId: "br-1",
                customerId: "cust-1",
                invoiceNumber: "CN-1001",
                invoiceType: InvoiceType.CREDIT_NOTE,
                status: "POSTED",
                documentStatus: DocumentStatus.POSTED,
                grandTotal: 236,
                settledAmount: 0,
                settlementStatus: "UNSETTLED",
              }
            );
          }
          if (where?.id === "inv-open") {
            return (
              overrides?.targetInvoice ?? {
                id: "inv-open",
                businessId: "biz-1",
                branchId: "br-1",
                customerId: "cust-1",
                invoiceNumber: "TI-1005",
                grandTotal: 500,
                paidAmount: 0,
                balanceAmount: 500,
                status: "POSTED",
                paymentStatus: "UNPAID",
              }
            );
          }
          return null;
        }),
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          const rec = { id: "cn-new", ...data };
          mockTx._lastCreated = rec;
          return rec;
        }),
        update: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: "cn-1",
          ...data,
        })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockImplementation(async () => mockTx._lastCreated || origInvoice),
        findUniqueOrThrow: jest.fn().mockImplementation(async () => mockTx._lastCreated || origInvoice),
        aggregate: jest.fn().mockResolvedValue({ _sum: { grandTotal: 0, balanceAmount: 0 } }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      salesInvoiceItem: {
        create: jest.fn().mockResolvedValue({ id: "item-new" }),
        findMany: jest.fn().mockResolvedValue(origInvoice.items),
      },
      productVariant: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "var-1",
            costPrice: 60,
            taxRate: 18,
            product: { id: "p-1", taxInclusive: false },
          },
        ]),
        findUnique: jest.fn().mockResolvedValue({ id: "var-1", costPrice: 60 }),
      },
      customer: {
        findFirst: jest.fn().mockResolvedValue({ id: "cust-1", businessId: "biz-1", stateCode: "33", openingBalance: 0 }),
        findUnique: jest.fn().mockResolvedValue({ id: "cust-1", businessId: "biz-1", stateCode: "33", openingBalance: 0 }),
        update: jest.fn().mockResolvedValue({ id: "cust-1" }),
      },
      branch: {
        findFirst: jest.fn().mockResolvedValue({
          id: "br-1",
          businessId: "biz-1",
          stateCode: "33",
          business: {
            id: "biz-1",
            gstin: "33ABCDE1234F1Z5",
            stateCode: "33",
            taxSettings: {},
            branches: [{ id: "br-1", gstin: "33ABCDE1234F1Z5" }],
            gstRegistrations: [{ gstin: "33ABCDE1234F1Z5" }],
          },
        }),
        findUnique: jest.fn().mockResolvedValue({
          id: "br-1",
          businessId: "biz-1",
          stateCode: "33",
          business: {
            id: "biz-1",
            gstin: "33ABCDE1234F1Z5",
            stateCode: "33",
            taxSettings: {},
            branches: [{ id: "br-1", gstin: "33ABCDE1234F1Z5" }],
            gstRegistrations: [{ gstin: "33ABCDE1234F1Z5" }],
          },
        }),
      },
      business: {
        findUnique: jest.fn().mockResolvedValue({ id: "biz-1", gstin: "33ABCDE1234F1Z5", stateCode: "33" }),
      },
      stockBalance: {
        findUnique: jest.fn().mockResolvedValue({
          id: "sb-1",
          branchId: "br-1",
          variantId: "var-1",
          quantity: 50,
          averageCost: 60,
        }),
        update: jest.fn().mockResolvedValue({ id: "sb-1", quantity: 52 }),
        create: jest.fn().mockResolvedValue({ id: "sb-new" }),
      },
      stockLevel: {
        findFirst: jest.fn().mockResolvedValue(
          overrides?.stockLevel ?? { id: "sl-1", variantId: "var-1", branchId: "br-1", quantity: 50 },
        ),
        update: jest.fn().mockResolvedValue({ id: "sl-1", quantity: 52 }),
        create: jest.fn().mockResolvedValue({ id: "sl-new" }),
      },
      stockMovement: {
        create: jest.fn().mockResolvedValue({ id: "sm-1" }),
      },
      stockBatch: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: "sb-1" }),
      },
      account: {
        findFirst: jest.fn().mockImplementation(async ({ where }: any) => ({
          id: `acc-${where?.code || "sys"}`,
          code: where?.code || "4040",
          name: "Account",
        })),
      },
      journalEntry: {
        create: jest.fn().mockResolvedValue({ id: "je-1", entryNumber: "JRN-1" }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      journalLine: {
        createMany: jest.fn().mockResolvedValue({ count: 4 }),
      },
      customerPayment: {
        create: jest.fn().mockResolvedValue({ id: "cp-1" }),
      },
      customerPaymentAllocation: {
        create: jest.fn().mockResolvedValue({ id: "cpa-1" }),
      },
    };

    const prisma: any = {
      ...mockTx,
      $transaction: jest.fn(async (cb: any) => cb(mockTx)),
    };

    const accounting: any = {
      resolveSystemAccount: jest.fn().mockImplementation(async (_tx: any, _biz: string, code: string) => ({
        id: `acc-${code}`,
        code,
        name: code,
      })),
      findSystemAccount: jest.fn().mockImplementation(async (_tx: any, _biz: string, key: string, code: string) => ({
        id: `acc-${code || key}`,
        code: code || key,
        name: key,
      })),
      resolveSettlementAccount: jest.fn().mockResolvedValue({ id: "acc-bank", code: "1010", name: "Bank" }),
      createBalancedJournal: jest.fn().mockResolvedValue({ id: "je-1", entryNumber: "JRN-1" }),
      assertOpenPeriod: jest.fn().mockResolvedValue(undefined),
    };

    const service = new SalesService(prisma, accounting);
    return { service, mockTx, accounting };
  };

  it("blocks creating a Credit Note against a DRAFT invoice", async () => {
    const { service } = createHarness({
      origInvoice: {
        id: "inv-orig",
        businessId: "biz-1",
        branchId: "br-1",
        status: "DRAFT",
        documentStatus: DocumentStatus.DRAFT,
        items: [],
      },
    });

    await expect(
      service.create(
        "biz-1",
        "br-1",
        {
          invoiceType: InvoiceType.CREDIT_NOTE,
          relatedInvoiceId: "inv-orig",
          customerId: "cust-1",
          items: [{ variantId: "var-1", quantity: 1, unitPrice: 100, gstRate: 18 }],
        } as any,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("restocks sellable physical return Credit Note and posts to SALES_RETURN (4040)", async () => {
    const { service, mockTx, accounting } = createHarness();

    const created = await service.create(
      "biz-1",
      "br-1",
      {
        invoiceType: InvoiceType.CREDIT_NOTE,
        relatedInvoiceId: "inv-orig",
        customerId: "cust-1",
        reasonCode: "Sales Return",
        physicalReturn: true,
        stockDisposition: "RESTOCK_SELLABLE",
        returnBranchId: "br-1",
        items: [{ variantId: "var-1", quantity: 2, unitPrice: 100, gstRate: 18 }],
      } as any,
    );

    expect(created.invoiceType).toBe(InvoiceType.CREDIT_NOTE);
    expect(mockTx.stockMovement.create).toHaveBeenCalled();
    expect(accounting.findSystemAccount).toHaveBeenCalledWith(mockTx, "biz-1", "SALES_RETURN", "4040");
  });

  it("does NOT increase sellable stock for damaged Credit Note disposition", async () => {
    const { service, mockTx } = createHarness();

    await service.create(
      "biz-1",
      "br-1",
      {
        invoiceType: InvoiceType.CREDIT_NOTE,
        relatedInvoiceId: "inv-orig",
        customerId: "cust-1",
        reasonCode: "Damaged Goods",
        physicalReturn: true,
        stockDisposition: "DAMAGED",
        items: [{ variantId: "var-1", quantity: 2, unitPrice: 100, gstRate: 18 }],
      } as any,
    );

    expect(mockTx.stockMovement.create).not.toHaveBeenCalled();
  });

  it("settles Credit Note against open customer invoice and prevents over-settlement", async () => {
    const { service, mockTx } = createHarness();

    const res = await service.settleCreditNote(
      "cn-1",
      "biz-1",
      "br-1",
      {
        settlementMethod: "ADJUST_OUTSTANDING",
        amount: 236,
        allocateToInvoiceId: "inv-open",
      },
      "u1",
    );

    expect(res.settlementStatus).toBe("SETTLED");
    expect(mockTx.salesInvoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "inv-open" },
        data: expect.objectContaining({
          paidAmount: 236,
          paymentStatus: "PARTIALLY_PAID",
        }),
      }),
    );

    await expect(
      service.settleCreditNote(
        "cn-1",
        "biz-1",
        "br-1",
        {
          settlementMethod: "CASH_REFUND",
          amount: 300,
        },
        "u1",
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("computes adjustment summary scoped by businessId", async () => {
    const { service, mockTx } = createHarness({
      origInvoice: {
        id: "inv-orig",
        businessId: "biz-1",
        branchId: "br-1",
        customerId: "cust-1",
        invoiceNumber: "TI-1001",
        invoiceType: InvoiceType.TAX_INVOICE,
        status: "POSTED",
        documentStatus: DocumentStatus.POSTED,
        invoiceDate: new Date("2026-12-01"),
        grandTotal: 1180,
        taxableAmount: 1000,
        cgstAmount: 90,
        sgstAmount: 90,
        igstAmount: 0,
        totalTax: 180,
        paidAmount: 0,
        balanceAmount: 1180,
        pricesIncludeTax: false,
        customer: { id: "cust-1", name: "Acme", stateCode: "33", openingBalance: 0 },
        items: [],
        adjustments: [
          {
            id: "cn-1",
            invoiceNumber: "CN-1001",
            invoiceType: InvoiceType.CREDIT_NOTE,
            invoiceDate: new Date("2026-12-02"),
            documentStatus: DocumentStatus.POSTED,
            grandTotal: 236,
            items: [],
          },
          {
            id: "dn-1",
            invoiceNumber: "DN-1001",
            invoiceType: InvoiceType.DEBIT_NOTE,
            invoiceDate: new Date("2026-12-03"),
            documentStatus: DocumentStatus.POSTED,
            grandTotal: 118,
            items: [],
          },
        ],
      },
    });
    mockTx.salesInvoice.findMany.mockResolvedValue([]);

    const summary = await service.getAdjustmentSummary("inv-orig", "biz-1", "br-1");
    expect(summary.previouslyCreditedAmount).toBe(236);
    expect(summary.previouslyDebitedAmount).toBe(118);
    expect(summary.remainingAdjustableAmount).toBe(944);
  });

  describe("Credit Note remaining quantity rule (blocks full invoice reversal)", () => {
    it("handles all multi-product, cumulative, single-item, and decimal edge cases", () => {
      // Product 1 = 1, Product 2 = 4:
      // 1) P1 -> 1, P2 -> 0: Allowed (4 remaining)
      const c1 = validateCreditNoteRemainingQuantity([
        { id: "p1", invoicedQty: 1, currentCreditQty: 1 },
        { id: "p2", invoicedQty: 4, currentCreditQty: 0 },
      ]);
      expect(c1.valid).toBe(true);
      expect(c1.totalRemainingQty).toBe(4);

      // 2) P1 -> 1, P2 -> 3: Allowed (1 remaining)
      const c2 = validateCreditNoteRemainingQuantity([
        { id: "p1", invoicedQty: 1, currentCreditQty: 1 },
        { id: "p2", invoicedQty: 4, currentCreditQty: 3 },
      ]);
      expect(c2.valid).toBe(true);
      expect(c2.totalRemainingQty).toBe(1);

      // 3) P1 -> 0, P2 -> 4: Allowed (1 remaining)
      const c3 = validateCreditNoteRemainingQuantity([
        { id: "p1", invoicedQty: 1, currentCreditQty: 0 },
        { id: "p2", invoicedQty: 4, currentCreditQty: 4 },
      ]);
      expect(c3.valid).toBe(true);
      expect(c3.totalRemainingQty).toBe(1);

      // 4) P1 -> 1, P2 -> 4 (everything): Blocked
      const c4 = validateCreditNoteRemainingQuantity([
        { id: "p1", invoicedQty: 1, currentCreditQty: 1 },
        { id: "p2", invoicedQty: 4, currentCreditQty: 4 },
      ]);
      expect(c4.valid).toBe(false);
      expect(c4.error).toBe(CREDIT_NOTE_FULL_REVERSAL_ERROR);

      // 5) Cumulative: P2 -> 2 earlier, now P1 -> 1 + P2 -> 2: Blocked
      const c5 = validateCreditNoteRemainingQuantity([
        { id: "p1", invoicedQty: 1, previouslyCreditedQty: 0, currentCreditQty: 1 },
        { id: "p2", invoicedQty: 4, previouslyCreditedQty: 2, currentCreditQty: 2 },
      ]);
      expect(c5.valid).toBe(false);
      expect(c5.error).toBe(CREDIT_NOTE_FULL_REVERSAL_ERROR);

      // 6) Single item qty=1: Blocked
      const singleOne = validateCreditNoteRemainingQuantity([
        { id: "p1", invoicedQty: 1, currentCreditQty: 1 },
      ]);
      expect(singleOne.valid).toBe(false);
      expect(singleOne.error).toBe(CREDIT_NOTE_FULL_REVERSAL_ERROR);

      // 7) Single item qty=3: 2 allowed, 3 blocked
      expect(
        validateCreditNoteRemainingQuantity([
          { id: "p1", invoicedQty: 3, currentCreditQty: 2 },
        ]).valid,
      ).toBe(true);
      expect(
        validateCreditNoteRemainingQuantity([
          { id: "p1", invoicedQty: 3, currentCreditQty: 3 },
        ]).valid,
      ).toBe(false);

      // 8) Decimal qty: 2.5 KG -> 2.0 allowed (0.5 > 0), 2.5 blocked
      const decOk = validateCreditNoteRemainingQuantity([
        { id: "p1", invoicedQty: 2.5, currentCreditQty: 2.0 },
      ]);
      expect(decOk.valid).toBe(true);
      expect(decOk.totalRemainingQty).toBe(0.5);
      expect(
        validateCreditNoteRemainingQuantity([
          { id: "p1", invoicedQty: 2.5, currentCreditQty: 2.5 },
        ]).valid,
      ).toBe(false);
    });

    it("rejects full-invoice Credit Note on the backend even if frontend validation is bypassed", async () => {
      const { service, mockTx } = createHarness();
      // origInvoice has var-1 qty=10; simulate 8 already credited in a prior active Credit Note
      mockTx.salesInvoice.findMany.mockResolvedValueOnce([
        {
          invoiceType: InvoiceType.CREDIT_NOTE,
          deliveryMetadata: {},
          items: [{ variantId: "var-1", quantity: 8 }],
        },
      ]);

      await expect(
        service.create("biz-1", "br-1", {
          invoiceType: InvoiceType.CREDIT_NOTE,
          relatedInvoiceId: "inv-orig",
          customerId: "cust-1",
          reasonCode: "Sales Return",
          items: [{ variantId: "var-1", quantity: 2, unitPrice: 100, gstRate: 18 }],
        } as any),
      ).rejects.toThrow(CREDIT_NOTE_FULL_REVERSAL_ERROR);
    });
  });

  describe("Product GST vs Freight GST separation", () => {
    it("separates product GST and freight GST (₹100 freight at 5% => ₹105.00, product GST excludes ₹5)", () => {
      // 6129 taxable: 6052.67 at 18% (1089.48 GST) -> wait: 6129 * 17.7758% or two items:
      // Let's use 6052.67 at 18% (1089.48) + 76.33 at 0% = 6129.00 taxable, 1089.48 product GST
      const intra = calculateGstInvoice(
        "33",
        "33",
        [
          { id: "i1", name: "Taxable Item", quantity: 1, unitPrice: 6052.67, gstRate: 18 },
          { id: "i2", name: "Nil Item", quantity: 1, unitPrice: 76.33, gstRate: 0 },
        ],
        0,
        {
          otherCharges: 100,
          taxableCharges: [{ amount: 100, gstRate: 5 }],
        },
      );

      expect(intra.productTaxable).toBe(6129);
      expect(intra.productTotalTax).toBe(1089.48);
      expect(intra.freightTaxable).toBe(100);
      expect(intra.freightCgst).toBe(2.5);
      expect(intra.freightSgst).toBe(2.5);
      expect(intra.freightIgst).toBe(0);
      expect(intra.freightTotalTax).toBe(5);
      expect(intra.freightTaxable + intra.freightTotalTax).toBe(105);
      expect(intra.roundOffAmount).toBe(-0.48);
      expect(intra.netTotal).toBe(7323);

      const inter = calculateGstInvoice(
        "33",
        "27",
        [{ id: "i1", name: "Item", quantity: 1, unitPrice: 1000, gstRate: 18 }],
        0,
        {
          otherCharges: 100,
          taxableCharges: [{ amount: 100, gstRate: 5 }],
        },
      );
      expect(inter.productIgst).toBe(180);
      expect(inter.freightIgst).toBe(5);
      expect(inter.freightCgst).toBe(0);
      expect(inter.freightSgst).toBe(0);

      const inclusiveFreight = calculateGstInvoice(
        "33",
        "33",
        [{ id: "i1", name: "Item", quantity: 1, unitPrice: 1000, gstRate: 18 }],
        0,
        {
          otherCharges: 105,
          taxableCharges: [{ amount: 105, gstRate: 5, isTaxInclusive: true }],
        },
      );
      expect(inclusiveFreight.freightTaxable).toBe(100);
      expect(inclusiveFreight.freightTotalTax).toBe(5);
      expect(inclusiveFreight.productTotalTax).toBe(180);
    });
  });
});
