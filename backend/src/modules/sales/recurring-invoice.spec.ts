import { BadRequestException, NotFoundException } from "@nestjs/common";
import {
  DocumentStatus,
  InvoiceType,
  RecurrenceFrequency,
} from "@nirvagam/shared";
import { SalesService, computeNextRecurrenceDate } from "./sales.service";

describe("Recurring Invoice Workflow", () => {
  const createHarness = () => {
    const mockTx: any = {
      documentSequence: {
        upsert: jest.fn().mockResolvedValue({
          prefix: "TI-",
          nextNumber: 1002,
          padding: 4,
          suffix: "",
        }),
      },
      salesInvoice: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: data.invoiceType === InvoiceType.RECURRING_INVOICE ? "rec-1" : "inv-gen-1",
          ...data,
        })),
        update: jest.fn().mockImplementation(async ({ where, data }) => ({
          id: where.id,
          ...data,
        })),
        findUniqueOrThrow: jest.fn().mockImplementation(async ({ where }) => ({
          id: where.id,
          invoiceNumber: "TI-1001",
          invoiceType: InvoiceType.TAX_INVOICE,
          documentStatus: DocumentStatus.POSTED,
        })),
      },
      salesInvoiceItem: {
        create: jest.fn().mockResolvedValue({ id: "item-1" }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      journalEntry: {
        create: jest.fn().mockResolvedValue({ id: "jrn-1" }),
        update: jest.fn().mockResolvedValue({ id: "jrn-1" }),
      },
      journalLine: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      stockBalance: {
        findUnique: jest.fn().mockResolvedValue({ id: "sb-1", quantity: 25 }),
        update: jest.fn().mockResolvedValue({ id: "sb-1" }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      stockMovement: {
        create: jest.fn().mockResolvedValue({ id: "sm-1" }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: "audit-1" }),
      },
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({ id: "coa-1", group: "INCOME" }),
      },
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
      billingStateCode: "27",
      shippingStateCode: "27",
      creditPeriodDays: 15,
      isActive: true,
    };

    const mockPrisma: any = {
      branch: { findFirst: jest.fn().mockResolvedValue(branchObj) },
      customer: {
        findFirst: jest.fn().mockResolvedValue(customerObj),
        findUnique: jest.fn().mockResolvedValue(customerObj),
      },
      productVariant: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "var-1",
            isTaxInclusive: false,
            purchasePrice: 400,
            product: { isTaxInclusive: false, unit: { decimalPlaces: 0 } },
          },
        ]),
      },
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({ id: "coa-1", group: "INCOME" }),
      },
      salesInvoice: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: "audit-1" }),
      },
      $transaction: jest.fn().mockImplementation(async (cb) => cb(mockTx)),
    };

    const mockAccounting: any = {
      findSystemAccount: jest.fn().mockResolvedValue({ id: "acc-1" }),
      resolveSystemAccount: jest.fn().mockResolvedValue({ id: "acc-1" }),
      resolveSettlementAccount: jest.fn().mockResolvedValue({ id: "acc-settlement" }),
      createBalancedJournal: jest.fn().mockResolvedValue({ id: "jrn-1" }),
      reverseJournal: jest.fn().mockResolvedValue({ id: "jrn-rev-1" }),
    };

    const service = new SalesService(mockPrisma, mockAccounting);
    return { service, mockPrisma, mockTx, mockAccounting, branchObj, customerObj };
  };

  it("creates a recurring invoice template as DRAFT without posting accounting or stock", async () => {
    const { service, mockTx, mockAccounting } = createHarness();

    await service.create("biz-1", "br-1", {
      customerId: "cust-1",
      invoiceType: InvoiceType.RECURRING_INVOICE,
      invoiceDate: "2026-12-01T00:00:00.000Z",
      billingAddress: "Mumbai HQ",
      deliveryMetadata: { placeOfSupplyCode: "27" },
      items: [
        {
          variantId: "var-1",
          description: "Monthly Retainer",
          quantity: 2,
          unitPrice: 500,
          gstRate: 18,
          discountAmount: 0,
        },
      ],
    });

    const createCall = mockTx.salesInvoice.create.mock.calls[0][0].data;
    expect(createCall.invoiceType).toBe(InvoiceType.RECURRING_INVOICE);
    expect(createCall.documentStatus).toBe(DocumentStatus.DRAFT);
    expect(createCall.isRecurringActive).toBe(true);
    expect(createCall.recurrenceFrequency).toBe(RecurrenceFrequency.MONTHLY);
    expect(createCall.deliveryMetadata).toEqual(
      expect.objectContaining({
        placeOfSupplyCode: "27",
        generatedCount: 0,
        nextRunDate: "2026-12-01T00:00:00.000Z",
      }),
    );
    expect(mockTx.journalEntry.create).not.toHaveBeenCalled();
    expect(mockTx.stockMovement.create).not.toHaveBeenCalled();
  });

  it("generates a TAX_INVOICE from a recurring template preserving billingAddress, placeOfSupplyCode, and item description, and updates schedule metadata", async () => {
    const { service, mockPrisma, mockTx, mockAccounting } = createHarness();

    mockPrisma.salesInvoice.findFirst.mockResolvedValue({
      id: "rec-1",
      branchId: "br-1",
      customerId: "cust-1",
      incomeAccountId: null,
      invoiceType: InvoiceType.RECURRING_INVOICE,
      invoiceNumber: "RECURRINGINVOICE-1001",
      recurrenceFrequency: RecurrenceFrequency.QUARTERLY,
      isRecurringActive: true,
      documentStatus: DocumentStatus.DRAFT,
      billingAddress: "42 Marine Drive, Mumbai",
      pricesIncludeTax: false,
      discountAmount: 0,
      additionalCharges: 100,
      additionalChargeLines: [
        { type: "Freight", name: "Courier", amount: 100, gstRate: 18 },
      ],
      deliveryMetadata: { placeOfSupplyCode: "27", generatedCount: 2 },
      notes: "Quarterly support",
      terms: "Net 15",
      customer: { id: "cust-1", creditPeriodDays: 15 },
      branch: {
        id: "br-1",
        businessId: "biz-1",
        business: { id: "biz-1", tenantId: "ten-1" },
      },
      items: [
        {
          variantId: "var-1",
          description: "Quarterly Retainer",
          unitName: "PCS",
          quantity: 1,
          unitPrice: 1000,
          gstRate: 18,
          discountAmount: 0,
        },
      ],
    });

    const result = await service.generateRecurringInvoice("biz-1", "br-1", "rec-1");

    expect(result.invoiceNumber).toBe("TI-1001");
    const createdInvoiceData = mockTx.salesInvoice.create.mock.calls[0][0].data;
    expect(createdInvoiceData.invoiceType).toBe(InvoiceType.TAX_INVOICE);
    expect(createdInvoiceData.billingAddress).toBe("42 Marine Drive, Mumbai");
    expect(createdInvoiceData.deliveryMetadata).toEqual(
      expect.objectContaining({
        placeOfSupplyCode: "27",
        generatedFromRecurringId: "rec-1",
        generatedFromRecurringNumber: "RECURRINGINVOICE-1001",
      }),
    );
    expect(mockTx.salesInvoiceItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          description: "Quarterly Retainer",
        }),
      }),
    );
    expect(mockTx.journalEntry.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.salesInvoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "rec-1" },
        data: {
          deliveryMetadata: expect.objectContaining({
            generatedCount: 3,
            lastGeneratedInvoiceNumber: "TI-1001",
            nextRunDate: expect.any(String),
          }),
        },
      }),
    );
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "GENERATE_RECURRING_INVOICE",
          entityId: "rec-1",
        }),
      }),
    );
  });

  it("blocks generateRecurringInvoice when template is inactive or missing", async () => {
    const { service, mockPrisma } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.generateRecurringInvoice("biz-1", "br-1", "missing"),
    ).rejects.toThrow(NotFoundException);

    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "rec-1",
      isRecurringActive: false,
      customer: { creditPeriodDays: 15 },
      items: [],
    });
    await expect(
      service.generateRecurringInvoice("biz-1", "br-1", "rec-1"),
    ).rejects.toThrow(BadRequestException);
  });

  it("blocks toggling a cancelled recurring template and allows toggling active templates", async () => {
    const { service, mockPrisma, mockTx } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "rec-1",
      documentStatus: DocumentStatus.CANCELLED,
      isRecurringActive: false,
      branch: { businessId: "biz-1", business: { tenantId: "ten-1" } },
    });
    await expect(
      service.toggleRecurringActive("biz-1", "br-1", "rec-1", true, "user-1"),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.salesInvoice.findFirst.mockResolvedValueOnce({
      id: "rec-1",
      invoiceType: InvoiceType.RECURRING_INVOICE,
      documentStatus: DocumentStatus.DRAFT,
      isRecurringActive: true,
      branch: { businessId: "biz-1", business: { tenantId: "ten-1" } },
    });
    await service.toggleRecurringActive("biz-1", "br-1", "rec-1", false, "user-1");
    expect(mockTx.salesInvoice.update).toHaveBeenCalledWith({
      where: { id: "rec-1" },
      data: { isRecurringActive: false },
    });
  });

  it("updates recurrenceFrequency in updateDraft for recurring templates", async () => {
    const { service, mockPrisma, mockTx } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValue({
      id: "rec-1",
      branchId: "br-1",
      customerId: "cust-1",
      invoiceType: InvoiceType.RECURRING_INVOICE,
      recurrenceFrequency: RecurrenceFrequency.MONTHLY,
      documentStatus: DocumentStatus.DRAFT,
      invoiceDate: new Date("2026-12-01"),
      dueDate: new Date("2026-12-31"),
      billingAddress: "Old address",
      notes: "",
      terms: "",
      branch: {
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
      },
    });

    await service.updateDraft(
      "biz-1",
      "br-1",
      "rec-1",
      {
        customerId: "cust-1",
        invoiceType: InvoiceType.RECURRING_INVOICE,
        recurrenceFrequency: RecurrenceFrequency.WEEKLY,
        items: [
          {
            variantId: "var-1",
            quantity: 1,
            unitPrice: 500,
            gstRate: 18,
          },
        ],
      },
      "user-1",
    );

    expect(mockTx.salesInvoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recurrenceFrequency: RecurrenceFrequency.WEEKLY,
        }),
      }),
    );
  });

  it("blocks issueDraftDocument on a RECURRING_INVOICE template", async () => {
    const { service, mockPrisma } = createHarness();
    mockPrisma.salesInvoice.findFirst.mockResolvedValue({
      id: "rec-1",
      invoiceType: InvoiceType.RECURRING_INVOICE,
      documentStatus: DocumentStatus.DRAFT,
      items: [],
      branch: { business: {} },
    });

    await expect(
      service.issueDraftDocument("biz-1", "br-1", "rec-1", "user-1"),
    ).rejects.toThrow(BadRequestException);
  });

  it("computes nextRunDate accurately for all recurrence frequencies including month-end clamping", () => {
    expect(
      computeNextRecurrenceDate(
        new Date("2026-12-01T00:00:00.000Z"),
        RecurrenceFrequency.WEEKLY,
      ).toISOString(),
    ).toBe("2026-12-08T00:00:00.000Z");

    expect(
      computeNextRecurrenceDate(
        new Date("2026-01-31T00:00:00.000Z"),
        RecurrenceFrequency.MONTHLY,
      ).toISOString(),
    ).toBe("2026-02-28T00:00:00.000Z");

    expect(
      computeNextRecurrenceDate(
        new Date("2026-11-30T00:00:00.000Z"),
        RecurrenceFrequency.QUARTERLY,
      ).toISOString(),
    ).toBe("2027-02-28T00:00:00.000Z");

    expect(
      computeNextRecurrenceDate(
        new Date("2024-02-29T00:00:00.000Z"),
        RecurrenceFrequency.YEARLY,
      ).toISOString(),
    ).toBe("2025-02-28T00:00:00.000Z");
  });
});
