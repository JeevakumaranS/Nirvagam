import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AccountingService } from "../accounting/accounting.service";
import {
  CreateInvoiceDto,
  CreateInvoicePaymentDto,
  ConvertProformaDto,
  AcknowledgeDeliveryDto,
  SettleCreditNoteDto,
} from "./dto/create-invoice.dto";
import {
  PaginationParams,
  StockMovementType,
  DocumentStatus,
  PaymentStatus,
  InvoiceType,
  DebitNoteReasonCode,
  SalesReturnReasonCode,
  SalesReturnItemCondition,
  SalesReturnSettlementMethod,
  PaymentMode,
  RecurrenceFrequency,
  calculateGstInvoice,
  computeRoundOff,
  getGstCreditNoteDeadline,
  roundQuantity,
  validateUnitQuantity,
  validateCreditNoteRemainingQuantity,
} from "@nirvagam/shared";

const DRAFT_DOCUMENT_TYPES = new Set<string>([
  InvoiceType.QUOTATION,
  InvoiceType.ESTIMATE,
  InvoiceType.PROFORMA,
  InvoiceType.SALES_ORDER,
  InvoiceType.RECURRING_INVOICE,
]);

const PAYMENT_TRACKING_DOCUMENT_TYPES = new Set<string>([
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.NON_GST,
  InvoiceType.POS_RECEIPT,
  InvoiceType.DEBIT_NOTE,
]);

const ACCOUNTING_DOCUMENT_TYPES = new Set<string>([
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.NON_GST,
  InvoiceType.POS_RECEIPT,
  InvoiceType.CREDIT_NOTE,
  InvoiceType.SALES_RETURN,
  InvoiceType.DEBIT_NOTE,
]);

const ALLOWED_SALES_GST_RATES = new Set([0, 0.1, 0.25, 3, 5, 12, 18, 28]);

const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export const computeNextRecurrenceDate = (
  fromDate: Date,
  frequency?: RecurrenceFrequency | string | null,
): Date => {
  const next = new Date(fromDate.getTime());
  const freq = String(frequency || RecurrenceFrequency.MONTHLY).toUpperCase();
  if (freq === RecurrenceFrequency.WEEKLY) {
    next.setUTCDate(next.getUTCDate() + 7);
    return next;
  }
  if (freq === RecurrenceFrequency.QUARTERLY) {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + 3);
    const maxDay = new Date(
      Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
    ).getUTCDate();
    next.setUTCDate(Math.min(day, maxDay));
    return next;
  }
  if (freq === RecurrenceFrequency.YEARLY) {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCFullYear(next.getUTCFullYear() + 1);
    const maxDay = new Date(
      Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
    ).getUTCDate();
    next.setUTCDate(Math.min(day, maxDay));
    return next;
  }
  // MONTHLY default
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const maxDay = new Date(
    Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
  ).getUTCDate();
  next.setUTCDate(Math.min(day, maxDay));
  return next;
};

const normalizeSalesReturnReason = (
  raw?: unknown,
): SalesReturnReasonCode | undefined => {
  const v = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[\s/-]+/g, "_");
  if (v === "DAMAGED_DEFECTIVE" || v === "DAMAGED" || v === "DEFECTIVE") {
    return SalesReturnReasonCode.DAMAGED_DEFECTIVE;
  }
  if (v === "WRONG_ITEM_SUPPLIED" || v === "WRONG_ITEM") {
    return SalesReturnReasonCode.WRONG_ITEM_SUPPLIED;
  }
  if (v === "QUALITY_ISSUE") return SalesReturnReasonCode.QUALITY_ISSUE;
  if (v === "EXCESS_SUPPLY") return SalesReturnReasonCode.EXCESS_SUPPLY;
  if (v === "CUSTOMER_CANCELLED") return SalesReturnReasonCode.CUSTOMER_CANCELLED;
  if (v === "OTHER") return SalesReturnReasonCode.OTHER;
  return undefined;
};

const normalizeSalesReturnSettlement = (
  raw?: unknown,
): SalesReturnSettlementMethod | undefined => {
  const v = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (v === "CREDIT_TO_ACCOUNT" || v === "ADJUST_OUTSTANDING") {
    return SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT;
  }
  if (v === "REFUND_BANK" || v === "BANK_REFUND") {
    return SalesReturnSettlementMethod.REFUND_BANK;
  }
  if (v === "REFUND_CASH" || v === "CASH_REFUND") {
    return SalesReturnSettlementMethod.REFUND_CASH;
  }
  if (v === "KEEP_AS_CUSTOMER_CREDIT" || v === "CREDIT_BALANCE") {
    return SalesReturnSettlementMethod.KEEP_AS_CUSTOMER_CREDIT;
  }
  return undefined;
};

const normalizeDebitNoteReason = (raw?: unknown): DebitNoteReasonCode | undefined => {
  const v = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (v === "PRICE_INCREASE" || v === "PRICE_DIFFERENCE") {
    return DebitNoteReasonCode.PRICE_INCREASE;
  }
  if (v === "ADDITIONAL_CHARGES") {
    return DebitNoteReasonCode.ADDITIONAL_CHARGES;
  }
  if (v === "QUANTITY_SHORTFALL" || v === "QUANTITY_SHORTFALL_BILLED") {
    return DebitNoteReasonCode.QUANTITY_SHORTFALL;
  }
  if (v === "TAX_RATE_CORRECTION") {
    return DebitNoteReasonCode.TAX_RATE_CORRECTION;
  }
  if (v === "OTHER") {
    return DebitNoteReasonCode.OTHER;
  }
  return undefined;
};

const resolveSalesInventoryUnitCost = (
  balance: { averageCost?: unknown } | null | undefined,
  fallbackPurchasePrice?: unknown,
) => {
  const avgCost = Number(balance?.averageCost || 0);
  const variantCost = Number(fallbackPurchasePrice || 0);
  return avgCost > 0 ? avgCost : Math.max(0, variantCost);
};

/**
 * Sales freight / extra charges are billed to the customer and posted on a
 * separate Freight Charges line so they never mix into product sales
 * revenue while their GST is posted into Output CGST/SGST/IGST.
 */
const getSalesChargeBreakdown = (
  invoiceType: string,
  additionalCharges: number,
  additionalChargeLines?: Array<{ amount?: number; gstRate?: number }>,
  options: { isInterState?: boolean; sellerRegisteredForGst?: boolean } = {},
) => {
  const isGstChargeDocument =
    options.sellerRegisteredForGst !== false &&
    invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
    invoiceType !== InvoiceType.NON_GST;
  const isInterState = Boolean(options.isInterState);
  let taxableChargeBase = 0;
  let chargeCgst = 0;
  let chargeSgst = 0;
  let chargeIgst = 0;

  if (isGstChargeDocument) {
    for (const charge of additionalChargeLines || []) {
      const amount = roundMoney(Math.max(0, Number(charge.amount || 0)));
      const rate = Math.max(0, Number(charge.gstRate || 0));
      if (amount <= 0 || rate <= 0) continue;

      const taxAmount = roundMoney((amount * rate) / 100);
      taxableChargeBase += amount;
      if (isInterState) {
        chargeIgst += taxAmount;
      } else {
        const cgst = roundMoney(taxAmount / 2);
        chargeCgst += cgst;
        chargeSgst += roundMoney(taxAmount - cgst);
      }
    }
  }

  const freightChargeBase = roundMoney(Math.max(0, Number(additionalCharges || 0)));
  const freightCgst = roundMoney(chargeCgst);
  const freightSgst = roundMoney(chargeSgst);
  const freightIgst = roundMoney(chargeIgst);
  const freightTotalTax = roundMoney(freightCgst + freightSgst + freightIgst);

  return {
    freightChargeBase,
    taxableChargeBase: roundMoney(taxableChargeBase),
    freightCgst,
    freightSgst,
    freightIgst,
    freightTotalTax,
    freightGrossTotal: roundMoney(freightChargeBase + freightTotalTax),
  };
};

const STOCK_OUT_DOCUMENT_TYPES = new Set<string>([
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.NON_GST,
  InvoiceType.POS_RECEIPT,
  InvoiceType.DELIVERY_CHALLAN,
]);

const STOCK_IN_DOCUMENT_TYPES = new Set<string>([
  InvoiceType.SALES_RETURN,
  InvoiceType.CREDIT_NOTE,
]);

const isPastDue = (dueDate: Date, now = new Date()) =>
  Date.UTC(
    dueDate.getUTCFullYear(),
    dueDate.getUTCMonth(),
    dueDate.getUTCDate(),
  ) < Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

const calculatePaymentStatus = (
  invoiceType: string,
  documentStatus: DocumentStatus | string,
  grandTotal: number,
  paidAmount: number,
): PaymentStatus | null => {
  if (
    documentStatus !== DocumentStatus.POSTED ||
    !PAYMENT_TRACKING_DOCUMENT_TYPES.has(invoiceType)
  ) {
    return null;
  }
  if (paidAmount >= grandTotal - 0.005) return PaymentStatus.PAID;
  if (paidAmount > 0.005) return PaymentStatus.PARTIALLY_PAID;
  return PaymentStatus.UNPAID;
};

const roundMoney2 = (v: number) =>
  Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

const extractCreditNoteSettlementSummary = (
  grandTotal: number,
  deliveryMetadata: unknown,
  settledAmount?: unknown,
  settlementStatus?: unknown,
) => {
  const meta =
    deliveryMetadata && typeof deliveryMetadata === "object"
      ? (deliveryMetadata as Record<string, any>)
      : {};
  const creditAmount = roundMoney2(Math.abs(grandTotal));
  const refundedAmount = roundMoney2(
    Math.max(0, Number(meta.refundedAmount ?? meta.refundAmount ?? 0)),
  );
  const adjustedAmount = roundMoney2(
    Math.max(0, Number(meta.adjustedAmount ?? 0)),
  );
  const customerCreditAmount = roundMoney2(
    Math.max(0, Number(meta.customerCreditAmount ?? 0)),
  );
  const dbSettled = roundMoney2(Math.max(0, Number(settledAmount || 0)));
  const trackedSum = roundMoney2(
    refundedAmount + adjustedAmount + customerCreditAmount,
  );
  const totalSettled = Math.max(dbSettled, trackedSum);
  const remainingCredit = roundMoney2(Math.max(0, creditAmount - totalSettled));

  let status = "REFUND_PENDING";
  if (creditAmount > 0 && remainingCredit <= 0.005) {
    if (
      refundedAmount > 0.005 &&
      adjustedAmount <= 0.005 &&
      customerCreditAmount <= 0.005
    ) {
      status = "REFUNDED";
    } else if (
      adjustedAmount > 0.005 ||
      meta.adjustAgainstFutureInvoice ||
      meta.settlementMethod === "Adjust Against Future Invoice"
    ) {
      status = "ADJUSTED";
    } else if (
      customerCreditAmount > 0.005 ||
      settlementStatus === "UNAPPLIED" ||
      settlementStatus === "CREDIT_BALANCE"
    ) {
      status = "CUSTOMER_CREDIT";
    } else {
      status = "REFUNDED";
    }
  } else if (totalSettled > 0.005 && remainingCredit > 0.005) {
    status = "PARTIALLY_SETTLED";
  }

  return {
    creditAmount,
    refundedAmount,
    adjustedAmount,
    customerCreditAmount,
    totalSettled,
    remainingCredit,
    status,
    history: Array.isArray(meta.settlementHistory) ? meta.settlementHistory : [],
  };
};

const computeCreditNoteSettlementStatus = (
  grandTotal: number,
  deliveryMetadata: unknown,
  settledAmount?: unknown,
  settlementStatus?: unknown,
) => {
  return extractCreditNoteSettlementSummary(
    grandTotal,
    deliveryMetadata,
    settledAmount,
    settlementStatus,
  ).status;
};

const enrichInvoiceStatuses = <T extends Record<string, any>>(
  invoice: T,
  now = new Date(),
) => {
  const isPaymentDoc = PAYMENT_TRACKING_DOCUMENT_TYPES.has(invoice.invoiceType);
  const grandTotal = Number(invoice.grandTotal || 0);
  const paidAmount = Number(invoice.paidAmount || 0);
  const outstandingAmount = isPaymentDoc
    ? Math.max(0, Number((grandTotal - paidAmount).toFixed(2)))
    : 0;
  const paymentStatus = calculatePaymentStatus(
    invoice.invoiceType,
    invoice.documentStatus,
    grandTotal,
    paidAmount,
  );
  const isOverdue =
    invoice.documentStatus === DocumentStatus.POSTED &&
    isPaymentDoc &&
    outstandingAmount > 0.005 &&
    isPastDue(new Date(invoice.dueDate), now);
  const isCreditNoteType =
    invoice.invoiceType === InvoiceType.CREDIT_NOTE ||
    invoice.invoiceType === InvoiceType.SALES_RETURN;
  const creditNoteSummary =
    isCreditNoteType && invoice.documentStatus === DocumentStatus.POSTED
      ? extractCreditNoteSettlementSummary(
          grandTotal,
          invoice.deliveryMetadata,
          invoice.settledAmount,
          invoice.settlementStatus,
        )
      : null;
  const creditNoteSettlementStatus = creditNoteSummary?.status ?? null;

  return {
    ...invoice,
    documentStatus: invoice.documentStatus,
    paymentStatus,
    outstandingAmount,
    isOverdue,
    creditNoteSettlementStatus,
    ...(creditNoteSummary
      ? { creditNoteSettlementSummary: creditNoteSummary }
      : {}),
  };
};

@Injectable()
export class SalesService {
  constructor(
    private prisma: PrismaService,
    private readonly accounting: AccountingService,
  ) {}

