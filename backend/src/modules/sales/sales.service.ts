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
} from "./dto/create-invoice.dto";
import {
  PaginationParams,
  StockMovementType,
  InvoiceStatus,
  InvoiceType,
  PaymentMode,
  calculateGstInvoice,
} from "@nirvagam/shared";

const DRAFT_DOCUMENT_TYPES = new Set<string>([
  InvoiceType.QUOTATION,
  InvoiceType.ESTIMATE,
  InvoiceType.PROFORMA,
  InvoiceType.SALES_ORDER,
  InvoiceType.RECURRING_INVOICE,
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

    return {
      stateCode: branch.stateCode,
      registered: Boolean(
        resolvedGstin ||
          branch.business.gstRegistrations.length ||
          taxSettings.gstRegistered,
      ),
      businessName: branch.business.legalName || branch.name,
      gstin: resolvedGstin,
      address: branch.addressLine1 || "",
    };
  }

  async findAll(
    businessId: string,
    branchId: string | undefined,
    params: PaginationParams,
  ) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const skip = (page - 1) * limit;

    const where: any = {
      ...(branchId ? { branchId } : { branch: { businessId } }),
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
          branch: true,
          adjustments: {
            where: { status: { not: InvoiceStatus.CANCELLED } },
            select: { id: true, invoiceNumber: true, invoiceType: true },
          },
          items: {
            include: {
              variant: {
                include: { product: true },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const totalPages = Math.ceil(total / limit);
    const now = new Date();
    const invoicesWithPaymentStatus = invoices.map((invoice) => ({
      ...invoice,
      status:
        ACCOUNTING_DOCUMENT_TYPES.has(invoice.invoiceType) &&
        invoice.status !== InvoiceStatus.CANCELLED &&
        invoice.status !== InvoiceStatus.DRAFT &&
        Number(invoice.paidAmount) < Number(invoice.grandTotal) &&
        isPastDue(invoice.dueDate, now)
          ? InvoiceStatus.OVERDUE
          : invoice.status,
    }));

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

    return {
      ...invoice,
      status:
        ACCOUNTING_DOCUMENT_TYPES.has(invoice.invoiceType) &&
        invoice.status !== InvoiceStatus.CANCELLED &&
        invoice.status !== InvoiceStatus.DRAFT &&
        Number(invoice.paidAmount) < Number(invoice.grandTotal) &&
        isPastDue(invoice.dueDate)
          ? InvoiceStatus.OVERDUE
          : invoice.status,
    };
  }

  async create(
    businessId: string,
    branchId: string,
    dto: CreateInvoiceDto,
    _canUseManualInvoiceNumber = false,
  ) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("Invoice must contain at least one item");
    }
    if (!dto.customerId) {
      throw new BadRequestException("Customer is required for a sales invoice");
    }

    const [branch, customer] = await Promise.all([
      this.prisma.branch.findUnique({
        where: { id: branchId },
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
    const variantIds = Array.from(
      new Set(dto.items.map((item) => item.variantId)),
    );
    const validVariants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds }, product: { businessId } },
      select: {
        id: true,
        isTaxInclusive: true,
        product: { select: { isTaxInclusive: true } },
      },
    });
    if (validVariants.length !== variantIds.length) {
      throw new BadRequestException(
        "One or more selected products do not belong to this business",
      );
    }
    const variantTaxInclusiveMap = new Map(
      validVariants.map((variant) => [
        variant.id,
        Boolean(variant.isTaxInclusive ?? variant.product.isTaxInclusive),
      ]),
    );

    const invoiceType = dto.invoiceType || InvoiceType.TAX_INVOICE;
    const isDraftDocument =
      DRAFT_DOCUMENT_TYPES.has(invoiceType) ||
      ((invoiceType === InvoiceType.TAX_INVOICE ||
        invoiceType === InvoiceType.BILL_OF_SUPPLY) &&
        Boolean(dto.saveAsDraft));
    const isCreditDocument =
      invoiceType === InvoiceType.CREDIT_NOTE ||
      invoiceType === InvoiceType.SALES_RETURN;
    const shouldPostAccounting =
      !isDraftDocument && ACCOUNTING_DOCUMENT_TYPES.has(invoiceType);
    if (
      [
        InvoiceType.CREDIT_NOTE,
        InvoiceType.DEBIT_NOTE,
        InvoiceType.SALES_RETURN,
      ].includes(invoiceType) &&
      !dto.relatedInvoiceId
    ) {
      throw new BadRequestException(
        "Select the original invoice for this adjustment document",
      );
    }

    let relatedInvoice: {
      id: string;
      grandTotal: unknown;
      invoiceType: string;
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
      relatedInvoice = await this.prisma.salesInvoice.findFirst({
        where: {
          id: dto.relatedInvoiceId,
          customerId: customer.id,
          invoiceType: { in: allowedRelatedTypes },
          branch: { businessId },
          status: { notIn: [InvoiceStatus.CANCELLED] },
        },
        select: { id: true, grandTotal: true, invoiceType: true },
      });
      if (!relatedInvoice) {
        throw new NotFoundException(
          "Referenced document was not found or is not eligible",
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
    const shouldUpdateStock =
      !isDraftDocument &&
      !billedFromDeliveryChallan &&
      (STOCK_OUT_DOCUMENT_TYPES.has(invoiceType) ||
        STOCK_IN_DOCUMENT_TYPES.has(invoiceType));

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
      const allowedRates = new Set([0, 0.1, 0.25, 3, 5, 12, 18, 28]);
      for (const item of dto.items) {
        if (!allowedRates.has(Number(item.gstRate))) {
          throw new BadRequestException(
            `Invalid GST rate ${item.gstRate}%. Allowed rates: 0, 0.1, 0.25, 3, 5, 12, 18, 28`,
          );
        }
      }
    }

    if (isCreditDocument && relatedInvoice) {
      const [sourceItems, previousReturns] = await Promise.all([
        this.prisma.salesInvoiceItem.findMany({
          where: { salesInvoiceId: relatedInvoice.id },
          select: { variantId: true, quantity: true },
        }),
        this.prisma.salesInvoice.findMany({
          where: {
            relatedInvoiceId: relatedInvoice.id,
            invoiceType: {
              in: [InvoiceType.SALES_RETURN, InvoiceType.CREDIT_NOTE],
            },
            status: { not: InvoiceStatus.CANCELLED },
          },
          include: { items: { select: { variantId: true, quantity: true } } },
        }),
      ]);
      const sourceQuantities = new Map<string, number>();
      const returnedQuantities = new Map<string, number>();
      sourceItems.forEach((item) =>
        sourceQuantities.set(
          item.variantId,
          (sourceQuantities.get(item.variantId) || 0) + Number(item.quantity),
        ),
      );
      previousReturns.forEach((salesReturn) =>
        salesReturn.items.forEach((item) =>
          returnedQuantities.set(
            item.variantId,
            (returnedQuantities.get(item.variantId) || 0) +
              Number(item.quantity),
          ),
        ),
      );
      for (const item of dto.items) {
        const available =
          (sourceQuantities.get(item.variantId) || 0) -
          (returnedQuantities.get(item.variantId) || 0);
        if (item.quantity > available) {
          throw new BadRequestException(
            "Returned quantity exceeds the unreturned quantity on the original invoice",
          );
        }
        returnedQuantities.set(
          item.variantId,
          (returnedQuantities.get(item.variantId) || 0) + item.quantity,
        );
      }
    }

    const isGstDocument =
      invoiceType !== InvoiceType.BILL_OF_SUPPLY &&
      invoiceType !== InvoiceType.NON_GST;
    const taxSettings = (branch.business.taxSettings || {}) as Record<string, any>;
    const hasSharedBranchGstin = branch.business.branches.some((b) =>
      Boolean(b.gstin?.trim()),
    );
    const sellerRegisteredForGst =
      isGstDocument &&
      Boolean(
        branch.gstin?.trim() ||
          branch.business.gstRegistrations.length ||
          hasSharedBranchGstin ||
          taxSettings.gstRegistered,
      );
    if (invoiceType === InvoiceType.TAX_INVOICE && !sellerRegisteredForGst) {
      throw new BadRequestException(
        "Tax invoices require an active GST registration; use a Non-GST or Bill of Supply document",
      );
    }
    const businessStateCode = branch.stateCode;
    const customerStateCode =
      dto.placeOfSupplyCode ||
      customer.shippingStateCode ||
      customer.billingStateCode ||
      businessStateCode;
    const additionalCharges = dto.additionalCharges || 0;
    const resolveItemTaxInclusive = (item: CreateInvoiceDto["items"][number]) =>
      invoiceType === InvoiceType.BILL_OF_SUPPLY
        ? false
        : item.isTaxInclusive ??
          variantTaxInclusiveMap.get(item.variantId) ??
          Boolean(dto.pricesIncludeTax);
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
    if ((dto.discountAmount || 0) > discountableSubtotal) {
      throw new BadRequestException(
        "Invoice discount cannot exceed the taxable subtotal",
      );
    }

    const gstCalculation = calculateGstInvoice(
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
      dto.discountAmount || 0,
      {
        pricesIncludeTax:
          invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? false
            : dto.pricesIncludeTax || false,
        sellerRegisteredForGst,
        otherCharges: additionalCharges,
        taxMode: invoiceType === InvoiceType.BILL_OF_SUPPLY ? "NONE" : "GST",
      },
    );
    if (gstCalculation.netTotal <= 0) {
      throw new BadRequestException("Document total must be greater than zero");
    }
    if (isCreditDocument && relatedInvoice) {
      const previousCredits = await this.prisma.salesInvoice.aggregate({
        where: {
          relatedInvoiceId: relatedInvoice.id,
          invoiceType: {
            in: [InvoiceType.CREDIT_NOTE, InvoiceType.SALES_RETURN],
          },
          status: { not: InvoiceStatus.CANCELLED },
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

      if (invoiceType === InvoiceType.SALES_RETURN && relatedInvoice) {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM sales_invoices WHERE id = ${relatedInvoice.id}::uuid FOR UPDATE
        `;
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
                invoiceType: InvoiceType.SALES_RETURN,
                status: { not: InvoiceStatus.CANCELLED },
              },
              include: {
                items: { select: { variantId: true, quantity: true } },
              },
            }),
          ],
        );
        if (
          !sourceInvoice ||
          sourceInvoice.status === InvoiceStatus.CANCELLED ||
          sourceInvoice.status === InvoiceStatus.DRAFT
        ) {
          throw new BadRequestException(
            "Original invoice is no longer eligible for a return",
          );
        }
        if (isCreditDocument) {
          const previousCredits = await tx.salesInvoice.aggregate({
            where: {
              relatedInvoiceId: relatedInvoice.id,
              invoiceType: {
                in: [InvoiceType.CREDIT_NOTE, InvoiceType.SALES_RETURN],
              },
              status: { not: InvoiceStatus.CANCELLED },
            },
            _sum: { grandTotal: true },
          });
          const remainingCredit =
            Number(sourceInvoice.grandTotal) +
            Number(previousCredits._sum.grandTotal || 0);
          if (gstCalculation.netTotal > remainingCredit) {
            throw new BadRequestException(
              "Credit exceeds the remaining amount on the original invoice",
            );
          }
        }
        const sourceQuantities = new Map<string, number>();
        const returnedQuantities = new Map<string, number>();
        sourceItems.forEach((item) =>
          sourceQuantities.set(
            item.variantId,
            (sourceQuantities.get(item.variantId) || 0) + Number(item.quantity),
          ),
        );
        previousReturns.forEach((salesReturn) =>
          salesReturn.items.forEach((item) =>
            returnedQuantities.set(
              item.variantId,
              (returnedQuantities.get(item.variantId) || 0) +
                Number(item.quantity),
            ),
          ),
        );
        for (const item of dto.items) {
          const available =
            (sourceQuantities.get(item.variantId) || 0) -
            (returnedQuantities.get(item.variantId) || 0);
          if (item.quantity > available) {
            throw new BadRequestException(
              "Returned quantity exceeds the unreturned quantity on the original invoice",
            );
          }
          returnedQuantities.set(
            item.variantId,
            (returnedQuantities.get(item.variantId) || 0) + item.quantity,
          );
        }
      }

      const sequence = await tx.documentSequence.upsert({
        where: {
          businessId_branchId_documentType: {
            businessId,
            branchId,
            documentType: invoiceType,
          },
        },
        create: {
          businessId,
          branchId,
          documentType: invoiceType,
          prefix:
            invoiceType === InvoiceType.PROFORMA
              ? "PI-"
              : invoiceType === InvoiceType.BILL_OF_SUPPLY
                ? "BOS-"
                : `${invoiceType.replace(/_/g, "")}-`,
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

      let journalEntryId: string | null = null;
      if (shouldPostAccounting) {
        const [arAcc, salesAcc, cgstAcc, sgstAcc, igstAcc, roundAcc] =
          await Promise.all([
            this.accounting.resolveSystemAccount(
              tx,
              businessId,
              "AR_CONTROL",
              "1030",
            ),
            dto.incomeAccountId
              ? Promise.resolve(incomeAccount)
              : this.accounting.resolveSystemAccount(
                  tx,
                  businessId,
                  "SALES_REVENUE",
                  "4010",
                ),
            this.accounting.findSystemAccount(
              tx,
              businessId,
              "OUTPUT_CGST",
              "2021",
            ),
            this.accounting.findSystemAccount(
              tx,
              businessId,
              "OUTPUT_SGST",
              "2022",
            ),
            this.accounting.findSystemAccount(
              tx,
              businessId,
              "OUTPUT_IGST",
              "2023",
            ),
            this.accounting.findSystemAccount(
              tx,
              businessId,
              "ROUNDING",
              "5090",
            ),
          ]);
        if (!arAcc || !salesAcc) {
          throw new BadRequestException(
            "Accounts receivable and sales revenue accounts must be configured",
          );
        }

        let targetSalesAccountId = salesAcc.id;
        if (invoiceType === InvoiceType.BILL_OF_SUPPLY && !dto.incomeAccountId) {
          let exemptSalesAcc = await tx.chartOfAccount.findFirst({
            where: { businessId, code: "4020" },
          });
          if (!exemptSalesAcc) {
            exemptSalesAcc = await tx.chartOfAccount.create({
              data: {
                businessId,
                code: "4020",
                name: "Sales - Exempted Sales",
                group: salesAcc.group,
                isSystem: false,
              },
            });
          }
          targetSalesAccountId = exemptSalesAcc.id;
        }

        const journal = await tx.journalEntry.create({
          data: {
            businessId,
            entryNumber: `JRN-${invoiceNumber}`,
            date: dto.invoiceDate ? new Date(dto.invoiceDate) : new Date(),
            narration:
              invoiceType === InvoiceType.BILL_OF_SUPPLY
                ? `Bill of Supply ${invoiceNumber} issued to ${customer.name}`
                : `Sales Invoice ${invoiceNumber} issued to ${customer.name}`,
            reference: invoiceNumber,
            isPosted: true,
          },
        });
        journalEntryId = journal.id;

        await tx.journalLine.createMany({
          data: isCreditDocument
            ? [
                {
                  journalEntryId: journal.id,
                  accountId: arAcc.id,
                  debit: 0,
                  credit: gstCalculation.netTotal,
                  notes: `Credit due to ${customer.name}`,
                },
                {
                  journalEntryId: journal.id,
                  accountId: targetSalesAccountId,
                  debit: gstCalculation.totalTaxable + additionalCharges,
                  credit: 0,
                  notes: "Sales reversal and other charges",
                },
              ]
            : [
                {
                  journalEntryId: journal.id,
                  accountId: arAcc.id,
                  debit: gstCalculation.netTotal,
                  credit: 0,
                  notes: `Receivable from ${customer.name}`,
                },
                {
                  journalEntryId: journal.id,
                  accountId: targetSalesAccountId,
                  debit: 0,
                  credit: gstCalculation.totalTaxable + additionalCharges,
                  notes:
                    invoiceType === InvoiceType.BILL_OF_SUPPLY
                      ? "Sales - Exempted Sales and Other Charges"
                      : "Operating Sales Revenue and Other Charges",
                },
              ],
        });

        if (
          gstCalculation.isInterState &&
          igstAcc &&
          gstCalculation.totalIgst > 0
        ) {
          await tx.journalLine.create({
            data: {
              journalEntryId: journal.id,
              accountId: igstAcc.id,
              debit: isCreditDocument ? gstCalculation.totalIgst : 0,
              credit: isCreditDocument ? 0 : gstCalculation.totalIgst,
              notes: "Output IGST Payable",
            },
          });
        } else {
          if (cgstAcc && gstCalculation.totalCgst > 0) {
            await tx.journalLine.create({
              data: {
                journalEntryId: journal.id,
                accountId: cgstAcc.id,
                debit: isCreditDocument ? gstCalculation.totalCgst : 0,
                credit: isCreditDocument ? 0 : gstCalculation.totalCgst,
                notes: "Output CGST Payable",
              },
            });
          }
          if (sgstAcc && gstCalculation.totalSgst > 0) {
            await tx.journalLine.create({
              data: {
                journalEntryId: journal.id,
                accountId: sgstAcc.id,
                debit: isCreditDocument ? gstCalculation.totalSgst : 0,
                credit: isCreditDocument ? 0 : gstCalculation.totalSgst,
                notes: "Output SGST Payable",
              },
            });
          }
        }

        if (roundAcc && gstCalculation.roundOffAmount !== 0) {
          await tx.journalLine.create({
            data: {
              journalEntryId: journal.id,
              accountId: roundAcc.id,
              debit: isCreditDocument
                ? Math.max(0, gstCalculation.roundOffAmount)
                : Math.max(0, -gstCalculation.roundOffAmount),
              credit: isCreditDocument
                ? Math.max(0, -gstCalculation.roundOffAmount)
                : Math.max(0, gstCalculation.roundOffAmount),
              notes: "Invoice Round-off Adjustment",
            },
          });
        }
      }

      // 4. Create Sales Invoice Header
      const invoice = await tx.salesInvoice.create({
        data: {
          branchId,
          customerId: customer.id,
          incomeAccountId: incomeAccount?.id,
          journalEntryId,
          relatedInvoiceId: relatedInvoice?.id,
          invoiceType,
          recurrenceFrequency: dto.recurrenceFrequency,
          invoiceNumber,
          invoiceDate: dto.invoiceDate ? new Date(dto.invoiceDate) : new Date(),
          dueDate: dto.dueDate
            ? new Date(dto.dueDate)
            : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          status:
            invoiceType === InvoiceType.PROFORMA
              ? dto.saveAsDraft
                ? InvoiceStatus.DRAFT
                : InvoiceStatus.POSTED
              : isDraftDocument
                ? InvoiceStatus.DRAFT
                : isCreditDocument || !shouldPostAccounting
                  ? InvoiceStatus.POSTED
                  : initialPaymentTotal >= gstCalculation.netTotal
                    ? InvoiceStatus.PAID
                    : initialPaymentTotal > 0
                      ? InvoiceStatus.PARTIALLY_PAID
                      : InvoiceStatus.UNPAID,
          taxableAmount:
            gstCalculation.totalTaxable * (isCreditDocument ? -1 : 1),
          cgstAmount: gstCalculation.totalCgst * (isCreditDocument ? -1 : 1),
          sgstAmount: gstCalculation.totalSgst * (isCreditDocument ? -1 : 1),
          igstAmount: gstCalculation.totalIgst * (isCreditDocument ? -1 : 1),
          totalTax: gstCalculation.totalTax * (isCreditDocument ? -1 : 1),
          discountAmount:
            (dto.discountAmount || 0) * (isCreditDocument ? -1 : 1),
          additionalCharges: additionalCharges * (isCreditDocument ? -1 : 1),
          pricesIncludeTax: dto.pricesIncludeTax || false,
          roundOff: gstCalculation.roundOffAmount * (isCreditDocument ? -1 : 1),
          grandTotal: gstCalculation.netTotal * (isCreditDocument ? -1 : 1),
          paidAmount: initialPaymentTotal,
          requestedAdvance:
            invoiceType === InvoiceType.PROFORMA
              ? Number(dto.requestedAdvance || 0)
              : 0,
          billingAddress: dto.billingAddress || undefined,
          notes: dto.notes,
          terms: dto.terms,
        },
      });

      if (dto.payments?.length) {
        const [cashAccount, bankAccount, receivableAccount] = await Promise.all(
          [
            this.accounting.findSystemAccount(
              tx,
              businessId,
              "CASH_DEFAULT",
              "1010",
            ),
            this.accounting.findSystemAccount(
              tx,
              businessId,
              "BANK_DEFAULT",
              "1000",
            ),
            this.accounting.findSystemAccount(
              tx,
              businessId,
              "AR_CONTROL",
              "1030",
            ),
          ],
        );
        if (!cashAccount || !bankAccount || !receivableAccount) {
          throw new BadRequestException(
            "Cash, bank, and accounts receivable accounts must be configured",
          );
        }

        for (const [index, paymentInput] of dto.payments.entries()) {
          const payment = await tx.payment.create({
            data: {
              branchId,
              type: "CUSTOMER_RECEIPT",
              customerId: customer.id,
              mode: paymentInput.mode,
              amount: paymentInput.amount,
              paymentDate: paymentInput.paymentDate
                ? new Date(paymentInput.paymentDate)
                : new Date(),
              reference: paymentInput.reference,
            },
          });
          await tx.paymentAllocation.createMany({
            data: {
              paymentId: payment.id,
              salesInvoiceId: invoice.id,
              amount: paymentInput.amount,
            },
          });

          const paymentAccount =
            paymentInput.mode === PaymentMode.CASH ? cashAccount : bankAccount;
          await this.accounting.createBalancedJournal(tx, {
            businessId,
            entryNumber: `JRN-${invoiceNumber}-PAY-${index + 1}`,
            date: payment.paymentDate,
            branchId,
            narration: `Payment received for ${invoiceNumber}`,
            reference: payment.reference || invoiceNumber,
            sourceType: "CUSTOMER_RECEIPT",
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

      // 5. Create Line Items and Update Inventory Stock
      for (const item of gstCalculation.items) {
        await tx.salesInvoiceItem.create({
          data: {
            salesInvoiceId: invoice.id,
            variantId: item.id,
            description:
              dto.items.find((line) => line.variantId === item.id)?.description?.trim() ||
              undefined,
            unitName: dto.items.find((line) => line.variantId === item.id)
              ?.unitName,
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

        if (shouldUpdateStock) {
          const balance = await tx.stockBalance.findUnique({
            where: {
              branchId_variantId: {
                branchId: branch.id,
                variantId: item.id,
              },
            },
          });

          if (balance) {
            await tx.stockBalance.update({
              where: { id: balance.id },
              data: {
                quantity: STOCK_IN_DOCUMENT_TYPES.has(invoiceType)
                  ? { increment: item.quantity }
                  : { decrement: item.quantity },
              },
            });
          } else if (STOCK_IN_DOCUMENT_TYPES.has(invoiceType)) {
            await tx.stockBalance.create({
              data: {
                branchId: branch.id,
                variantId: item.id,
                quantity: item.quantity,
              },
            });
          }

          await tx.stockMovement.create({
            data: {
              branchId: branch.id,
              variantId: item.id,
              type: STOCK_IN_DOCUMENT_TYPES.has(invoiceType)
                ? StockMovementType.RETURN_IN_CREDIT_NOTE
                : StockMovementType.OUT_SALE,
              quantity: item.quantity,
              unitCost: item.unitPrice,
              totalCost: item.totalAmount,
              referenceId: invoice.id,
              notes: STOCK_IN_DOCUMENT_TYPES.has(invoiceType)
                ? `Returned against ${invoiceNumber}`
                : `Dispatched against ${invoiceNumber}`,
            },
          });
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
          data: { status: InvoiceStatus.PAID },
        });
      }

      return invoice;
    });
  }

  async ensureWalkInCustomer(businessId: string) {
    const existing = await this.prisma.customer.findFirst({
      where: {
        businessId,
        name: "Walk-in Customer",
        phone: "0000000000",
        isActive: true,
      },
    });
    if (existing) return existing.id;
    const created = await this.prisma.customer.create({
      data: {
        businessId,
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
        invoice.status === InvoiceStatus.CANCELLED ||
        invoice.status === InvoiceStatus.DRAFT
      ) {
        throw new BadRequestException(
          "Payments can only be recorded for issued invoices",
        );
      }

      const paidAmount = Number(invoice.paidAmount);
      const nextPaidAmount = paidAmount + dto.amount;
      if (dto.amount > Number(invoice.grandTotal) - paidAmount) {
        throw new BadRequestException(
          "Payment cannot exceed the outstanding invoice balance",
        );
      }
      const status =
        nextPaidAmount >= Number(invoice.grandTotal)
          ? InvoiceStatus.PAID
          : InvoiceStatus.PARTIALLY_PAID;
      const updateResult = await tx.salesInvoice.updateMany({
        where: { id: invoice.id, paidAmount: invoice.paidAmount },
        data: { paidAmount: nextPaidAmount, status },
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
        status: InvoiceStatus.DRAFT,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: { customer: true, items: true },
    });
    if (!template) {
      throw new NotFoundException("Recurring invoice template not found");
    }

    const invoiceDate = new Date();
    const dueDate = new Date(
      invoiceDate.getTime() +
        template.customer.creditPeriodDays * 24 * 60 * 60 * 1000,
    );
    return this.create(businessId, template.branchId, {
      customerId: template.customerId,
      invoiceType: InvoiceType.TAX_INVOICE,
      incomeAccountId: template.incomeAccountId || undefined,
      invoiceDate: invoiceDate.toISOString(),
      dueDate: dueDate.toISOString(),
      pricesIncludeTax: template.pricesIncludeTax,
      discountAmount: Number(template.discountAmount),
      additionalCharges: Number(template.additionalCharges),
      notes: template.notes || undefined,
      terms: template.terms || undefined,
      items: template.items.map((item) => ({
        variantId: item.variantId,
        unitName: item.unitName || undefined,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        gstRate: Number(item.gstRate),
        discountAmount: Number(item.discountAmount),
      })),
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
        invoiceType: {
          in: [
            InvoiceType.QUOTATION,
            InvoiceType.ESTIMATE,
            InvoiceType.PROFORMA,
            InvoiceType.SALES_ORDER,
          ],
        },
        status: InvoiceStatus.DRAFT,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: { branch: { include: { business: true } } },
    });
    if (!document) {
      throw new NotFoundException("Draft sales document not found");
    }

    return this.prisma.$transaction(async (tx) => {
      const issued = await tx.salesInvoice.update({
        where: { id: document.id },
        data: { status: InvoiceStatus.POSTED },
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
            status: { from: InvoiceStatus.DRAFT, to: InvoiceStatus.POSTED },
          },
        },
      });
      return issued;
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
          where: { status: { not: InvoiceStatus.CANCELLED } },
          select: { id: true, invoiceNumber: true, invoiceType: true },
        },
      },
    });
    if (!proforma) {
      throw new NotFoundException("Proforma invoice not found");
    }
    if (proforma.status === InvoiceStatus.CANCELLED) {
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
      const nextStatus =
        appliedAdvance >= Number(created.grandTotal || 0)
          ? InvoiceStatus.PAID
          : InvoiceStatus.PARTIALLY_PAID;
      await this.prisma.$transaction(async (tx) => {
        await tx.salesInvoice.update({
          where: { id: created.id },
          data: { paidAmount: appliedAdvance, status: nextStatus },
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

  async cancelInvoice(
    id: string,
    businessId: string,
    branchId?: string,
    userId?: string,
  ) {
    const invoice = await this.prisma.salesInvoice.findFirst({
      where: {
        id,
        branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      },
      include: {
        items: true,
        branch: { include: { business: true } },
      },
    });

    if (!invoice) throw new NotFoundException("Invoice not found");
    if (invoice.status === InvoiceStatus.CANCELLED) {
      throw new BadRequestException("Invoice is already cancelled");
    }
    if (Number(invoice.paidAmount) > 0) {
      throw new BadRequestException(
        "Refund or reverse recorded payments before cancelling this invoice",
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Mark as cancelled
      const updated = await tx.salesInvoice.update({
        where: { id },
        data: { status: InvoiceStatus.CANCELLED },
      });

      if (invoice.journalEntryId) {
        await this.accounting.reverseJournal(
          tx,
          invoice.branch.businessId,
          invoice.journalEntryId,
          `JRN-CANCEL-${invoice.invoiceNumber}`,
          `Cancellation reversal for ${invoice.invoiceNumber}`,
          invoice.branchId,
        );
      }

      if (
        STOCK_OUT_DOCUMENT_TYPES.has(invoice.invoiceType) ||
        STOCK_IN_DOCUMENT_TYPES.has(invoice.invoiceType)
      ) {
        for (const item of invoice.items) {
          await tx.stockBalance.updateMany({
            where: { branchId: invoice.branchId, variantId: item.variantId },
            data: {
              quantity: STOCK_OUT_DOCUMENT_TYPES.has(invoice.invoiceType)
                ? { increment: item.quantity }
                : { decrement: item.quantity },
            },
          });

          await tx.stockMovement.create({
            data: {
              branchId: invoice.branchId,
              variantId: item.variantId,
              type: STOCK_OUT_DOCUMENT_TYPES.has(invoice.invoiceType)
                ? StockMovementType.RETURN_IN_CREDIT_NOTE
                : StockMovementType.OUT_SALE,
              quantity: item.quantity,
              unitCost: item.unitPrice,
              totalCost: item.totalAmount,
              referenceId: invoice.id,
              notes: `Cancelled invoice ${invoice.invoiceNumber} stock return`,
            },
          });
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
            status: { from: invoice.status, to: InvoiceStatus.CANCELLED },
          },
        },
      });

      return updated;
    });
  }
}
