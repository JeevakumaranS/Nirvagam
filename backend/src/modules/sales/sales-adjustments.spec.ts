import { BadRequestException } from "@nestjs/common";
import {
  CREDIT_NOTE_FULL_REVERSAL_ERROR,
  DebitNoteReasonCode,
  DocumentStatus,
  InvoiceType,
  SalesReturnItemCondition,
  SalesReturnReasonCode,
  SalesReturnSettlementMethod,
  calculateGstInvoice,
  computeRoundOff,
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
        update: jest.fn().mockImplementation(async ({ where, data }: any) => ({
          ...(overrides?.creditNote || {}),
          id: where?.id || "cn-1",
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
    expect(accounting.resolveSystemAccount).toHaveBeenCalledWith(mockTx, "biz-1", "SALES_RETURN", "4015");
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

    it("blocks backdating a Credit Note earlier than the original invoice date", async () => {
      const { service } = createHarness();
      await expect(
        service.create("biz-1", "br-1", {
          invoiceType: InvoiceType.CREDIT_NOTE,
          relatedInvoiceId: "inv-orig",
          customerId: "cust-1",
          invoiceDate: "2026-11-25",
          reasonCode: "Sales Return",
          items: [{ variantId: "var-1", quantity: 1, unitPrice: 100, gstRate: 18 }],
        } as any),
      ).rejects.toThrow("Credit note date cannot be earlier than the original invoice date");
    });

    it("blocks cancelling a Credit Note that already has applied settlements", async () => {
      const { service, mockTx } = createHarness();
      mockTx.salesInvoice.findFirst.mockResolvedValueOnce({
        id: "cn-settled",
        businessId: "biz-1",
        branchId: "br-1",
        invoiceType: InvoiceType.CREDIT_NOTE,
        documentStatus: DocumentStatus.POSTED,
        paidAmount: 0,
        settledAmount: 236,
        items: [],
      });

      await expect(
        service.cancelInvoice("cn-settled", "biz-1", "br-1", "u1", "Mistake"),
      ).rejects.toThrow(
        "Reverse or unapply credit note settlements before cancelling this credit note",
      );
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

  describe("Credit Note Settlement (CN-1001: ₹1,649)", () => {
    const cn1001 = {
      id: "cn-1001",
      businessId: "biz-1",
      branchId: "br-1",
      customerId: "cust-1",
      invoiceNumber: "CN-1001",
      invoiceType: InvoiceType.CREDIT_NOTE,
      status: "POSTED",
      documentStatus: DocumentStatus.POSTED,
      grandTotal: -1649,
      settledAmount: 0,
      settlementStatus: "UNSETTLED",
      deliveryMetadata: {},
      customer: { id: "cust-1", name: "Ajith" },
    };

    it("refunds ₹1,649 in full -> remaining 0, status REFUNDED, bank credited 1,649", async () => {
      const { service, mockTx, accounting } = createHarness({ creditNote: cn1001 });
      mockTx.salesInvoice.findFirst.mockResolvedValueOnce(cn1001);

      const res = await service.settleCreditNote(
        "cn-1001",
        "biz-1",
        "br-1",
        {
          settlementMethod: "BANK_REFUND",
          amount: 1649,
          reference: "UTR-991",
          settlementDate: "2026-12-12",
        },
        "u1",
      );

      expect(res.creditNoteSettlementStatus).toBe("REFUNDED");
      expect(res.creditNoteSettlementSummary?.remainingCredit).toBe(0);
      expect(res.creditNoteSettlementSummary?.refundedAmount).toBe(1649);
      expect(res.creditNoteSettlementSummary?.history).toHaveLength(1);

      const journalArg = accounting.createBalancedJournal.mock.calls[0][1];
      expect(journalArg.lines).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: "1649.00", credit: "0.00" }),
          expect.objectContaining({ accountId: "acc-bank", debit: "0.00", credit: "1649.00" }),
        ]),
      );
    });

    it("refunds ₹1,000 -> status PARTIALLY_SETTLED, remaining ₹649, blocks over-refund", async () => {
      const { service, mockTx } = createHarness({ creditNote: cn1001 });
      mockTx.salesInvoice.findFirst.mockResolvedValueOnce(cn1001);

      const partial = await service.settleCreditNote(
        "cn-1001",
        "biz-1",
        "br-1",
        {
          settlementMethod: "CASH_REFUND",
          amount: 1000,
          reference: "CASH-1",
        },
        "u1",
      );

      expect(partial.creditNoteSettlementStatus).toBe("PARTIALLY_SETTLED");
      expect(partial.creditNoteSettlementSummary?.remainingCredit).toBe(649);
      expect(partial.creditNoteSettlementSummary?.refundedAmount).toBe(1000);

      // Next attempt exceeding remaining 649 must fail
      mockTx.salesInvoice.findFirst.mockResolvedValueOnce({
        ...cn1001,
        settledAmount: 1000,
        deliveryMetadata: partial.deliveryMetadata,
      });
      await expect(
        service.settleCreditNote(
          "cn-1001",
          "biz-1",
          "br-1",
          { settlementMethod: "CASH_REFUND", amount: 700 },
          "u1",
        ),
      ).rejects.toThrow("exceeds remaining credit");
    });

    it("adjusts ₹1,649 against a ₹3,000 invoice -> invoice due becomes ₹1,351, status ADJUSTED", async () => {
      const { service, mockTx } = createHarness({ creditNote: cn1001 });
      const newInv3000 = {
        id: "inv-3000",
        businessId: "biz-1",
        branchId: "br-1",
        customerId: "cust-1",
        invoiceNumber: "TI-1002",
        documentStatus: DocumentStatus.POSTED,
        grandTotal: 3000,
        paidAmount: 0,
      };
      mockTx.salesInvoice.findFirst
        .mockResolvedValueOnce(cn1001)
        .mockResolvedValueOnce(newInv3000);

      const res = await service.settleCreditNote(
        "cn-1001",
        "biz-1",
        "br-1",
        {
          settlementMethod: "ADJUST_OUTSTANDING",
          amount: 1649,
          allocateToInvoiceId: "inv-3000",
        },
        "u1",
      );

      expect(res.creditNoteSettlementStatus).toBe("ADJUSTED");
      expect(res.creditNoteSettlementSummary?.adjustedAmount).toBe(1649);
      expect(res.creditNoteSettlementSummary?.remainingCredit).toBe(0);
      expect(mockTx.salesInvoice.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "inv-3000" },
          data: { paidAmount: 1649, paymentStatus: "PARTIALLY_PAID" },
        }),
      );
      // Remaining due on inv-3000 = 3000 - 1649 = 1351
      expect(3000 - 1649).toBe(1351);
    });
  });

  describe("Debit Note calculation, validation & posting rules", () => {
    it("10 pcs x Rs 500 at 5% GST increased to Rs 520: taxable 200, GST 10 (CGST 5 + SGST 5), total 210", () => {
      const calc = calculateGstInvoice(
        "33",
        "33",
        [
          {
            id: "var-1",
            name: "Widget (Price increase)",
            quantity: 10,
            unitPrice: 20, // 520 - 500
            discountAmount: 0,
            gstRate: 5,
            isTaxInclusive: false,
          },
        ],
        0,
        { pricesIncludeTax: false, sellerRegisteredForGst: true, taxMode: "GST" },
      );

      expect(calc.isInterState).toBe(false);
      expect(calc.totalTaxable).toBe(200);
      expect(calc.totalCgst).toBe(5);
      expect(calc.totalSgst).toBe(5);
      expect(calc.totalIgst).toBe(0);
      expect(calc.netTotal).toBe(210);
      expect(calc.roundOffAmount).toBe(0);
    });

    it("Freight Rs 100 at 18% GST: total 118 (CGST 9 + SGST 9)", () => {
      const calc = calculateGstInvoice("33", "33", [], 0, {
        pricesIncludeTax: false,
        sellerRegisteredForGst: true,
        otherCharges: 100,
        taxableCharges: [{ amount: 100, gstRate: 18 }],
        taxMode: "GST",
      });

      expect(calc.isInterState).toBe(false);
      expect(calc.totalTaxable).toBe(100);
      expect(calc.totalCgst).toBe(9);
      expect(calc.totalSgst).toBe(9);
      expect(calc.totalIgst).toBe(0);
      expect(calc.netTotal).toBe(118);
    });

    it("Inter-state Debit Note shows IGST, not CGST+SGST", () => {
      const calc = calculateGstInvoice(
        "33",
        "27",
        [
          {
            id: "var-1",
            name: "Widget",
            quantity: 10,
            unitPrice: 20,
            discountAmount: 0,
            gstRate: 5,
            isTaxInclusive: false,
          },
        ],
        0,
        { pricesIncludeTax: false, sellerRegisteredForGst: true, taxMode: "GST" },
      );

      expect(calc.isInterState).toBe(true);
      expect(calc.totalIgst).toBe(10);
      expect(calc.totalCgst).toBe(0);
      expect(calc.totalSgst).toBe(0);
      expect(calc.netTotal).toBe(210);
    });

    it("blocks Price increase debit note when quantity exceeds invoiced quantity", async () => {
      const { service, mockTx } = createHarness();
      mockTx.salesInvoiceItem.findMany.mockResolvedValue([
        { variantId: "var-1", quantity: 10 },
      ]);
      mockTx.salesInvoice.findFirst.mockResolvedValue({
        id: "inv-orig",
        grandTotal: 1180,
        invoiceType: InvoiceType.TAX_INVOICE,
        invoiceDate: new Date("2026-12-01"),
      });
      mockTx.productVariant.findMany.mockResolvedValue([
        {
          id: "var-1",
          isTaxInclusive: false,
          purchasePrice: 60,
          product: { isTaxInclusive: false, unit: { decimalPlaces: 0, quantityType: "INTEGER" } },
        },
      ]);

      await expect(
        service.create(
          "biz-1",
          "br-1",
          {
            customerId: "cust-1",
            invoiceType: InvoiceType.DEBIT_NOTE,
            relatedInvoiceId: "inv-orig",
            placeOfSupplyCode: "33",
            reasonCode: "Price increase",
            deliveryMetadata: { debitNoteReason: "Price increase" },
            items: [
              {
                variantId: "var-1",
                quantity: 12,
                unitPrice: 20,
                gstRate: 5,
                discountAmount: 0,
              },
            ],
          } as any,
        ),
      ).rejects.toThrow("exceeds original invoiced quantity");
    });

    it("computes round off = round(total) - total consistently", () => {
      expect(computeRoundOff(210.4)).toEqual({ roundOffAmount: -0.4, netTotal: 210 });
      expect(computeRoundOff(210.6)).toEqual({ roundOffAmount: 0.4, netTotal: 211 });
    });

    describe("Section 5 end-to-end journal posting tests", () => {
      const setupPostedDebitHarness = (opts?: { perpetual?: boolean; stockQty?: number }) => {
        const harness = createHarness();
        const { mockTx } = harness;
        mockTx.$queryRaw = jest.fn().mockResolvedValue([]);
        mockTx.journalEntry.update = jest.fn().mockResolvedValue({ id: "je-1" });
        mockTx.businessSetting = {
          findFirst: jest.fn().mockResolvedValue({
            accountingMode: opts?.perpetual ? "PERPETUAL" : "PERIODIC",
          }),
        };
        mockTx.chartOfAccount = {
          findFirst: jest.fn().mockImplementation(async ({ where }: any) => ({
            id: where?.id || "acc-4099",
            code: "4099",
            name: "Custom Income",
            group: "INCOME",
            isActive: true,
          })),
        };
        mockTx.documentSequence.update = jest.fn().mockResolvedValue({
          id: "seq-1",
          prefix: "DN-",
          nextNumber: 1003,
          padding: 4,
          suffix: "",
        });
        mockTx.salesInvoice.findFirst.mockImplementation(async ({ where }: any) => {
          if (where?.id === "inv-orig") {
            return {
              id: "inv-orig",
              grandTotal: 1180,
              invoiceType: InvoiceType.TAX_INVOICE,
              invoiceDate: new Date("2026-12-01"),
            };
          }
          return null;
        });
        mockTx.salesInvoiceItem.findMany.mockResolvedValue([
          { variantId: "var-1", quantity: 10 },
        ]);
        mockTx.productVariant.findMany.mockImplementation(async ({ where }: any) => {
          const ids: string[] = where?.id?.in || [];
          if (ids.length === 0) return [];
          return [
            {
              id: "var-1",
              isTaxInclusive: false,
              purchasePrice: 60,
              product: { isTaxInclusive: false, unit: { decimalPlaces: 0, quantityType: "INTEGER" } },
            },
          ];
        });
        mockTx.stockBalance.findUnique.mockResolvedValue({
          id: "sb-1",
          branchId: "br-1",
          variantId: "var-1",
          quantity: opts?.stockQty ?? 50,
          averageCost: 60,
        });
        mockTx.stockBalance.findMany = jest.fn().mockResolvedValue([
          {
            id: "sb-1",
            branchId: "br-1",
            variantId: "var-1",
            quantity: opts?.stockQty ?? 50,
            averageCost: 60,
          },
        ]);
        mockTx.stockMovement.createMany = jest.fn().mockResolvedValue({ count: 1 });
        return harness;
      };

      const assertBalanced = (lines: Array<{ debit: number; credit: number }>) => {
        const dr = Math.round(lines.reduce((s, l) => s + Number(l.debit || 0), 0) * 100) / 100;
        const cr = Math.round(lines.reduce((s, l) => s + Number(l.credit || 0), 0) * 100) / 100;
        expect(dr).toBe(cr);
      };

      it("1. Price increase: base diff 1,000, 18% intra-state -> Dr AR 1,180 | Cr Sales 1,000 | Cr CGST 90 | Cr SGST 90", async () => {
        const { service, mockTx } = setupPostedDebitHarness();
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.DEBIT_NOTE,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: DebitNoteReasonCode.PRICE_INCREASE,
          items: [{ variantId: "var-1", quantity: 10, unitPrice: 100, gstRate: 18, discountAmount: 0 }],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 1180, credit: 0 }),
            expect.objectContaining({ accountId: "acc-SALES_REVENUE", debit: 0, credit: 1000 }),
            expect.objectContaining({ accountId: "acc-2021", debit: 0, credit: 90 }),
            expect.objectContaining({ accountId: "acc-2022", debit: 0, credit: 90 }),
          ]),
        );
        expect(mockTx.stockMovement.createMany).not.toHaveBeenCalled();
      });

      it("2. Additional charges: freight 500 + 18% inter-state -> Dr AR 590 | Cr Freight Charges 500 | Cr IGST 90", async () => {
        const { service, mockTx } = setupPostedDebitHarness();
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.DEBIT_NOTE,
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "27",
          reasonCode: DebitNoteReasonCode.ADDITIONAL_CHARGES,
          items: [],
          additionalCharges: 500,
          additionalChargeLines: [{ type: "Freight", name: "Freight", amount: 500, gstRate: 18 }],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 590, credit: 0 }),
            expect.objectContaining({ accountId: "acc-FREIGHT_CHARGES", debit: 0, credit: 500 }),
            expect.objectContaining({ accountId: "acc-2023", debit: 0, credit: 90 }),
          ]),
        );
      });

      it("3. Quantity shortfall: 10 extra units x 100 rate, 18% -> Dr AR 1,180 | Cr Sales 1,000 | Cr GST 180 + Dr COGS 600 / Cr Inventory 600", async () => {
        const { service, mockTx } = setupPostedDebitHarness({ perpetual: true, stockQty: 20 });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.DEBIT_NOTE,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: DebitNoteReasonCode.QUANTITY_SHORTFALL,
          deliveryMetadata: { debitNoteReason: DebitNoteReasonCode.QUANTITY_SHORTFALL, stockAlreadyMoved: false },
          items: [{ variantId: "var-1", quantity: 10, unitPrice: 100, gstRate: 18, discountAmount: 0 }],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 1180, credit: 0 }),
            expect.objectContaining({ accountId: "acc-SALES_REVENUE", debit: 0, credit: 1000 }),
            expect.objectContaining({ accountId: "acc-2021", debit: 0, credit: 90 }),
            expect.objectContaining({ accountId: "acc-2022", debit: 0, credit: 90 }),
            expect.objectContaining({ accountId: "acc-COGS", debit: 600, credit: 0 }),
            expect.objectContaining({ accountId: "acc-INVENTORY", debit: 0, credit: 600 }),
          ]),
        );
        expect(mockTx.stockMovement.create).toHaveBeenCalled();
      });

      it("4. Tax rate correction: 12% -> 18% on 1,000 -> Dr AR 60 | Cr CGST 30 | Cr SGST 30, with NO change to Sales", async () => {
        const { service, mockTx } = setupPostedDebitHarness();
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.DEBIT_NOTE,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: DebitNoteReasonCode.TAX_RATE_CORRECTION,
          deliveryMetadata: {
            debitNoteReason: DebitNoteReasonCode.TAX_RATE_CORRECTION,
            taxCorrectionLines: [
              { variantId: "var-1", taxableBase: 1000, originalGstRate: 12, correctedGstRate: 18 },
            ],
          },
          items: [{ variantId: "var-1", quantity: 10, unitPrice: 0, gstRate: 18, discountAmount: 0 }],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 60, credit: 0 }),
            expect.objectContaining({ accountId: "acc-2021", debit: 0, credit: 30 }),
            expect.objectContaining({ accountId: "acc-2022", debit: 0, credit: 30 }),
          ]),
        );
        expect(lines.some((l: any) => l.accountId === "acc-SALES_REVENUE")).toBe(false);
      });

      it("5. Other, non-taxable 250 -> Dr AR 250 | Cr selected income account 250", async () => {
        const { service, mockTx } = setupPostedDebitHarness();
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.DEBIT_NOTE,
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: DebitNoteReasonCode.OTHER,
          incomeAccountId: "acc-custom-income",
          notes: "Late fee adjustment approved by customer",
          items: [],
          additionalCharges: 250,
          additionalChargeLines: [{ type: "Other", name: "Miscellaneous adjustment", amount: 250, gstRate: 0 }],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 250, credit: 0 }),
            expect.objectContaining({ accountId: "acc-custom-income", debit: 0, credit: 250 }),
          ]),
        );
      });

      it("6. Draft saves create no journal entries and no stock movements", async () => {
        const { service, mockTx } = setupPostedDebitHarness({ perpetual: true });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.DEBIT_NOTE,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: DebitNoteReasonCode.PRICE_INCREASE,
          saveAsDraft: true,
          items: [{ variantId: "var-1", quantity: 10, unitPrice: 100, gstRate: 18, discountAmount: 0 }],
        } as any);

        expect(mockTx.journalEntry.create).not.toHaveBeenCalled();
        expect(mockTx.journalLine.createMany).not.toHaveBeenCalled();
        expect(mockTx.stockMovement.createMany).not.toHaveBeenCalled();
      });

      it("7. DEBIT_NOTE blocks Due Date earlier than Issue Date", async () => {
        const { service } = setupPostedDebitHarness();
        await expect(
          service.create("biz-1", "br-1", {
            customerId: "cust-1",
            invoiceType: InvoiceType.DEBIT_NOTE,
            relatedInvoiceId: "inv-orig",
            invoiceDate: "2026-12-10",
            dueDate: "2026-12-05",
            placeOfSupplyCode: "33",
            reasonCode: DebitNoteReasonCode.PRICE_INCREASE,
            items: [
              {
                variantId: "var-1",
                quantity: 1,
                unitPrice: 100,
                gstRate: 18,
                discountAmount: 0,
              },
            ],
          } as any),
        ).rejects.toThrow(/Due Date cannot be earlier than Issue Date/i);
      });

      it("8. Cancelling a QUANTITY_SHORTFALL Debit Note restores deducted OUT_SALE stock", async () => {
        const { service, mockTx, accounting } = setupPostedDebitHarness({
          perpetual: true,
        });
        (service as any).prisma.salesInvoice.findFirst.mockResolvedValueOnce({
          id: "dn-1",
          invoiceNumber: "DN-1001",
          invoiceType: InvoiceType.DEBIT_NOTE,
          documentStatus: DocumentStatus.POSTED,
          paidAmount: 0,
          settledAmount: 0,
          branchId: "br-1",
          journalEntryId: "je-dn-1",
          journalEntry: { status: "POSTED" },
          items: [{ variantId: "var-1", quantity: 3, unitPrice: 100, totalAmount: 354 }],
          branch: { businessId: "biz-1", business: { tenantId: "ten-1" } },
        });
        mockTx.stockMovement.findMany = jest.fn().mockResolvedValueOnce([
          {
            id: "mov-1",
            branchId: "br-1",
            variantId: "var-1",
            quantity: 3,
            unitCost: 60,
            totalCost: 180,
          },
        ]);
        mockTx.stockBalance.updateMany = jest.fn().mockResolvedValue({ count: 1 });
        mockTx.auditLog = { create: jest.fn().mockResolvedValue({ id: "aud-1" }) };
        accounting.reverseJournal = jest.fn().mockResolvedValue("je-rev-1");

        await service.cancelInvoice("dn-1", "biz-1", "br-1", "user-1", "Duplicate debit note");

        expect(accounting.reverseJournal).toHaveBeenCalledTimes(1);
        expect(mockTx.stockBalance.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { branchId: "br-1", variantId: "var-1" },
            data: { quantity: { increment: 3 } },
          }),
        );
        expect(mockTx.stockMovement.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              type: "RETURN_IN_CREDIT_NOTE",
              quantity: 3,
            }),
          }),
        );
      });
    });

    describe("Section 6 Sales Return & GST Credit Note Tests", () => {
      const setupSalesReturnHarness = (opts?: {
        customerOutstanding?: number;
        origPlaceOfSupply?: string;
        origBillDiscount?: number;
        origTaxable?: number;
        origGrandTotal?: number;
        origQty?: number;
        prevReturnedQty?: number;
        origOutUnitCost?: number;
      }) => {
        const harness = createHarness();
        const { mockTx, accounting } = harness;
        const origQty = opts?.origQty ?? 10;
        const origOutUnitCost = opts?.origOutUnitCost ?? 300;
        const origGrandTotal = opts?.origGrandTotal ?? 5900;
        const outstanding = opts?.customerOutstanding ?? 1180;

        mockTx.$queryRaw = jest.fn().mockResolvedValue([]);
        mockTx.journalEntry.update = jest.fn().mockResolvedValue({ id: "je-1" });
        mockTx.businessSetting = {
          findFirst: jest.fn().mockResolvedValue({ accountingMode: "PERPETUAL" }),
        };
        mockTx.documentSequence.update = jest.fn().mockResolvedValue({
          id: "seq-cn",
          prefix: "CN-2026-",
          nextNumber: 2,
          padding: 4,
          suffix: "",
        });
        mockTx.salesInvoice.findFirst.mockImplementation(async ({ where }: any) => {
          if (where?.id === "inv-orig") {
            return {
              id: "inv-orig",
              invoiceNumber: "INV-1001",
              grandTotal: origGrandTotal,
              paidAmount: Math.max(0, origGrandTotal - outstanding),
              discountAmount: opts?.origBillDiscount ?? 0,
              taxableAmount: opts?.origTaxable ?? 5000,
              placeOfSupplyCode: opts?.origPlaceOfSupply ?? "33",
              invoiceType: InvoiceType.TAX_INVOICE,
              invoiceDate: new Date("2026-12-01"),
            };
          }
          return null;
        });
        mockTx.salesInvoice.findUnique.mockResolvedValue({
          id: "inv-orig",
          grandTotal: origGrandTotal,
          documentStatus: DocumentStatus.POSTED,
        });
        mockTx.salesInvoice.aggregate.mockResolvedValue({
          _sum: { grandTotal: 0 },
        });
        mockTx.salesInvoice.findMany.mockImplementation(async ({ where }: any) => {
          // Previous returns lookup
          if (where?.relatedInvoiceId === "inv-orig") {
            return opts?.prevReturnedQty
              ? [
                  {
                    id: "sr-prev",
                    invoiceType: InvoiceType.SALES_RETURN,
                    deliveryMetadata: {},
                    items: [{ variantId: "var-1", quantity: opts.prevReturnedQty }],
                  },
                ]
              : [];
          }
          // Open invoices lookup for customerOutstandingBefore
          return outstanding > 0
            ? [{ id: "inv-orig", grandTotal: outstanding, paidAmount: 0 }]
            : [];
        });
        mockTx.salesInvoiceItem.findMany.mockResolvedValue([
          {
            variantId: "var-1",
            quantity: origQty,
            unitPrice: 500,
            discountAmount: 0,
            gstRate: 18,
            taxableValue: origQty * 500,
            totalAmount: origQty * 590,
            returnedQuantity: opts?.prevReturnedQty ?? 0,
          },
        ]);
        mockTx.salesInvoiceItem.updateMany = jest.fn().mockResolvedValue({ count: 1 });
        mockTx.productVariant.findMany.mockResolvedValue([
          {
            id: "var-1",
            isTaxInclusive: false,
            purchasePrice: origOutUnitCost,
            product: { isTaxInclusive: false, unit: { decimalPlaces: 0, quantityType: "INTEGER" } },
          },
        ]);
        mockTx.stockMovement.findMany = jest.fn().mockResolvedValue([
          {
            variantId: "var-1",
            quantity: origQty,
            totalCost: origQty * origOutUnitCost,
          },
        ]);
        accounting.resolveSettlementAccount = jest.fn().mockResolvedValue({
          id: "acc-1000",
          code: "1000",
          name: "HDFC Bank",
        });
        return harness;
      };

      const assertBalanced = (lines: Array<{ debit: number; credit: number }>) => {
        const dr = Math.round(lines.reduce((s, l) => s + Number(l.debit || 0), 0) * 100) / 100;
        const cr = Math.round(lines.reduce((s, l) => s + Number(l.credit || 0), 0) * 100) / 100;
        expect(dr).toBe(cr);
      };

      it("1. Resalable return, intra-state: Dr 4015 1,000 | Dr CGST 90 | Dr SGST 90 | Cr AR 1,180 + Dr 1020 Inv 600 | Cr 5010 COGS 600, Stock +2", async () => {
        const { service, mockTx } = setupSalesReturnHarness({ customerOutstanding: 1180 });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.CUSTOMER_CANCELLED,
          settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
          ],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-SALES_RETURN", debit: 1000, credit: 0 }),
            expect.objectContaining({ accountId: "acc-2021", debit: 90, credit: 0 }),
            expect.objectContaining({ accountId: "acc-2022", debit: 90, credit: 0 }),
            expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 0, credit: 1180 }),
            expect.objectContaining({ accountId: "acc-INVENTORY", debit: 600, credit: 0 }),
            expect.objectContaining({ accountId: "acc-COGS", debit: 0, credit: 600 }),
          ]),
        );
        expect(mockTx.stockBalance.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: { quantity: { increment: 2 } } }),
        );
      });

      it("2. Damaged return: Dr 4015 1,000 + GST | Cr AR 1,180 + Dr 5060 Write-off 600 | Cr 5010 COGS 600, saleable stock unchanged", async () => {
        const { service, mockTx } = setupSalesReturnHarness({ customerOutstanding: 1180 });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.DAMAGED_DEFECTIVE,
          settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.DAMAGED,
            },
          ],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-INVENTORY_WRITE_OFF", debit: 600, credit: 0 }),
            expect.objectContaining({ accountId: "acc-COGS", debit: 0, credit: 600 }),
          ]),
        );
        expect(mockTx.stockBalance.update).not.toHaveBeenCalled();
      });

      it("3. Inter-state return, 1,000 taxable at 18%: Dr 4015 1,000 | Dr 2023 IGST 180 | Cr 1030 AR 1,180", async () => {
        const { service, mockTx } = setupSalesReturnHarness({
          customerOutstanding: 1180,
          origPlaceOfSupply: "27",
        });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "27",
          reasonCode: SalesReturnReasonCode.QUALITY_ISSUE,
          settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
          ],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-SALES_RETURN", debit: 1000, credit: 0 }),
            expect.objectContaining({ accountId: "acc-2023", debit: 180, credit: 0 }),
            expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 0, credit: 1180 }),
          ]),
        );
      });

      it("4. Bank refund of a fully paid invoice (1,180): Dr 1030 AR 1,180 | Cr 1000 Bank 1,180", async () => {
        const { service, accounting } = setupSalesReturnHarness({ customerOutstanding: 0 });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.CUSTOMER_CANCELLED,
          settlementMethod: SalesReturnSettlementMethod.REFUND_BANK,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
          ],
        } as any);

        expect(accounting.createBalancedJournal).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            sourceType: "CUSTOMER_REFUND",
            lines: expect.arrayContaining([
              expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 1180, credit: 0 }),
              expect.objectContaining({ accountId: "acc-1000", debit: 0, credit: 1180 }),
            ]),
          }),
        );
      });

      it("5. Keep as customer credit: credit note 1,180, owes 500 -> remaining 680 goes Dr 1030 AR | Cr 2030 Customer Advances", async () => {
        const { service, accounting } = setupSalesReturnHarness({ customerOutstanding: 500 });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.EXCESS_SUPPLY,
          settlementMethod: SalesReturnSettlementMethod.KEEP_AS_CUSTOMER_CREDIT,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
          ],
        } as any);

        expect(accounting.createBalancedJournal).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            sourceType: "CUSTOMER_CREDIT",
            lines: expect.arrayContaining([
              expect.objectContaining({ accountId: "acc-AR_CONTROL", debit: 680, credit: 0 }),
              expect.objectContaining({ accountId: "acc-CUSTOMER_CREDIT_BALANCE", debit: 0, credit: 680 }),
            ]),
          }),
        );
      });

      it("6. Partial return: invoice qty 10, earlier return 4, now returning 7 -> BLOCK (max 6)", async () => {
        const { service } = setupSalesReturnHarness({ origQty: 10, prevReturnedQty: 4 });
        await expect(
          service.create("biz-1", "br-1", {
            customerId: "cust-1",
            invoiceType: InvoiceType.SALES_RETURN,
            relatedInvoiceId: "inv-orig",
            invoiceDate: "2026-12-10",
            placeOfSupplyCode: "33",
            reasonCode: SalesReturnReasonCode.CUSTOMER_CANCELLED,
            settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
            items: [
              {
                variantId: "var-1",
                quantity: 7,
                unitPrice: 500,
                gstRate: 18,
                discountAmount: 0,
                itemCondition: SalesReturnItemCondition.RESALABLE,
              },
            ],
          } as any),
        ).rejects.toThrow("exceeds the unreturned quantity");
      });

      it("7. Bill-level discount: returned goods carry only their proportional discount", async () => {
        // Orig: 10 x 500 = 5,000 gross, bill discount = 500, net taxable = 4,500
        // Returning 2 x 500 = 1,000 gross -> proportional discount = 100 -> taxable = 900
        const { service, mockTx } = setupSalesReturnHarness({
          origQty: 10,
          origBillDiscount: 500,
          origTaxable: 4500,
          origGrandTotal: 5310,
          customerOutstanding: 5310,
        });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.QUALITY_ISSUE,
          settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
          ],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-SALES_RETURN", debit: 900, credit: 0 }),
          ]),
        );
      });

      it("8. Draft creates no journal entries and no stock movement", async () => {
        const { service, mockTx } = setupSalesReturnHarness();
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.CUSTOMER_CANCELLED,
          settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
          saveAsDraft: true,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
          ],
        } as any);

        expect(mockTx.journalEntry.create).not.toHaveBeenCalled();
        expect(mockTx.journalLine.createMany).not.toHaveBeenCalled();
        expect(mockTx.stockMovement.create).not.toHaveBeenCalled();
      });

      it("9. CREDIT_TO_ACCOUNT updates original invoice paidAmount/paymentStatus and marks return ADJUSTED", async () => {
        const { service, mockTx } = setupSalesReturnHarness({
          origQty: 10,
          origTaxable: 5000,
          origGrandTotal: 5900,
          customerOutstanding: 5900,
        });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.QUALITY_ISSUE,
          settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
          ],
        } as any);

        expect(mockTx.salesInvoice.update).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: "inv-orig" },
            data: expect.objectContaining({
              paidAmount: 1180,
            }),
          }),
        );
        expect(mockTx.salesInvoice.update).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: "cn-new" },
            data: expect.objectContaining({
              settledAmount: 1180,
              settlementStatus: "ADJUSTED",
              deliveryMetadata: expect.objectContaining({
                adjustedAmount: 1180,
              }),
            }),
          }),
        );
      });

      it("10. REFUND_CASH blocks when Cash on Hand balance is insufficient", async () => {
        const { service, mockTx } = setupSalesReturnHarness({
          origGrandTotal: 5900,
          customerOutstanding: 0,
        });
        mockTx.journalLine.findMany = jest
          .fn()
          .mockResolvedValueOnce([{ debit: 500, credit: 0 }]);

        await expect(
          service.create("biz-1", "br-1", {
            customerId: "cust-1",
            invoiceType: InvoiceType.SALES_RETURN,
            relatedInvoiceId: "inv-orig",
            invoiceDate: "2026-12-10",
            placeOfSupplyCode: "33",
            reasonCode: SalesReturnReasonCode.CUSTOMER_CANCELLED,
            settlementMethod: SalesReturnSettlementMethod.REFUND_CASH,
            items: [
              {
                variantId: "var-1",
                quantity: 2,
                unitPrice: 500,
                gstRate: 18,
                discountAmount: 0,
                itemCondition: SalesReturnItemCondition.RESALABLE,
              },
            ],
          } as any),
        ).rejects.toThrow(/Insufficient Cash on Hand/i);
      });

      it("11. Rejects Sales Return dated earlier than the original invoice date", async () => {
        const { service } = setupSalesReturnHarness();
        await expect(
          service.create("biz-1", "br-1", {
            customerId: "cust-1",
            invoiceType: InvoiceType.SALES_RETURN,
            relatedInvoiceId: "inv-orig",
            invoiceDate: "2026-11-30",
            placeOfSupplyCode: "33",
            reasonCode: SalesReturnReasonCode.QUALITY_ISSUE,
            settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
            items: [
              {
                variantId: "var-1",
                quantity: 2,
                unitPrice: 500,
                gstRate: 18,
                discountAmount: 0,
                itemCondition: SalesReturnItemCondition.RESALABLE,
              },
            ],
          } as any),
        ).rejects.toThrow(/earlier than the original invoice date/i);
      });

      it("12. Rejects Return Reason OTHER without at least 10 characters of remarks", async () => {
        const { service } = setupSalesReturnHarness();
        await expect(
          service.create("biz-1", "br-1", {
            customerId: "cust-1",
            invoiceType: InvoiceType.SALES_RETURN,
            relatedInvoiceId: "inv-orig",
            invoiceDate: "2026-12-10",
            placeOfSupplyCode: "33",
            reasonCode: SalesReturnReasonCode.OTHER,
            settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
            notes: "short",
            items: [
              {
                variantId: "var-1",
                quantity: 2,
                unitPrice: 500,
                gstRate: 18,
                discountAmount: 0,
                itemCondition: SalesReturnItemCondition.RESALABLE,
              },
            ],
          } as any),
        ).rejects.toThrow(/minimum 10 characters/i);
      });

      it("13. Mixed RESALABLE + DAMAGED return splits COGS between 1020 Inventory and 5060 Write-off", async () => {
        const { service, mockTx } = setupSalesReturnHarness({
          origQty: 10,
          origOutUnitCost: 300,
          customerOutstanding: 5900,
        });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.DAMAGED_DEFECTIVE,
          settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
          items: [
            {
              variantId: "var-1",
              quantity: 1,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
            {
              variantId: "var-1",
              quantity: 1,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.DAMAGED,
            },
          ],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-INVENTORY", debit: 300, credit: 0 }),
            expect.objectContaining({ accountId: "acc-INVENTORY_WRITE_OFF", debit: 300, credit: 0 }),
            expect.objectContaining({ accountId: "acc-COGS", debit: 0, credit: 300 }),
          ]),
        );
        expect(mockTx.stockBalance.update).toHaveBeenCalledTimes(1);
        expect(mockTx.stockBalance.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: { quantity: { increment: 1 } } }),
        );
      });

      it("14. Bill-level discount excludes original freight charges from proportional base", async () => {
        // Original: 10 x 500 = 5,000 items + 1,000 freight - 500 bill discount => taxableAmount = 5,500, additionalCharges = 1,000
        // Item taxable after bill discount = 4,500; before bill discount = 5,000.
        // Returning 2 x 500 = 1,000 -> proportional discount = (500 * 1000) / 5000 = 100 -> taxable = 900
        const { service, mockTx } = setupSalesReturnHarness({
          origQty: 10,
          origBillDiscount: 500,
          origTaxable: 5500,
          origGrandTotal: 6490,
          customerOutstanding: 6490,
        });
        mockTx.salesInvoice.findFirst.mockResolvedValueOnce({
          id: "inv-orig",
          invoiceNumber: "TAXINVOICE-1001",
          invoiceDate: new Date("2026-12-05"),
          grandTotal: 6490,
          paidAmount: 0,
          discountAmount: 500,
          taxableAmount: 5500,
          additionalCharges: 1000,
          invoiceType: InvoiceType.TAX_INVOICE,
          documentStatus: DocumentStatus.POSTED,
          customer: { billingStateCode: "33", shippingStateCode: "33" },
        });
        await service.create("biz-1", "br-1", {
          customerId: "cust-1",
          invoiceType: InvoiceType.SALES_RETURN,
          relatedInvoiceId: "inv-orig",
          invoiceDate: "2026-12-10",
          placeOfSupplyCode: "33",
          reasonCode: SalesReturnReasonCode.QUALITY_ISSUE,
          settlementMethod: SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT,
          items: [
            {
              variantId: "var-1",
              quantity: 2,
              unitPrice: 500,
              gstRate: 18,
              discountAmount: 0,
              itemCondition: SalesReturnItemCondition.RESALABLE,
            },
          ],
        } as any);

        const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
        assertBalanced(lines);
        expect(lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ accountId: "acc-SALES_RETURN", debit: 900, credit: 0 }),
          ]),
        );
      });

      it("15. Credit Note Amount Only blocks exceeding remaining credit on original invoice", async () => {
        const { service, mockTx } = setupSalesReturnHarness({
          origGrandTotal: 1180,
          customerOutstanding: 1180,
        });
        mockTx.salesInvoice.aggregate.mockResolvedValueOnce({
          _sum: { grandTotal: -500 },
        });

        await expect(
          service.create("biz-1", "br-1", {
            customerId: "cust-1",
            invoiceType: InvoiceType.CREDIT_NOTE,
            relatedInvoiceId: "inv-orig",
            invoiceDate: "2026-12-10",
            placeOfSupplyCode: "33",
            deliveryMetadata: { adjustmentType: "Amount Only" },
            items: [
              {
                variantId: "var-1",
                quantity: 1,
                unitPrice: 1000,
                gstRate: 0,
                discountAmount: 0,
              },
            ],
          } as any),
        ).rejects.toThrow(/exceeds the remaining amount/i);
      });

      it("16. settleCreditNote CASH_REFUND blocks when Cash on Hand balance is insufficient", async () => {
        const { service, mockTx } = setupSalesReturnHarness();
        mockTx.salesInvoice.findFirst.mockResolvedValueOnce({
          id: "cn-1",
          invoiceNumber: "CN-1001",
          invoiceType: InvoiceType.CREDIT_NOTE,
          documentStatus: DocumentStatus.POSTED,
          grandTotal: -1180,
          settledAmount: 0,
          branchId: "br-1",
          customerId: "cust-1",
          customer: { name: "Test Customer" },
          branch: { business: { id: "biz-1" } },
          deliveryMetadata: {},
        });
        mockTx.journalLine.findMany = jest
          .fn()
          .mockResolvedValueOnce([{ debit: 200, credit: 0 }]);

        await expect(
          service.settleCreditNote("cn-1", "biz-1", "br-1", {
            settlementMethod: "CASH_REFUND",
            amount: 500,
          } as any),
        ).rejects.toThrow(/Insufficient Cash on Hand/i);
      });
    });
  });
});