  async getTaxContext(businessId: string, branchId?: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { businessId, ...(branchId ? { id: branchId } : {}) },
      include: {
        business: {
          select: {
            legalName: true,
            tradeName: true,
            phone: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            state: true,
            pincode: true,
            taxSettings: true,
            gstRegistrations: { select: { id: true, gstin: true } },
            branches: {
              where: { isActive: true },
              select: { id: true, gstin: true },
              orderBy: { isHeadOffice: "desc" },
            },
          },
        },
      },
      orderBy: { isHeadOffice: "desc" },
    });
    if (!branch) {
      throw new NotFoundException("Business branch not found");
    }

    const sharedBranchGstin =
      branch.business.branches.find((b) => Boolean(b.gstin?.trim()))?.gstin || "";
    const resolvedGstin =
      branch.gstin?.trim() ||
      branch.business.gstRegistrations[0]?.gstin ||
      sharedBranchGstin ||
      "";
    const taxSettings = (branch.business.taxSettings || {}) as Record<string, any>;
    const tradeName =
      branch.business.tradeName?.trim() ||
      branch.business.legalName?.trim() ||
      branch.name;
    const phone =
      branch.phone?.trim() || branch.business.phone?.trim() || "";
    const branchAddr = [
      branch.addressLine1,
      branch.addressLine2,
      branch.city,
      branch.state,
      branch.pincode,
    ]
      .filter((part) => Boolean(part?.trim()))
      .join(", ");
    const businessAddr = [
      branch.business.addressLine1,
      branch.business.addressLine2,
      branch.business.city,
      branch.business.state,
      branch.business.pincode,
    ]
      .filter((part) => Boolean(part?.trim()))
      .join(", ");

    return {
      branchId: branch.id,
      branchName: branch.name,
      stateCode: branch.stateCode,
      registered: Boolean(
        resolvedGstin ||
          branch.business.gstRegistrations.length ||
          taxSettings.gstRegistered,
      ),
      tradeName,
      businessName: tradeName,
      phone,
      gstin: resolvedGstin,
      address: branchAddr || businessAddr,
    };
  }

  async findAll(
    businessId: string,
    branchId: string | undefined,
    params: PaginationParams & { shiftId?: string; invoiceType?: string; invoiceTypes?: string[] },
  ) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const skip = (page - 1) * limit;

    const where: any = {
      ...(branchId ? { branchId } : { branch: { businessId } }),
      ...(params.shiftId && {
        deliveryMetadata: {
          path: ["shiftId"],
          equals: params.shiftId,
        },
      }),
      ...(params.invoiceType ? { invoiceType: params.invoiceType } : {}),
      ...(params.invoiceTypes?.length ? { invoiceType: { in: params.invoiceTypes } } : {}),
      ...(params.search && {
        OR: [
          { invoiceNumber: { contains: params.search, mode: "insensitive" } },
          {
            customer: {
              name: { contains: params.search, mode: "insensitive" },
            },
          },
        ],
      }),
    };

    const [total, invoices] = await Promise.all([
      this.prisma.salesInvoice.count({ where }),
      this.prisma.salesInvoice.findMany({
        where,
        skip,
        take: limit,
        include: {
          customer: true,
          branch: {
            include: {
              business: {
                include: {
                  gstRegistrations: { select: { id: true, gstin: true } },
                },
              },
            },
          },
          adjustments: {
            where: { documentStatus: { not: DocumentStatus.CANCELLED } },
            select: {
              id: true,
              invoiceNumber: true,
              invoiceType: true,
              items: { select: { variantId: true, quantity: true } },
            },
          },
          items: {
            include: {
              variant: {
                include: { product: true },
              },
            },
          },
          allocations: {
            include: {
              payment: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const totalPages = Math.ceil(total / limit);
    const now = new Date();
    const invoicesWithPaymentStatus = invoices.map((invoice) =>
      enrichInvoiceStatuses(invoice, now),
    );

    return {
      data: invoicesWithPaymentStatus,
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  async findOne(id: string, businessId: string, branchId?: string) {
    const invoice = await this.prisma.salesInvoice.findFirst({
      where: {
        id,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: {
        customer: true,
        branch: { include: { business: true } },
        incomeAccount: { select: { id: true, code: true, name: true } },
        relatedInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            invoiceDate: true,
            grandTotal: true,
            paidAmount: true,
            paymentStatus: true,
          },
        },
        adjustments: {
          where: { documentStatus: { not: DocumentStatus.CANCELLED } },
          select: {
            id: true,
            invoiceNumber: true,
            invoiceType: true,
            items: { select: { variantId: true, quantity: true } },
          },
        },
        items: {
          include: {
            variant: {
              include: { product: { include: { unit: true } } },
            },
          },
        },
        journalEntry: {
          include: {
            lines: { include: { account: true } },
          },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException("Sales invoice not found");
    }

    return enrichInvoiceStatuses(invoice);
  }

  async create(
    businessId: string,
    branchId: string,
    dto: CreateInvoiceDto,
    _canUseManualInvoiceNumber = false,
  ) {
    const hasAdditionalCharges =
      (Array.isArray(dto.additionalChargeLines) &&
        dto.additionalChargeLines.length > 0) ||
      Number(dto.additionalCharges || 0) > 0;
    if (
      (!dto.items || dto.items.length === 0) &&
      !(dto.invoiceType === InvoiceType.DEBIT_NOTE && hasAdditionalCharges)
    ) {
      throw new BadRequestException("Invoice must contain at least one item");
    }
    if (!dto.customerId) {
      throw new BadRequestException("Customer is required for a sales invoice");
    }

    const [branch, customer] = await Promise.all([
      this.prisma.branch.findFirst({
        where: { businessId, ...(branchId ? { id: branchId } : {}) },
        include: {
          business: {
            select: {
              taxSettings: true,
              gstRegistrations: { select: { id: true } },
              branches: {
                where: { isActive: true },
                select: { id: true, gstin: true },
              },
            },
          },
        },
        orderBy: { isHeadOffice: "desc" },
      }),
      this.prisma.customer.findUnique({
        where: { id: dto.customerId },
      }),
    ]);

    if (
      !branch ||
      branch.businessId !== businessId ||
      !customer ||
      customer.businessId !== businessId
    ) {
      throw new NotFoundException("Branch or Customer not found");
    }
    const resolvedBranchId = branch.id;
    const variantIds = Array.from(
      new Set(dto.items.map((item) => item.variantId)),
    );
    const validVariants = await this.prisma.productVariant.findMany({
      where: {
        id: { in: variantIds },
        product: { businessId, branchId: resolvedBranchId } as any,
      },
      select: {
        id: true,
        isTaxInclusive: true,
        purchasePrice: true,
        product: {
          select: {
            isTaxInclusive: true,
            unit: { select: { decimalPlaces: true, quantityType: true } },
          },
        },
      },
    });
    if (validVariants.length !== variantIds.length) {
      throw new BadRequestException(
        "One or more selected products do not belong to this business",
      );
    }
    const variantUnitMap = new Map(
      validVariants.map((variant: any) => [variant.id, variant.product?.unit]),
    );
    const variantPurchasePriceMap = new Map(
      validVariants.map((variant: any) => [variant.id, Number(variant.purchasePrice || 0)]),
    );
    for (const item of dto.items) {
      const unit = variantUnitMap.get(item.variantId);
      if (unit) {
        const qtyErr = validateUnitQuantity(item.quantity, unit);
        if (qtyErr) throw new BadRequestException(qtyErr);
      }
    }
    const variantTaxInclusiveMap = new Map(
      validVariants.map((variant) => [
        variant.id,
        Boolean(variant.isTaxInclusive ?? variant.product.isTaxInclusive),
      ]),
    );

    const invoiceType = dto.invoiceType || InvoiceType.TAX_INVOICE;
    const isDraftDocument =
      invoiceType === InvoiceType.RECURRING_INVOICE || Boolean(dto.saveAsDraft);
    const isCreditDocument =
      invoiceType === InvoiceType.CREDIT_NOTE ||
      invoiceType === InvoiceType.SALES_RETURN;
    const shouldPostAccounting =
      !isDraftDocument && ACCOUNTING_DOCUMENT_TYPES.has(invoiceType);
    const isDebitNote = invoiceType === InvoiceType.DEBIT_NOTE;
    const debitMetaInput = (dto.deliveryMetadata || {}) as Record<string, any>;
    const normalizedDebitReason = isDebitNote
      ? normalizeDebitNoteReason(
          dto.reasonCode || debitMetaInput?.debitNoteReason,
        )
      : undefined;
    if (isDebitNote && !normalizedDebitReason) {
      throw new BadRequestException(
        "A valid Debit Note reason is required (PRICE_INCREASE, ADDITIONAL_CHARGES, QUANTITY_SHORTFALL, TAX_RATE_CORRECTION, OTHER)",
      );
    }
    const debitRequiresOriginalInvoice =
      isDebitNote &&
      (normalizedDebitReason === DebitNoteReasonCode.PRICE_INCREASE ||
        normalizedDebitReason === DebitNoteReasonCode.QUANTITY_SHORTFALL ||
        normalizedDebitReason === DebitNoteReasonCode.TAX_RATE_CORRECTION);

    if (
      ([InvoiceType.CREDIT_NOTE, InvoiceType.SALES_RETURN].includes(
        invoiceType,
      ) ||
        debitRequiresOriginalInvoice) &&
      !dto.relatedInvoiceId
    ) {
      throw new BadRequestException(
        "Select the original invoice for this adjustment document",
      );
    }

    let relatedInvoice: {
      id: string;
      invoiceNumber?: string;
      grandTotal: unknown;
      paidAmount?: unknown;
      discountAmount?: unknown;
      taxableAmount?: unknown;
      additionalCharges?: unknown;
      placeOfSupplyCode?: string | null;
      customer?: { billingStateCode?: string | null; shippingStateCode?: string | null } | null;
      invoiceType: string;
      invoiceDate?: Date | string | null;
    } | null = null;
    if (dto.relatedInvoiceId) {
      const allowedRelatedTypes = [
        InvoiceType.CREDIT_NOTE,
        InvoiceType.DEBIT_NOTE,
        InvoiceType.SALES_RETURN,
      ].includes(invoiceType)
        ? [
            InvoiceType.TAX_INVOICE,
            InvoiceType.BILL_OF_SUPPLY,
            InvoiceType.NON_GST,
            InvoiceType.POS_RECEIPT,
          ]
        : [
            InvoiceType.QUOTATION,
            InvoiceType.ESTIMATE,
            InvoiceType.PROFORMA,
            InvoiceType.SALES_ORDER,
            InvoiceType.DELIVERY_CHALLAN,
          ];
      const isAdjustmentDoc = [
        InvoiceType.CREDIT_NOTE,
        InvoiceType.DEBIT_NOTE,
        InvoiceType.SALES_RETURN,
      ].includes(invoiceType);
      relatedInvoice = await this.prisma.salesInvoice.findFirst({
        where: {
          id: dto.relatedInvoiceId,
          customerId: customer.id,
          invoiceType: { in: allowedRelatedTypes },
          branchId,
          branch: { businessId },
          documentStatus: isAdjustmentDoc
            ? DocumentStatus.POSTED
            : { notIn: [DocumentStatus.CANCELLED] },
        },
        select: {
          id: true,
          invoiceNumber: true,
          grandTotal: true,
          paidAmount: true,
          discountAmount: true,
          taxableAmount: true,
          additionalCharges: true,
          invoiceType: true,
          invoiceDate: true,
          customer: {
            select: { billingStateCode: true, shippingStateCode: true },
          },
        },
      });
      if (!relatedInvoice) {
        throw new NotFoundException(
          isAdjustmentDoc
            ? "Original posted invoice was not found for this customer or is already cancelled/draft"
            : "Referenced document was not found or is not eligible",
        );
      }
    }

    const billedFromDeliveryChallan =
      [
        InvoiceType.TAX_INVOICE,
        InvoiceType.BILL_OF_SUPPLY,
        InvoiceType.NON_GST,
      ].includes(invoiceType) &&
      relatedInvoice?.invoiceType === InvoiceType.DELIVERY_CHALLAN;
    const stockTreatment =
      (dto.deliveryMetadata as Record<string, any> | undefined)
        ?.stockTreatment || "Restock";
    const creditMeta = (dto.deliveryMetadata || {}) as Record<string, any>;
    const isCreditPhysicalReturn =
      dto.physicalReturn !== undefined
        ? Boolean(dto.physicalReturn)
        : creditMeta.physicalReturn !== undefined
          ? Boolean(creditMeta.physicalReturn)
          : creditMeta.adjustmentType !== "Amount Only";
    const creditStockDisposition =
      dto.stockDisposition || creditMeta.stockDisposition || "RESTOCK_SELLABLE";
    const isSalesReturn = invoiceType === InvoiceType.SALES_RETURN;
    const normalizedReturnReason = isSalesReturn
      ? normalizeSalesReturnReason(
          dto.reasonCode || creditMeta?.returnReason,
        )
      : undefined;
    const normalizedReturnSettlement = isSalesReturn
      ? normalizeSalesReturnSettlement(
          dto.settlementMethod || creditMeta?.settlementMethod,
        )
      : undefined;
    if (isSalesReturn) {
      if (!normalizedReturnReason) {
        throw new BadRequestException("Reason for Return is required");
      }
      if (normalizedReturnReason === SalesReturnReasonCode.OTHER) {
        const remarks = String(
          dto.notes || creditMeta?.customerRemarks || creditMeta?.remarks || "",
        ).trim();
        if (remarks.length < 10) {
          throw new BadRequestException(
            "Remarks (minimum 10 characters) are required when Return Reason is Other",
          );
        }
      }
      if (!normalizedReturnSettlement) {
        throw new BadRequestException("Settlement Method is required for Sales Return");
      }
      const effectiveReturnDateStr = dto.invoiceDate || dto.returnDate;
      if (effectiveReturnDateStr) {
        const retDay = new Date(effectiveReturnDateStr);
        const nowDay = new Date();
        const retUtc = Date.UTC(retDay.getUTCFullYear(), retDay.getUTCMonth(), retDay.getUTCDate());
        const todayUtc = Date.UTC(nowDay.getUTCFullYear(), nowDay.getUTCMonth(), nowDay.getUTCDate());
        if (retUtc > todayUtc) {
          throw new BadRequestException("Return date cannot be a future date");
        }
      }
    }

    const isDebitStockOut =
      isDebitNote &&
      ((normalizedDebitReason === DebitNoteReasonCode.QUANTITY_SHORTFALL &&
        !Boolean(creditMeta.stockAlreadyMoved)) ||
        (normalizedDebitReason === DebitNoteReasonCode.OTHER &&
          Boolean(creditMeta.enableInventoryImpact)));
    const shouldUpdateStock =
      !isDraftDocument &&
      !billedFromDeliveryChallan &&
      (STOCK_OUT_DOCUMENT_TYPES.has(invoiceType) ||
        isDebitStockOut ||
        (STOCK_IN_DOCUMENT_TYPES.has(invoiceType) &&
          (invoiceType === InvoiceType.CREDIT_NOTE
            ? isCreditPhysicalReturn && creditStockDisposition === "RESTOCK_SELLABLE"
            : invoiceType !== InvoiceType.SALES_RETURN ||
              stockTreatment === "Restock")));

    if (invoiceType === InvoiceType.BILL_OF_SUPPLY) {
      if (
        dto.invoiceDate &&
        dto.dueDate &&
        new Date(dto.dueDate) < new Date(dto.invoiceDate)
      ) {
        throw new BadRequestException(
          "Due Date cannot be earlier than Issue Date",
        );
      }
      for (const item of dto.items) {
        if (Number(item.gstRate) !== 0) {
          throw new BadRequestException(
            "Non-zero GST rate is not allowed on Bill of Supply",
          );
        }
      }
      for (const charge of dto.additionalChargeLines || []) {
        if (Number(charge.gstRate) !== 0) {
          throw new BadRequestException(
            "Non-zero GST rate is not allowed on Bill of Supply charges",
          );
        }
      }
    }

    if (invoiceType === InvoiceType.TAX_INVOICE) {
      if (
        dto.invoiceDate &&
        dto.dueDate &&
        new Date(dto.dueDate) < new Date(dto.invoiceDate)
      ) {
        throw new BadRequestException(
          "Due Date cannot be earlier than Issue Date",
        );
      }
      for (const item of dto.items) {
        if (!ALLOWED_SALES_GST_RATES.has(Number(item.gstRate))) {
          throw new BadRequestException(
            `Invalid GST rate ${item.gstRate}%. Allowed rates: 0, 0.1, 0.25, 3, 5, 12, 18, 28`,
          );
        }
      }
      for (const charge of dto.additionalChargeLines || []) {
        if (!ALLOWED_SALES_GST_RATES.has(Number(charge.gstRate))) {
          throw new BadRequestException(
            `Invalid GST rate ${charge.gstRate}% on additional charge. Allowed rates: 0, 0.1, 0.25, 3, 5, 12, 18, 28`,
          );
        }
      }
    }

    if (
      isDebitNote &&
      dto.invoiceDate &&
      dto.dueDate &&
      new Date(dto.dueDate) < new Date(dto.invoiceDate)
    ) {
      throw new BadRequestException(
        "Due Date cannot be earlier than Issue Date",
      );
    }

    const creditAdjustmentType = (
      dto.deliveryMetadata as Record<string, any> | undefined
    )?.adjustmentType;
    const sourceTaxInclusiveMap = new Map<string, boolean>();
    if (isCreditDocument && relatedInvoice) {
      const [sourceItems, previousReturns] = await Promise.all([
        this.prisma.salesInvoiceItem.findMany({
          where: { salesInvoiceId: relatedInvoice.id },
          select: {
            variantId: true,
            quantity: true,
            unitPrice: true,
            discountAmount: true,
            gstRate: true,
            taxableValue: true,
            totalAmount: true,
          },
        }),
        this.prisma.salesInvoice.findMany({
          where: {
            relatedInvoiceId: relatedInvoice.id,
            invoiceType: {
              in: [InvoiceType.SALES_RETURN, InvoiceType.CREDIT_NOTE],
            },
            documentStatus: { not: DocumentStatus.CANCELLED },
            cancelledAt: null,
          },
          select: {
            invoiceType: true,
            deliveryMetadata: true,
            items: { select: { variantId: true, quantity: true } },
          },
        }),
      ]);
      if (isCreditDocument && dto.invoiceDate && relatedInvoice.invoiceDate) {
        const cnDay = new Date(dto.invoiceDate);
        const origDay = new Date(relatedInvoice.invoiceDate);
        const cnUtc = Date.UTC(
          cnDay.getUTCFullYear(),
          cnDay.getUTCMonth(),
          cnDay.getUTCDate(),
        );
        const origUtc = Date.UTC(
          origDay.getUTCFullYear(),
          origDay.getUTCMonth(),
          origDay.getUTCDate(),
        );
        if (cnUtc < origUtc) {
          throw new BadRequestException(
            "Credit note date cannot be earlier than the original invoice date",
          );
        }
      }
      if (
        !(
          invoiceType === InvoiceType.CREDIT_NOTE &&
          creditAdjustmentType === "Amount Only"
        )
      ) {
        const sourceQuantities = new Map<string, number>();
        const returnedQuantities = new Map<string, number>();
        sourceItems.forEach((item: any) => {
          sourceQuantities.set(
            item.variantId,
            (sourceQuantities.get(item.variantId) || 0) + Number(item.quantity),
          );
          const gst = Number(item.gstRate || 0);
          const savedTotal = Math.abs(Number(item.totalAmount || 0));
          const savedTaxable = Math.abs(Number(item.taxableValue || 0));
          if (gst > 0 && savedTotal > 0 && item.unitPrice !== undefined) {
            const gross =
              Number(item.quantity) * Number(item.unitPrice) -
              Number(item.discountAmount || 0);
            sourceTaxInclusiveMap.set(
              item.variantId,
              Math.abs(savedTotal - gross) < Math.abs(savedTaxable - gross),
            );
          }
        });
        previousReturns.forEach((salesReturn) => {
          const prevMeta = (salesReturn.deliveryMetadata || {}) as Record<
            string,
            any
          >;
          if (
            salesReturn.invoiceType === InvoiceType.CREDIT_NOTE &&
            prevMeta?.adjustmentType === "Amount Only"
          ) {
            return;
          }
          salesReturn.items.forEach((item) =>
            returnedQuantities.set(
              item.variantId,
              (returnedQuantities.get(item.variantId) || 0) +
                Number(item.quantity),
            ),
          );
        });
        const currentCreditQuantities = new Map<string, number>();
        for (const item of dto.items) {
          const prevCredited = returnedQuantities.get(item.variantId) || 0;
          const currCredited =
            (currentCreditQuantities.get(item.variantId) || 0) +
            Number(item.quantity || 0);
          const available = (sourceQuantities.get(item.variantId) || 0) - prevCredited;
          if (currCredited > available + 1e-6) {
            throw new BadRequestException(
              "Returned quantity exceeds the unreturned quantity on the original invoice",
            );
          }
          currentCreditQuantities.set(item.variantId, currCredited);
        }

        if (String(invoiceType) === InvoiceType.CREDIT_NOTE) {
          const validationLines = Array.from(sourceQuantities.entries()).map(
            ([variantId, invoicedQty]) => ({
              id: variantId,
              invoicedQty,
              previouslyCreditedQty: returnedQuantities.get(variantId) || 0,
              currentCreditQty: currentCreditQuantities.get(variantId) || 0,
            }),
          );
          const remainingCheck =
            validateCreditNoteRemainingQuantity(validationLines);
          if (!remainingCheck.valid) {
            throw new BadRequestException(remainingCheck.error);
          }
        }
      }
    }

    if (
      (isDebitNote || isSalesReturn) &&
      relatedInvoice &&
      dto.invoiceDate &&
      relatedInvoice.invoiceDate
    ) {
      const dnDay = new Date(dto.invoiceDate);
      const origDay = new Date(relatedInvoice.invoiceDate);
      const dnUtc = Date.UTC(
        dnDay.getUTCFullYear(),
        dnDay.getUTCMonth(),
        dnDay.getUTCDate(),
      );
      const origUtc = Date.UTC(
        origDay.getUTCFullYear(),
        origDay.getUTCMonth(),
        origDay.getUTCDate(),
      );
      if (dnUtc < origUtc) {
        throw new BadRequestException(
          isSalesReturn
            ? "Return date cannot be earlier than the original invoice date"
            : "Debit note date must be on or after the original invoice date",
        );
      }
    }

    if (isDebitNote && normalizedDebitReason === DebitNoteReasonCode.OTHER) {
      const remarksText = String(
        dto.notes ||
          creditMeta.remarks ||
          creditMeta.adjustmentDescription ||
          "",
      ).trim();
      if (remarksText.length < 10) {
        throw new BadRequestException(
          "Remarks (minimum 10 characters) are required for Other debit notes",
        );
      }
      if (!dto.incomeAccountId) {
        throw new BadRequestException(
          "Select an Income account for Other debit notes",
        );
      }
    }

    const isGstDocument =
      invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
      invoiceType !== InvoiceType.NON_GST;
    const taxSettings = (branch.business.taxSettings || {}) as Record<string, any>;
    const isValidGstinValue = (val?: string | null) =>
      Boolean(
        val &&
          val.trim().length === 15 &&
          !val.toLowerCase().includes("configured in"),
      );
    const hasSharedBranchGstin = branch.business.branches.some((b) =>
      isValidGstinValue(b.gstin),
    );
    const hasRegistrationGstin = branch.business.gstRegistrations.length > 0;
    const sellerRegisteredForGst =
      isGstDocument &&
      Boolean(
        isValidGstinValue(branch.gstin) ||
          hasRegistrationGstin ||
          hasSharedBranchGstin ||
          (taxSettings.gstRegistered &&
            (branch.gstin?.trim() || branch.business.gstRegistrations.length)),
      );
    if (invoiceType === InvoiceType.TAX_INVOICE && !sellerRegisteredForGst) {
      throw new BadRequestException(
        "Tax invoices require an active GST registration; use a Non-GST or Bill of Supply document",
      );
    }
    const businessStateCode = branch.stateCode;
    const customerStateCode =
      (isSalesReturn &&
        (relatedInvoice?.customer?.shippingStateCode ||
          relatedInvoice?.customer?.billingStateCode)) ||
      dto.placeOfSupplyCode ||
      customer.shippingStateCode ||
      customer.billingStateCode ||
      businessStateCode;

    let gstTimeLimitWarning: string | undefined;
    if (isSalesReturn && relatedInvoice?.invoiceDate) {
      const deadlineStr = getGstCreditNoteDeadline(relatedInvoice.invoiceDate);
      const effectiveReturnStr = (
        dto.invoiceDate ||
        dto.returnDate ||
        new Date().toISOString().slice(0, 10)
      ).slice(0, 10);
      if (deadlineStr && effectiveReturnStr > deadlineStr) {
        gstTimeLimitWarning = `Return date (${effectiveReturnStr}) is after the GST Section 34 deadline (${deadlineStr}); output GST reversal may not be allowed.`;
      }
    }
    const additionalChargeLines = dto.additionalChargeLines;
    const additionalCharges = additionalChargeLines
      ? additionalChargeLines.reduce((total, charge) => total + charge.amount, 0)
      : dto.additionalCharges || 0;

    if (invoiceType === InvoiceType.BILL_OF_SUPPLY) {
      for (const charge of additionalChargeLines || []) {
        if (Number(charge.gstRate) !== 0) {
          throw new BadRequestException(
            "Non-zero GST rate is not allowed on Bill of Supply charges",
          );
        }
      }
    }
    if (invoiceType === InvoiceType.TAX_INVOICE) {
      for (const charge of additionalChargeLines || []) {
        if (!ALLOWED_SALES_GST_RATES.has(Number(charge.gstRate))) {
          throw new BadRequestException(
            `Invalid GST rate ${charge.gstRate}% on additional charge. Allowed rates: 0, 0.1, 0.25, 3, 5, 12, 18, 28`,
          );
        }
      }
    }
    const resolveItemTaxInclusive = (item: CreateInvoiceDto["items"][number]) =>
      invoiceType === InvoiceType.BILL_OF_SUPPLY
        ? false
        : item.isTaxInclusive ??
          (invoiceType === InvoiceType.SALES_RETURN &&
          sourceTaxInclusiveMap.has(item.variantId)
            ? sourceTaxInclusiveMap.get(item.variantId)!
            : variantTaxInclusiveMap.get(item.variantId) ??
              Boolean(dto.pricesIncludeTax));
    const discountableSubtotal = dto.items.reduce((total, item) => {
      const lineTotal = item.quantity * item.unitPrice;
      if ((item.discountAmount || 0) > lineTotal) {
        throw new BadRequestException(
          "An item discount cannot exceed its line amount",
        );
      }
      const lineAfterItemDiscount = lineTotal - (item.discountAmount || 0);
      const taxableBase =
        resolveItemTaxInclusive(item) && sellerRegisteredForGst && item.gstRate > 0
          ? lineAfterItemDiscount / (1 + item.gstRate / 100)
          : lineAfterItemDiscount;
      return total + taxableBase;
    }, 0);
    const origBillDiscount =
      isSalesReturn && relatedInvoice
        ? Math.max(0, Number(relatedInvoice.discountAmount || 0))
        : 0;
    const origCharges =
      isSalesReturn && relatedInvoice
        ? Math.max(0, Number(relatedInvoice.additionalCharges || 0))
        : 0;
    const origNetTaxableRaw =
      isSalesReturn && relatedInvoice
        ? Math.max(0, Number(relatedInvoice.taxableAmount || 0))
        : 0;
    const origNetTaxable =
      origNetTaxableRaw >= origCharges
        ? origNetTaxableRaw - origCharges
        : origNetTaxableRaw;
    const origTaxableBeforeBillDisc = origNetTaxable + origBillDiscount;
    const proportionalBillDiscount =
      isSalesReturn && origBillDiscount > 0 && origTaxableBeforeBillDisc > 0
        ? roundMoney(
            Math.min(
              origBillDiscount,
              (origBillDiscount * discountableSubtotal) /
                origTaxableBeforeBillDisc,
            ),
          )
        : 0;
    const effectiveInvoiceDiscount =
      isSalesReturn && (dto.discountAmount === undefined || dto.discountAmount === 0)
        ? proportionalBillDiscount
        : dto.discountAmount || 0;

    if (effectiveInvoiceDiscount > discountableSubtotal) {
      throw new BadRequestException(
        "Invoice discount cannot exceed the taxable subtotal",
      );
    }

    const rawGstCalculation = calculateGstInvoice(
      businessStateCode,
      customerStateCode,
      dto.items.map((i) => ({
        id: i.variantId,
        name: i.description?.trim() || "Item",
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discountAmount: i.discountAmount || 0,
        gstRate: i.gstRate,
        isTaxInclusive: resolveItemTaxInclusive(i),
      })),
      effectiveInvoiceDiscount,
      {
        pricesIncludeTax:
          invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? false
            : dto.pricesIncludeTax || false,
        sellerRegisteredForGst,
        otherCharges: additionalCharges,
        taxableCharges: (additionalChargeLines || []).map((charge) => ({
          amount: charge.amount,
          gstRate: charge.gstRate,
        })),
        taxMode: invoiceType === InvoiceType.BILL_OF_SUPPLY ? "NONE" : "GST",
      },
    );

    const debitMeta = (dto.deliveryMetadata || {}) as Record<string, any>;
    const isTaxCorrectionDebitNote =
      isDebitNote &&
      normalizedDebitReason === DebitNoteReasonCode.TAX_RATE_CORRECTION &&
      Array.isArray(debitMeta?.taxCorrectionLines) &&
      debitMeta.taxCorrectionLines.length > 0;

    if (
      isDebitNote &&
      relatedInvoice &&
      normalizedDebitReason === DebitNoteReasonCode.PRICE_INCREASE &&
      typeof this.prisma.salesInvoiceItem?.findMany === "function"
    ) {
      const origItems = await this.prisma.salesInvoiceItem.findMany({
        where: { salesInvoiceId: relatedInvoice.id },
        select: { variantId: true, quantity: true },
      });
      const origQtyMap = new Map<string, number>();
      for (const oi of origItems) {
        origQtyMap.set(
          oi.variantId,
          (origQtyMap.get(oi.variantId) || 0) + Number(oi.quantity || 0),
        );
      }
      for (const item of dto.items) {
        const maxQty = origQtyMap.get(item.variantId);
        if (maxQty !== undefined && Number(item.quantity || 0) > maxQty + 1e-6) {
          throw new BadRequestException(
            `Debit quantity (${item.quantity}) exceeds original invoiced quantity (${maxQty})`,
          );
        }
      }
    }

    const gstCalculation = isTaxCorrectionDebitNote
      ? (() => {
          const taxLines = debitMeta.taxCorrectionLines as Array<{
            variantId: string;
            taxableBase: number;
            originalGstRate: number;
            correctedGstRate: number;
            taxDiff?: number;
          }>;
          const totalTaxDiff = roundMoney(
            taxLines.reduce((sum, l) => {
              const diff =
                l.taxDiff !== undefined
                  ? Number(l.taxDiff)
                  : roundMoney(
                      (Number(l.taxableBase || 0) *
                        Math.max(
                          0,
                          Number(l.correctedGstRate || 0) -
                            Number(l.originalGstRate || 0),
                        )) /
                        100,
                    );
              return sum + Math.max(0, diff);
            }, 0),
          );
          const isInter = rawGstCalculation.isInterState;
          const totalCgst = isInter ? 0 : roundMoney(totalTaxDiff / 2);
          const totalSgst = isInter ? 0 : roundMoney(totalTaxDiff - totalCgst);
          const totalIgst = isInter ? totalTaxDiff : 0;
          const { roundOffAmount, netTotal } = computeRoundOff(totalTaxDiff);
          const updatedItems = rawGstCalculation.items.map((item, idx) => {
            const tl = taxLines[idx];
            const diff = tl
              ? roundMoney(
                  tl.taxDiff !== undefined
                    ? Number(tl.taxDiff)
                    : (Number(tl.taxableBase || 0) *
                        Math.max(
                          0,
                          Number(tl.correctedGstRate || 0) -
                            Number(tl.originalGstRate || 0),
                        )) /
                        100,
                )
              : 0;
            const cgst = isInter ? 0 : roundMoney(diff / 2);
            const sgst = isInter ? 0 : roundMoney(diff - cgst);
            const igst = isInter ? diff : 0;
            return {
              ...item,
              taxableValue: 0,
              cgstAmount: cgst,
              sgstAmount: sgst,
              igstAmount: igst,
              totalAmount: diff,
            };
          });
          return {
            ...rawGstCalculation,
            items: updatedItems,
            totalTaxable: 0,
            totalCgst,
            totalSgst,
            totalIgst,
            totalTax: totalTaxDiff,
            productTotalTax: totalTaxDiff,
            freightTotalTax: 0,
            roundOffAmount,
            netTotal,
          };
        })()
      : rawGstCalculation;
    const salesChargeBreakdown = getSalesChargeBreakdown(
      invoiceType,
      additionalCharges,
      additionalChargeLines,
      {
        isInterState: gstCalculation.isInterState,
        sellerRegisteredForGst,
      },
    );
    if (invoiceType !== InvoiceType.DELIVERY_CHALLAN && gstCalculation.netTotal <= 0) {
      throw new BadRequestException("Document total must be greater than zero");
    }
    if (
      invoiceType === InvoiceType.DELIVERY_CHALLAN &&
      relatedInvoice &&
      relatedInvoice.invoiceType === InvoiceType.SALES_ORDER
    ) {
      const [sourceOrderItems, previousChallans] = await Promise.all([
        this.prisma.salesInvoiceItem.findMany({
          where: { salesInvoiceId: relatedInvoice.id },
          select: { variantId: true, quantity: true },
        }),
        this.prisma.salesInvoice.findMany({
          where: {
            relatedInvoiceId: relatedInvoice.id,
            invoiceType: InvoiceType.DELIVERY_CHALLAN,
            documentStatus: { not: DocumentStatus.CANCELLED },
            cancelledAt: null,
          },
          include: { items: { select: { variantId: true, quantity: true } } },
        }),
      ]);
      const orderedQtyMap = new Map<string, number>();
      sourceOrderItems.forEach((item) => {
        orderedQtyMap.set(
          item.variantId,
          (orderedQtyMap.get(item.variantId) || 0) + Number(item.quantity),
        );
      });
      const prevDispatchedMap = new Map<string, number>();
      previousChallans.forEach((ch) =>
        ch.items.forEach((item) => {
          prevDispatchedMap.set(
            item.variantId,
            (prevDispatchedMap.get(item.variantId) || 0) + Number(item.quantity),
          );
        }),
      );
      for (const item of dto.items) {
        const ordered = orderedQtyMap.get(item.variantId) || 0;
        const prev = prevDispatchedMap.get(item.variantId) || 0;
        if (ordered > 0 && item.quantity > ordered - prev) {
          throw new BadRequestException(
            `Dispatched quantity (${item.quantity}) exceeds remaining quantity (${Math.max(0, ordered - prev)}) on Sales Order`,
          );
        }
      }
    }
    if (isCreditDocument && relatedInvoice) {
      const previousCredits = await this.prisma.salesInvoice.aggregate({
        where: {
          relatedInvoiceId: relatedInvoice.id,
          invoiceType: {
            in: [InvoiceType.CREDIT_NOTE, InvoiceType.SALES_RETURN],
          },
          documentStatus: { not: DocumentStatus.CANCELLED },
        },
        _sum: { grandTotal: true },
      });
      const remainingCredit =
        Number(relatedInvoice.grandTotal) +
        Number(previousCredits._sum.grandTotal || 0);
      if (gstCalculation.netTotal > remainingCredit) {
        throw new BadRequestException(
          "Credit exceeds the remaining amount on the original invoice",
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const incomeAccount = dto.incomeAccountId
        ? await tx.chartOfAccount.findFirst({
            where: {
              id: dto.incomeAccountId,
              businessId,
              group: 'INCOME',
              isActive: true,
            },
          })
        : null;
      if (dto.incomeAccountId && !incomeAccount) {
        throw new BadRequestException(
          "Selected income category must be an active income account in this business",
        );
      }

      if (isCreditDocument && relatedInvoice) {
        if (typeof tx.$queryRaw === "function") {
          await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM sales_invoices WHERE id = ${relatedInvoice.id}::uuid FOR UPDATE
          `;
        }
        const [sourceInvoice, sourceItems, previousReturns] = await Promise.all(
          [
            tx.salesInvoice.findUnique({ where: { id: relatedInvoice.id } }),
            tx.salesInvoiceItem.findMany({
              where: { salesInvoiceId: relatedInvoice.id },
              select: { variantId: true, quantity: true },
            }),
            tx.salesInvoice.findMany({
              where: {
                relatedInvoiceId: relatedInvoice.id,
                invoiceType: {
                  in: [InvoiceType.SALES_RETURN, InvoiceType.CREDIT_NOTE],
                },
                documentStatus: { not: DocumentStatus.CANCELLED },
                cancelledAt: null,
              },
              include: {
                items: { select: { variantId: true, quantity: true } },
              },
            }),
          ],
        );
        if (
          !sourceInvoice ||
          sourceInvoice.documentStatus !== DocumentStatus.POSTED
        ) {
          throw new BadRequestException(
            "Original invoice is no longer eligible for a return",
          );
        }
        if (typeof tx.salesInvoice?.aggregate === "function") {
          const previousCredits = await tx.salesInvoice.aggregate({
            where: {
              relatedInvoiceId: relatedInvoice.id,
              invoiceType: {
                in: [InvoiceType.CREDIT_NOTE, InvoiceType.SALES_RETURN],
              },
              documentStatus: { not: DocumentStatus.CANCELLED },
            },
            _sum: { grandTotal: true },
          });
          const remainingCredit =
            Number(sourceInvoice.grandTotal) +
            Number(previousCredits._sum.grandTotal || 0);
          if (gstCalculation.netTotal > remainingCredit + 0.01) {
            throw new BadRequestException(
              "Credit exceeds the remaining amount on the original invoice",
            );
          }
        }
        if (creditAdjustmentType !== "Amount Only") {
          const sourceQuantities = new Map<string, number>();
          const returnedQuantities = new Map<string, number>();
          sourceItems.forEach((item: any) => {
            sourceQuantities.set(
              item.variantId,
              (sourceQuantities.get(item.variantId) || 0) + Number(item.quantity),
            );
            const gst = Number(item.gstRate || 0);
            const savedTotal = Math.abs(Number(item.totalAmount || 0));
            const savedTaxable = Math.abs(Number(item.taxableValue || 0));
            if (gst > 0 && savedTotal > 0 && item.unitPrice !== undefined) {
              const gross =
                Number(item.quantity) * Number(item.unitPrice) -
                Number(item.discountAmount || 0);
              sourceTaxInclusiveMap.set(
                item.variantId,
                Math.abs(savedTotal - gross) < Math.abs(savedTaxable - gross),
              );
            }
          });
          previousReturns.forEach((salesReturn) => {
            const prevMeta = (salesReturn.deliveryMetadata || {}) as Record<
              string,
              any
            >;
            if (
              salesReturn.invoiceType === InvoiceType.CREDIT_NOTE &&
              prevMeta?.adjustmentType === "Amount Only"
            ) {
              return;
            }
            salesReturn.items.forEach((item) =>
              returnedQuantities.set(
                item.variantId,
                (returnedQuantities.get(item.variantId) || 0) +
                  Number(item.quantity),
              ),
            );
          });
          const currentCreditQuantities = new Map<string, number>();
          for (const item of dto.items) {
            const prevCredited = returnedQuantities.get(item.variantId) || 0;
            const currCredited =
              (currentCreditQuantities.get(item.variantId) || 0) +
              Number(item.quantity || 0);
            const available =
              (sourceQuantities.get(item.variantId) || 0) - prevCredited;
            if (currCredited > available + 1e-6) {
              throw new BadRequestException(
                "Returned quantity exceeds the unreturned quantity on the original invoice",
              );
            }
            currentCreditQuantities.set(item.variantId, currCredited);
          }

          if (String(invoiceType) === InvoiceType.CREDIT_NOTE) {
            const validationLines = Array.from(sourceQuantities.entries()).map(
              ([variantId, invoicedQty]) => ({
                id: variantId,
                invoicedQty,
                previouslyCreditedQty: returnedQuantities.get(variantId) || 0,
                currentCreditQty: currentCreditQuantities.get(variantId) || 0,
              }),
            );
            const remainingCheck =
              validateCreditNoteRemainingQuantity(validationLines);
            if (!remainingCheck.valid) {
              throw new BadRequestException(remainingCheck.error);
            }
          }
        }
      }

      const sequenceDocType =
        invoiceType === InvoiceType.SALES_RETURN
          ? InvoiceType.CREDIT_NOTE
          : invoiceType;
      const sequenceYear = (
        dto.invoiceDate ? new Date(dto.invoiceDate) : new Date()
      ).getUTCFullYear();
      const sequence = await tx.documentSequence.upsert({
        where: {
          businessId_branchId_documentType: {
            businessId,
            branchId,
            documentType: sequenceDocType,
          },
        },
        create: {
          businessId,
          branchId,
          documentType: sequenceDocType,
          prefix:
            sequenceDocType === InvoiceType.PROFORMA
              ? "PI-"
              : sequenceDocType === InvoiceType.DELIVERY_CHALLAN
                ? "DC-"
                : sequenceDocType === InvoiceType.CREDIT_NOTE
                  ? `CN-${sequenceYear}-`
                  : sequenceDocType === InvoiceType.DEBIT_NOTE
                    ? "DN-"
                    : sequenceDocType === InvoiceType.BILL_OF_SUPPLY
                      ? "BOS-"
                      : `${sequenceDocType.replace(/_/g, "")}-`,
          nextNumber: 1002,
        },
        update: { nextNumber: { increment: 1 } },
      });
      let invoiceNumber = "";
      if (sequence) {
        let nextNumber = sequence.nextNumber - 1;
        const makeNumber = (number: number) =>
          `${sequence.prefix}${String(number).padStart(sequence.padding, "0")}${sequence.suffix || ""}`;
        invoiceNumber = makeNumber(nextNumber);
        while (
          await tx.salesInvoice.findFirst({
            where: { branchId, invoiceNumber },
            select: { id: true },
          })
        ) {
          const updatedSequence = await tx.documentSequence.update({
            where: { id: sequence.id },
            data: { nextNumber: { increment: 1 } },
          });
          nextNumber = updatedSequence.nextNumber - 1;
          invoiceNumber = makeNumber(nextNumber);
        }
      }

      const initialPaymentTotal = (dto.payments || []).reduce(
        (total, payment) => total + payment.amount,
        0,
      );
      if (isDraftDocument && initialPaymentTotal > 0) {
        throw new BadRequestException(
          "Draft documents cannot receive payments",
        );
      }
      if (isCreditDocument && initialPaymentTotal > 0) {
        throw new BadRequestException(
          "Credit documents cannot receive payments",
        );
      }
      if (initialPaymentTotal > gstCalculation.netTotal) {
        throw new BadRequestException(
          "Payments cannot exceed the invoice total",
        );
      }
      if (!shouldPostAccounting && initialPaymentTotal > 0) {
        throw new BadRequestException(
          "Payments are only accepted for posted sales documents",
        );
      }

      let salesReturnResalableCogs = 0;
      let salesReturnWriteOffCogs = 0;
      let stockResult: {
        totalCogs: number;
        movements: Array<{
          branchId: string;
          variantId: string;
          type: StockMovementType;
          quantity: number;
          unitCost: number;
          totalCost: number;
          notes: string;
        }>;
      };

      if (isSalesReturn && !isDraftDocument) {
        const origOutMovements =
          relatedInvoice && typeof tx.stockMovement?.findMany === "function"
            ? await tx.stockMovement.findMany({
                where: {
                  referenceId: relatedInvoice.id,
                  type: StockMovementType.OUT_SALE,
                },
                select: { variantId: true, quantity: true, totalCost: true },
              })
            : [];
        const origCostMap = new Map<string, number>();
        const origQtySumMap = new Map<string, number>();
        const origCostSumMap = new Map<string, number>();
        for (const mov of origOutMovements || []) {
          origQtySumMap.set(
            mov.variantId,
            (origQtySumMap.get(mov.variantId) || 0) + Number(mov.quantity || 0),
          );
          origCostSumMap.set(
            mov.variantId,
            (origCostSumMap.get(mov.variantId) || 0) + Number(mov.totalCost || 0),
          );
        }
        for (const [vid, qtySum] of origQtySumMap.entries()) {
          if (qtySum > 0) {
            origCostMap.set(vid, roundMoney((origCostSumMap.get(vid) || 0) / qtySum));
          }
        }

        let returnBranch = resolvedBranchId;
        if (dto.returnBranchId) {
          const validReturnBranch =
            typeof tx.branch?.findFirst === "function"
              ? await tx.branch.findFirst({
                  where: { id: dto.returnBranchId, businessId },
                  select: { id: true },
                })
              : { id: dto.returnBranchId };
          if (!validReturnBranch) {
            throw new BadRequestException("Selected return warehouse was not found");
          }
          returnBranch = validReturnBranch.id;
        }
        const movements: typeof stockResult.movements = [];
        for (let idx = 0; idx < gstCalculation.items.length; idx++) {
          const calcItem = gstCalculation.items[idx];
          const dtoItem = dto.items[idx];
          const cond =
            (dtoItem?.itemCondition as SalesReturnItemCondition | undefined) ||
            (stockTreatment === "Damaged"
              ? SalesReturnItemCondition.DAMAGED
              : SalesReturnItemCondition.RESALABLE);
          const qty = roundQuantity(Number(calcItem.quantity || 0));
          if (qty <= 0) continue;

          let unitCost = origCostMap.get(calcItem.id);
          if (unitCost === undefined) {
            const bal = await tx.stockBalance.findUnique({
              where: {
                branchId_variantId: {
                  branchId: returnBranch,
                  variantId: calcItem.id,
                },
              },
            });
            unitCost = roundMoney(
              resolveSalesInventoryUnitCost(
                bal,
                variantPurchasePriceMap.get(calcItem.id) || 0,
              ),
            );
          }
          const lineCost = roundMoney(qty * unitCost);

          if (cond === SalesReturnItemCondition.RESALABLE) {
            salesReturnResalableCogs = roundMoney(
              salesReturnResalableCogs + lineCost,
            );
            const balance = await tx.stockBalance.findUnique({
              where: {
                branchId_variantId: {
                  branchId: returnBranch,
                  variantId: calcItem.id,
                },
              },
            });
            if (balance) {
              await tx.stockBalance.update({
                where: { id: balance.id },
                data: { quantity: { increment: qty } },
              });
            } else {
              await tx.stockBalance.create({
                data: {
                  branchId: returnBranch,
                  variantId: calcItem.id,
                  quantity: qty,
                  averageCost: unitCost,
                },
              });
            }
            movements.push({
              branchId: returnBranch,
              variantId: calcItem.id,
              type: StockMovementType.RETURN_IN_CREDIT_NOTE,
              quantity: qty,
              unitCost,
              totalCost: lineCost,
              notes: `Resalable return against ${invoiceNumber}`,
            });
          } else {
            salesReturnWriteOffCogs = roundMoney(
              salesReturnWriteOffCogs + lineCost,
            );
          }
        }
        stockResult = {
          totalCogs: roundMoney(salesReturnResalableCogs + salesReturnWriteOffCogs),
          movements,
        };
      } else {
        stockResult = shouldUpdateStock
          ? await this.applySalesStockUpdates(tx, {
              businessId,
              preferredBranchId: resolvedBranchId,
              invoiceType,
              invoiceNumber,
              isStockOutOverride: isDebitStockOut,
              items: gstCalculation.items.map((item) => ({
                variantId: item.id,
                name: item.name,
                quantity: item.quantity,
                purchasePrice: variantPurchasePriceMap.get(item.id) || 0,
              })),
            })
          : {
              totalCogs: billedFromDeliveryChallan
                ? await this.computeDeliveryChallanCogs(
                    tx,
                    relatedInvoice!.id,
                    resolvedBranchId,
                    gstCalculation.items.map((item) => ({
                      variantId: item.id,
                      quantity: item.quantity,
                      purchasePrice: variantPurchasePriceMap.get(item.id) || 0,
                    })),
                  )
                : 0,
              movements: [] as Array<{
                branchId: string;
                variantId: string;
                type: StockMovementType;
                quantity: number;
                unitCost: number;
                totalCost: number;
                notes: string;
              }>,
            };
      }

      let journalEntryId: string | null = null;
      if (shouldPostAccounting) {
        journalEntryId = await this.postSalesMainJournal(tx, {
          businessId,
          branchId: resolvedBranchId,
          customer,
          invoiceNumber,
          invoiceDate: dto.invoiceDate ? new Date(dto.invoiceDate) : new Date(),
          invoiceType,
          isCreditDocument,
          incomeAccountId: dto.incomeAccountId ? incomeAccount?.id : undefined,
          totalTaxable: gstCalculation.totalTaxable,
          totalCgst: gstCalculation.totalCgst,
          totalSgst: gstCalculation.totalSgst,
          totalIgst: gstCalculation.totalIgst,
          roundOffAmount: gstCalculation.roundOffAmount,
          netTotal: gstCalculation.netTotal,
          isInterState: gstCalculation.isInterState,
          chargeBreakdown: salesChargeBreakdown,
          cogsAmount: isSalesReturn
            ? salesReturnResalableCogs
            : stockResult.totalCogs,
          writeOffCogsAmount: isSalesReturn ? salesReturnWriteOffCogs : 0,
          debitNoteReason: normalizedDebitReason,
          additionalChargeLines: additionalChargeLines || [],
        });
      }

      // 4. Create Sales Invoice Header
      const invoice = await tx.salesInvoice.create({
        data: {
          branchId: resolvedBranchId,
          customerId: customer.id,
          incomeAccountId: incomeAccount?.id,
          journalEntryId,
          relatedInvoiceId: relatedInvoice?.id,
          invoiceType,
          recurrenceFrequency:
            invoiceType === InvoiceType.RECURRING_INVOICE
              ? dto.recurrenceFrequency || RecurrenceFrequency.MONTHLY
              : dto.recurrenceFrequency,
          invoiceNumber,
          invoiceDate: dto.invoiceDate ? new Date(dto.invoiceDate) : new Date(),
          dueDate: dto.dueDate
            ? new Date(dto.dueDate)
            : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          documentStatus: isDraftDocument
            ? DocumentStatus.DRAFT
            : DocumentStatus.POSTED,
          paymentStatus: isDraftDocument
            ? null
            : calculatePaymentStatus(
                invoiceType,
                DocumentStatus.POSTED,
                gstCalculation.netTotal,
                initialPaymentTotal,
              ),
          isRecurringActive:
            invoiceType === InvoiceType.RECURRING_INVOICE ? true : null,
          taxableAmount:
            gstCalculation.totalTaxable * (isCreditDocument ? -1 : 1),
          cgstAmount: gstCalculation.totalCgst * (isCreditDocument ? -1 : 1),
          sgstAmount: gstCalculation.totalSgst * (isCreditDocument ? -1 : 1),
          igstAmount: gstCalculation.totalIgst * (isCreditDocument ? -1 : 1),
          totalTax: gstCalculation.totalTax * (isCreditDocument ? -1 : 1),
          productGstAmount:
            gstCalculation.productTotalTax * (isCreditDocument ? -1 : 1),
          freightGstAmount:
            gstCalculation.freightTotalTax * (isCreditDocument ? -1 : 1),
          discountAmount:
            effectiveInvoiceDiscount * (isCreditDocument ? -1 : 1),
          additionalCharges: additionalCharges * (isCreditDocument ? -1 : 1),
          additionalChargeLines: additionalChargeLines
            ? (additionalChargeLines.map((charge) => ({
                type: charge.type,
                name: charge.name || "",
                amount: charge.amount,
                gstRate: charge.gstRate,
              })) as Prisma.InputJsonValue)
            : undefined,
          pricesIncludeTax: dto.pricesIncludeTax || false,
          roundOff: gstCalculation.roundOffAmount * (isCreditDocument ? -1 : 1),
          grandTotal: gstCalculation.netTotal * (isCreditDocument ? -1 : 1),
          paidAmount: initialPaymentTotal,
          requestedAdvance:
            invoiceType === InvoiceType.PROFORMA
              ? Number(dto.requestedAdvance || 0)
              : 0,
          billingAddress: dto.billingAddress || undefined,
          reasonCode:
            normalizedReturnReason ||
            normalizedDebitReason ||
            dto.reasonCode ||
            (dto.deliveryMetadata as any)?.creditNoteReason ||
            (dto.deliveryMetadata as any)?.debitNoteReason ||
            undefined,
          physicalReturn:
            invoiceType === InvoiceType.CREDIT_NOTE
              ? isCreditPhysicalReturn
              : isSalesReturn,
          stockDisposition:
            invoiceType === InvoiceType.CREDIT_NOTE ? creditStockDisposition : undefined,
          returnBranchId: dto.returnBranchId || undefined,
          returnDate: dto.returnDate ? new Date(dto.returnDate) : undefined,
          gstAdjustmentEligible: dto.gstAdjustmentEligible !== false,
          settlementMethod:
            normalizedReturnSettlement || dto.settlementMethod || undefined,
          settlementStatus: isCreditDocument ? "UNSETTLED" : undefined,
          settledAmount: 0,
          deliveryMetadata:
            dto.deliveryMetadata ||
            gstTimeLimitWarning ||
            invoiceType === InvoiceType.RECURRING_INVOICE
              ? ({
                  ...(dto.deliveryMetadata || {}),
                  ...(gstTimeLimitWarning ? { gstTimeLimitWarning } : {}),
                  ...(invoiceType === InvoiceType.RECURRING_INVOICE
                    ? {
                        nextRunDate: (dto.invoiceDate
                          ? new Date(dto.invoiceDate)
                          : new Date()
                        ).toISOString(),
                        generatedCount: Number(
                          (dto.deliveryMetadata as any)?.generatedCount || 0,
                        ),
                      }
                    : {}),
                } as Prisma.InputJsonValue)
              : undefined,
          notes: dto.notes,
          terms: dto.terms,
        },
      });

      if (journalEntryId && tx.journalEntry.update) {
        await tx.journalEntry.update({
          where: { id: journalEntryId },
          data: { sourceId: invoice.id },
        });
      }

      if (dto.payments?.length) {
        for (const paymentInput of dto.payments) {
          const payment = await tx.payment.create({
            data: {
              branchId: resolvedBranchId,
              type: "CUSTOMER_RECEIPT",
              customerId: customer.id,
              mode: paymentInput.mode,
              amount: paymentInput.amount,
              paymentDate: paymentInput.paymentDate
                ? new Date(paymentInput.paymentDate)
                : new Date(),
              reference: paymentInput.reference,
              idempotencyKey: paymentInput.idempotencyKey || undefined,
            },
          });
          await tx.paymentAllocation.createMany({
            data: {
              paymentId: payment.id,
              salesInvoiceId: invoice.id,
              amount: paymentInput.amount,
            },
          });

          const paymentAccount = await this.accounting.findSystemAccount(
            tx,
            businessId,
            paymentInput.mode === PaymentMode.CASH ? "CASH_DEFAULT" : "BANK_DEFAULT",
            paymentInput.mode === PaymentMode.CASH ? "1010" : "1000",
          );
          const receivableAccount = await this.accounting.resolveSystemAccount(
            tx,
            businessId,
            "AR_CONTROL",
            "1030",
          );
          if (!paymentAccount || !receivableAccount) {
            throw new BadRequestException("Cash, bank, and accounts receivable accounts must be configured");
          }
          await this.accounting.createBalancedJournal(tx, {
            businessId,
            entryNumber: `JRN-${invoiceNumber}-PAY-${payment.id}`,
            date: payment.paymentDate,
            branchId: resolvedBranchId,
            narration: `Payment received for ${invoiceNumber}`,
            reference: paymentInput.reference || invoiceNumber,
            sourceType: "CUSTOMER_RECEIPT",
            sourceId: payment.id,
            idempotencyKey: `sales-payment:${payment.id}`,
            lines: [
              {
                accountId: paymentAccount.id,
                debit: paymentInput.amount,
                credit: 0,
                notes: `Received by ${paymentInput.mode}`,
              },
              {
                accountId: receivableAccount.id,
                debit: 0,
                credit: paymentInput.amount,
                partyType: "CUSTOMER",
                partyId: customer.id,
                notes: `Invoice ${invoiceNumber} payment`,
              },
            ],
          });

        }
      }

      // 5. Create Line Items and Record Inventory Movements
      for (let idx = 0; idx < gstCalculation.items.length; idx++) {
        const item = gstCalculation.items[idx];
        const dtoLine = dto.items[idx] || dto.items.find((line) => line.variantId === item.id);
        await tx.salesInvoiceItem.create({
          data: {
            salesInvoiceId: invoice.id,
            variantId: item.id,
            description: dtoLine?.description?.trim() || undefined,
            unitName: dtoLine?.unitName,
            itemCondition: dtoLine?.itemCondition || undefined,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountAmount: item.discountAmount || 0,
            taxableValue: item.taxableValue * (isCreditDocument ? -1 : 1),
            gstRate: item.gstRate,
            cgstAmount: item.cgstAmount * (isCreditDocument ? -1 : 1),
            sgstAmount: item.sgstAmount * (isCreditDocument ? -1 : 1),
            igstAmount: item.igstAmount * (isCreditDocument ? -1 : 1),
            totalAmount: item.totalAmount * (isCreditDocument ? -1 : 1),
          },
        });
      }
      for (const movement of stockResult.movements) {
        await tx.stockMovement.create({
          data: {
            ...movement,
            referenceId: invoice.id,
          },
        });
      }

      if (isSalesReturn && !isDraftDocument && normalizedReturnSettlement) {
        const creditValue = roundMoney(gstCalculation.netTotal);
        // Compute customer's unpaid receivable before this return
        const openInvoices =
          typeof tx.salesInvoice?.findMany === "function"
            ? await tx.salesInvoice.findMany({
                where: {
                  customerId: customer.id,
                  branch: { businessId },
                  id: { not: invoice.id },
                  documentStatus: DocumentStatus.POSTED,
                  cancelledAt: null,
                  invoiceType: {
                    in: [
                      InvoiceType.TAX_INVOICE,
                      InvoiceType.BILL_OF_SUPPLY,
                      InvoiceType.NON_GST,
                      InvoiceType.POS_RECEIPT,
                      InvoiceType.DEBIT_NOTE,
                    ],
                  },
                },
                select: {
                  id: true,
                  invoiceNumber: true,
                  invoiceDate: true,
                  grandTotal: true,
                  paidAmount: true,
                },
              })
            : [];
        const customerOutstandingBefore = roundMoney(
          openInvoices.reduce(
            (sum: number, inv: any) =>
              sum + Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0)),
            0,
          ),
        );

        const allocateCreditToOpenInvoices = async (amountToAllocate: number) => {
          let remainingToApply = roundMoney(Math.max(0, amountToAllocate));
          if (remainingToApply <= 0.005 || typeof tx.salesInvoice?.update !== "function") {
            return;
          }
          const orderedOpen = [...openInvoices].sort((a: any, b: any) => {
            if (relatedInvoice?.id) {
              if (a.id === relatedInvoice.id && b.id !== relatedInvoice.id) return -1;
              if (b.id === relatedInvoice.id && a.id !== relatedInvoice.id) return 1;
            }
            const da = a.invoiceDate ? new Date(a.invoiceDate).getTime() : 0;
            const db = b.invoiceDate ? new Date(b.invoiceDate).getTime() : 0;
            return da - db || String(a.invoiceNumber || "").localeCompare(String(b.invoiceNumber || ""));
          });
          for (const targetInv of orderedOpen) {
            if (remainingToApply <= 0.005) break;
            const targetTotal = Number(targetInv.grandTotal || 0);
            const targetPaid = Number(targetInv.paidAmount || 0);
            const targetBal = roundMoney(Math.max(0, targetTotal - targetPaid));
            if (targetBal <= 0.005) continue;
            const applyAmt = roundMoney(Math.min(remainingToApply, targetBal));
            const nextPaid = roundMoney(targetPaid + applyAmt);
            const nextPayStatus =
              nextPaid >= targetTotal - 0.005
                ? PaymentStatus.PAID
                : PaymentStatus.PARTIALLY_PAID;
            await tx.salesInvoice.update({
              where: { id: targetInv.id },
              data: { paidAmount: nextPaid, paymentStatus: nextPayStatus },
            });
            remainingToApply = roundMoney(remainingToApply - applyAmt);
          }
        };

        const existingReturnMeta =
          invoice.deliveryMetadata && typeof invoice.deliveryMetadata === "object"
            ? (invoice.deliveryMetadata as Record<string, any>)
            : {};

        if (
          normalizedReturnSettlement ===
          SalesReturnSettlementMethod.CREDIT_TO_ACCOUNT
        ) {
          if (creditValue > customerOutstandingBefore + 0.005) {
            throw new BadRequestException(
              `Credit note value (₹${creditValue.toFixed(2)}) exceeds customer's unpaid balance (₹${customerOutstandingBefore.toFixed(2)}). Choose Bank Refund, Cash Refund, or Keep as Customer Credit for the excess.`,
            );
          }
          await allocateCreditToOpenInvoices(creditValue);
          await tx.salesInvoice.update({
            where: { id: invoice.id },
            data: {
              settledAmount: creditValue,
              settlementStatus: "ADJUSTED",
              deliveryMetadata: {
                ...existingReturnMeta,
                adjustedAmount: creditValue,
                settlements: [
                  {
                    id: `stl-${Date.now()}`,
                    date: (dto.invoiceDate ? new Date(dto.invoiceDate) : new Date()).toISOString(),
                    type: "CREDIT_TO_ACCOUNT",
                    amount: creditValue,
                    reference: relatedInvoice?.invoiceNumber || invoiceNumber,
                  },
                ],
              } as Prisma.InputJsonValue,
            },
          });
        } else if (
          normalizedReturnSettlement === SalesReturnSettlementMethod.REFUND_BANK ||
          normalizedReturnSettlement === SalesReturnSettlementMethod.REFUND_CASH
        ) {
          const isCash =
            normalizedReturnSettlement === SalesReturnSettlementMethod.REFUND_CASH;
          const arAcc = await this.accounting.resolveSystemAccount(
            tx,
            businessId,
            "AR_CONTROL",
            "1030",
          );
          const settleAcc = await this.accounting.resolveSettlementAccount(
            tx,
            businessId,
            isCash ? PaymentMode.CASH : PaymentMode.BANK_TRANSFER,
          );
          if (!settleAcc) {
            throw new BadRequestException(
              `Default ${isCash ? "Cash" : "Bank"} account must be configured for refund`,
            );
          }
          if (isCash && typeof tx.journalLine?.findMany === "function") {
            const cashLines = await tx.journalLine.findMany({
              where: {
                accountId: settleAcc.id,
                journalEntry: { isPosted: true },
              },
              select: { debit: true, credit: true },
            });
            const cashBalance = roundMoney(
              (cashLines || []).reduce(
                (s: number, l: any) => s + Number(l.debit || 0) - Number(l.credit || 0),
                0,
              ),
            );
            if (cashBalance + 0.005 < creditValue) {
              throw new BadRequestException(
                `Insufficient Cash on Hand balance (₹${cashBalance.toFixed(2)}) for refund of ₹${creditValue.toFixed(2)}`,
              );
            }
          }
          await this.accounting.createBalancedJournal(tx, {
            businessId,
            entryNumber: `JRN-REF-${invoiceNumber}`,
            date: dto.invoiceDate ? new Date(dto.invoiceDate) : new Date(),
            branchId: resolvedBranchId,
            narration: `Sales return refund for ${invoiceNumber}`,
            reference: invoiceNumber,
            sourceType: "CUSTOMER_REFUND",
            sourceId: invoice.id,
            idempotencyKey: `sales-return-refund:${invoice.id}`,
            lines: [
              {
                accountId: arAcc.id,
                debit: creditValue,
                credit: 0,
                partyType: "CUSTOMER",
                partyId: customer.id,
                notes: `Refund to ${customer.name}`,
              },
              {
                accountId: settleAcc.id,
                debit: 0,
                credit: creditValue,
                notes: `Refund via ${isCash ? "Cash" : "Bank"}`,
              },
            ],
          });
          await tx.salesInvoice.update({
            where: { id: invoice.id },
            data: {
              settledAmount: creditValue,
              settlementStatus: "SETTLED",
              deliveryMetadata: {
                ...existingReturnMeta,
                refundedAmount: creditValue,
                settlements: [
                  {
                    id: `stl-${Date.now()}`,
                    date: (dto.invoiceDate ? new Date(dto.invoiceDate) : new Date()).toISOString(),
                    type: isCash ? "REFUND_CASH" : "REFUND_BANK",
                    amount: creditValue,
                    reference: invoiceNumber,
                  },
                ],
              } as Prisma.InputJsonValue,
            },
          });
        } else if (
          normalizedReturnSettlement ===
          SalesReturnSettlementMethod.KEEP_AS_CUSTOMER_CREDIT
        ) {
          const excessCredit = roundMoney(
            Math.max(0, creditValue - Math.max(0, customerOutstandingBefore)),
          );
          const appliedToAr = roundMoney(Math.max(0, creditValue - excessCredit));
          if (appliedToAr > 0.005) {
            await allocateCreditToOpenInvoices(appliedToAr);
          }
          if (excessCredit > 0.005) {
            const arAcc = await this.accounting.resolveSystemAccount(
              tx,
              businessId,
              "AR_CONTROL",
              "1030",
            );
            const custCreditAcc = await this.accounting.resolveSystemAccount(
              tx,
              businessId,
              "CUSTOMER_CREDIT_BALANCE",
              "2030",
            );
            await this.accounting.createBalancedJournal(tx, {
              businessId,
              entryNumber: `JRN-CRD-${invoiceNumber}`,
              date: dto.invoiceDate ? new Date(dto.invoiceDate) : new Date(),
              branchId: resolvedBranchId,
              narration: `Customer credit advance from ${invoiceNumber}`,
              reference: invoiceNumber,
              sourceType: "CUSTOMER_CREDIT",
              sourceId: invoice.id,
              idempotencyKey: `sales-return-credit:${invoice.id}`,
              lines: [
                {
                  accountId: arAcc.id,
                  debit: excessCredit,
                  credit: 0,
                  partyType: "CUSTOMER",
                  partyId: customer.id,
                  notes: `Excess credit moved to Customer Advances`,
                },
                {
                  accountId: custCreditAcc.id,
                  debit: 0,
                  credit: excessCredit,
                  partyType: "CUSTOMER",
                  partyId: customer.id,
                  notes: `Available customer advance`,
                },
              ],
            });
          }
          await tx.salesInvoice.update({
            where: { id: invoice.id },
            data: {
              settledAmount: creditValue,
              settlementStatus: "CUSTOMER_CREDIT",
              deliveryMetadata: {
                ...existingReturnMeta,
                adjustedAmount: appliedToAr,
                customerAdvanceAmount: excessCredit,
                settlements: [
                  {
                    id: `stl-${Date.now()}`,
                    date: (dto.invoiceDate ? new Date(dto.invoiceDate) : new Date()).toISOString(),
                    type: "KEEP_AS_CUSTOMER_CREDIT",
                    amount: creditValue,
                    reference: invoiceNumber,
                  },
                ],
              } as Prisma.InputJsonValue,
            },
          });
        }

        // Update original invoice returnedQuantity counters and returnStatus
        if (relatedInvoice && typeof tx.salesInvoiceItem?.updateMany === "function") {
          for (const retItem of gstCalculation.items) {
            await tx.salesInvoiceItem.updateMany({
              where: {
                salesInvoiceId: relatedInvoice.id,
                variantId: retItem.id,
              },
              data: { returnedQuantity: { increment: retItem.quantity } },
            });
          }
          const updatedOrigItems = await tx.salesInvoiceItem.findMany({
            where: { salesInvoiceId: relatedInvoice.id },
            select: { quantity: true, returnedQuantity: true },
          });
          const totalInvoicedQty = updatedOrigItems.reduce(
            (s: number, it: any) => s + Number(it.quantity || 0),
            0,
          );
          const totalReturnedQty = updatedOrigItems.reduce(
            (s: number, it: any) => s + Number(it.returnedQuantity || 0),
            0,
          );
          if (totalInvoicedQty > 0 && totalReturnedQty > 0) {
            await tx.salesInvoice.update({
              where: { id: relatedInvoice.id },
              data: {
                returnStatus:
                  totalReturnedQty >= totalInvoicedQty - 0.0001
                    ? "FULLY_RETURNED"
                    : "PARTIALLY_RETURNED",
              },
            });
          }
        }
      }

      if (
        relatedInvoice &&
        [
          InvoiceType.QUOTATION,
          InvoiceType.ESTIMATE,
          InvoiceType.PROFORMA,
          InvoiceType.SALES_ORDER,
          InvoiceType.DELIVERY_CHALLAN,
        ].includes(relatedInvoice.invoiceType as InvoiceType)
      ) {
        await tx.salesInvoice.update({
          where: { id: relatedInvoice.id },
          data: { documentStatus: DocumentStatus.POSTED },
        });
      }

      const createdInvoice =
        typeof tx.salesInvoice.findUnique === "function"
          ? await tx.salesInvoice.findUnique({
              where: { id: invoice.id },
              include: {
                customer: true,
                branch: {
                  include: {
                    business: {
                      include: {
                        gstRegistrations: { select: { id: true, gstin: true } },
                      },
                    },
                  },
                },
                items: {
                  include: {
                    variant: {
                      include: {
                        product: { include: { unit: true } },
                      },
                    },
                  },
                },
                allocations: {
                  include: {
                    payment: true,
                  },
                },
              },
            })
          : null;

      return enrichInvoiceStatuses(createdInvoice || invoice);
    });
  }

  async ensureWalkInCustomer(businessId: string, branchId?: string) {
    const existing = await this.prisma.customer.findFirst({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        name: "Walk-in Customer",
        phone: "0000000000",
        isActive: true,
      },
    });
    if (existing) return existing.id;
    const targetBranchId =
      branchId ||
      (
        await this.prisma.branch.findFirst({
          where: { businessId, isActive: true },
          orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }],
          select: { id: true },
        })
      )?.id;
    if (!targetBranchId) {
      throw new BadRequestException("An active branch is required for walk-in customer");
    }
    const created = await this.prisma.customer.create({
      data: {
        businessId,
        branchId: targetBranchId,
        name: "Walk-in Customer",
        phone: "0000000000",
        billingStreet: "",
        billingCity: "",
        billingState: "",
        billingStateCode: "",
        billingPincode: "",
      },
    });
    return created.id;
  }

  async createPosCheckout(
    businessId: string,
    branchId: string,
    dto: CreateInvoiceDto,
    canUseManualInvoiceNumber = false,
  ) {
    const customerId =
      dto.customerId || (await this.ensureWalkInCustomer(businessId));
    return this.create(
      businessId,
      branchId,
      { ...dto, customerId, invoiceType: InvoiceType.POS_RECEIPT },
      canUseManualInvoiceNumber,
    );
  }

  async recordPayment(
    businessId: string,
    branchId: string | undefined,
    invoiceId: string,
    dto: CreateInvoicePaymentDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.idempotencyKey) {
        const existing = await tx.payment.findFirst({
          where: {
            idempotencyKey: dto.idempotencyKey,
            branch: { businessId, ...(branchId ? { id: branchId } : {}) },
          },
          include: { allocations: true },
        });
        if (existing?.allocations[0]?.salesInvoiceId) {
          return tx.salesInvoice.findUniqueOrThrow({
            where: { id: existing.allocations[0].salesInvoiceId },
          });
        }
      }
      const invoice = await tx.salesInvoice.findFirst({
        where: {
          id: invoiceId,
          branch: { businessId, ...(branchId ? { id: branchId } : {}) },
        },
      });
      if (!invoice) {
        throw new NotFoundException("Sales invoice not found");
      }
      if (
        invoice.documentStatus !== DocumentStatus.POSTED
      ) {
        throw new BadRequestException(
          "Payments can only be recorded for posted documents",
        );
      }
      if (
        !PAYMENT_TRACKING_DOCUMENT_TYPES.has(invoice.invoiceType) &&
        invoice.invoiceType !== InvoiceType.PROFORMA
      ) {
        throw new BadRequestException(
          "This document type does not support invoice payment tracking",
        );
      }

      const paidAmount = Number(invoice.paidAmount);
      const nextPaidAmount = paidAmount + dto.amount;
      if (dto.amount > Number(invoice.grandTotal) - paidAmount) {
        throw new BadRequestException(
          "Payment cannot exceed the outstanding invoice balance",
        );
      }
      const nextPaymentStatus = calculatePaymentStatus(
        invoice.invoiceType,
        invoice.documentStatus,
        Number(invoice.grandTotal),
        nextPaidAmount,
      );
      const updateResult = await tx.salesInvoice.updateMany({
        where: { id: invoice.id, paidAmount: invoice.paidAmount },
        data: { paidAmount: nextPaidAmount, paymentStatus: nextPaymentStatus },
      });
      if (updateResult.count !== 1) {
        throw new BadRequestException(
          "Invoice balance changed; refresh and try again",
        );
      }

      const [cashAccount, bankAccount, receivableAccount] = await Promise.all([
        this.accounting.resolveSystemAccount(
          tx,
          businessId,
          "CASH_DEFAULT",
          "1010",
        ),
        this.accounting.resolveSystemAccount(
          tx,
          businessId,
          "BANK_DEFAULT",
          "1000",
        ),
        this.accounting.resolveSystemAccount(
          tx,
          businessId,
          "AR_CONTROL",
          "1030",
        ),
      ]);
      if (!cashAccount || !bankAccount || !receivableAccount) {
        throw new BadRequestException(
          "Cash, bank, and accounts receivable accounts must be configured",
        );
      }
      const payment = await tx.payment.create({
        data: {
          branchId: invoice.branchId,
          type: "CUSTOMER_RECEIPT",
          customerId: invoice.customerId,
          mode: dto.mode,
          amount: dto.amount,
          paymentDate: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
          reference: dto.reference,
          idempotencyKey: dto.idempotencyKey || null,
        },
      });
      await tx.paymentAllocation.createMany({
        data: {
          paymentId: payment.id,
          salesInvoiceId: invoice.id,
          amount: dto.amount,
        },
      });

      const paymentAccount =
        dto.mode === PaymentMode.CASH ? cashAccount : bankAccount;
      await this.accounting.createBalancedJournal(tx, {
        businessId,
        entryNumber: `JRN-${invoice.invoiceNumber}-PAY-${payment.id}`,
        date: payment.paymentDate,
        branchId: invoice.branchId,
        narration: `Payment received for ${invoice.invoiceNumber}`,
        reference: payment.reference || invoice.invoiceNumber,
        sourceType: "CUSTOMER_RECEIPT",
        idempotencyKey: `sales-payment:${payment.id}`,
        lines: [
          {
            accountId: paymentAccount.id,
            debit: dto.amount,
            credit: 0,
            notes: `Received by ${dto.mode}`,
          },
          {
            accountId: receivableAccount.id,
            debit: 0,
            credit: dto.amount,
            partyType: "CUSTOMER",
            partyId: invoice.customerId,
            notes: `Invoice ${invoice.invoiceNumber} payment`,
          },
        ],
      });

      return tx.salesInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
    });
  }

  async generateRecurringInvoice(
    businessId: string,
    branchId: string | undefined,
    templateId: string,
  ) {
    const template = await this.prisma.salesInvoice.findFirst({
      where: {
        id: templateId,
        invoiceType: InvoiceType.RECURRING_INVOICE,
        documentStatus: { not: DocumentStatus.CANCELLED },
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: {
        customer: true,
        items: true,
        branch: { include: { business: true } },
      },
    });
    if (!template) {
      throw new NotFoundException("Recurring invoice template not found");
    }
    if (template.isRecurringActive === false) {
      throw new BadRequestException("Recurring invoice template is inactive");
    }

    const templateMeta =
      template.deliveryMetadata && typeof template.deliveryMetadata === "object"
        ? (template.deliveryMetadata as Record<string, any>)
        : {};
    const invoiceDate = new Date();
    const creditDays = Number(template.customer?.creditPeriodDays ?? 30);
    const dueDate = new Date(
      invoiceDate.getTime() + creditDays * 24 * 60 * 60 * 1000,
    );
    const generatedInvoice = await this.create(businessId, template.branchId, {
      customerId: template.customerId,
      invoiceType: InvoiceType.TAX_INVOICE,
      incomeAccountId: template.incomeAccountId || undefined,
      invoiceDate: invoiceDate.toISOString(),
      dueDate: dueDate.toISOString(),
      billingAddress: template.billingAddress || undefined,
      pricesIncludeTax: template.pricesIncludeTax,
      discountAmount: Number(template.discountAmount),
      additionalCharges: Number(template.additionalCharges),
      additionalChargeLines: Array.isArray(template.additionalChargeLines)
        ? (template.additionalChargeLines as any[]).map((charge) => ({
            type: charge.type || "Other",
            name: charge.name || "",
            amount: Number(charge.amount || 0),
            gstRate: Number(charge.gstRate || 0),
          }))
        : undefined,
      deliveryMetadata: {
        ...(templateMeta.placeOfSupplyCode
          ? { placeOfSupplyCode: templateMeta.placeOfSupplyCode }
          : {}),
        generatedFromRecurringId: template.id,
        generatedFromRecurringNumber: template.invoiceNumber,
      },
      notes: template.notes || undefined,
      terms: template.terms || undefined,
      items: template.items.map((item) => ({
        variantId: item.variantId,
        description: item.description || undefined,
        unitName: item.unitName || undefined,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        gstRate: Number(item.gstRate),
        discountAmount: Number(item.discountAmount),
      })),
    });

    const nextRunDate = computeNextRecurrenceDate(
      invoiceDate,
      template.recurrenceFrequency || RecurrenceFrequency.MONTHLY,
    );
    const updatedMeta = {
      ...templateMeta,
      lastGeneratedAt: invoiceDate.toISOString(),
      nextRunDate: nextRunDate.toISOString(),
      generatedCount: Number(templateMeta.generatedCount || 0) + 1,
      lastGeneratedInvoiceId: generatedInvoice.id,
      lastGeneratedInvoiceNumber: generatedInvoice.invoiceNumber,
    };

    if (typeof this.prisma.salesInvoice?.update === "function") {
      await this.prisma.salesInvoice.update({
        where: { id: template.id },
        data: {
          deliveryMetadata: updatedMeta as Prisma.InputJsonValue,
        },
      });
    }
    if (
      template.branch?.business?.tenantId &&
      typeof this.prisma.auditLog?.create === "function"
    ) {
      await this.prisma.auditLog.create({
        data: {
          tenantId: template.branch.business.tenantId,
          businessId: template.branch.businessId,
          action: "GENERATE_RECURRING_INVOICE",
          entityType: "SalesInvoice",
          entityId: template.id,
          diff: {
            generatedInvoiceId: generatedInvoice.id,
            generatedInvoiceNumber: generatedInvoice.invoiceNumber,
            nextRunDate: nextRunDate.toISOString(),
          },
        },
      });
    }

    return generatedInvoice;
  }

  async toggleRecurringActive(
    businessId: string,
    branchId: string | undefined,
    templateId: string,
    active: boolean,
    userId?: string,
  ) {
    const template = await this.prisma.salesInvoice.findFirst({
      where: {
        id: templateId,
        invoiceType: InvoiceType.RECURRING_INVOICE,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: { branch: { include: { business: true } } },
    });
    if (!template) {
      throw new NotFoundException("Recurring invoice template not found");
    }
    if (template.documentStatus === DocumentStatus.CANCELLED) {
      throw new BadRequestException(
        "Cancelled recurring invoice templates cannot be updated",
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.salesInvoice.update({
        where: { id: template.id },
        data: { isRecurringActive: active },
      });
      await tx.auditLog.create({
        data: {
          tenantId: template.branch.business.tenantId,
          businessId: template.branch.businessId,
          userId,
          action: active ? "ACTIVATE_RECURRING" : "DEACTIVATE_RECURRING",
          entityType: "SalesInvoice",
          entityId: template.id,
          diff: { isRecurringActive: { from: template.isRecurringActive, to: active } },
        },
      });
      return enrichInvoiceStatuses(updated);
    });
  }

  async updateDraft(
    businessId: string,
    branchId: string | undefined,
    documentId: string,
    dto: CreateInvoiceDto,
    userId?: string,
  ) {
    const existing = await this.prisma.salesInvoice.findFirst({
      where: {
        id: documentId,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: { branch: { include: { business: true } } },
    });
    if (!existing) {
      throw new NotFoundException("Sales document not found");
    }
    if (existing.documentStatus !== DocumentStatus.DRAFT) {
      throw new BadRequestException(
        "Posted or cancelled documents cannot be edited",
      );
    }

    const invoiceType = (dto.invoiceType || existing.invoiceType) as InvoiceType;
    const customer = dto.customerId
      ? await this.prisma.customer.findFirst({
          where: { id: dto.customerId, businessId, isActive: true },
        })
      : await this.prisma.customer.findUnique({
          where: { id: existing.customerId },
        });
    if (!customer) {
      throw new NotFoundException("Customer not found");
    }

    const additionalChargeLines = dto.additionalChargeLines;
    const additionalCharges = additionalChargeLines
      ? additionalChargeLines.reduce((total, charge) => total + charge.amount, 0)
      : dto.additionalCharges || 0;

    if (invoiceType === InvoiceType.BILL_OF_SUPPLY) {
      for (const charge of additionalChargeLines || []) {
        if (Number(charge.gstRate) !== 0) {
          throw new BadRequestException(
            "Non-zero GST rate is not allowed on Bill of Supply charges",
          );
        }
      }
    }
    if (invoiceType === InvoiceType.TAX_INVOICE) {
      for (const charge of additionalChargeLines || []) {
        if (!ALLOWED_SALES_GST_RATES.has(Number(charge.gstRate))) {
          throw new BadRequestException(
            `Invalid GST rate ${charge.gstRate}% on additional charge. Allowed rates: 0, 0.1, 0.25, 3, 5, 12, 18, 28`,
          );
        }
      }
    }

    const variantIds = Array.from(
      new Set(dto.items.map((item) => item.variantId)),
    );
    const validVariants = await this.prisma.productVariant.findMany({
      where: {
        id: { in: variantIds },
        product: { businessId, branchId: existing.branchId } as any,
      },
      select: {
        id: true,
        isTaxInclusive: true,
        purchasePrice: true,
        product: {
          select: {
            isTaxInclusive: true,
            unit: { select: { decimalPlaces: true, quantityType: true } },
          },
        },
      },
    });
    if (validVariants.length !== variantIds.length) {
      throw new BadRequestException(
        "One or more selected products do not belong to this business",
      );
    }
    const variantUnitMap = new Map(
      validVariants.map((variant: any) => [variant.id, variant.product?.unit]),
    );
    const variantPurchasePriceMap = new Map(
      validVariants.map((variant: any) => [variant.id, Number(variant.purchasePrice || 0)]),
    );
    for (const item of dto.items) {
      const unit = variantUnitMap.get(item.variantId);
      if (unit) {
        const qtyErr = validateUnitQuantity(item.quantity, unit);
        if (qtyErr) throw new BadRequestException(qtyErr);
      }
    }
    const variantTaxInclusiveMap = new Map(
      validVariants.map((variant) => [
        variant.id,
        Boolean(variant.isTaxInclusive ?? variant.product.isTaxInclusive),
      ]),
    );

    const gstCalculation = calculateGstInvoice(
      existing.branch.stateCode,
      dto.placeOfSupplyCode ||
        customer.shippingStateCode ||
        customer.billingStateCode ||
        existing.branch.stateCode,
      dto.items.map((i) => ({
        id: i.variantId,
        name: i.description?.trim() || "Item",
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discountAmount: i.discountAmount || 0,
        gstRate: i.gstRate,
        isTaxInclusive:
          invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? false
            : i.isTaxInclusive ??
              variantTaxInclusiveMap.get(i.variantId) ??
              Boolean(dto.pricesIncludeTax),
      })),
      dto.discountAmount || 0,
      {
        pricesIncludeTax: Boolean(dto.pricesIncludeTax),
        sellerRegisteredForGst:
          invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
          invoiceType !== InvoiceType.NON_GST,
        otherCharges: additionalCharges,
        taxableCharges: (additionalChargeLines || []).map((charge) => ({
          amount: charge.amount,
          gstRate: charge.gstRate,
        })),
        taxMode: invoiceType === InvoiceType.BILL_OF_SUPPLY ? "NONE" : "GST",
      },
    );

    return this.prisma.$transaction(async (tx) => {
      await tx.salesInvoiceItem.deleteMany({
        where: { salesInvoiceId: existing.id },
      });
      const updated = await tx.salesInvoice.update({
        where: { id: existing.id },
        data: {
          customerId: customer.id,
          ...(invoiceType === InvoiceType.RECURRING_INVOICE
            ? {
                recurrenceFrequency:
                  dto.recurrenceFrequency ||
                  existing.recurrenceFrequency ||
                  RecurrenceFrequency.MONTHLY,
              }
            : {}),
          invoiceDate: dto.invoiceDate ? new Date(dto.invoiceDate) : existing.invoiceDate,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : existing.dueDate,
          taxableAmount: gstCalculation.totalTaxable,
          cgstAmount: gstCalculation.totalCgst,
          sgstAmount: gstCalculation.totalSgst,
          igstAmount: gstCalculation.totalIgst,
          totalTax: gstCalculation.totalTax,
          productGstAmount: gstCalculation.productTotalTax,
          freightGstAmount: gstCalculation.freightTotalTax,
          discountAmount: dto.discountAmount || 0,
          additionalCharges,
          additionalChargeLines: additionalChargeLines
            ? (additionalChargeLines.map((charge) => ({
                type: charge.type,
                name: charge.name || "",
                amount: charge.amount,
                gstRate: charge.gstRate,
              })) as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          pricesIncludeTax: Boolean(dto.pricesIncludeTax),
          roundOff: gstCalculation.roundOffAmount,
          grandTotal: gstCalculation.netTotal,
          billingAddress: dto.billingAddress ?? existing.billingAddress,
          deliveryMetadata:
            dto.deliveryMetadata !== undefined
              ? (dto.deliveryMetadata as Prisma.InputJsonValue)
              : undefined,
          notes: dto.notes ?? existing.notes,
          terms: dto.terms ?? existing.terms,
          documentStatus: DocumentStatus.DRAFT,
          paymentStatus: null,
        },
      });
      for (const item of gstCalculation.items) {
        const lineDto = dto.items.find((line) => line.variantId === item.id);
        await tx.salesInvoiceItem.create({
          data: {
            salesInvoiceId: existing.id,
            variantId: item.id,
            description: lineDto?.description?.trim() || undefined,
            unitName: lineDto?.unitName,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountAmount: item.discountAmount || 0,
            taxableValue: item.taxableValue,
            gstRate: item.gstRate,
            cgstAmount: item.cgstAmount,
            sgstAmount: item.sgstAmount,
            igstAmount: item.igstAmount,
            totalAmount: item.totalAmount,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          tenantId: existing.branch.business.tenantId,
          businessId: existing.branch.businessId,
          userId,
          action: "UPDATE_DRAFT",
          entityType: "SalesInvoice",
          entityId: existing.id,
        },
      });
      return enrichInvoiceStatuses(updated);
    });
  }

  async issueDraftDocument(
    businessId: string,
    branchId: string | undefined,
    documentId: string,
    userId: string,
  ) {
    const document = await this.prisma.salesInvoice.findFirst({
      where: {
        id: documentId,
        documentStatus: DocumentStatus.DRAFT,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: {
        customer: true,
        items: {
          include: {
            variant: { select: { id: true, purchasePrice: true } },
          },
        },
        branch: { include: { business: true } },
      },
    });
    if (!document) {
      throw new NotFoundException("Draft sales document not found");
    }
    if (document.invoiceType === InvoiceType.RECURRING_INVOICE) {
      throw new BadRequestException(
        "Recurring invoice templates cannot be issued directly; use Generate Invoice instead.",
      );
    }

    const invoiceType = document.invoiceType;
    const isCreditDocument =
      invoiceType === InvoiceType.CREDIT_NOTE ||
      invoiceType === InvoiceType.SALES_RETURN;
    const shouldPostAccounting = ACCOUNTING_DOCUMENT_TYPES.has(invoiceType);
    const stockTreatment =
      (document.deliveryMetadata as Record<string, any> | null)
        ?.stockTreatment || "Restock";
    const shouldUpdateStock =
      STOCK_OUT_DOCUMENT_TYPES.has(invoiceType) ||
      (STOCK_IN_DOCUMENT_TYPES.has(invoiceType) &&
        (invoiceType !== InvoiceType.SALES_RETURN ||
          stockTreatment === "Restock"));
    const absNetTotal = Math.abs(Number(document.grandTotal));
    const absTaxable = Math.abs(Number(document.taxableAmount));
    const absCgst = Math.abs(Number(document.cgstAmount));
    const absSgst = Math.abs(Number(document.sgstAmount));
    const absIgst = Math.abs(Number(document.igstAmount));
    const absRoundOff = Number(document.roundOff);
    const documentChargeLines = Array.isArray(document.additionalChargeLines)
      ? (document.additionalChargeLines as Array<{ amount?: number; gstRate?: number }>)
      : undefined;
    const salesChargeBreakdown = getSalesChargeBreakdown(
      invoiceType,
      Math.abs(Number(document.additionalCharges)),
      documentChargeLines,
      {
        isInterState: absIgst > 0,
        sellerRegisteredForGst: absCgst + absSgst + absIgst > 0,
      },
    );

    return this.prisma.$transaction(async (tx) => {
      const stockResult = shouldUpdateStock
        ? await this.applySalesStockUpdates(tx, {
            businessId,
            preferredBranchId: document.branchId,
            invoiceType,
            invoiceNumber: document.invoiceNumber,
            items: document.items.map((item: any) => ({
              variantId: item.variantId,
              quantity: Number(item.quantity),
              purchasePrice: item.variant?.purchasePrice || 0,
            })),
          })
        : {
            totalCogs: 0,
            movements: [] as Array<{
              branchId: string;
              variantId: string;
              type: StockMovementType;
              quantity: number;
              unitCost: number;
              totalCost: number;
              notes: string;
            }>,
          };

      let journalEntryId = document.journalEntryId;

      if (shouldPostAccounting && !journalEntryId) {
        journalEntryId = await this.postSalesMainJournal(tx, {
          businessId,
          branchId: document.branchId,
          customer: document.customer,
          invoiceNumber: document.invoiceNumber,
          invoiceDate: document.invoiceDate,
          invoiceType,
          isCreditDocument,
          incomeAccountId: document.incomeAccountId || undefined,
          sourceId: document.id,
          totalTaxable: absTaxable,
          totalCgst: absCgst,
          totalSgst: absSgst,
          totalIgst: absIgst,
          roundOffAmount: absRoundOff,
          netTotal: absNetTotal,
          isInterState: absIgst > 0,
          chargeBreakdown: salesChargeBreakdown,
          cogsAmount: stockResult.totalCogs,
        });
      }

      for (const movement of stockResult.movements) {
        await tx.stockMovement.create({
          data: {
            ...movement,
            referenceId: document.id,
          },
        });
      }

      const nextPaymentStatus = calculatePaymentStatus(
        invoiceType,
        DocumentStatus.POSTED,
        Number(document.grandTotal),
        Number(document.paidAmount),
      );
      const issued = await tx.salesInvoice.update({
        where: { id: document.id },
        data: {
          documentStatus: DocumentStatus.POSTED,
          paymentStatus: nextPaymentStatus,
          journalEntryId,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: document.branch.business.tenantId,
          businessId: document.branch.businessId,
          userId,
          action: "POST",
          entityType: "SalesInvoice",
          entityId: document.id,
          diff: {
            documentStatus: { from: DocumentStatus.DRAFT, to: DocumentStatus.POSTED },
            paymentStatus: nextPaymentStatus,
          },
        },
      });
      return enrichInvoiceStatuses(issued);
    });
  }

  async convertProforma(
    businessId: string,
    branchId: string | undefined,
    proformaId: string,
    dto: ConvertProformaDto,
    userId: string,
  ) {
    const proforma = await this.prisma.salesInvoice.findFirst({
      where: {
        id: proformaId,
        invoiceType: InvoiceType.PROFORMA,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: {
        items: true,
        branch: { include: { business: true } },
        adjustments: {
          where: { documentStatus: { not: DocumentStatus.CANCELLED } },
          select: { id: true, invoiceNumber: true, invoiceType: true },
        },
      },
    });
    if (!proforma) {
      throw new NotFoundException("Proforma invoice not found");
    }
    if (proforma.documentStatus === DocumentStatus.CANCELLED) {
      throw new BadRequestException("Cancelled proforma invoice cannot be converted");
    }
    const existingConverted = proforma.adjustments.find(
      (adj) =>
        adj.invoiceType === InvoiceType.TAX_INVOICE ||
        adj.invoiceType === InvoiceType.BILL_OF_SUPPLY,
    );
    if (existingConverted) {
      throw new BadRequestException(
        `Proforma invoice already converted to ${existingConverted.invoiceNumber}`,
      );
    }

    const paidAdvance = Number(proforma.paidAmount || 0);
    const requestedAdvance = Number(proforma.requestedAdvance || 0);
    if (paidAdvance <= 0) {
      throw new BadRequestException(
        "Advance payment is required before converting to Tax Invoice / Bill of Supply",
      );
    }
    if (requestedAdvance > 0 && paidAdvance < requestedAdvance) {
      throw new BadRequestException(
        `Advance payment of at least ₹${requestedAdvance.toFixed(2)} is required to proceed with transfer of goods`,
      );
    }

    if (
      dto.targetType === InvoiceType.BILL_OF_SUPPLY &&
      (!dto.sellerRegistrationType || dto.sellerRegistrationType === "REGULAR") &&
      proforma.items.some((item) => Number(item.gstRate || 0) > 0)
    ) {
      throw new BadRequestException(
        "Bill of Supply (GST Reg: Regular) only allows non-GST (0%) products. Use Tax Invoice or Composition/Unregistered.",
      );
    }

    const created = await this.create(businessId, proforma.branchId, {
      customerId: proforma.customerId,
      invoiceType: dto.targetType,
      relatedInvoiceId: proforma.id,
      invoiceDate: new Date().toISOString().slice(0, 10),
      dueDate: proforma.dueDate.toISOString().slice(0, 10),
      discountAmount: Number(proforma.discountAmount || 0),
      additionalCharges: Number(proforma.additionalCharges || 0),
      additionalChargeLines: Array.isArray(proforma.additionalChargeLines)
        ? (proforma.additionalChargeLines as any[]).map((charge) => ({
            type: charge.type || "Other",
            name: charge.name || "",
            amount: Number(charge.amount || 0),
            gstRate:
              dto.targetType === InvoiceType.BILL_OF_SUPPLY
                ? 0
                : Number(charge.gstRate || 0),
          }))
        : undefined,
      pricesIncludeTax:
        dto.targetType === InvoiceType.BILL_OF_SUPPLY ? false : proforma.pricesIncludeTax,
      billingAddress: proforma.billingAddress || undefined,
      notes: proforma.notes || undefined,
      terms: proforma.terms || undefined,
      sellerRegistrationType: dto.sellerRegistrationType,
      items: proforma.items.map((item) => ({
        variantId: item.variantId,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discountAmount: Number(item.discountAmount || 0),
        gstRate:
          dto.targetType === InvoiceType.BILL_OF_SUPPLY
            ? 0
            : Number(item.gstRate || 0),
        unitName: item.unitName || undefined,
        isTaxInclusive:
          dto.targetType === InvoiceType.BILL_OF_SUPPLY ? false : undefined,
      })),
    });

    const appliedAdvance = Math.min(paidAdvance, Number(created.grandTotal || 0));
    if (appliedAdvance > 0) {
      const nextPaymentStatus = calculatePaymentStatus(
        created.invoiceType,
        DocumentStatus.POSTED,
        Number(created.grandTotal || 0),
        appliedAdvance,
      );
      await this.prisma.$transaction(async (tx) => {
        await tx.salesInvoice.update({
          where: { id: created.id },
          data: {
            paidAmount: appliedAdvance,
            paymentStatus: nextPaymentStatus,
          },
        });
        await tx.auditLog.create({
          data: {
            tenantId: proforma.branch.business.tenantId,
            businessId: proforma.branch.businessId,
            userId,
            action: "CONVERT_PROFORMA",
            entityType: "SalesInvoice",
            entityId: created.id,
            diff: {
              fromProforma: proforma.invoiceNumber,
              toInvoice: created.invoiceNumber,
              advanceApplied: appliedAdvance,
            },
          },
        });
      });
    }

    return this.prisma.salesInvoice.findUniqueOrThrow({
      where: { id: created.id },
      include: { customer: true, branch: true, items: true },
    });
  }

  async acknowledgeDelivery(
    businessId: string,
    branchId: string | undefined,
    challanId: string,
    dto: AcknowledgeDeliveryDto,
    userId: string,
  ) {
    const challan = await this.prisma.salesInvoice.findFirst({
      where: {
        id: challanId,
        invoiceType: InvoiceType.DELIVERY_CHALLAN,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: { branch: { include: { business: true } } },
    });
    if (!challan) {
      throw new NotFoundException("Delivery challan not found");
    }
    if (challan.documentStatus === DocumentStatus.CANCELLED) {
      throw new BadRequestException("Cancelled delivery challan cannot be acknowledged");
    }

    const existingMeta =
      challan.deliveryMetadata && typeof challan.deliveryMetadata === "object"
        ? (challan.deliveryMetadata as Record<string, any>)
        : {};
    const nextMeta = {
      ...existingMeta,
      acknowledgement: {
        receivedBy: dto.receivedBy.trim(),
        receivedDate: dto.receivedDate,
        receivedQuantity: dto.receivedQuantity,
        deliveryStatus: dto.deliveryStatus,
        receiverSignature: dto.receiverSignature?.trim() || "",
        acknowledgedAt: new Date().toISOString(),
      },
    };

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.salesInvoice.update({
        where: { id: challan.id },
        data: { deliveryMetadata: nextMeta as Prisma.InputJsonValue },
        include: { customer: true, branch: true, items: true },
      });
      await tx.auditLog.create({
        data: {
          tenantId: challan.branch.business.tenantId,
          businessId: challan.branch.businessId,
          userId,
          action: "ACKNOWLEDGE_DELIVERY",
          entityType: "SalesInvoice",
          entityId: challan.id,
          diff: nextMeta.acknowledgement as Prisma.InputJsonValue,
        },
      });
      return updated;
    });
  }

  async cancelInvoice(
    id: string,
    businessId: string,
    branchId?: string,
    userId?: string,
    reason?: string,
  ) {
    const trimmedReason = reason?.trim();
    if (!trimmedReason) {
      throw new BadRequestException("Cancellation reason is required");
    }

    const invoice = await this.prisma.salesInvoice.findFirst({
      where: {
        id,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: {
        items: true,
        branch: { include: { business: true } },
        journalEntry: { select: { status: true } },
      },
    });

    if (!invoice) throw new NotFoundException("Invoice not found");
    if (invoice.documentStatus === DocumentStatus.CANCELLED) {
      throw new BadRequestException("Document is already cancelled");
    }
    if (Number(invoice.paidAmount) > 0) {
      throw new BadRequestException(
        "Refund or reverse recorded payments before cancelling this document",
      );
    }
    if (
      (invoice.invoiceType === InvoiceType.CREDIT_NOTE ||
        invoice.invoiceType === InvoiceType.SALES_RETURN) &&
      Number(invoice.settledAmount || 0) > 0.005
    ) {
      throw new BadRequestException(
        "Reverse or unapply credit note settlements before cancelling this credit note",
      );
    }

    const wasPosted = invoice.documentStatus === DocumentStatus.POSTED;
    const stockTreatment =
      (invoice.deliveryMetadata as Record<string, any> | null)
        ?.stockTreatment || "Restock";
    const shouldReverseStock =
      wasPosted &&
      (STOCK_OUT_DOCUMENT_TYPES.has(invoice.invoiceType) ||
        invoice.invoiceType === InvoiceType.DEBIT_NOTE ||
        (STOCK_IN_DOCUMENT_TYPES.has(invoice.invoiceType) &&
          (invoice.invoiceType === InvoiceType.CREDIT_NOTE
            ? Boolean(invoice.physicalReturn) &&
              invoice.stockDisposition === "RESTOCK_SELLABLE"
            : invoice.invoiceType !== InvoiceType.SALES_RETURN ||
              stockTreatment === "Restock")));

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.salesInvoice.update({
        where: { id },
        data: {
          documentStatus: DocumentStatus.CANCELLED,
          paymentStatus: null,
          cancelledAt: new Date(),
          cancellationReason: trimmedReason,
        },
      });

      if (
        wasPosted &&
        invoice.journalEntryId &&
        invoice.journalEntry?.status !== "REVERSED"
      ) {
        await this.accounting.reverseJournal(
          tx,
          invoice.branch.businessId,
          invoice.journalEntryId,
          `JRN-CANCEL-${invoice.invoiceNumber}`,
          `Cancellation reversal for ${invoice.invoiceNumber}: ${trimmedReason}`,
          invoice.branchId,
        );
      }

      if (wasPosted && typeof tx.journalEntry?.findFirst === "function") {
        const freightJournal = await tx.journalEntry.findFirst({
          where: {
            businessId: invoice.branch.businessId,
            sourceType: "SALES_FREIGHT",
            sourceId: invoice.id,
            status: "POSTED",
          },
          select: { id: true },
        });
        if (freightJournal) {
          await this.accounting.reverseJournal(
            tx,
            invoice.branch.businessId,
            freightJournal.id,
            `JRN-CANCEL-${invoice.invoiceNumber}-FREIGHT`,
            `Freight cancellation reversal for ${invoice.invoiceNumber}: ${trimmedReason}`,
            invoice.branchId,
          );
        }
      }

      if (shouldReverseStock) {
        if (
          STOCK_OUT_DOCUMENT_TYPES.has(invoice.invoiceType) ||
          invoice.invoiceType === InvoiceType.DEBIT_NOTE
        ) {
          const outMovements =
            typeof tx.stockMovement.findMany === "function"
              ? await tx.stockMovement.findMany({
                  where: {
                    referenceId: invoice.id,
                    type: StockMovementType.OUT_SALE,
                  },
                })
              : [];
          if (outMovements.length > 0) {
            for (const mov of outMovements) {
              await tx.stockBalance.updateMany({
                where: { branchId: mov.branchId, variantId: mov.variantId },
                data: { quantity: { increment: mov.quantity } },
              });
              await tx.stockMovement.create({
                data: {
                  branchId: mov.branchId,
                  variantId: mov.variantId,
                  type: StockMovementType.RETURN_IN_CREDIT_NOTE,
                  quantity: mov.quantity,
                  unitCost: mov.unitCost,
                  totalCost: mov.totalCost,
                  referenceId: invoice.id,
                  notes: `Cancelled ${invoice.invoiceNumber}: ${trimmedReason}`,
                },
              });
            }
          } else if (invoice.invoiceType !== InvoiceType.DEBIT_NOTE) {
            for (const item of invoice.items) {
              await tx.stockBalance.updateMany({
                where: { branchId: invoice.branchId, variantId: item.variantId },
                data: { quantity: { increment: item.quantity } },
              });
              await tx.stockMovement.create({
                data: {
                  branchId: invoice.branchId,
                  variantId: item.variantId,
                  type: StockMovementType.RETURN_IN_CREDIT_NOTE,
                  quantity: item.quantity,
                  unitCost: item.unitPrice,
                  totalCost: item.totalAmount,
                  referenceId: invoice.id,
                  notes: `Cancelled ${invoice.invoiceNumber}: ${trimmedReason}`,
                },
              });
            }
          }
        } else {
          const returnInMovements =
            typeof tx.stockMovement.findMany === "function"
              ? await tx.stockMovement.findMany({
                  where: {
                    referenceId: invoice.id,
                    type: StockMovementType.RETURN_IN_CREDIT_NOTE,
                  },
                })
              : [];
          if (returnInMovements.length > 0) {
            for (const mov of returnInMovements) {
              await tx.stockBalance.updateMany({
                where: { branchId: mov.branchId, variantId: mov.variantId },
                data: { quantity: { decrement: mov.quantity } },
              });
              await tx.stockMovement.create({
                data: {
                  branchId: mov.branchId,
                  variantId: mov.variantId,
                  type: StockMovementType.OUT_SALE,
                  quantity: mov.quantity,
                  unitCost: mov.unitCost,
                  totalCost: mov.totalCost,
                  referenceId: invoice.id,
                  notes: `Cancelled ${invoice.invoiceNumber}: ${trimmedReason}`,
                },
              });
            }
          } else if (invoice.invoiceType !== InvoiceType.SALES_RETURN) {
            for (const item of invoice.items) {
              await tx.stockBalance.updateMany({
                where: { branchId: invoice.branchId, variantId: item.variantId },
                data: { quantity: { decrement: item.quantity } },
              });

              await tx.stockMovement.create({
                data: {
                  branchId: invoice.branchId,
                  variantId: item.variantId,
                  type: StockMovementType.OUT_SALE,
                  quantity: item.quantity,
                  unitCost: item.unitPrice,
                  totalCost: item.totalAmount,
                  referenceId: invoice.id,
                  notes: `Cancelled ${invoice.invoiceNumber}: ${trimmedReason}`,
                },
              });
            }
          }
        }
      }

      await tx.auditLog.create({
        data: {
          tenantId: invoice.branch.business.tenantId,
          businessId: invoice.branch.businessId,
          userId,
          action: "CANCEL",
          entityType: "SalesInvoice",
          entityId: invoice.id,
          diff: {
            documentStatus: {
              from: invoice.documentStatus,
              to: DocumentStatus.CANCELLED,
            },
            reason: trimmedReason,
          },
        },
      });

      return enrichInvoiceStatuses(updated);
    });
  }

  private async isPerpetualInventory(tx: any, businessId: string) {
    if (typeof tx.accountingSettings?.findUnique !== "function") return true;
    const settings = await tx.accountingSettings.findUnique({
      where: { businessId },
      select: { inventoryMethod: true },
    });
    return settings?.inventoryMethod !== "PERIODIC";
  }

  private async computeDeliveryChallanCogs(
    tx: any,
    deliveryChallanId: string,
    branchId: string,
    items: Array<{ variantId: string; quantity: number; purchasePrice?: unknown }>,
  ) {
    if (typeof tx.stockMovement?.findMany === "function") {
      const movements = await tx.stockMovement.findMany({
        where: {
          referenceId: deliveryChallanId,
          type: StockMovementType.OUT_SALE,
        },
        select: { totalCost: true },
      });
      if (movements.length > 0) {
        return roundMoney(
          movements.reduce((sum: number, m: any) => sum + Number(m.totalCost || 0), 0),
        );
      }
    }
    let total = 0;
    for (const item of items) {
      const balance = await tx.stockBalance.findUnique({
        where: { branchId_variantId: { branchId, variantId: item.variantId } },
      });
      const unitCost = resolveSalesInventoryUnitCost(balance, item.purchasePrice);
      total = roundMoney(total + roundMoney(item.quantity * unitCost));
    }
    return total;
  }

  private async applySalesStockUpdates(
    tx: any,
    params: {
      businessId: string;
      preferredBranchId: string;
      invoiceType: string;
      invoiceNumber: string;
      isStockOutOverride?: boolean;
      items: Array<{
        variantId: string;
        name?: string;
        quantity: number;
        purchasePrice?: unknown;
      }>;
    },
  ) {
    const {
      businessId,
      preferredBranchId,
      invoiceType,
      invoiceNumber,
      isStockOutOverride,
      items,
    } = params;
    const isStockOut =
      Boolean(isStockOutOverride) || STOCK_OUT_DOCUMENT_TYPES.has(invoiceType);
    const movements: Array<{
      branchId: string;
      variantId: string;
      type: StockMovementType;
      quantity: number;
      unitCost: number;
      totalCost: number;
      notes: string;
    }> = [];
    let totalCogs = 0;

    for (const item of items) {
      const qty = Number(item.quantity);
      if (isStockOut) {
        const primaryBalance = await tx.stockBalance.findUnique({
          where: {
            branchId_variantId: {
              branchId: preferredBranchId,
              variantId: item.variantId,
            },
          },
        });
        const primaryQty = Math.max(0, Number(primaryBalance?.quantity || 0));

        if (primaryBalance && primaryQty >= qty) {
          await tx.stockBalance.update({
            where: { id: primaryBalance.id },
            data: { quantity: { decrement: qty } },
          });
          const unitCost = roundMoney(
            resolveSalesInventoryUnitCost(primaryBalance, item.purchasePrice),
          );
          const totalCost = roundMoney(qty * unitCost);
          totalCogs = roundMoney(totalCogs + totalCost);
          movements.push({
            branchId: preferredBranchId,
            variantId: item.variantId,
            type: StockMovementType.OUT_SALE,
            quantity: qty,
            unitCost,
            totalCost,
            notes: `Dispatched against ${invoiceNumber}`,
          });
        } else {
          const branchBalances =
            typeof tx.stockBalance.findMany === "function"
              ? await tx.stockBalance.findMany({
                  where: {
                    variantId: item.variantId,
                    branch: { businessId },
                  },
                })
              : primaryBalance
                ? [primaryBalance]
                : [];
          const orderedBalances = [...branchBalances].sort((a, b) => {
            if (a.branchId === preferredBranchId) return -1;
            if (b.branchId === preferredBranchId) return 1;
            return Number(b.quantity || 0) - Number(a.quantity || 0);
          });
          const totalAvailable = roundQuantity(
            orderedBalances.reduce(
              (sum, b) => sum + Math.max(0, Number(b.quantity || 0)),
              0,
            ),
          );
          if (roundQuantity(qty) > totalAvailable) {
            throw new BadRequestException(
              `Insufficient stock for ${item.name || item.variantId} (available: ${totalAvailable}, requested: ${qty})`,
            );
          }

          let remainingToDeduct = roundQuantity(qty);
          for (const bal of orderedBalances) {
            if (remainingToDeduct <= 0) break;
            const balQty = roundQuantity(Math.max(0, Number(bal.quantity || 0)));
            if (balQty <= 0) continue;
            const deductQty = roundQuantity(Math.min(remainingToDeduct, balQty));
            await tx.stockBalance.update({
              where: { id: bal.id },
              data: { quantity: { decrement: deductQty } },
            });
            const unitCost = roundMoney(
              resolveSalesInventoryUnitCost(bal, item.purchasePrice),
            );
            const totalCost = roundMoney(deductQty * unitCost);
            totalCogs = roundMoney(totalCogs + totalCost);
            movements.push({
              branchId: bal.branchId || preferredBranchId,
              variantId: item.variantId,
              type: StockMovementType.OUT_SALE,
              quantity: deductQty,
              unitCost,
              totalCost,
              notes: `Dispatched against ${invoiceNumber}`,
            });
            remainingToDeduct = roundQuantity(remainingToDeduct - deductQty);
          }
        }
      } else {
        const balance = await tx.stockBalance.findUnique({
          where: {
            branchId_variantId: {
              branchId: preferredBranchId,
              variantId: item.variantId,
            },
          },
        });
        const unitCost = roundMoney(
          resolveSalesInventoryUnitCost(balance, item.purchasePrice),
        );
        const totalCost = roundMoney(qty * unitCost);
        totalCogs = roundMoney(totalCogs + totalCost);
        if (balance) {
          await tx.stockBalance.update({
            where: { id: balance.id },
            data: { quantity: { increment: qty } },
          });
        } else {
          await tx.stockBalance.create({
            data: {
              branchId: preferredBranchId,
              variantId: item.variantId,
              quantity: qty,
              averageCost: unitCost,
            },
          });
        }
        movements.push({
          branchId: preferredBranchId,
          variantId: item.variantId,
          type: StockMovementType.RETURN_IN_CREDIT_NOTE,
          quantity: qty,
          unitCost,
          totalCost,
          notes: `Returned against ${invoiceNumber}`,
        });
      }
    }

    return { totalCogs, movements };
  }

  private async postSalesMainJournal(
    tx: any,
    params: {
      businessId: string;
      branchId: string;
      customer: { id: string; name: string };
      invoiceNumber: string;
      invoiceDate: Date;
      invoiceType: string;
      isCreditDocument: boolean;
      incomeAccountId?: string;
      sourceId?: string;
      entryNumberPrefix?: string;
      totalTaxable: number;
      totalCgst: number;
      totalSgst: number;
      totalIgst: number;
      roundOffAmount: number;
      netTotal: number;
      isInterState: boolean;
      chargeBreakdown: ReturnType<typeof getSalesChargeBreakdown>;
      cogsAmount?: number;
      writeOffCogsAmount?: number;
      debitNoteReason?: DebitNoteReasonCode;
      additionalChargeLines?: Array<{
        type?: string;
        name?: string;
        amount: number;
        gstRate?: number;
      }>;
    },
  ): Promise<string | null> {
    const {
      businessId,
      branchId,
      customer,
      invoiceNumber,
      invoiceDate,
      invoiceType,
      isCreditDocument,
      incomeAccountId,
      sourceId,
      entryNumberPrefix,
      totalTaxable,
      totalCgst,
      totalSgst,
      totalIgst,
      roundOffAmount,
      netTotal,
      isInterState,
      chargeBreakdown,
      cogsAmount,
      writeOffCogsAmount,
      debitNoteReason,
      additionalChargeLines = [],
    } = params;

    const effectiveCogsAmount = roundMoney(Math.max(0, Number(cogsAmount || 0)));
    const effectiveWriteOffCogs = roundMoney(
      Math.max(0, Number(writeOffCogsAmount || 0)),
    );
    const isPerpetual =
      (effectiveCogsAmount > 0 || effectiveWriteOffCogs > 0) &&
      (await this.isPerpetualInventory(tx, businessId));
    const shouldPostPerpetualCogs = effectiveCogsAmount > 0 && isPerpetual;
    const shouldPostWriteOffCogs = effectiveWriteOffCogs > 0 && isPerpetual;

    const [
      arAcc,
      salesAcc,
      freightAcc,
      serviceAcc,
      otherIncomeAcc,
      cgstAcc,
      sgstAcc,
      igstAcc,
      roundAcc,
      cogsAcc,
      inventoryAcc,
      writeOffAcc,
    ] = await Promise.all([
      this.accounting.resolveSystemAccount(
        tx,
        businessId,
        "AR_CONTROL",
        "1030",
        branchId,
      ),
      incomeAccountId
        ? tx.chartOfAccount.findFirst({
            where: { id: incomeAccountId, businessId, isActive: true },
          })
        : isCreditDocument
          ? this.accounting.resolveSystemAccount(
              tx,
              businessId,
              "SALES_RETURN",
              "4015",
              branchId,
            )
          : this.accounting.resolveSystemAccount(
              tx,
              businessId,
              "SALES_REVENUE",
              "4010",
              branchId,
            ),
      chargeBreakdown.freightChargeBase > 0
        ? this.accounting.resolveSystemAccount(
            tx,
            businessId,
            "FREIGHT_CHARGES",
            "4030",
            branchId,
          )
        : Promise.resolve(null),
      invoiceType === InvoiceType.DEBIT_NOTE &&
      debitNoteReason === DebitNoteReasonCode.ADDITIONAL_CHARGES
        ? this.accounting.resolveSystemAccount(
            tx,
            businessId,
            "SERVICE_INCOME",
            "4020",
            branchId,
          )
        : Promise.resolve(null),
      invoiceType === InvoiceType.DEBIT_NOTE &&
      debitNoteReason === DebitNoteReasonCode.ADDITIONAL_CHARGES
        ? this.accounting.resolveSystemAccount(
            tx,
            businessId,
            "OTHER_INCOME",
            "4040",
            branchId,
          )
        : Promise.resolve(null),
      this.accounting.findSystemAccount(tx, businessId, "OUTPUT_CGST", "2021", branchId),
      this.accounting.findSystemAccount(tx, businessId, "OUTPUT_SGST", "2022", branchId),
      this.accounting.findSystemAccount(tx, businessId, "OUTPUT_IGST", "2023", branchId),
      roundOffAmount !== 0
        ? this.accounting.resolveSystemAccount(
            tx,
            businessId,
            "ROUNDING",
            "5090",
            branchId,
          )
        : this.accounting.findSystemAccount(tx, businessId, "ROUNDING", "5090", branchId),
      shouldPostPerpetualCogs || shouldPostWriteOffCogs
        ? this.accounting.resolveSystemAccount(tx, businessId, "COGS", "5010", branchId)
        : Promise.resolve(null),
      shouldPostPerpetualCogs
        ? this.accounting.resolveSystemAccount(tx, businessId, "INVENTORY", "1020", branchId)
        : Promise.resolve(null),
      shouldPostWriteOffCogs
        ? this.accounting.resolveSystemAccount(
            tx,
            businessId,
            "INVENTORY_WRITE_OFF",
            "5060",
            branchId,
          )
        : Promise.resolve(null),
    ]);
    if (!arAcc || !salesAcc) {
      throw new BadRequestException(
        "Accounts receivable and sales revenue accounts must be configured",
      );
    }

    let targetSalesAccountId = salesAcc.id;
    if (invoiceType === InvoiceType.BILL_OF_SUPPLY && !incomeAccountId) {
      let exemptSalesAcc = await tx.chartOfAccount.findFirst({
        where: { businessId, branchId, code: "4020" },
      });
      if (!exemptSalesAcc) {
        exemptSalesAcc = await tx.chartOfAccount.create({
          data: {
            businessId,
            branchId,
            code: "4020",
            name: "Sales - Exempted Sales",
            group: salesAcc.group,
            isSystem: false,
          },
        });
      }
      targetSalesAccountId = exemptSalesAcc.id;
    }

    const isDebitOtherCustomIncome =
      invoiceType === InvoiceType.DEBIT_NOTE &&
      debitNoteReason === DebitNoteReasonCode.OTHER &&
      Boolean(incomeAccountId);
    const itemsTaxable = isDebitOtherCustomIncome
      ? roundMoney(
          Math.max(
            0,
            totalTaxable -
              chargeBreakdown.taxableChargeBase +
              chargeBreakdown.freightChargeBase,
          ),
        )
      : roundMoney(
          Math.max(0, totalTaxable - chargeBreakdown.taxableChargeBase),
        );
    const effectiveFreightChargeBase = isDebitOtherCustomIncome
      ? 0
      : chargeBreakdown.freightChargeBase;
    const invoiceArTotal = roundMoney(netTotal);

    const lines: Array<{
      journalEntryId: string;
      accountId: string;
      debit: number;
      credit: number;
      partyType?: string;
      partyId?: string;
      notes: string;
    }> = [];

    const journal = await tx.journalEntry.create({
      data: {
        businessId,
        entryNumber: entryNumberPrefix || `JRN-${invoiceNumber}`,
        date: invoiceDate,
        branchId,
        narration:
          invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? `Bill of Supply ${invoiceNumber} issued to ${customer.name}`
            : invoiceType === InvoiceType.DEBIT_NOTE
              ? `Debit Note ${invoiceNumber} issued to ${customer.name}`
              : `Sales Invoice ${invoiceNumber} issued to ${customer.name}`,
        reference: invoiceNumber,
        sourceType: "SALES_INVOICE",
        ...(sourceId ? { sourceId } : {}),
        status: "DRAFT",
        isPosted: false,
      },
    });

    if (invoiceArTotal !== 0) {
      const arDebit = isCreditDocument
        ? Math.max(0, -invoiceArTotal)
        : Math.max(0, invoiceArTotal);
      const arCredit = isCreditDocument
        ? Math.max(0, invoiceArTotal)
        : Math.max(0, -invoiceArTotal);
      lines.push({
        journalEntryId: journal.id,
        accountId: arAcc.id,
        debit: arDebit,
        credit: arCredit,
        partyType: "CUSTOMER",
        partyId: customer.id,
        notes: isCreditDocument
          ? `Credit due to ${customer.name}`
          : `Receivable from ${customer.name}`,
      });
    }

    if (itemsTaxable > 0) {
      lines.push({
        journalEntryId: journal.id,
        accountId: targetSalesAccountId,
        debit: isCreditDocument ? itemsTaxable : 0,
        credit: isCreditDocument ? 0 : itemsTaxable,
        notes: isCreditDocument
          ? "Sales reversal"
          : invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? "Sales - Exempted Sales"
            : "Operating Sales Revenue",
      });
    }

    if (effectiveFreightChargeBase > 0) {
      if (
        invoiceType === InvoiceType.DEBIT_NOTE &&
        debitNoteReason === DebitNoteReasonCode.ADDITIONAL_CHARGES &&
        additionalChargeLines.length > 0
      ) {
        const groupedCredits = new Map<
          string,
          { accountId: string; amount: number; label: string }
        >();
        for (const ch of additionalChargeLines) {
          const amt = roundMoney(Number(ch.amount || 0));
          if (amt <= 0) continue;
          const labelKey = `${ch.type || ""} ${ch.name || ""}`.toLowerCase();
          let targetAcc = otherIncomeAcc || freightAcc;
          let label = "Other Income billed to customer";
          if (
            labelKey.includes("freight") ||
            labelKey.includes("delivery")
          ) {
            targetAcc = freightAcc;
            label = "Freight Charges billed to customer";
          } else if (
            labelKey.includes("installation") ||
            labelKey.includes("service")
          ) {
            targetAcc = serviceAcc || otherIncomeAcc || freightAcc;
            label = "Service Income billed to customer";
          }
          if (!targetAcc) {
            throw new BadRequestException(
              "Income account for additional charges must be configured",
            );
          }
          const existing = groupedCredits.get(targetAcc.id);
          if (existing) {
            existing.amount = roundMoney(existing.amount + amt);
          } else {
            groupedCredits.set(targetAcc.id, {
              accountId: targetAcc.id,
              amount: amt,
              label,
            });
          }
        }
        for (const entry of groupedCredits.values()) {
          if (entry.amount > 0) {
            lines.push({
              journalEntryId: journal.id,
              accountId: entry.accountId,
              debit: 0,
              credit: entry.amount,
              notes: entry.label,
            });
          }
        }
      } else {
        if (!freightAcc) {
          throw new BadRequestException(
            "Freight Charges account must be configured",
          );
        }
        lines.push({
          journalEntryId: journal.id,
          accountId: freightAcc.id,
          debit: isCreditDocument ? chargeBreakdown.freightChargeBase : 0,
          credit: isCreditDocument ? 0 : chargeBreakdown.freightChargeBase,
          notes: isCreditDocument
            ? "Freight Charges reversal"
            : "Freight Charges billed to customer",
        });
      }
    }

    if (isInterState && igstAcc && totalIgst > 0) {
      lines.push({
        journalEntryId: journal.id,
        accountId: igstAcc.id,
        debit: isCreditDocument ? totalIgst : 0,
        credit: isCreditDocument ? 0 : totalIgst,
        notes: "Output IGST Payable",
      });
    } else {
      if (cgstAcc && totalCgst > 0) {
        lines.push({
          journalEntryId: journal.id,
          accountId: cgstAcc.id,
          debit: isCreditDocument ? totalCgst : 0,
          credit: isCreditDocument ? 0 : totalCgst,
          notes: "Output CGST Payable",
        });
      }
      if (sgstAcc && totalSgst > 0) {
        lines.push({
          journalEntryId: journal.id,
          accountId: sgstAcc.id,
          debit: isCreditDocument ? totalSgst : 0,
          credit: isCreditDocument ? 0 : totalSgst,
          notes: "Output SGST Payable",
        });
      }
    }

    if (roundAcc && roundOffAmount !== 0) {
      lines.push({
        journalEntryId: journal.id,
        accountId: roundAcc.id,
        debit: isCreditDocument
          ? Math.max(0, roundOffAmount)
          : Math.max(0, -roundOffAmount),
        credit: isCreditDocument
          ? Math.max(0, -roundOffAmount)
          : Math.max(0, roundOffAmount),
        notes: "Invoice Round-off Adjustment",
      });
    }

    if (shouldPostPerpetualCogs && cogsAcc && inventoryAcc) {
      lines.push({
        journalEntryId: journal.id,
        accountId: cogsAcc.id,
        debit: isCreditDocument ? 0 : effectiveCogsAmount,
        credit: isCreditDocument ? effectiveCogsAmount : 0,
        notes: isCreditDocument ? "COGS reversal on sales return" : "Cost of goods sold",
      });
      lines.push({
        journalEntryId: journal.id,
        accountId: inventoryAcc.id,
        debit: isCreditDocument ? effectiveCogsAmount : 0,
        credit: isCreditDocument ? 0 : effectiveCogsAmount,
        notes: isCreditDocument ? "Inventory restocked on sales return" : "Inventory reduction on sale",
      });
    }

    if (shouldPostWriteOffCogs && cogsAcc && writeOffAcc) {
      lines.push({
        journalEntryId: journal.id,
        accountId: writeOffAcc.id,
        debit: effectiveWriteOffCogs,
        credit: 0,
        notes: "Damaged / scrap stock write-off on sales return",
      });
      lines.push({
        journalEntryId: journal.id,
        accountId: cogsAcc.id,
        debit: 0,
        credit: effectiveWriteOffCogs,
        notes: "COGS reversal for damaged / scrap return",
      });
    }

    const totalDebit = roundMoney(lines.reduce((sum, line) => sum + line.debit, 0));
    const totalCredit = roundMoney(lines.reduce((sum, line) => sum + line.credit, 0));
    if (totalDebit !== totalCredit) {
      throw new BadRequestException(
        `Sales journal is unbalanced: debit ${totalDebit.toFixed(2)} != credit ${totalCredit.toFixed(2)}`,
      );
    }

    if (lines.length > 0) {
      const resolvedLines = this.accounting.normalizeBranchAccountLines
        ? await this.accounting.normalizeBranchAccountLines(
            tx,
            businessId,
            branchId,
            lines,
          )
        : lines;
      await tx.journalLine.createMany({ data: resolvedLines });
    }

    if (typeof tx.journalEntry.update === "function") {
      await tx.journalEntry.update({
        where: { id: journal.id },
        data: { status: "POSTED", isPosted: true },
      });
    }

    return journal.id;
  }

  /**
   * Read-only audit helper that identifies legacy invoices with separate posted
   * SALES_FREIGHT journals so they can be reviewed without mutating history.
   */
  async findSeparateSalesFreightJournals(businessId: string) {
    const freightJournals = await this.prisma.journalEntry.findMany({
      where: {
        businessId,
        sourceType: "SALES_FREIGHT",
        sourceId: { not: null },
        status: "POSTED",
      },
      include: { lines: true },
      orderBy: [{ date: "asc" }, { entryNumber: "asc" }],
    });

    const invoiceIds = Array.from(
      new Set(
        freightJournals
          .map((entry) => entry.sourceId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const invoices = invoiceIds.length
      ? await this.prisma.salesInvoice.findMany({
          where: {
            id: { in: invoiceIds },
            branch: { businessId },
          },
          include: {
            customer: { select: { id: true, name: true } },
            journalEntry: { include: { lines: true } },
          },
        })
      : [];
    const invoiceById = new Map(invoices.map((inv) => [inv.id, inv]));

    return freightJournals.map((freightJournal) => {
      const invoice = freightJournal.sourceId
        ? invoiceById.get(freightJournal.sourceId)
        : undefined;
      return {
        invoiceId: freightJournal.sourceId,
        invoiceNumber: invoice?.invoiceNumber || freightJournal.reference || null,
        documentStatus: invoice?.documentStatus || null,
        mainJournalId: invoice?.journalEntryId || null,
        mainEntryNumber: invoice?.journalEntry?.entryNumber || null,
        freightJournalId: freightJournal.id,
        freightEntryNumber: freightJournal.entryNumber,
        freightJournalDebitTotal: roundMoney(
          freightJournal.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0),
        ),
      };
    });
  }

  /**
   * Explicit, opt-in consolidation for historical invoices that still have a
   * separate posted SALES_FREIGHT journal. Defaults to dryRun=true and preserves
   * immutability by reversing both split journals and posting one replacement.
   */
  async consolidateSeparateSalesFreightJournals(
    businessId: string,
    options: { dryRun?: boolean; invoiceIds?: string[]; actorId?: string } = {},
  ) {
    const dryRun = options.dryRun !== false;
    const allCandidates = await this.findSeparateSalesFreightJournals(businessId);
    const filterSet = options.invoiceIds?.length
      ? new Set(options.invoiceIds)
      : null;
    const candidates = filterSet
      ? allCandidates.filter(
          (candidate) => candidate.invoiceId && filterSet.has(candidate.invoiceId),
        )
      : allCandidates;

    if (dryRun || candidates.length === 0) {
      return { dryRun: true, candidates, consolidatedCount: 0 };
    }

    const consolidated: Array<{
      invoiceId: string;
      invoiceNumber: string;
      consolidatedJournalId: string | null;
    }> = [];

    for (const candidate of candidates) {
      if (!candidate.invoiceId) continue;
      await this.prisma.$transaction(async (tx) => {
        const invoice = await tx.salesInvoice.findFirst({
          where: { id: candidate.invoiceId!, branch: { businessId } },
          include: {
            customer: true,
            branch: { include: { business: true } },
            journalEntry: true,
          },
        });
        if (!invoice || invoice.documentStatus !== DocumentStatus.POSTED) return;

        const freightJournal = await tx.journalEntry.findFirst({
          where: {
            id: candidate.freightJournalId,
            businessId,
            sourceType: "SALES_FREIGHT",
            sourceId: invoice.id,
            status: "POSTED",
          },
        });
        if (!freightJournal) return;

        const reason = `Consolidate separate freight journal ${freightJournal.entryNumber} into ${invoice.invoiceNumber}`;
        await this.accounting.reverseJournal(
          tx,
          businessId,
          freightJournal.id,
          `JRN-CONSOLIDATE-FRT-${invoice.invoiceNumber}`,
          reason,
          invoice.branchId,
          options.actorId,
        );

        if (invoice.journalEntryId && invoice.journalEntry?.status === "POSTED") {
          await this.accounting.reverseJournal(
            tx,
            businessId,
            invoice.journalEntryId,
            `JRN-CONSOLIDATE-SLS-${invoice.invoiceNumber}`,
            reason,
            invoice.branchId,
            options.actorId,
          );
        }

        const invoiceType = invoice.invoiceType as InvoiceType;
        const isCreditDocument =
          invoiceType === InvoiceType.CREDIT_NOTE ||
          invoiceType === InvoiceType.SALES_RETURN;
        const absCgst = Math.abs(Number(invoice.cgstAmount));
        const absSgst = Math.abs(Number(invoice.sgstAmount));
        const absIgst = Math.abs(Number(invoice.igstAmount));
        const documentChargeLines = Array.isArray(invoice.additionalChargeLines)
          ? (invoice.additionalChargeLines as Array<{
              amount?: number;
              gstRate?: number;
            }>)
          : undefined;
        const chargeBreakdown = getSalesChargeBreakdown(
          invoiceType,
          Math.abs(Number(invoice.additionalCharges)),
          documentChargeLines,
          {
            isInterState: absIgst > 0,
            sellerRegisteredForGst: absCgst + absSgst + absIgst > 0,
          },
        );

        const consolidatedJournalId = await this.postSalesMainJournal(tx, {
          businessId,
          branchId: invoice.branchId,
          customer: invoice.customer,
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate,
          invoiceType,
          isCreditDocument,
          incomeAccountId: invoice.incomeAccountId || undefined,
          sourceId: invoice.id,
          entryNumberPrefix: `JRN-${invoice.invoiceNumber}-CONSOLIDATED`,
          totalTaxable: Math.abs(Number(invoice.taxableAmount)),
          totalCgst: absCgst,
          totalSgst: absSgst,
          totalIgst: absIgst,
          roundOffAmount: Number(invoice.roundOff),
          netTotal: Math.abs(Number(invoice.grandTotal)),
          isInterState: absIgst > 0,
          chargeBreakdown,
        });

        await tx.salesInvoice.update({
          where: { id: invoice.id },
          data: { journalEntryId: consolidatedJournalId },
        });
        await tx.auditLog.create({
          data: {
            tenantId: invoice.branch.business.tenantId,
            businessId,
            userId: options.actorId || null,
            action: "CONSOLIDATE_FREIGHT_JOURNAL",
            entityType: "SalesInvoice",
            entityId: invoice.id,
            diff: {
              reversedFreightJournalId: freightJournal.id,
              reversedMainJournalId: invoice.journalEntryId,
              consolidatedJournalId,
            },
          },
        });
        consolidated.push({
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          consolidatedJournalId,
        });
      });
    }

    return {
      dryRun: false,
      candidates,
      consolidatedCount: consolidated.length,
      consolidated,
    };
  }

  async getAdjustmentSummary(
    id: string,
    businessId: string,
    branchId?: string,
  ) {
    const invoice = await this.prisma.salesInvoice.findFirst({
      where: {
        id,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            companyName: true,
            gstin: true,
            billingStreet: true,
            billingCity: true,
            billingState: true,
            billingStateCode: true,
            billingPincode: true,
            openingBalance: true,
          },
        },
        items: {
          include: {
            variant: {
              include: {
                product: { include: { unit: true } },
              },
            },
          },
        },
        adjustments: {
          where: {
            invoiceType: {
              in: [
                InvoiceType.CREDIT_NOTE,
                InvoiceType.DEBIT_NOTE,
                InvoiceType.SALES_RETURN,
              ],
            },
          },
          include: { items: true },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException("Sales invoice not found");
    }

    const activeAdjustments = (invoice.adjustments || []).filter(
      (adj: any) => adj.documentStatus !== DocumentStatus.CANCELLED,
    );
    const activeCredits = activeAdjustments.filter(
      (adj: any) =>
        adj.invoiceType === InvoiceType.CREDIT_NOTE ||
        adj.invoiceType === InvoiceType.SALES_RETURN,
    );
    const activeDebits = activeAdjustments.filter(
      (adj: any) => adj.invoiceType === InvoiceType.DEBIT_NOTE,
    );

    const creditedQtyByVariant = new Map<string, number>();
    const debitedQtyByVariant = new Map<string, number>();

    for (const cr of activeCredits) {
      const meta = (cr.deliveryMetadata || {}) as Record<string, any>;
      if (meta.adjustmentType === "Amount Only") continue;
      for (const item of cr.items || []) {
        creditedQtyByVariant.set(
          item.variantId,
          roundQuantity(
            (creditedQtyByVariant.get(item.variantId) || 0) +
              Number(item.quantity || 0),
          ),
        );
      }
    }
    for (const dn of activeDebits) {
      for (const item of dn.items || []) {
        debitedQtyByVariant.set(
          item.variantId,
          roundQuantity(
            (debitedQtyByVariant.get(item.variantId) || 0) +
              Number(item.quantity || 0),
          ),
        );
      }
    }

    const previouslyCreditedAmount = roundMoney(
      activeCredits.reduce(
        (sum: number, cr: any) => sum + Math.abs(Number(cr.grandTotal || 0)),
        0,
      ),
    );
    const previouslyDebitedAmount = roundMoney(
      activeDebits.reduce(
        (sum: number, dn: any) => sum + Math.abs(Number(dn.grandTotal || 0)),
        0,
      ),
    );
    const originalTotal = roundMoney(Number(invoice.grandTotal || 0));
    const remainingAdjustableAmount = roundMoney(
      Math.max(0, originalTotal - previouslyCreditedAmount),
    );

    // Customer outstanding across posted receivable documents
    const customerInvoices = await this.prisma.salesInvoice.findMany({
      where: {
        customerId: invoice.customerId,
        branch: { businessId },
        documentStatus: DocumentStatus.POSTED,
        invoiceType: {
          in: [
            InvoiceType.TAX_INVOICE,
            InvoiceType.BILL_OF_SUPPLY,
            InvoiceType.NON_GST,
            InvoiceType.DEBIT_NOTE,
          ],
        },
      },
      select: {
        id: true,
        invoiceNumber: true,
        invoiceDate: true,
        grandTotal: true,
        paidAmount: true,
      },
    });
    const openInvoices = customerInvoices
      .map((inv) => {
        const balance = roundMoney(
          Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0)),
        );
        return {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate,
          grandTotal: roundMoney(Number(inv.grandTotal || 0)),
          paidAmount: roundMoney(Number(inv.paidAmount || 0)),
          balanceDue: balance,
        };
      })
      .filter((inv) => inv.balanceDue > 0.005);

    const customerOutstanding = roundMoney(
      openInvoices.reduce((s, inv) => s + inv.balanceDue, 0) +
        Number(invoice.customer?.openingBalance || 0),
    );

    const lines = (invoice.items || []).map((item: any) => {
      const originalQty = roundQuantity(Number(item.quantity || 0));
      const previouslyCreditedQty = roundQuantity(
        creditedQtyByVariant.get(item.variantId) || 0,
      );
      const previouslyDebitedQty = roundQuantity(
        debitedQtyByVariant.get(item.variantId) || 0,
      );
      return {
        id: item.id,
        variantId: item.variantId,
        name:
          item.variant?.product?.name ||
          item.variant?.name ||
          item.description ||
          "Item",
        sku: item.variant?.sku || "",
        hsnCode: item.variant?.product?.hsnCode || "",
        unitName:
          item.unitName || item.variant?.product?.unit?.symbol || "PCS",
        originalQty,
        previouslyCreditedQty,
        availableCreditQty: roundQuantity(
          Math.max(0, originalQty - previouslyCreditedQty),
        ),
        previouslyDebitedQty,
        unitPrice: roundMoney(Number(item.unitPrice || 0)),
        discountAmount: roundMoney(Number(item.discountAmount || 0)),
        gstRate: Number(item.gstRate || 0),
        taxableValue: roundMoney(Number(item.taxableValue || 0)),
        cgstAmount: roundMoney(Number(item.cgstAmount || 0)),
        sgstAmount: roundMoney(Number(item.sgstAmount || 0)),
        igstAmount: roundMoney(Number(item.igstAmount || 0)),
        totalAmount: roundMoney(Number(item.totalAmount || 0)),
      };
    });

    return {
      originalInvoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        invoiceType: invoice.invoiceType,
        invoiceDate: invoice.invoiceDate,
        documentStatus: invoice.documentStatus,
        billingAddress: invoice.billingAddress,
        taxableAmount: roundMoney(Number(invoice.taxableAmount || 0)),
        cgstAmount: roundMoney(Number(invoice.cgstAmount || 0)),
        sgstAmount: roundMoney(Number(invoice.sgstAmount || 0)),
        igstAmount: roundMoney(Number(invoice.igstAmount || 0)),
        totalTax: roundMoney(Number(invoice.totalTax || 0)),
        grandTotal: originalTotal,
        paidAmount: roundMoney(Number(invoice.paidAmount || 0)),
        balanceDue: roundMoney(
          Math.max(0, originalTotal - Number(invoice.paidAmount || 0)),
        ),
        pricesIncludeTax: invoice.pricesIncludeTax,
        customer: invoice.customer,
      },
      previouslyCreditedAmount,
      previouslyDebitedAmount,
      remainingAdjustableAmount,
      customerOutstanding,
      openInvoices,
      lines,
      adjustments: (invoice.adjustments || []).map((adj: any) => ({
        id: adj.id,
        invoiceNumber: adj.invoiceNumber,
        invoiceType: adj.invoiceType,
        invoiceDate: adj.invoiceDate,
        documentStatus: adj.documentStatus,
        reasonCode:
          adj.reasonCode ||
          (adj.deliveryMetadata as any)?.creditNoteReason ||
          null,
        grandTotal: roundMoney(Math.abs(Number(adj.grandTotal || 0))),
        settlementMethod: adj.settlementMethod,
        settlementStatus: adj.settlementStatus,
        settledAmount: roundMoney(Number(adj.settledAmount || 0)),
      })),
    };
  }

  async settleCreditNote(
    id: string,
    businessId: string,
    branchId: string | undefined,
    dto: SettleCreditNoteDto,
    userId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const creditNote = await tx.salesInvoice.findFirst({
        where: {
          id,
          branch: { businessId, ...(branchId ? { id: branchId } : {}) },
          invoiceType: {
            in: [InvoiceType.CREDIT_NOTE, InvoiceType.SALES_RETURN],
          },
        },
        include: {
          customer: true,
          branch: { include: { business: true } },
        },
      });
      if (!creditNote) {
        throw new NotFoundException("Credit note not found");
      }
      if (creditNote.documentStatus !== DocumentStatus.POSTED) {
        throw new BadRequestException("Only posted credit notes can be settled");
      }

      const totalCredit = roundMoney(Math.abs(Number(creditNote.grandTotal || 0)));
      const alreadySettled = roundMoney(Number(creditNote.settledAmount || 0));
      const availableCredit = roundMoney(Math.max(0, totalCredit - alreadySettled));
      const amount = roundMoney(Number(dto.amount || 0));

      if (amount <= 0) {
        throw new BadRequestException("Settlement amount must be greater than zero");
      }
      if (amount > availableCredit + 0.005) {
        throw new BadRequestException(
          `Settlement amount (${amount.toFixed(2)}) exceeds remaining credit (${availableCredit.toFixed(2)})`,
        );
      }

      let targetInvoiceNumber: string | undefined;
      if (dto.settlementMethod === "ADJUST_OUTSTANDING") {
        const targetId = dto.allocateToInvoiceId || creditNote.relatedInvoiceId;
        if (!targetId) {
          throw new BadRequestException(
            "Select an eligible open invoice to adjust against",
          );
        }
        const targetInvoice = await tx.salesInvoice.findFirst({
          where: {
            id: targetId,
            customerId: creditNote.customerId,
            branch: { businessId },
            documentStatus: DocumentStatus.POSTED,
          },
        });
        if (!targetInvoice) {
          throw new NotFoundException("Target invoice for adjustment not found");
        }
        targetInvoiceNumber = targetInvoice.invoiceNumber;
        const targetBalance = roundMoney(
          Math.max(
            0,
            Number(targetInvoice.grandTotal || 0) -
              Number(targetInvoice.paidAmount || 0),
          ),
        );
        if (amount > targetBalance + 0.005) {
          throw new BadRequestException(
            `Allocation (${amount.toFixed(2)}) exceeds invoice balance due (${targetBalance.toFixed(2)})`,
          );
        }
        const nextPaid = roundMoney(Number(targetInvoice.paidAmount || 0) + amount);
        const nextPayStatus =
          nextPaid >= Number(targetInvoice.grandTotal || 0) - 0.005
            ? PaymentStatus.PAID
            : PaymentStatus.PARTIALLY_PAID;
        await tx.salesInvoice.update({
          where: { id: targetInvoice.id },
          data: { paidAmount: nextPaid, paymentStatus: nextPayStatus },
        });
      } else if (
        dto.settlementMethod === "CASH_REFUND" ||
        dto.settlementMethod === "BANK_REFUND" ||
        dto.settlementMethod === "UPI_REFUND"
      ) {
        const isCash = dto.settlementMethod === "CASH_REFUND";
        const isUpi = dto.settlementMethod === "UPI_REFUND";
        const arAcc = await this.accounting.resolveSystemAccount(
          tx,
          businessId,
          "AR_CONTROL",
          "1030",
        );
        const settleAcc = dto.accountId
          ? await tx.chartOfAccount.findFirst({
              where: { id: dto.accountId, businessId, isActive: true },
            })
          : await this.accounting.resolveSettlementAccount(
              tx,
              businessId,
              isCash
                ? PaymentMode.CASH
                : isUpi
                  ? PaymentMode.UPI
                  : PaymentMode.BANK_TRANSFER,
            );
        if (!settleAcc) {
          throw new BadRequestException("Selected refund account was not found");
        }
        if (isCash && typeof tx.journalLine?.findMany === "function") {
          const cashLines = await tx.journalLine.findMany({
            where: {
              accountId: settleAcc.id,
              journalEntry: { isPosted: true },
            },
            select: { debit: true, credit: true },
          });
          const cashBalance = roundMoney(
            (cashLines || []).reduce(
              (s: number, l: any) =>
                s + Number(l.debit || 0) - Number(l.credit || 0),
              0,
            ),
          );
          if (cashBalance + 0.005 < amount) {
            throw new BadRequestException(
              `Insufficient Cash on Hand balance (₹${cashBalance.toFixed(2)}) for refund of ₹${amount.toFixed(2)}`,
            );
          }
        }
        const refundDate = dto.settlementDate
          ? new Date(dto.settlementDate)
          : new Date();
        const entryNumber = `JRN-REF-${creditNote.invoiceNumber}-${Date.now().toString().slice(-4)}`;
        await this.accounting.createBalancedJournal(tx, {
          businessId,
          entryNumber,
          date: refundDate,
          branchId: creditNote.branchId,
          narration: `Customer refund for ${creditNote.invoiceNumber}`,
          reference: dto.reference || creditNote.invoiceNumber,
          sourceType: "CUSTOMER_REFUND",
          sourceId: creditNote.id,
          idempotencyKey: `sales-cn-refund:${creditNote.id}:${alreadySettled}:${amount}`,
          createdById: userId,
          lines: [
            {
              accountId: arAcc.id,
              debit: amount.toFixed(2),
              credit: "0.00",
              partyType: "CUSTOMER",
              partyId: creditNote.customerId,
              notes: `Refund to ${creditNote.customer?.name || "Customer"}`,
            },
            {
              accountId: settleAcc.id,
              debit: "0.00",
              credit: amount.toFixed(2),
              notes:
                dto.reference ||
                `Refund via ${isCash ? "Cash" : isUpi ? "UPI" : "Bank"}`,
            },
          ],
        });
      } else if (dto.settlementMethod === "CREDIT_BALANCE") {
        const arAcc = await this.accounting.resolveSystemAccount(
          tx,
          businessId,
          "AR_CONTROL",
          "1030",
        );
        const custCreditAcc = await this.accounting.resolveSystemAccount(
          tx,
          businessId,
          "CUSTOMER_CREDIT_BALANCE",
          "2030",
        );
        if (arAcc && custCreditAcc) {
          const entryNumber = `JRN-CRD-${creditNote.invoiceNumber}-${Date.now().toString().slice(-4)}`;
          await this.accounting.createBalancedJournal(tx, {
            businessId,
            entryNumber,
            date: dto.settlementDate ? new Date(dto.settlementDate) : new Date(),
            branchId: creditNote.branchId,
            narration: `Customer credit balance retained from ${creditNote.invoiceNumber}`,
            reference: dto.reference || creditNote.invoiceNumber,
            sourceType: "CUSTOMER_CREDIT",
            sourceId: creditNote.id,
            idempotencyKey: `sales-cn-credit-bal:${creditNote.id}:${alreadySettled}:${amount}`,
            createdById: userId,
            lines: [
              {
                accountId: arAcc.id,
                debit: amount.toFixed(2),
                credit: "0.00",
                partyType: "CUSTOMER",
                partyId: creditNote.customerId,
                notes: `Retained credit for ${creditNote.customer?.name || "Customer"}`,
              },
              {
                accountId: custCreditAcc.id,
                debit: "0.00",
                credit: amount.toFixed(2),
                partyType: "CUSTOMER",
                partyId: creditNote.customerId,
                notes: "Available customer credit balance",
              },
            ],
          });
        }
      }

      const prevMeta =
        creditNote.deliveryMetadata &&
        typeof creditNote.deliveryMetadata === "object"
          ? ({ ...(creditNote.deliveryMetadata as Record<string, any>) } as Record<
              string,
              any
            >)
          : {};
      const isRefundType =
        dto.settlementMethod === "CASH_REFUND" ||
        dto.settlementMethod === "BANK_REFUND" ||
        dto.settlementMethod === "UPI_REFUND";
      const prevRefunded = roundMoney(
        Number(prevMeta.refundedAmount ?? prevMeta.refundAmount ?? 0),
      );
      const prevAdjusted = roundMoney(Number(prevMeta.adjustedAmount ?? 0));
      const prevCustCredit = roundMoney(
        Number(prevMeta.customerCreditAmount ?? 0),
      );
      const nextRefunded = isRefundType
        ? roundMoney(prevRefunded + amount)
        : prevRefunded;
      const nextAdjusted =
        dto.settlementMethod === "ADJUST_OUTSTANDING"
          ? roundMoney(prevAdjusted + amount)
          : prevAdjusted;
      const nextCustCredit =
        dto.settlementMethod === "CREDIT_BALANCE"
          ? roundMoney(prevCustCredit + amount)
          : prevCustCredit;

      let actorName = "User";
      if (userId && typeof (tx as any).user?.findUnique === "function") {
        const actor = await (tx as any).user.findUnique({
          where: { id: userId },
          select: { firstName: true, lastName: true, email: true },
        });
        const fullName = [actor?.firstName, actor?.lastName]
          .filter(Boolean)
          .join(" ")
          .trim();
        actorName = fullName || actor?.email || actorName;
      }

      const historyEntry = {
        id: `stl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: dto.settlementDate || new Date().toISOString().slice(0, 10),
        type: dto.settlementMethod,
        amount,
        reference: dto.reference || "",
        targetInvoiceId:
          dto.settlementMethod === "ADJUST_OUTSTANDING"
            ? dto.allocateToInvoiceId || creditNote.relatedInvoiceId || null
            : null,
        targetInvoiceNumber: targetInvoiceNumber || null,
        userId: userId || null,
        userName: actorName,
        createdAt: new Date().toISOString(),
      };

      const nextMeta = {
        ...prevMeta,
        refundedAmount: nextRefunded,
        refundAmount: nextRefunded,
        adjustedAmount: nextAdjusted,
        customerCreditAmount: nextCustCredit,
        settlementHistory: [
          ...(Array.isArray(prevMeta.settlementHistory)
            ? prevMeta.settlementHistory
            : []),
          historyEntry,
        ],
      };

      const nextSettled = roundMoney(alreadySettled + amount);
      const nextStatus =
        dto.settlementMethod === "CREDIT_BALANCE" && nextSettled >= totalCredit - 0.005
          ? "CUSTOMER_CREDIT"
          : nextSettled >= totalCredit - 0.005
            ? "SETTLED"
            : "PARTIAL";

      const updated = await tx.salesInvoice.update({
        where: { id: creditNote.id },
        data: {
          settlementMethod: dto.settlementMethod,
          settledAmount: nextSettled,
          settlementStatus: nextStatus,
          deliveryMetadata: nextMeta as Prisma.InputJsonValue,
        },
      });

      return enrichInvoiceStatuses(updated);
    });
  }
}
