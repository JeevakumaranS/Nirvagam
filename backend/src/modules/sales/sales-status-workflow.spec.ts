import { BadRequestException } from "@nestjs/common";
import { DocumentStatus, InvoiceType, PaymentMode, PaymentStatus } from "@nirvagam/shared";
import { SalesService } from "./sales.service";

describe("Sales & Billing Document Status Workflow", () => {
  const createHarness = () => {
    const mockTx = {
      documentSequence: {
        upsert: jest.fn().mockResolvedValue({ prefix: "TI-", nextNumber: 1002, padding: 4, suffix: "" }),
      },
      salesInvoice: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: "inv-1",
          dueDate: data.dueDate,
          invoiceDate: data.invoiceDate,
          invoiceNumber: data.invoiceNumber,
          invoiceType: data.invoiceType,
          documentStatus: data.documentStatus,
          paymentStatus: data.paymentStatus ?? null,
          grandTotal: data.grandTotal,
          paidAmount: data.paidAmount ?? 0,
          deliveryMetadata: data.deliveryMetadata ?? null,
          journalEntryId: data.journalEntryId ?? null,
          branchId: data.branchId,
        })),
        update: jest.fn().mockImplementation(async ({ data }) => ({
          id: "inv-1",
          invoiceNumber: "TI-1001",
          invoiceType: InvoiceType.TAX_INVOICE,
          dueDate: new Date("2026-12-30"),
          grandTotal: 1180,
          paidAmount: 0,
          ...data,
        })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn().mockImplementation(async () => ({ id: "inv-1" })),
        aggregate: jest.fn().mockResolvedValue({ _sum: { grandTotal: 0 } }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      salesInvoiceItem: {
        create: jest.fn().mockResolvedValue({ id: "item-1" }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      journalEntry: {
        create: jest.fn().mockResolvedValue({ id: "jrn-1" }),
        update: jest.fn().mockResolvedValue({ id: "jrn-1" }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      journalLine: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        create: jest.fn().mockResolvedValue({ id: "jl-1" }),
      },
      stockBalance: {
        findUnique: jest.fn().mockResolvedValue({ id: "sb-1", quantity: 10 }),
        update: jest.fn().mockResolvedValue({ id: "sb-1" }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({ id: "sb-1" }),
      },
      stockMovement: {
        create: jest.fn().mockResolvedValue({ id: "sm-1" }),
      },
      payment: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: "pay-1", paymentDate: new Date() }),
      },
      paymentAllocation: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: "audit-1" }),
      },
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({ id: "coa-1", group: "INCOME" }),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: "inv-orig" }]),
    };

    const branchObj = {
      id: "br-1",
      businessId: "biz-1",
      stateCode: "33",
      gstin: "33ABCDE1234F1Z5",
      business: {
        id: "biz-1",
        tenantId: "ten-1",
        taxSettings: { gstRegistered: true },
        gstRegistrations: [{ gstin: "33ABCDE1234F1Z5" }],
        branches: [{ gstin: "33ABCDE1234F1Z5" }],
      },
    };

    const customerObj = {
      id: "cust-1",
      businessId: "biz-1",
      name: "Acme Corp",
      billingStateCode: "33",
      shippingStateCode: "33",
      creditPeriodDays: 30,
    };

    const mockPrisma: any = {
      branch: {
        findFirst: jest.fn().mockResolvedValue(branchObj),
        findUnique: jest.fn().mockResolvedValue(branchObj),
      },
      customer: {
        findFirst: jest.fn().mockResolvedValue(customerObj),
        findUnique: jest.fn().mockResolvedValue(customerObj),
      },
      productVariant: {
        findMany: jest.fn().mockResolvedValue([{ id: "var-1", isTaxInclusive: false }]),
      },
      salesInvoice: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { grandTotal: 0 } }),
      },
      salesInvoiceItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn().mockImplementation(async (cb: any) => cb(mockTx)),
    };

    const mockAccounting: any = {
      findSystemAccount: jest.fn().mockResolvedValue({ id: "acc-1" }),
      resolveSystemAccount: jest.fn().mockResolvedValue({ id: "acc-1" }),
      resolveSettlementAccount: jest.fn().mockResolvedValue({ id: "acc-settlement" }),
      createBalancedJournal: jest.fn().mockResolvedValue({ id: "jrn-pay-1" }),
      reverseJournal: jest.fn().mockResolvedValue({ id: "jrn-rev-1" }),
    };

    const service = new SalesService(mockPrisma, mockAccounting);
    return { service, mockPrisma, mockTx, mockAccounting };
  };

  const baseDto = {
    customerId: "cust-1",
    invoiceType: InvoiceType.TAX_INVOICE,
    invoiceDate: "2026-12-01",
    dueDate: "2026-12-30",
    items: [{ variantId: "var-1", quantity: 1, unitPrice: 1000, gstRate: 18 }],
  };

  it("1 & 12. saves Tax Invoice as DRAFT without accounting, stock, or payment operations", async () => {
    const { service, mockTx } = createHarness();
    const doc = await service.create("biz-1", "br-1", { ...baseDto, saveAsDraft: true });

    expect(doc.documentStatus).toBe(DocumentStatus.DRAFT);
    expect(doc.paymentStatus).toBeNull();
    expect(mockTx.journalEntry.create).not.toHaveBeenCalled();
    expect(mockTx.stockBalance.update).not.toHaveBeenCalled();
    expect(mockTx.payment.create).not.toHaveBeenCalled();
  });

  it("2. posts Tax Invoice without payment as POSTED + UNPAID with accounting and stock", async () => {
    const { service, mockTx } = createHarness();
    const doc = await service.create("biz-1", "br-1", { ...baseDto, saveAsDraft: false });

    expect(doc.documentStatus).toBe(DocumentStatus.POSTED);
    expect(doc.paymentStatus).toBe(PaymentStatus.UNPAID);
    expect(mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
    expect(mockTx.stockBalance.update).toHaveBeenCalledTimes(1);
  });

  it("posts full invoice receivable to AR and records initial receipt as a separate voucher", async () => {
    const { service, mockTx, mockAccounting } = createHarness();
    const accounts: Record<string, string> = {
      AR_CONTROL: "ar",
      SALES_REVENUE: "sales",
      CASH_DEFAULT: "cash",
      BANK_DEFAULT: "bank",
      OUTPUT_CGST: "cgst",
      OUTPUT_SGST: "sgst",
      OUTPUT_IGST: "igst",
      ROUNDING: "round",
    };
    mockAccounting.findSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    mockAccounting.resolveSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));

    await service.create("biz-1", "br-1", {
      ...baseDto,
      payments: [{ amount: 500, mode: PaymentMode.CASH }],
    });
    const partialLines = mockTx.journalLine.createMany.mock.calls[0][0].data;
    expect(partialLines).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountId: "ar", debit: 1180, credit: 0, partyType: "CUSTOMER" }),
      expect.objectContaining({ accountId: "sales", debit: 0, credit: 1000 }),
    ]));
    expect(mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
    expect(mockAccounting.createBalancedJournal).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        sourceType: "CUSTOMER_RECEIPT",
        lines: expect.arrayContaining([
          expect.objectContaining({ accountId: "cash", debit: 500, credit: 0 }),
          expect.objectContaining({ accountId: "ar", debit: 0, credit: 500, partyType: "CUSTOMER" }),
        ]),
      }),
    );

    const fullHarness = createHarness();
    fullHarness.mockAccounting.findSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    fullHarness.mockAccounting.resolveSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    await fullHarness.service.create("biz-1", "br-1", {
      ...baseDto,
      payments: [{ amount: 1180, mode: PaymentMode.UPI }],
    });
    const fullLines = fullHarness.mockTx.journalLine.createMany.mock.calls[0][0].data;
    expect(fullLines).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountId: "ar", debit: 1180, credit: 0, partyType: "CUSTOMER" }),
    ]));
    expect(fullHarness.mockAccounting.createBalancedJournal).toHaveBeenCalledWith(
      fullHarness.mockTx,
      expect.objectContaining({
        sourceType: "CUSTOMER_RECEIPT",
        lines: expect.arrayContaining([
          expect.objectContaining({ accountId: "bank", debit: 1180, credit: 0 }),
          expect.objectContaining({ accountId: "ar", debit: 0, credit: 1180, partyType: "CUSTOMER" }),
        ]),
      }),
    );
    expect(fullHarness.mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
  });

  it("3 & 4. records partial and full payments and transitions PaymentStatus", async () => {
    const { service, mockTx } = createHarness();
    mockTx.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "inv-1",
      invoiceNumber: "TI-1001",
      invoiceType: InvoiceType.TAX_INVOICE,
      documentStatus: DocumentStatus.POSTED,
      grandTotal: 1180,
      paidAmount: 0,
      branchId: "br-1",
    });

    await service.recordPayment("biz-1", "br-1", "inv-1", {
      amount: 500,
      mode: PaymentMode.CASH,
    });
    expect(mockTx.salesInvoice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { paidAmount: 500, paymentStatus: PaymentStatus.PARTIALLY_PAID },
      }),
    );

    mockTx.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "inv-1",
      invoiceNumber: "TI-1001",
      invoiceType: InvoiceType.TAX_INVOICE,
      documentStatus: DocumentStatus.POSTED,
      grandTotal: 1180,
      paidAmount: 500,
      branchId: "br-1",
    });

    await service.recordPayment("biz-1", "br-1", "inv-1", {
      amount: 680,
      mode: PaymentMode.UPI,
    });
    expect(mockTx.salesInvoice.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { paidAmount: 1180, paymentStatus: PaymentStatus.PAID },
      }),
    );
  });

  it("5. derives dynamic isOverdue without storing OVERDUE in enum", async () => {
    const { service, mockPrisma } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "inv-overdue",
      invoiceNumber: "TI-1002",
      invoiceType: InvoiceType.TAX_INVOICE,
      documentStatus: DocumentStatus.POSTED,
      paymentStatus: PaymentStatus.UNPAID,
      dueDate: new Date("2020-01-01T00:00:00Z"),
      grandTotal: 1180,
      paidAmount: 0,
      items: [],
      adjustments: [],
    });

    const result: any = await service.findOne("inv-overdue", "biz-1", "br-1");
    expect(result.documentStatus).toBe(DocumentStatus.POSTED);
    expect(result.paymentStatus).toBe(PaymentStatus.UNPAID);
    expect(result.isOverdue).toBe(true);
    expect(result.outstandingAmount).toBe(1180);
  });

  it("6. posts Sales Order with DocumentStatus.POSTED and no payment tracking", async () => {
    const { service, mockTx } = createHarness();
    const doc = await service.create("biz-1", "br-1", {
      ...baseDto,
      invoiceType: InvoiceType.SALES_ORDER,
      saveAsDraft: false,
    });
    expect(doc.documentStatus).toBe(DocumentStatus.POSTED);
    expect(doc.paymentStatus).toBeNull();
    expect(mockTx.journalEntry.create).not.toHaveBeenCalled();
    expect(mockTx.stockBalance.update).not.toHaveBeenCalled();
  });

  it("7. posts Delivery Challan without accounting entries and updates stock", async () => {
    const { service, mockTx } = createHarness();
    const doc = await service.create("biz-1", "br-1", {
      ...baseDto,
      invoiceType: InvoiceType.DELIVERY_CHALLAN,
      items: [{ variantId: "var-1", quantity: 2, unitPrice: 0, gstRate: 0 }],
    });
    expect(doc.documentStatus).toBe(DocumentStatus.POSTED);
    expect(doc.paymentStatus).toBeNull();
    expect(mockTx.journalEntry.create).not.toHaveBeenCalled();
    expect(mockTx.stockBalance.update).toHaveBeenCalledTimes(1);
  });

  it("8. posts Credit Note with separate settlement tracking and no inventory update", async () => {
    const { service, mockPrisma, mockTx } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "orig-1",
      grandTotal: 2000,
      invoiceType: InvoiceType.TAX_INVOICE,
    });
    mockPrisma.salesInvoiceItem.findMany.mockResolvedValueOnce([
      { variantId: "var-1", quantity: 5 },
    ]);

    const doc: any = await service.create("biz-1", "br-1", {
      ...baseDto,
      invoiceType: InvoiceType.CREDIT_NOTE,
      relatedInvoiceId: "orig-1",
      deliveryMetadata: {
        creditNoteReason: "Price Difference",
        adjustmentType: "Amount Only",
      },
    });
    expect(doc.documentStatus).toBe(DocumentStatus.POSTED);
    expect(doc.paymentStatus).toBeNull();
    expect(doc.creditNoteSettlementStatus).toBe("REFUND_PENDING");
    expect(mockTx.stockBalance.update).not.toHaveBeenCalled();
  });

  it("9. posts Debit Note with DocumentStatus.POSTED + PaymentStatus.UNPAID and accounting", async () => {
    const { service, mockPrisma, mockTx } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "orig-1",
      grandTotal: 2000,
      invoiceType: InvoiceType.TAX_INVOICE,
    });

    const doc = await service.create("biz-1", "br-1", {
      ...baseDto,
      invoiceType: InvoiceType.DEBIT_NOTE,
      relatedInvoiceId: "orig-1",
    });
    expect(doc.documentStatus).toBe(DocumentStatus.POSTED);
    expect(doc.paymentStatus).toBe(PaymentStatus.UNPAID);
    expect(mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
    expect(mockTx.stockBalance.update).not.toHaveBeenCalled();
  });

  it("10. cancels a posted document with required reason and reverses journal + stock", async () => {
    const { service, mockPrisma, mockTx, mockAccounting } = createHarness();
    await expect(
      service.cancelInvoice("inv-1", "biz-1", "br-1", "user-1", "   "),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "inv-1",
      invoiceNumber: "TI-1001",
      invoiceType: InvoiceType.TAX_INVOICE,
      documentStatus: DocumentStatus.POSTED,
      paidAmount: 0,
      journalEntryId: "jrn-1",
      branchId: "br-1",
      deliveryMetadata: null,
      items: [{ variantId: "var-1", quantity: 1, unitPrice: 1000, totalAmount: 1180 }],
      branch: { businessId: "biz-1", business: { tenantId: "ten-1" } },
    });

    const cancelled = await service.cancelInvoice(
      "inv-1",
      "biz-1",
      "br-1",
      "user-1",
      "Customer cancelled order",
    );
    expect(cancelled.documentStatus).toBe(DocumentStatus.CANCELLED);
    expect(cancelled.paymentStatus).toBeNull();
    expect(mockAccounting.reverseJournal).toHaveBeenCalledTimes(1);
    expect(mockTx.stockBalance.updateMany).toHaveBeenCalledTimes(1);
    expect(mockTx.auditLog.create).toHaveBeenCalled();
  });

  it("11. blocks casual editing of posted documents via updateDraft", async () => {
    const { service, mockPrisma } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "inv-1",
      documentStatus: DocumentStatus.POSTED,
      branch: { stateCode: "33", businessId: "biz-1", business: { tenantId: "ten-1" } },
    });

    await expect(
      service.updateDraft("biz-1", "br-1", "inv-1", baseDto, "user-1"),
    ).rejects.toThrow(BadRequestException);
  });

  it("12. posts product and freight charges with combined GST in one sales journal", async () => {
    const { service, mockTx, mockAccounting } = createHarness();
    const accounts: Record<string, string> = {
      AR_CONTROL: "ar",
      SALES_REVENUE: "sales",
      FREIGHT_CHARGES: "freight",
      OUTPUT_CGST: "cgst",
      OUTPUT_SGST: "sgst",
      OUTPUT_IGST: "igst",
      ROUNDING: "round",
    };
    mockAccounting.findSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    mockAccounting.resolveSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    mockTx.journalEntry.create.mockResolvedValueOnce({ id: "jrn-main" });

    await service.create("biz-1", "br-1", {
      ...baseDto,
      additionalCharges: 100,
      additionalChargeLines: [{ type: "Freight", name: "Freight", amount: 100, gstRate: 18 }],
    });

    expect(mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
    expect(mockTx.journalEntry.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({
          entryNumber: "JRN-TI-1001",
          sourceType: "SALES_INVOICE",
        }),
      }),
    );
    const journalData = mockTx.journalEntry.create.mock.calls[0][0].data;
    expect(journalData).toEqual(expect.objectContaining({
      entryNumber: "JRN-TI-1001",
      sourceType: "SALES_INVOICE",
      isPosted: false,
      status: "DRAFT",
    }));

    const journalLines = mockTx.journalLine.createMany.mock.calls[0][0].data;
    expect(journalLines).toEqual([
      expect.objectContaining({ accountId: "ar", debit: 1298, credit: 0 }),
      expect.objectContaining({ accountId: "sales", debit: 0, credit: 1000 }),
      expect.objectContaining({ accountId: "freight", debit: 0, credit: 100 }),
      expect.objectContaining({ accountId: "cgst", debit: 0, credit: 99 }),
      expect.objectContaining({ accountId: "sgst", debit: 0, credit: 99 }),
    ]);
    expect(mockTx.journalEntry.update).toHaveBeenCalledWith({
      where: { id: "jrn-main" },
      data: { status: "POSTED", isPosted: true },
    });
  });

  it("13. cancels a posted invoice and reverses both SALES_INVOICE and SALES_FREIGHT journals", async () => {
    const { service, mockPrisma, mockTx, mockAccounting } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "inv-1",
      invoiceNumber: "TI-1001",
      invoiceType: InvoiceType.TAX_INVOICE,
      documentStatus: DocumentStatus.POSTED,
      paidAmount: 0,
      journalEntryId: "jrn-main",
      branchId: "br-1",
      deliveryMetadata: null,
      items: [{ variantId: "var-1", quantity: 1, unitPrice: 1000, totalAmount: 1180 }],
      branch: { businessId: "biz-1", business: { tenantId: "ten-1" } },
    });
    mockTx.journalEntry.findFirst.mockResolvedValueOnce({ id: "jrn-freight" });

    await service.cancelInvoice("inv-1", "biz-1", "br-1", "user-1", "Order cancelled");

    expect(mockAccounting.reverseJournal).toHaveBeenCalledTimes(2);
    expect(mockAccounting.reverseJournal).toHaveBeenNthCalledWith(
      1,
      mockTx,
      "biz-1",
      "jrn-main",
      "JRN-CANCEL-TI-1001",
      "Cancellation reversal for TI-1001: Order cancelled",
      "br-1",
    );
    expect(mockAccounting.reverseJournal).toHaveBeenNthCalledWith(
      2,
      mockTx,
      "biz-1",
      "jrn-freight",
      "JRN-CANCEL-TI-1001-FREIGHT",
      "Freight cancellation reversal for TI-1001: Order cancelled",
      "br-1",
    );
  });

  it("14. consolidates multiple additional charges with mixed GST rates (0% and taxable) and inter-state IGST into one balanced journal", async () => {
    const { service, mockPrisma, mockTx, mockAccounting } = createHarness();
    const accounts: Record<string, string> = {
      AR_CONTROL: "ar",
      SALES_REVENUE: "sales",
      FREIGHT_CHARGES: "freight",
      OUTPUT_CGST: "cgst",
      OUTPUT_SGST: "sgst",
      OUTPUT_IGST: "igst",
      ROUNDING: "round",
    };
    mockAccounting.findSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    mockAccounting.resolveSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    mockPrisma.customer.findUnique.mockResolvedValueOnce({
      id: "cust-inter",
      businessId: "biz-1",
      name: "Interstate Buyer",
      billingStateCode: "29",
      shippingStateCode: "29",
      creditPeriodDays: 30,
    });
    mockTx.journalEntry.create.mockResolvedValueOnce({ id: "jrn-inter" });

    await service.create("biz-1", "br-1", {
      ...baseDto,
      customerId: "cust-inter",
      items: [{ variantId: "var-1", quantity: 1, unitPrice: 1000, gstRate: 5 }],
      additionalChargeLines: [
        { type: "Freight", name: "Freight", amount: 100, gstRate: 18 },
        { type: "Packing", name: "Packing", amount: 50, gstRate: 0 },
      ],
    });

    expect(mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
    const lines = mockTx.journalLine.createMany.mock.calls[0][0].data;
    expect(lines).toEqual([
      expect.objectContaining({ accountId: "ar", debit: 1218, credit: 0 }),
      expect.objectContaining({ accountId: "sales", debit: 0, credit: 1000 }),
      expect.objectContaining({ accountId: "freight", debit: 0, credit: 150, notes: "Freight Charges billed to customer" }),
      expect.objectContaining({ accountId: "igst", debit: 0, credit: 68 }),
    ]);
  });

  it("15. posts consolidated freight + partial payment cleanly and handles returns with freight in one journal", async () => {
    const { service, mockPrisma, mockTx, mockAccounting } = createHarness();
    const accounts: Record<string, string> = {
      AR_CONTROL: "ar",
      SALES_REVENUE: "sales",
      FREIGHT_CHARGES: "freight",
      CASH_DEFAULT: "cash",
      OUTPUT_CGST: "cgst",
      OUTPUT_SGST: "sgst",
      OUTPUT_IGST: "igst",
      ROUNDING: "round",
    };
    mockAccounting.findSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    mockAccounting.resolveSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    mockTx.journalEntry.create.mockResolvedValueOnce({ id: "jrn-partial" });

    await service.create("biz-1", "br-1", {
      ...baseDto,
      additionalCharges: 100,
      additionalChargeLines: [{ type: "Freight", name: "Freight", amount: 100, gstRate: 0 }],
      payments: [{ amount: 500, mode: PaymentMode.CASH }],
    });

    expect(mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
    const partialLines = mockTx.journalLine.createMany.mock.calls[0][0].data;
    expect(partialLines).toEqual([
      expect.objectContaining({ accountId: "ar", debit: 1280, credit: 0 }),
      expect.objectContaining({ accountId: "sales", debit: 0, credit: 1000 }),
      expect.objectContaining({ accountId: "freight", debit: 0, credit: 100 }),
      expect.objectContaining({ accountId: "cgst", debit: 0, credit: 90 }),
      expect.objectContaining({ accountId: "sgst", debit: 0, credit: 90 }),
    ]);
    expect(mockAccounting.createBalancedJournal).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        sourceType: "CUSTOMER_RECEIPT",
        lines: expect.arrayContaining([
          expect.objectContaining({ accountId: "cash", debit: 500, credit: 0 }),
          expect.objectContaining({ accountId: "ar", debit: 0, credit: 500 }),
        ]),
      }),
    );

    const returnHarness = createHarness();
    returnHarness.mockAccounting.findSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    returnHarness.mockAccounting.resolveSystemAccount.mockImplementation(async (_tx: any, _businessId: string, key: string) => ({ id: accounts[key] || key }));
    returnHarness.mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "orig-1",
      grandTotal: 1298,
      invoiceType: InvoiceType.TAX_INVOICE,
    });
    returnHarness.mockTx.salesInvoice.findUnique.mockResolvedValueOnce({
      id: "orig-1",
      documentStatus: DocumentStatus.POSTED,
      grandTotal: 1298,
    });
    returnHarness.mockPrisma.salesInvoiceItem.findMany.mockResolvedValueOnce([
      { variantId: "var-1", quantity: 1, unitPrice: 1000, discountAmount: 0, gstRate: 18, taxableValue: 1000, totalAmount: 1180 },
    ]);
    returnHarness.mockTx.salesInvoiceItem.findMany.mockResolvedValueOnce([
      { variantId: "var-1", quantity: 1, unitPrice: 1000, discountAmount: 0, gstRate: 18, taxableValue: 1000, totalAmount: 1180 },
    ]);

    await returnHarness.service.create("biz-1", "br-1", {
      ...baseDto,
      invoiceType: InvoiceType.SALES_RETURN,
      relatedInvoiceId: "orig-1",
      additionalCharges: 100,
      additionalChargeLines: [{ type: "Freight", name: "Freight", amount: 100, gstRate: 18 }],
    });

    expect(returnHarness.mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
    const returnLines = returnHarness.mockTx.journalLine.createMany.mock.calls[0][0].data;
    expect(returnLines).toEqual([
      expect.objectContaining({ accountId: "ar", debit: 0, credit: 1298 }),
      expect.objectContaining({ accountId: "SALES_RETURN", debit: 1000, credit: 0 }),
      expect.objectContaining({ accountId: "freight", debit: 100, credit: 0, notes: "Freight Charges reversal" }),
      expect.objectContaining({ accountId: "cgst", debit: 99, credit: 0 }),
      expect.objectContaining({ accountId: "sgst", debit: 99, credit: 0 }),
    ]);
  });

  it("16. audits separate legacy freight journals in dry-run mode without mutating historical records", async () => {
    const { service, mockPrisma, mockAccounting } = createHarness();
    mockPrisma.journalEntry = {
      findMany: jest.fn().mockResolvedValue([
        {
          id: "jrn-frt-1",
          entryNumber: "JRN-TI-1001-FREIGHT",
          reference: "TI-1001",
          sourceType: "SALES_FREIGHT",
          sourceId: "inv-1",
          lines: [{ debit: 118, credit: 0 }],
        },
      ]),
    };
    mockPrisma.salesInvoice.findMany.mockResolvedValueOnce([
      {
        id: "inv-1",
        invoiceNumber: "TI-1001",
        documentStatus: DocumentStatus.POSTED,
        journalEntryId: "jrn-main-1",
        journalEntry: { id: "jrn-main-1", entryNumber: "JRN-TI-1001", lines: [] },
      },
    ]);

    const result = await service.consolidateSeparateSalesFreightJournals("biz-1");

    expect(result).toEqual({
      dryRun: true,
      consolidatedCount: 0,
      candidates: [
        expect.objectContaining({
          invoiceId: "inv-1",
          invoiceNumber: "TI-1001",
          mainJournalId: "jrn-main-1",
          freightJournalId: "jrn-frt-1",
          freightEntryNumber: "JRN-TI-1001-FREIGHT",
          freightJournalDebitTotal: 118,
        }),
      ],
    });
    expect(mockAccounting.reverseJournal).not.toHaveBeenCalled();
  });

  it("17. posts perpetual COGS and Inventory reduction using item cost and reverses COGS on return", async () => {
    const saleHarness = createHarness();
    const accounts: Record<string, string> = {
      AR_CONTROL: "ar",
      SALES_REVENUE: "sales",
      OUTPUT_CGST: "cgst",
      OUTPUT_SGST: "sgst",
      COGS: "cogs",
      INVENTORY: "inventory",
    };
    saleHarness.mockAccounting.resolveSystemAccount.mockImplementation(async (_tx: any, _biz: string, key: string) => ({
      id: accounts[key] || "other",
    }));
    saleHarness.mockAccounting.findSystemAccount.mockImplementation(async (_tx: any, _biz: string, key: string) => ({
      id: accounts[key] || "other",
    }));
    saleHarness.mockPrisma.productVariant.findMany.mockResolvedValueOnce([
      { id: "var-1", isTaxInclusive: false, purchasePrice: 350 },
    ]);
    saleHarness.mockTx.stockBalance.findUnique.mockResolvedValueOnce({
      id: "sb-1",
      quantity: 10,
      averageCost: 400,
    });

    await saleHarness.service.create("biz-1", "br-1", {
      ...baseDto,
      items: [{ variantId: "var-1", quantity: 2, unitPrice: 1000, gstRate: 18 }],
    });

    const saleLines = saleHarness.mockTx.journalLine.createMany.mock.calls[0][0].data;
    expect(saleLines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountId: "cogs", debit: 800, credit: 0, notes: "Cost of goods sold" }),
        expect.objectContaining({ accountId: "inventory", debit: 0, credit: 800, notes: "Inventory reduction on sale" }),
      ]),
    );
    expect(saleHarness.mockTx.stockMovement.create).toHaveBeenCalledTimes(1);
    expect(saleHarness.mockTx.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ unitCost: 400, totalCost: 800 }),
      }),
    );

    const returnHarness = createHarness();
    returnHarness.mockAccounting.resolveSystemAccount.mockImplementation(async (_tx: any, _biz: string, key: string) => ({
      id: accounts[key] || "other",
    }));
    returnHarness.mockAccounting.findSystemAccount.mockImplementation(async (_tx: any, _biz: string, key: string) => ({
      id: accounts[key] || "other",
    }));
    returnHarness.mockPrisma.productVariant.findMany.mockResolvedValueOnce([
      { id: "var-1", isTaxInclusive: false, purchasePrice: 400 },
    ]);
    returnHarness.mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "orig-1",
      invoiceType: InvoiceType.TAX_INVOICE,
      grandTotal: 2360,
    });
    returnHarness.mockTx.salesInvoice.findUnique.mockResolvedValueOnce({
      id: "orig-1",
      documentStatus: DocumentStatus.POSTED,
      grandTotal: 2360,
    });
    returnHarness.mockPrisma.salesInvoiceItem.findMany.mockResolvedValueOnce([
      { variantId: "var-1", quantity: 2, unitPrice: 1000, discountAmount: 0, gstRate: 18, taxableValue: 2000, totalAmount: 2360 },
    ]);
    returnHarness.mockTx.salesInvoiceItem.findMany.mockResolvedValueOnce([
      { variantId: "var-1", quantity: 2, unitPrice: 1000, discountAmount: 0, gstRate: 18, taxableValue: 2000, totalAmount: 2360 },
    ]);
    returnHarness.mockTx.stockBalance.findUnique.mockResolvedValueOnce({
      id: "sb-1",
      quantity: 8,
      averageCost: 400,
    });

    await returnHarness.service.create("biz-1", "br-1", {
      ...baseDto,
      invoiceType: InvoiceType.SALES_RETURN,
      relatedInvoiceId: "orig-1",
      items: [{ variantId: "var-1", quantity: 1, unitPrice: 1000, gstRate: 18 }],
    });

    const returnLines = returnHarness.mockTx.journalLine.createMany.mock.calls[0][0].data;
    expect(returnLines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountId: "cogs", debit: 0, credit: 400, notes: "COGS reversal on sales return" }),
        expect.objectContaining({ accountId: "inventory", debit: 400, credit: 0, notes: "Inventory restocked on sales return" }),
      ]),
    );
  });
});
