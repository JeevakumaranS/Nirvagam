import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DocumentStatus, PaymentStatus, InvoiceType } from '@nirvagam/shared';
import {
  buildChartBuckets,
  ChartBucket,
  computeChangePercent,
  resolveReportingPeriod,
} from './dashboard-period.util';

const SALES_REPORT_DOCUMENT_TYPES = [
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.NON_GST,
  InvoiceType.POS_RECEIPT,
  InvoiceType.CREDIT_NOTE,
  InvoiceType.DEBIT_NOTE,
  InvoiceType.SALES_RETURN,
];

const SALES_POSITIVE_DOCUMENT_TYPES = [
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.NON_GST,
  InvoiceType.POS_RECEIPT,
  InvoiceType.DEBIT_NOTE,
];

const SALES_CREDIT_DOCUMENT_TYPES = new Set<string>([
  InvoiceType.CREDIT_NOTE,
  InvoiceType.SALES_RETURN,
]);

const GST_REPORT_DOCUMENT_TYPES = [
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.POS_RECEIPT,
  InvoiceType.CREDIT_NOTE,
  InvoiceType.DEBIT_NOTE,
  InvoiceType.SALES_RETURN,
];

const POSTED_PURCHASE_EXCLUDED_STATUSES: Array<'DRAFT' | 'PENDING_APPROVAL' | 'CANCELLED'> = [
  'DRAFT',
  'PENDING_APPROVAL',
  'CANCELLED',
];

export interface DashboardQueryOptions {
  period?: string;
  startDate?: string;
  endDate?: string;
  granularity?: string;
}

function roundMoney(value: number): number {
  return Number((Number(value) || 0).toFixed(2));
}

function makeKpiMetric(current: number, previous: number | null) {
  const roundedCurrent = roundMoney(current);
  const roundedPrev = previous === null ? null : roundMoney(previous);
  return {
    value: roundedCurrent,
    previousValue: roundedPrev,
    changePercent: computeChangePercent(roundedCurrent, roundedPrev),
  };
}

function mapDatedItemsToBuckets(
  buckets: ChartBucket[],
  items: Array<{ date: Date; amount: number }>,
): number[] {
  const totals = new Array<number>(buckets.length).fill(0);
  if (buckets.length === 0) return totals;

  for (const item of items) {
    const t = new Date(item.date).getTime();
    for (let i = 0; i < buckets.length; i++) {
      if (t >= buckets[i].start.getTime() && t <= buckets[i].end.getTime()) {
        totals[i] += item.amount;
        break;
      }
    }
  }
  return totals.map(roundMoney);
}

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  async getReportDataset(businessId: string, branchId?: string) {
    const branchWhere = branchId ? { branchId } : { branch: { businessId } };
    const branchScope = branchId ? { id: branchId, businessId } : { businessId };

    const [
      branches,
      customers,
      suppliers,
      products,
      salesInvoices,
      purchaseInvoices,
      purchaseReturns,
      stockMovements,
      expenses,
      accounts,
      journalEntries,
      payments,
    ] = await Promise.all([
      this.prisma.branch.findMany({
        where: branchScope,
        select: { id: true, name: true, code: true },
      }),
      this.prisma.customer.findMany({
        where: { businessId },
        select: { id: true, name: true, phone: true, openingBalance: true },
      }),
      this.prisma.supplier.findMany({
        where: { businessId },
        select: { id: true, name: true, phone: true, gstin: true, openingBalance: true },
      }),
      this.prisma.product.findMany({
        where: { businessId },
        include: {
          category: { select: { name: true } },
          unit: { select: { symbol: true } },
          variants: {
            include: {
              taxRate: { select: { rate: true } },
              stockBalances: {
                where: branchId ? { branchId } : { branch: { businessId } },
                select: { branchId: true, quantity: true, averageCost: true },
              },
            },
          },
        },
      }),
      this.prisma.salesInvoice.findMany({
        where: {
          ...branchWhere,
          documentStatus: DocumentStatus.POSTED,
          invoiceType: { in: SALES_REPORT_DOCUMENT_TYPES },
        },
        include: {
          customer: { select: { name: true } },
          items: {
            include: {
              variant: {
                include: {
                  product: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
        orderBy: { invoiceDate: 'asc' },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: {
          ...branchWhere,
          isDeleted: false,
          status: { notIn: POSTED_PURCHASE_EXCLUDED_STATUSES },
        },
        include: {
          supplier: { select: { name: true } },
          items: {
            include: {
              variant: {
                include: {
                  product: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
        orderBy: { invoiceDate: 'asc' },
      }),
      this.prisma.purchaseReturn.findMany({
        where: {
          ...branchWhere,
          isDeleted: false,
          status: { in: ['POSTED', 'APPROVED'] },
        },
        include: {
          supplier: { select: { name: true } },
          items: {
            include: {
              variant: {
                include: {
                  product: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
        orderBy: { returnDate: 'asc' },
      }),
      this.prisma.stockMovement.findMany({
        where: branchWhere,
        include: {
          variant: { include: { product: { select: { id: true } } } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.expense.findMany({
        where: branchWhere,
        orderBy: { expenseDate: 'asc' },
      }),
      this.prisma.chartOfAccount.findMany({
        where: { businessId, isActive: true },
        select: { id: true, code: true, name: true, group: true, subGroup: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.journalEntry.findMany({
        where: {
          businessId,
          isPosted: true,
          ...(branchId ? { branchId } : {}),
        },
        include: {
          lines: {
            select: {
              accountId: true,
              debit: true,
              credit: true,
              notes: true,
              account: {
                select: { code: true, name: true, group: true, subGroup: true },
              },
            },
          },
          salesInvoices: { select: { branchId: true }, take: 1 },
          purchaseInvoices: { select: { branchId: true }, take: 1 },
        },
        orderBy: { date: 'asc' },
      }),
      this.prisma.payment.findMany({
        where: branchWhere,
        orderBy: { paymentDate: 'asc' },
        select: {
          id: true,
          branchId: true,
          type: true,
          mode: true,
          amount: true,
          paymentDate: true,
        },
      }),
    ]);

    const productRows = products.flatMap((product) =>
      product.variants.map((variant) => {
        const branchStock: Record<string, number> = {};
        let weightedCost = 0;
        let totalStock = 0;
        for (const balance of variant.stockBalances) {
          const quantity = Number(balance.quantity || 0);
          const averageCost = Number(balance.averageCost || 0);
          branchStock[balance.branchId] = quantity;
          weightedCost += quantity * averageCost;
          totalStock += quantity;
        }

        return {
          id: variant.id,
          name: product.hasVariants ? `${product.name} - ${variant.name}` : product.name,
          sku: variant.sku || product.sku,
          category: product.category?.name || '',
          unit: product.unit.symbol,
          salePrice: Number(variant.retailPrice ?? product.retailPrice ?? variant.mrp),
          avgCost: totalStock ? weightedCost / totalStock : Number(variant.purchasePrice || 0),
          latestCost: Number(variant.purchasePrice || 0),
          taxRate: Number(variant.taxRate.rate || 0),
          reorderLevel: Number(variant.minStockLevel ?? product.minStockLevel ?? 0),
          trackExpiry: false,
          branchStock,
          batches: [],
        };
      }),
    );

    const salesRows = salesInvoices.map((invoice) => ({
      id: invoice.id,
      billNumber: invoice.invoiceNumber,
      date: invoice.invoiceDate.toISOString(),
      branchId: invoice.branchId,
      cashierName: 'Not recorded',
      shiftId: '',
      customerId: invoice.customerId,
      grandTotal: Number(invoice.grandTotal || 0),
      taxableAmount: Number(invoice.taxableAmount || 0),
      discountAmount: Number(invoice.discountAmount || 0),
      taxAmount: Number(invoice.totalTax || 0),
      paidAmount: Number(invoice.paidAmount || 0),
      additionalCharges: Number(invoice.additionalCharges || 0),
      items: invoice.items.map((item) => ({
        productId: item.variantId,
        qty: Number(item.quantity || 0),
        rate: Number(item.unitPrice || 0),
        discount: Number(item.discountAmount || 0),
        taxRate: Number(item.gstRate || 0),
      })),
      payments: [],
      isReturn: SALES_CREDIT_DOCUMENT_TYPES.has(invoice.invoiceType),
      originalBillNumber: undefined,
      refundReason: undefined,
    }));

    const purchaseRows = purchaseInvoices.map((invoice) => ({
      id: invoice.id,
      billNumber: invoice.invoiceNumber,
      date: invoice.invoiceDate.toISOString(),
      dueDate: invoice.dueDate.toISOString().slice(0, 10),
      branchId: invoice.branchId,
      supplierId: invoice.supplierId,
      grandTotal: Number(invoice.grandTotal || 0),
      taxableAmount: Number(invoice.taxableAmount || 0),
      taxAmount: Number(invoice.totalTax || 0),
      balanceAmount: Number(invoice.balanceAmount || 0),
      items: invoice.items.map((item) => ({
        productId: item.variantId || item.itemName || '',
        qty: Number(item.quantity || 0),
        cost: Number(item.unitRate || 0),
        taxRate: Number(item.taxRate || 0),
      })),
      paidAmount: Number(invoice.paidAmount || 0),
    }));
    const purchaseNumberById = new Map(purchaseInvoices.map((invoice) => [invoice.id, invoice.invoiceNumber]));
    const purchaseReturnRows = purchaseReturns.map((purchaseReturn) => ({
      id: purchaseReturn.id,
      billNumber: purchaseReturn.returnNumber,
      date: purchaseReturn.returnDate.toISOString(),
      dueDate: purchaseReturn.returnDate.toISOString().slice(0, 10),
      branchId: purchaseReturn.branchId,
      supplierId: purchaseReturn.supplierId,
      grandTotal: Number(purchaseReturn.grandTotal || 0),
      taxableAmount: Number(purchaseReturn.taxableAmount || 0),
      taxAmount: Number(purchaseReturn.totalTax || 0),
      balanceAmount: 0,
      items: purchaseReturn.items.map((item) => ({
        productId: item.variantId || item.itemName || '',
        qty: Number(item.quantity || 0),
        cost: Number(item.unitRate || 0),
        taxRate: Number(item.taxRate || 0),
      })),
      paidAmount: 0,
      isReturn: true,
      originalBillNumber: purchaseNumberById.get(purchaseReturn.purchaseInvoiceId),
      returnReason: purchaseReturn.reason || undefined,
    }));
    const sourceDocumentById = new Map([
      ...salesInvoices.map((invoice) => [invoice.id, invoice.invoiceNumber] as const),
      ...purchaseInvoices.map((invoice) => [invoice.id, invoice.invoiceNumber] as const),
      ...purchaseReturns.map((purchaseReturn) => [purchaseReturn.id, purchaseReturn.returnNumber] as const),
    ]);

    const movementTypes: Record<string, { type: string; direction: number; sourceType: string }> = {
      MANUAL_IN: { type: 'ADJUSTMENT', direction: 1, sourceType: 'ADJUSTMENT' },
      MANUAL_OUT: { type: 'ADJUSTMENT', direction: -1, sourceType: 'ADJUSTMENT' },
      IN_PURCHASE: { type: 'PURCHASE', direction: 1, sourceType: 'PURCHASE' },
      OUT_SALE: { type: 'SALE', direction: -1, sourceType: 'SALE' },
      IN_TRANSFER: { type: 'TRANSFER_IN', direction: 1, sourceType: 'TRANSFER' },
      OUT_TRANSFER: { type: 'TRANSFER_OUT', direction: -1, sourceType: 'TRANSFER' },
      ADJUSTMENT_ADD: { type: 'ADJUSTMENT', direction: 1, sourceType: 'ADJUSTMENT' },
      ADJUSTMENT_SUB: { type: 'ADJUSTMENT', direction: -1, sourceType: 'ADJUSTMENT' },
      RETURN_IN_CREDIT_NOTE: { type: 'RETURN_IN', direction: 1, sourceType: 'RETURN' },
      RETURN_OUT_DEBIT_NOTE: { type: 'RETURN_OUT', direction: -1, sourceType: 'RETURN' },
    };

    return {
      branches: branches.map((branch) => ({
        id: branch.id,
        name: branch.name,
        code: branch.code,
        warehouseName: '',
      })),
      products: productRows,
      customers: customers.map((customer) => ({
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        openingBalance: Number(customer.openingBalance || 0),
      })),
      suppliers: suppliers.map((supplier) => ({
        id: supplier.id,
        name: supplier.name,
        phone: supplier.phone,
        gstin: supplier.gstin || '',
        openingBalance: Number(supplier.openingBalance || 0),
      })),
      accounts: accounts.map((account) => ({
        id: account.id,
        code: account.code,
        name: account.name,
        group: account.group,
        subGroup: account.subGroup || '',
        isCash: `${account.subGroup || ''} ${account.name}`.toLowerCase().includes('cash'),
        isBank: `${account.subGroup || ''} ${account.name}`.toLowerCase().includes('bank'),
        openingBalance: 0,
      })),
      salesBills: salesRows,
      payments: payments.map((payment) => ({
        id: payment.id,
        branchId: payment.branchId,
        type: payment.type,
        date: payment.paymentDate.toISOString(),
        mode: payment.mode,
        amount: Number(payment.amount || 0),
      })),
      purchaseBills: [...purchaseRows, ...purchaseReturnRows],
      stockMovements: stockMovements.map((movement) => {
        const mapped = movementTypes[movement.type];
        return {
          id: movement.id,
          date: movement.createdAt.toISOString(),
          branchId: movement.branchId,
          productId: movement.variantId,
          type: mapped.type,
          qtyDelta: Number(movement.quantity || 0) * mapped.direction,
          sourceDoc: sourceDocumentById.get(movement.referenceId || '') || movement.referenceId || movement.id,
          sourceType: mapped.sourceType,
        };
      }),
      expenses: expenses.map((expense) => ({
        id: expense.id,
        voucherNo: expense.id,
        date: expense.expenseDate.toISOString().slice(0, 10),
        branchId: expense.branchId,
        category: expense.category,
        amount: Number(expense.amount || 0),
        mode: expense.paymentMode,
        notes: expense.notes || '',
      })),
      journalEntries: journalEntries.map((entry) => ({
        id: entry.id,
        voucherNo: entry.entryNumber,
        date: entry.date.toISOString().slice(0, 10),
        branchId: entry.branchId || entry.salesInvoices[0]?.branchId || entry.purchaseInvoices[0]?.branchId || '',
        narration: entry.narration,
        reference: entry.reference,
        sourceType: entry.sourceType,
        lines: entry.lines.map((line) => ({
          accountId: line.accountId,
          debit: Number(line.debit || 0),
          credit: Number(line.credit || 0),
          notes: line.notes,
          account: {
            code: line.account.code,
            name: line.account.name,
            group: line.account.group,
            subGroup: line.account.subGroup,
          },
        })),
      })),
      shifts: [],
    };
  }

  async getDashboardKpis(
    businessId: string,
    branchId?: string,
    options: DashboardQueryOptions = {},
  ) {
    const branchWhere = branchId ? { branchId } : { branch: { businessId } };
    const now = new Date();
    const resolved = resolveReportingPeriod(
      options.period,
      options.startDate,
      options.endDate,
      options.granularity,
      now,
    );

    const { startDate, endDate, previousStartDate, previousEndDate, granularity } = resolved;
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

    const salesWhere = {
      ...branchWhere,
      documentStatus: DocumentStatus.POSTED,
      invoiceType: { in: SALES_REPORT_DOCUMENT_TYPES },
    };

    const purchaseWhere = {
      ...branchWhere,
      isDeleted: false,
      status: { notIn: POSTED_PURCHASE_EXCLUDED_STATUSES },
    };

    const [
      allTimeSales,
      monthlySales,
      periodSalesRows,
      prevPeriodSalesRows,
      allTimePurchases,
      periodPurchaseRows,
      prevPeriodPurchaseRows,
      periodPurchaseReturnRows,
      prevPeriodPurchaseReturnRows,
      customers,
      suppliers,
      stockBalances,
      coaAccounts,
      purchaseSettings,
      recentInvoicesRaw,
    ] = await Promise.all([
      this.prisma.salesInvoice.aggregate({
        where: salesWhere,
        _sum: { grandTotal: true, paidAmount: true, taxableAmount: true },
        _count: { id: true },
      }),
      this.prisma.salesInvoice.aggregate({
        where: {
          ...salesWhere,
          invoiceDate: { gte: monthStart, lt: nextMonthStart },
        },
        _sum: { grandTotal: true },
      }),
      this.prisma.salesInvoice.findMany({
        where: {
          ...salesWhere,
          invoiceDate: { gte: startDate, lte: endDate },
        },
        select: {
          invoiceDate: true,
          grandTotal: true,
          taxableAmount: true,
          additionalCharges: true,
        },
      }),
      this.prisma.salesInvoice.findMany({
        where: {
          ...salesWhere,
          invoiceDate: { gte: previousStartDate, lte: previousEndDate },
        },
        select: {
          invoiceDate: true,
          grandTotal: true,
          taxableAmount: true,
          additionalCharges: true,
        },
      }),
      this.prisma.purchaseInvoice.aggregate({
        where: purchaseWhere,
        _sum: { grandTotal: true, paidAmount: true, balanceAmount: true },
        _count: { id: true },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: {
          ...purchaseWhere,
          invoiceDate: { gte: startDate, lte: endDate },
        },
        select: { invoiceDate: true, grandTotal: true },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: {
          ...purchaseWhere,
          invoiceDate: { gte: previousStartDate, lte: previousEndDate },
        },
        select: { invoiceDate: true, grandTotal: true },
      }),
      this.prisma.purchaseReturn?.findMany
        ? this.prisma.purchaseReturn.findMany({
            where: {
              ...branchWhere,
              isDeleted: false,
              status: { in: ['POSTED', 'APPROVED'] },
              returnDate: { gte: startDate, lte: endDate },
            },
            select: { returnDate: true, grandTotal: true },
          })
        : Promise.resolve([]),
      this.prisma.purchaseReturn?.findMany
        ? this.prisma.purchaseReturn.findMany({
            where: {
              ...branchWhere,
              isDeleted: false,
              status: { in: ['POSTED', 'APPROVED'] },
              returnDate: { gte: previousStartDate, lte: previousEndDate },
            },
            select: { returnDate: true, grandTotal: true },
          })
        : Promise.resolve([]),
      this.prisma.customer.aggregate({
        where: { businessId, isActive: true },
        _sum: { openingBalance: true },
        _count: { id: true },
      }),
      this.prisma.supplier.aggregate({
        where: { businessId },
        _sum: { openingBalance: true },
        _count: { id: true },
      }),
      this.prisma.stockBalance.findMany({
        where: {
          branch: branchId ? { id: branchId } : { businessId },
        },
        select: {
          quantity: true,
          averageCost: true,
          variantId: true,
          variant: {
            select: {
              id: true,
              name: true,
              sku: true,
              minStockLevel: true,
              isActive: true,
              product: {
                select: {
                  id: true,
                  name: true,
                  minStockLevel: true,
                  isActive: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.chartOfAccount.findMany({
        where: { businessId, isActive: true },
        select: {
          id: true,
          code: true,
          name: true,
          group: true,
          subGroup: true,
          journalLines: {
            select: {
              debit: true,
              credit: true,
              journalEntry: {
                select: { date: true, isPosted: true },
              },
            },
          },
        },
      }),
      this.prisma.purchaseSettings?.findUnique
        ? this.prisma.purchaseSettings.findUnique({ where: { businessId } }).catch(() => null)
        : Promise.resolve(null),
      this.prisma.salesInvoice.findMany({
        where: {
          ...branchWhere,
          documentStatus: { not: DocumentStatus.CANCELLED },
          invoiceType: { in: SALES_REPORT_DOCUMENT_TYPES },
        },
        orderBy: { invoiceDate: 'desc' },
        take: 8,
        select: {
          id: true,
          invoiceNumber: true,
          invoiceDate: true,
          dueDate: true,
          grandTotal: true,
          paidAmount: true,
          documentStatus: true,
          paymentStatus: true,
          invoiceType: true,
          customer: { select: { name: true } },
        },
      }),
    ]);

    // Fetch supplementary operational datasets (expenses, top products, pending, recent txns)
    const [
      expenseRows,
      topSalesItemsRaw,
      pendingReceivablesRaw,
      pendingPayablesRaw,
      recentPurchasesRaw,
      recentCustomerPaymentsRaw,
      recentSupplierPaymentsRaw,
      recentJournalsRaw,
      stockSaleMovements,
      receivablesAsOfRaw,
      payablesAsOfRaw,
    ] = await Promise.all([
      this.prisma.expense?.findMany
        ? this.prisma.expense.findMany({
            where: {
              ...branchWhere,
              expenseDate: { gte: previousStartDate, lte: endDate },
            },
            orderBy: { expenseDate: 'desc' },
            select: {
              id: true,
              category: true,
              amount: true,
              expenseDate: true,
              paymentMode: true,
              notes: true,
            },
          })
        : Promise.resolve([]),
      this.prisma.salesInvoiceItem?.findMany
        ? this.prisma.salesInvoiceItem.findMany({
            where: {
              salesInvoice: {
                ...salesWhere,
                invoiceDate: { gte: startDate, lte: endDate },
              },
            },
            select: {
              variantId: true,
              quantity: true,
              totalAmount: true,
              salesInvoice: { select: { invoiceType: true } },
              variant: {
                select: {
                  id: true,
                  name: true,
                  sku: true,
                  imageUrl: true,
                  product: {
                    select: {
                      id: true,
                      name: true,
                      sku: true,
                      imageUrl: true,
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.prisma.salesInvoice.findMany({
        where: {
          ...branchWhere,
          documentStatus: DocumentStatus.POSTED,
          paymentStatus: {
            in: [
              PaymentStatus.UNPAID,
              PaymentStatus.PARTIALLY_PAID,
            ],
          },
          invoiceType: { in: SALES_POSITIVE_DOCUMENT_TYPES },
        },
        orderBy: { dueDate: 'asc' },
        select: {
          id: true,
          invoiceNumber: true,
          dueDate: true,
          grandTotal: true,
          paidAmount: true,
          customer: { select: { name: true } },
        },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: {
          ...purchaseWhere,
          balanceAmount: { gt: 0.01 },
        },
        orderBy: { dueDate: 'asc' },
        select: {
          id: true,
          invoiceNumber: true,
          supplierBillNumber: true,
          dueDate: true,
          grandTotal: true,
          paidAmount: true,
          balanceAmount: true,
          supplier: { select: { name: true, companyName: true } },
        },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: purchaseWhere,
        orderBy: { invoiceDate: 'desc' },
        take: 5,
        select: {
          id: true,
          invoiceNumber: true,
          supplierBillNumber: true,
          invoiceDate: true,
          grandTotal: true,
          status: true,
          supplier: { select: { name: true, companyName: true } },
        },
      }),
      this.prisma.payment?.findMany
        ? this.prisma.payment.findMany({
            where: branchWhere,
            orderBy: { paymentDate: 'desc' },
            take: 5,
            select: {
              id: true,
              type: true,
              mode: true,
              amount: true,
              paymentDate: true,
              reference: true,
              notes: true,
              customer: { select: { name: true } },
              supplier: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
      this.prisma.purchasePayment?.findMany
        ? this.prisma.purchasePayment.findMany({
            where: {
              ...branchWhere,
              isDeleted: false,
              status: 'POSTED',
            },
            orderBy: { paymentDate: 'desc' },
            take: 5,
            select: {
              id: true,
              paymentNumber: true,
              paymentDate: true,
              mode: true,
              amount: true,
              reference: true,
              supplier: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
      this.prisma.journalEntry?.findMany
        ? this.prisma.journalEntry.findMany({
            where: {
              businessId,
              isPosted: true,
              entryNumber: { startsWith: 'JRN-MANUAL-' },
            },
            orderBy: { date: 'desc' },
            take: 5,
            select: {
              id: true,
              entryNumber: true,
              date: true,
              narration: true,
              reference: true,
              lines: { select: { debit: true } },
            },
          })
        : Promise.resolve([]),
      this.prisma.stockMovement?.findMany
        ? this.prisma.stockMovement.findMany({
            where: {
              ...branchWhere,
              type: { in: ['OUT_SALE', 'RETURN_IN_CREDIT_NOTE'] },
              createdAt: { gte: previousStartDate, lte: endDate },
            },
            select: {
              type: true,
              totalCost: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
      this.prisma.salesInvoice.aggregate({
        where: {
          ...salesWhere,
          invoiceDate: { lte: endDate },
        },
        _sum: { grandTotal: true, paidAmount: true },
      }),
      this.prisma.purchaseInvoice.aggregate({
        where: {
          ...purchaseWhere,
          invoiceDate: { lte: endDate },
        },
        _sum: { balanceAmount: true },
      }),
    ]);

    // 1. Period Sales & Net Sales (Ex-GST)
    const periodSalesTotal = periodSalesRows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const prevSalesTotal = prevPeriodSalesRows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const periodNetSalesExTax = periodSalesRows.reduce(
      (s, r) => s + Number(r.taxableAmount || 0) + Number(r.additionalCharges || 0),
      0,
    );
    const prevNetSalesExTax = prevPeriodSalesRows.reduce(
      (s, r) => s + Number(r.taxableAmount || 0) + Number(r.additionalCharges || 0),
      0,
    );

    // 2. Period Purchases (Purchases minus Purchase Returns)
    const periodPurchasesGross = periodPurchaseRows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const periodPurchaseReturns = periodPurchaseReturnRows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const periodPurchasesTotal = periodPurchasesGross - periodPurchaseReturns;

    const prevPurchasesGross = prevPeriodPurchaseRows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const prevPurchaseReturns = prevPeriodPurchaseReturnRows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const prevPurchasesTotal = prevPurchasesGross - prevPurchaseReturns;

    // 3. Chart of Accounts Ledger Calculations (Cash, Bank, Revenue, Expenses, COGS)
    let cashBalance = 0;
    let prevCashBalance = 0;
    let bankBalance = 0;
    let prevBankBalance = 0;
    let totalRevenue = 0;
    let prevTotalRevenue = 0;
    let totalExpenses = 0;
    let prevTotalExpenses = 0;
    let ledgerCogs = 0;
    let prevLedgerCogs = 0;

    const expenseByCategoryMap = new Map<string, number>();
    const expenseLedgerItems: Array<{ date: Date; amount: number }> = [];
    const prevExpenseLedgerItems: Array<{ date: Date; amount: number }> = [];

    for (const acc of coaAccounts) {
      const lowerName = (acc.name || '').toLowerCase();
      const lowerSub = (acc.subGroup || '').toLowerCase();
      const isCashAcc =
        acc.group === 'ASSET' &&
        (acc.id === purchaseSettings?.defaultCashAccountId ||
          lowerSub.includes('cash') ||
          acc.code === '1010' ||
          lowerName.includes('cash'));
      const isBankAcc =
        !isCashAcc &&
        acc.group === 'ASSET' &&
        (acc.id === purchaseSettings?.defaultBankAccountId ||
          lowerSub.includes('bank') ||
          acc.code === '1000' ||
          (acc.code === '1020' && !lowerName.includes('inventory')) ||
          lowerName.includes('bank'));
      const isCogsAcc =
        acc.group === 'EXPENSE' &&
        (lowerSub.includes('cogs') ||
          lowerSub.includes('cost of goods') ||
          lowerName.includes('cost of goods') ||
          acc.code === '5010');

      const lines = acc.journalLines || [];
      for (const jl of lines) {
        const entryDate = jl.journalEntry?.date ? new Date(jl.journalEntry.date) : null;
        const isPosted = jl.journalEntry ? jl.journalEntry.isPosted !== false : true;
        if (!isPosted) continue;

        const debit = Number(jl.debit || 0);
        const credit = Number(jl.credit || 0);

        // As-of balances (Cash & Bank)
        if (!entryDate || entryDate.getTime() <= endDate.getTime()) {
          if (isCashAcc) cashBalance += debit - credit;
          if (isBankAcc) bankBalance += debit - credit;
        }
        if (!entryDate || entryDate.getTime() <= previousEndDate.getTime()) {
          if (isCashAcc) prevCashBalance += debit - credit;
          if (isBankAcc) prevBankBalance += debit - credit;
        }

        // Period-based Income & Expense
        if (entryDate) {
          const t = entryDate.getTime();
          const inCurrent = t >= startDate.getTime() && t <= endDate.getTime();
          const inPrev = t >= previousStartDate.getTime() && t <= previousEndDate.getTime();

          if (acc.group === 'INCOME') {
            if (inCurrent) totalRevenue += credit - debit;
            if (inPrev) prevTotalRevenue += credit - debit;
          } else if (acc.group === 'EXPENSE') {
            const netExp = debit - credit;
            if (inCurrent) {
              totalExpenses += netExp;
              if (isCogsAcc) ledgerCogs += netExp;
              expenseByCategoryMap.set(
                acc.name,
                (expenseByCategoryMap.get(acc.name) || 0) + netExp,
              );
              expenseLedgerItems.push({ date: entryDate, amount: netExp });
            }
            if (inPrev) {
              prevTotalExpenses += netExp;
              if (isCogsAcc) prevLedgerCogs += netExp;
              prevExpenseLedgerItems.push({ date: entryDate, amount: netExp });
            }
          }
        }
      }
    }

    // Include standalone Expense table records if any exist
    for (const exp of expenseRows) {
      const t = new Date(exp.expenseDate).getTime();
      const amt = Number(exp.amount || 0);
      if (t >= startDate.getTime() && t <= endDate.getTime()) {
        totalExpenses += amt;
        expenseByCategoryMap.set(
          exp.category || 'General Expense',
          (expenseByCategoryMap.get(exp.category || 'General Expense') || 0) + amt,
        );
        expenseLedgerItems.push({ date: new Date(exp.expenseDate), amount: amt });
      } else if (t >= previousStartDate.getTime() && t <= previousEndDate.getTime()) {
        prevTotalExpenses += amt;
        prevExpenseLedgerItems.push({ date: new Date(exp.expenseDate), amount: amt });
      }
    }

    // 4. COGS & Gross Profit
    let movementCogs = 0;
    let prevMovementCogs = 0;
    for (const mv of stockSaleMovements) {
      const t = new Date(mv.createdAt).getTime();
      const sign = mv.type === 'RETURN_IN_CREDIT_NOTE' ? -1 : 1;
      const cost = Number(mv.totalCost || 0) * sign;
      if (t >= startDate.getTime() && t <= endDate.getTime()) movementCogs += cost;
      else if (t >= previousStartDate.getTime() && t <= previousEndDate.getTime()) prevMovementCogs += cost;
    }

    const effectiveCogs = Math.abs(ledgerCogs) > 0.005 ? ledgerCogs : movementCogs;
    const prevEffectiveCogs = Math.abs(prevLedgerCogs) > 0.005 ? prevLedgerCogs : prevMovementCogs;

    const grossProfit = (periodNetSalesExTax || totalRevenue) - effectiveCogs;
    const prevGrossProfit = (prevNetSalesExTax || prevTotalRevenue) - prevEffectiveCogs;

    const netProfit = totalRevenue - totalExpenses;
    const prevNetProfit = prevTotalRevenue - prevTotalExpenses;

    // 5. Receivables & Payables (As-of endDate + all-time backward compatibility)
    const allTimeSalesTotal = Number(allTimeSales._sum.grandTotal || 0);
    const allTimePurchasesTotal = Number(allTimePurchases._sum.grandTotal || 0);
    const customerOpening = Number(customers._sum.openingBalance || 0);
    const supplierOpening = Number(suppliers._sum.openingBalance || 0);

    const totalReceivables =
      allTimeSalesTotal - Number(allTimeSales._sum.paidAmount || 0) + customerOpening;
    const totalPayables =
      allTimePurchasesTotal - Number(allTimePurchases._sum.paidAmount || 0) + supplierOpening;

    const customerOutstandingAsOf =
      Number(receivablesAsOfRaw._sum.grandTotal || 0) -
      Number(receivablesAsOfRaw._sum.paidAmount || 0) +
      customerOpening;
    const supplierOutstandingAsOf =
      Number(payablesAsOfRaw._sum.balanceAmount || 0) + supplierOpening;

    // 6. Stock Valuation & Low-Stock Alerts
    let stockValuation = 0;
    const lowStockItems: Array<{
      variantId: string;
      productId: string;
      productName: string;
      variantName: string;
      sku: string;
      currentStock: number;
      minStockLevel: number;
      status: 'OUT_OF_STOCK' | 'LOW_STOCK';
    }> = [];

    for (const sb of stockBalances) {
      const qty = Number(sb.quantity || 0);
      const avgCost = Number(sb.averageCost || 0);
      stockValuation += qty * avgCost;

      if (sb.variant && sb.variant.isActive !== false && sb.variant.product?.isActive !== false) {
        const minLevel = Number(
          sb.variant.minStockLevel ?? sb.variant.product?.minStockLevel ?? 0,
        );
        if ((minLevel > 0 && qty <= minLevel) || qty <= 0) {
          lowStockItems.push({
            variantId: sb.variantId || sb.variant.id,
            productId: sb.variant.product?.id || '',
            productName: sb.variant.product?.name || sb.variant.name,
            variantName: sb.variant.name,
            sku: sb.variant.sku,
            currentStock: roundMoney(qty),
            minStockLevel: roundMoney(minLevel),
            status: qty <= 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK',
          });
        }
      }
    }
    lowStockItems.sort((a, b) => a.currentStock - a.minStockLevel - (b.currentStock - b.minStockLevel));

    // 7. Charts (Sales, Purchases, Expenses, Expense Category Breakdown)
    const currentBuckets = buildChartBuckets(startDate, endDate, granularity);
    const prevBuckets = buildChartBuckets(previousStartDate, previousEndDate, granularity);

    const salesSeries = mapDatedItemsToBuckets(
      currentBuckets,
      periodSalesRows.map((r) => ({ date: r.invoiceDate, amount: Number(r.grandTotal || 0) })),
    );
    const prevSalesSeries = mapDatedItemsToBuckets(
      prevBuckets,
      prevPeriodSalesRows.map((r) => ({ date: r.invoiceDate, amount: Number(r.grandTotal || 0) })),
    );

    const purchaseItemsCurrent = [
      ...periodPurchaseRows.map((r) => ({ date: r.invoiceDate, amount: Number(r.grandTotal || 0) })),
      ...periodPurchaseReturnRows.map((r) => ({ date: r.returnDate, amount: -Number(r.grandTotal || 0) })),
    ];
    const purchaseItemsPrev = [
      ...prevPeriodPurchaseRows.map((r) => ({ date: r.invoiceDate, amount: Number(r.grandTotal || 0) })),
      ...prevPeriodPurchaseReturnRows.map((r) => ({ date: r.returnDate, amount: -Number(r.grandTotal || 0) })),
    ];
    const purchaseSeries = mapDatedItemsToBuckets(currentBuckets, purchaseItemsCurrent);
    const prevPurchaseSeries = mapDatedItemsToBuckets(prevBuckets, purchaseItemsPrev);

    const expenseSeries = mapDatedItemsToBuckets(currentBuckets, expenseLedgerItems);
    const prevExpenseSeries = mapDatedItemsToBuckets(prevBuckets, prevExpenseLedgerItems);

    const positiveExpenseCategories = Array.from(expenseByCategoryMap.entries())
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1]);
    const positiveExpenseSum = positiveExpenseCategories.reduce((s, [, a]) => s + a, 0);
    const expenseByCategory = positiveExpenseCategories.slice(0, 8).map(([category, amount]) => ({
      category,
      amount: roundMoney(amount),
      percentage: positiveExpenseSum > 0 ? Number(((amount / positiveExpenseSum) * 100).toFixed(1)) : 0,
    }));

    // 8. Top-Selling Products
    const productAggMap = new Map<
      string,
      {
        productId: string;
        variantId: string;
        name: string;
        variantName: string;
        sku: string;
        imageUrl: string | null;
        quantitySold: number;
        totalSalesAmount: number;
      }
    >();
    for (const item of topSalesItemsRaw) {
      const sign = SALES_CREDIT_DOCUMENT_TYPES.has(item.salesInvoice?.invoiceType) ? -1 : 1;
      const key = item.variantId;
      const existing = productAggMap.get(key) || {
        productId: item.variant?.product?.id || '',
        variantId: item.variantId,
        name: item.variant?.product?.name || 'Product',
        variantName: item.variant?.name || '',
        sku: item.variant?.sku || item.variant?.product?.sku || '',
        imageUrl: item.variant?.imageUrl || item.variant?.product?.imageUrl || null,
        quantitySold: 0,
        totalSalesAmount: 0,
      };
      existing.quantitySold += Number(item.quantity || 0) * sign;
      existing.totalSalesAmount += Number(item.totalAmount || 0) * sign;
      productAggMap.set(key, existing);
    }
    const topSellingProducts = Array.from(productAggMap.values())
      .filter((p) => p.quantitySold > 0 || p.totalSalesAmount > 0)
      .sort((a, b) => b.totalSalesAmount - a.totalSalesAmount)
      .slice(0, 10)
      .map((p, index) => ({
        ...p,
        quantitySold: roundMoney(p.quantitySold),
        totalSalesAmount: roundMoney(p.totalSalesAmount),
        rank: index + 1,
      }));

    // 9. Recent Invoices (clearly distinguishing Drafts)
    const recentInvoices = recentInvoicesRaw.map((invoice) => {
      const grandTotal = Number(invoice.grandTotal || 0);
      const paidAmount = Number(invoice.paidAmount || 0);
      const isCredit = SALES_CREDIT_DOCUMENT_TYPES.has(invoice.invoiceType);
      const outstandingAmount = isCredit ? 0 : Math.max(0, roundMoney(grandTotal - paidAmount));
      return {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        dueDate: invoice.dueDate,
        grandTotal: roundMoney(grandTotal),
        paidAmount: roundMoney(paidAmount),
        outstandingAmount,
        status: invoice.paymentStatus || invoice.documentStatus,
        documentStatus: invoice.documentStatus,
        paymentStatus: invoice.paymentStatus,
        invoiceType: invoice.invoiceType,
        isDraft: invoice.documentStatus === DocumentStatus.DRAFT,
        customerName: invoice.customer?.name || 'Customer',
      };
    });

    // 10. Recent Transactions (unified posted activity)
    const recentTransactions = [
      ...recentInvoicesRaw
        .filter((inv) => inv.documentStatus !== DocumentStatus.DRAFT)
        .slice(0, 5)
        .map((inv) => ({
          id: `sale-${inv.id}`,
          reference: inv.invoiceNumber,
          date: inv.invoiceDate,
          type: 'SALE',
          partyName: inv.customer?.name || 'Customer',
          description: `${inv.invoiceType.replaceAll('_', ' ')} · ${inv.invoiceNumber}`,
          paymentMethod: 'INVOICE',
          amount: roundMoney(Number(inv.grandTotal || 0)),
          status: inv.paymentStatus || inv.documentStatus,
          moduleHref: '/sales',
        })),
      ...recentPurchasesRaw.map((pur) => ({
        id: `purchase-${pur.id}`,
        reference: pur.invoiceNumber,
        date: pur.invoiceDate,
        type: 'PURCHASE',
        partyName: pur.supplier?.companyName || pur.supplier?.name || 'Supplier',
        description: `Bill ${pur.supplierBillNumber || pur.invoiceNumber}`,
        paymentMethod: 'BILL',
        amount: roundMoney(Number(pur.grandTotal || 0)),
        status: pur.status,
        moduleHref: '/purchases',
      })),
      ...recentCustomerPaymentsRaw.map((pay) => ({
        id: `pay-${pay.id}`,
        reference: pay.reference || 'PAYMENT',
        date: pay.paymentDate,
        type: pay.type === 'CUSTOMER_RECEIPT' ? 'RECEIPT' : 'PAYMENT',
        partyName: pay.customer?.name || pay.supplier?.name || 'Partner',
        description: pay.notes || (pay.type === 'CUSTOMER_RECEIPT' ? 'Customer Receipt' : 'Supplier Payment'),
        paymentMethod: pay.mode,
        amount: roundMoney(Number(pay.amount || 0)),
        status: 'POSTED',
        moduleHref: pay.type === 'CUSTOMER_RECEIPT' ? '/sales' : '/purchases',
      })),
      ...recentSupplierPaymentsRaw.map((pp) => ({
        id: `pp-${pp.id}`,
        reference: pp.paymentNumber,
        date: pp.paymentDate,
        type: 'SUPPLIER_PAYMENT',
        partyName: pp.supplier?.name || 'Supplier',
        description: pp.reference || `Supplier Payment ${pp.paymentNumber}`,
        paymentMethod: pp.mode,
        amount: roundMoney(Number(pp.amount || 0)),
        status: 'POSTED',
        moduleHref: '/purchases',
      })),
      ...expenseRows.slice(0, 5).map((exp) => ({
        id: `exp-${exp.id}`,
        reference: exp.category,
        date: exp.expenseDate,
        type: 'EXPENSE',
        partyName: exp.category,
        description: exp.notes || `${exp.category} Expense`,
        paymentMethod: exp.paymentMode,
        amount: roundMoney(Number(exp.amount || 0)),
        status: 'POSTED',
        moduleHref: '/accounting',
      })),
      ...recentJournalsRaw.map((jrn) => ({
        id: `jrn-${jrn.id}`,
        reference: jrn.entryNumber,
        date: jrn.date,
        type: 'JOURNAL',
        partyName: 'General Ledger',
        description: jrn.narration,
        paymentMethod: 'JOURNAL',
        amount: roundMoney(
          (jrn.lines || []).reduce((sum, l) => sum + Number(l.debit || 0), 0),
        ),
        status: 'POSTED',
        moduleHref: '/accounting',
      })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 10);

    // 11. Pending Payments (Receivables & Payables)
    const todayStartMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    let receivablesDueTotal = 0;
    let receivablesOverdueTotal = 0;
    const receivableItems = pendingReceivablesRaw
      .map((inv) => {
        const grandTotal = Number(inv.grandTotal || 0);
        const paidAmount = Number(inv.paidAmount || 0);
        const outstandingAmount = roundMoney(grandTotal - paidAmount);
        const dueMs = new Date(inv.dueDate).getTime();
        const isOverdue = dueMs < todayStartMs;
        const daysOverdue = isOverdue ? Math.max(1, Math.floor((todayStartMs - dueMs) / 86_400_000)) : 0;
        if (outstandingAmount > 0.01) {
          if (isOverdue) receivablesOverdueTotal += outstandingAmount;
          else receivablesDueTotal += outstandingAmount;
        }
        return {
          id: inv.id,
          customerName: inv.customer?.name || 'Customer',
          invoiceNumber: inv.invoiceNumber,
          dueDate: inv.dueDate,
          grandTotal: roundMoney(grandTotal),
          paidAmount: roundMoney(paidAmount),
          outstandingAmount,
          isOverdue,
          daysOverdue,
        };
      })
      .filter((item) => item.outstandingAmount > 0.01)
      .slice(0, 8);

    let payablesDueTotal = 0;
    let payablesOverdueTotal = 0;
    const payableItems = pendingPayablesRaw
      .map((bill) => {
        const outstandingAmount = roundMoney(Number(bill.balanceAmount || 0));
        const dueMs = new Date(bill.dueDate).getTime();
        const isOverdue = dueMs < todayStartMs;
        const daysOverdue = isOverdue ? Math.max(1, Math.floor((todayStartMs - dueMs) / 86_400_000)) : 0;
        if (outstandingAmount > 0.01) {
          if (isOverdue) payablesOverdueTotal += outstandingAmount;
          else payablesDueTotal += outstandingAmount;
        }
        return {
          id: bill.id,
          supplierName: bill.supplier?.companyName || bill.supplier?.name || 'Supplier',
          billNumber: bill.supplierBillNumber || bill.invoiceNumber,
          invoiceNumber: bill.invoiceNumber,
          dueDate: bill.dueDate,
          grandTotal: roundMoney(Number(bill.grandTotal || 0)),
          paidAmount: roundMoney(Number(bill.paidAmount || 0)),
          outstandingAmount,
          isOverdue,
          daysOverdue,
        };
      })
      .filter((item) => item.outstandingAmount > 0.01)
      .slice(0, 8);

    return {
      // Backward-compatible top-level fields
      totalSales: roundMoney(allTimeSalesTotal),
      salesMtd: roundMoney(Number(monthlySales._sum.grandTotal || 0)),
      totalPurchases: roundMoney(allTimePurchasesTotal),
      totalReceivables: roundMoney(totalReceivables),
      totalPayables: roundMoney(totalPayables),
      stockValuation: roundMoney(stockValuation),
      liquidCashAndBank: roundMoney(cashBalance + bankBalance),
      invoicesCount: allTimeSales._count.id,
      purchaseCount: allTimePurchases._count.id,
      customerCount: customers._count.id,
      supplierCount: suppliers._count.id,

      // New period metadata & structured financial dashboard payload
      period: {
        key: resolved.key,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        previousStartDate: previousStartDate.toISOString(),
        previousEndDate: previousEndDate.toISOString(),
        granularity,
      },
      kpis: {
        totalSales: makeKpiMetric(periodSalesTotal, prevSalesTotal),
        totalPurchases: makeKpiMetric(periodPurchasesTotal, prevPurchasesTotal),
        totalRevenue: makeKpiMetric(totalRevenue, prevTotalRevenue),
        totalExpenses: makeKpiMetric(totalExpenses, prevTotalExpenses),
        grossProfit: makeKpiMetric(grossProfit, prevGrossProfit),
        netProfit: makeKpiMetric(netProfit, prevNetProfit),
        customerOutstanding: makeKpiMetric(customerOutstandingAsOf, null),
        supplierOutstanding: makeKpiMetric(supplierOutstandingAsOf, null),
        cashBalance: makeKpiMetric(cashBalance, prevCashBalance),
        bankBalance: makeKpiMetric(bankBalance, prevBankBalance),
        inventoryValue: makeKpiMetric(stockValuation, null),
      },
      charts: {
        salesTrend: currentBuckets.map((b, i) => ({
          key: b.key,
          label: b.label,
          amount: salesSeries[i] ?? 0,
          previousAmount: prevSalesSeries[i] ?? 0,
        })),
        purchaseTrend: currentBuckets.map((b, i) => ({
          key: b.key,
          label: b.label,
          amount: purchaseSeries[i] ?? 0,
          previousAmount: prevPurchaseSeries[i] ?? 0,
        })),
        expenseTrend: currentBuckets.map((b, i) => ({
          key: b.key,
          label: b.label,
          amount: expenseSeries[i] ?? 0,
          previousAmount: prevExpenseSeries[i] ?? 0,
        })),
        expenseByCategory,
      },
      topSellingProducts,
      recentInvoices,
      recentTransactions,
      pendingPayments: {
        receivables: {
          totalDue: roundMoney(receivablesDueTotal),
          totalOverdue: roundMoney(receivablesOverdueTotal),
          items: receivableItems,
        },
        payables: {
          totalDue: roundMoney(payablesDueTotal),
          totalOverdue: roundMoney(payablesOverdueTotal),
          items: payableItems,
        },
      },
      lowStockAlerts: {
        totalCount: lowStockItems.length,
        items: lowStockItems.slice(0, 10),
      },
    };
  }

  async getGstReport(businessId: string, branchId?: string) {
    const branchWhere = branchId ? { branchId } : { branch: { businessId } };

    const [salesInvoices, purchaseInvoices] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: {
          ...branchWhere,
          documentStatus: DocumentStatus.POSTED,
          invoiceType: { in: GST_REPORT_DOCUMENT_TYPES },
        },
        include: { customer: true },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: { ...branchWhere, status: { not: 'CANCELLED' } },
        include: { supplier: true },
      }),
    ]);

    let outwardTaxable = 0;
    let outwardCgst = 0;
    let outwardSgst = 0;
    let outwardIgst = 0;

    salesInvoices.forEach((inv) => {
      outwardTaxable += Number(inv.taxableAmount || 0);
      outwardCgst += Number(inv.cgstAmount || 0);
      outwardSgst += Number(inv.sgstAmount || 0);
      outwardIgst += Number(inv.igstAmount || 0);
    });

    let inwardTaxable = 0;
    let inwardCgst = 0;
    let inwardSgst = 0;
    let inwardIgst = 0;

    purchaseInvoices.forEach((inv) => {
      inwardTaxable += Number(inv.taxableAmount || 0);
      inwardCgst += Number(inv.cgstAmount || 0);
      inwardSgst += Number(inv.sgstAmount || 0);
      inwardIgst += Number(inv.igstAmount || 0);
    });

    return {
      gstr1Summary: {
        totalInvoices: salesInvoices.length,
        taxableAmount: outwardTaxable,
        cgst: outwardCgst,
        sgst: outwardSgst,
        igst: outwardIgst,
        totalTaxLiability: outwardCgst + outwardSgst + outwardIgst,
      },
      gstr3bSummary: {
        totalPurchaseBills: purchaseInvoices.length,
        taxableAmount: inwardTaxable,
        eligibleItcCgst: inwardCgst,
        eligibleItcSgst: inwardSgst,
        eligibleItcIgst: inwardIgst,
        totalEligibleItc: inwardCgst + inwardSgst + inwardIgst,
      },
      netGstPayable: {
        cgst: Math.max(0, outwardCgst - inwardCgst),
        sgst: Math.max(0, outwardSgst - inwardSgst),
        igst: Math.max(0, outwardIgst - inwardIgst),
      },
    };
  }
}
