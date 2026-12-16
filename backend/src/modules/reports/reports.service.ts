import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { DocumentStatus, PaymentStatus, InvoiceType } from '@nirvagam/shared';
import {
  EWayBillGenerationMode,
  EWayBillProvider,
  EWayBillTransportDetails,
  MockEWayBillProvider,
  OfficialEWayBillProvider,
} from './eway-bill.provider';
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
    const branchScope = branchId
      ? { id: branchId, businessId }
      : { businessId, isActive: true };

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
        select: { id: true, name: true, code: true, stateCode: true },
      }),
      this.prisma.customer.findMany({
        where: { businessId, ...(branchId ? { branchId } : {}) },
        select: {
          id: true,
          name: true,
          phone: true,
          gstin: true,
          billingStateCode: true,
          openingBalance: true,
        },
      }),
      this.prisma.supplier.findMany({
        where: { businessId, ...(branchId ? { branchId } : {}) },
        select: {
          id: true,
          name: true,
          phone: true,
          gstin: true,
          stateCode: true,
          openingBalance: true,
        },
      }),
      this.prisma.product.findMany({
        where: { businessId, isActive: true, ...(branchId ? { branchId } : {}) },
        include: {
          category: { select: { name: true } },
          unit: { select: { symbol: true } },
          variants: {
            where: { isActive: true },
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
          customer: { select: { name: true, gstin: true, billingStateCode: true } },
          allocations: {
            include: {
              payment: { select: { mode: true, type: true } },
            },
          },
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

    const productRows = products.flatMap((product) => {
      const variants = product.hasVariants
        ? (() => {
            const combo = product.variants.filter((v) => Boolean(v.combinationKey));
            return combo.length > 0 ? combo : product.variants;
          })()
        : (() => {
            const std = product.variants.find((v) => v.name === 'Standard');
            return std ? [std] : product.variants.slice(0, 1);
          })();
      return variants.map((variant) => {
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
          isActive: product.isActive && variant.isActive,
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
      });
    });

    const salesRows = salesInvoices.map((invoice) => ({
      id: invoice.id,
      billNumber: invoice.invoiceNumber,
      date: invoice.invoiceDate.toISOString(),
      dueDate: invoice.dueDate ? invoice.dueDate.toISOString().slice(0, 10) : undefined,
      branchId: invoice.branchId,
      cashierName: 'Not recorded',
      shiftId: '',
      customerId: invoice.customerId,
      status: invoice.documentStatus,
      pricesIncludeTax: invoice.pricesIncludeTax,
      placeOfSupplyCode: invoice.customer?.billingStateCode || undefined,
      grandTotal: Number(invoice.grandTotal || 0),
      taxableAmount: Number(invoice.taxableAmount || 0),
      discountAmount: Number(invoice.discountAmount || 0),
      cgstAmount: Number(invoice.cgstAmount || 0),
      sgstAmount: Number(invoice.sgstAmount || 0),
      igstAmount: Number(invoice.igstAmount || 0),
      taxAmount: Number(invoice.totalTax || 0),
      paidAmount: Number(invoice.paidAmount || 0),
      additionalCharges: Number(invoice.additionalCharges || 0),
      items: invoice.items.map((item) => ({
        productId: item.variantId,
        qty: Number(item.quantity || 0),
        rate: Number(item.unitPrice || 0),
        discount: Number(item.discountAmount || 0),
        taxRate: Number(item.gstRate || 0),
        hsnCode: (item as any).hsnCode || undefined,
      })),
      payments: (invoice.allocations || [])
        .filter((a) => a.payment && Number(a.amount || 0) > 0)
        .map((a) => ({
          mode: a.payment.mode as 'CASH' | 'UPI' | 'CARD' | 'BANK',
          amount: Number(a.amount || 0),
        })),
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
        stateCode: branch.stateCode,
        warehouseName: '',
      })),
      products: productRows,
      customers: customers.map((customer) => ({
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        gstin: customer.gstin || '',
        stateCode: customer.billingStateCode || '',
        openingBalance: Number(customer.openingBalance || 0),
      })),
      suppliers: suppliers.map((supplier) => ({
        id: supplier.id,
        name: supplier.name,
        phone: supplier.phone,
        gstin: supplier.gstin || '',
        stateCode: supplier.stateCode || '',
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
    userId?: string,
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

    const userAuditRows = userId
      ? await this.prisma.auditLog.findMany({
          where: { businessId, userId },
          select: { entityType: true, entityId: true },
        })
      : [];
    const auditIds = (entityType: string) => userAuditRows
      .filter((row) => row.entityType === entityType)
      .map((row) => row.entityId);
    const ownedSalesIds = userId ? auditIds('SalesInvoice') : undefined;
    const ownedExpenseIds = userId ? auditIds('Expense') : undefined;
    const ownedPaymentIds = userId ? auditIds('Payment') : undefined;
    const ownedJournalIds = userId ? auditIds('JournalEntry') : undefined;

    const ownedPurchaseMeta = userId
      ? await this.prisma.purchaseInvoice.findMany({
          where: { businessId, createdById: userId },
          select: { id: true, supplierId: true },
        })
      : [];
    const ownedStockVariantIds = userId
      ? Array.from(new Set((await this.prisma.stockMovement.findMany({
          where: { performedById: userId, ...(branchId ? { branchId } : {}) },
          select: { variantId: true },
        })).map((row) => row.variantId)))
      : undefined;
    const ownedCustomerIds = userId && ownedSalesIds
      ? Array.from(new Set((await this.prisma.salesInvoice.findMany({
          where: { id: { in: ownedSalesIds } },
          select: { customerId: true },
        })).map((row) => row.customerId)))
      : undefined;

    const salesWhere = {
      ...branchWhere,
      documentStatus: DocumentStatus.POSTED,
      invoiceType: { in: SALES_REPORT_DOCUMENT_TYPES },
      ...(userId ? { id: { in: ownedSalesIds || [] } } : {}),
    };

    const purchaseWhere = {
      ...branchWhere,
      isDeleted: false,
      status: { notIn: POSTED_PURCHASE_EXCLUDED_STATUSES },
      ...(userId ? { createdById: userId } : {}),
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
        where: {
          businessId,
          isActive: true,
          ...(branchId ? { branchId } : {}),
          ...(userId ? { id: { in: ownedCustomerIds || [] } } : {}),
        },
        _sum: { openingBalance: true },
        _count: { id: true },
      }),
      this.prisma.supplier.aggregate({
        where: {
          businessId,
          ...(branchId ? { branchId } : {}),
          ...(userId ? { id: { in: ownedPurchaseMeta.map((row) => row.supplierId) } } : {}),
        },
        _sum: { openingBalance: true },
        _count: { id: true },
      }),
      this.prisma.stockBalance.findMany({
        where: {
          branch: branchId ? { id: branchId } : { businessId },
          ...(userId ? { variantId: { in: ownedStockVariantIds || [] } } : {}),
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
            where: {
              journalEntry: {
                businessId,
                ...(branchId ? { branchId } : {}),
                ...(userId ? { createdById: userId } : {}),
              },
            },
            select: {
              debit: true,
              credit: true,
              journalEntry: {
                select: { date: true, isPosted: true, sourceType: true, status: true },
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
          ...salesWhere,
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
      postedCreditNotesRaw,
    ] = await Promise.all([
      this.prisma.expense?.findMany
        ? this.prisma.expense.findMany({
            where: {
              ...branchWhere,
              expenseDate: { gte: previousStartDate, lte: endDate },
              ...(userId ? { id: { in: ownedExpenseIds || [] } } : {}),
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
          ...salesWhere,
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
            where: { ...branchWhere, ...(userId ? { id: { in: ownedPaymentIds || [] } } : {}) },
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
              ...(userId ? { createdById: userId } : {}),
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
              ...(branchId ? { branchId } : {}),
              isPosted: true,
              entryNumber: { startsWith: 'JRN-MANUAL-' },
              ...(userId ? { id: { in: ownedJournalIds || [] } } : {}),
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
              ...(userId ? { performedById: userId } : {}),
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
      this.prisma.salesInvoice?.findMany
        ? this.prisma.salesInvoice.findMany({
            where: {
              ...salesWhere,
              invoiceType: { in: [InvoiceType.CREDIT_NOTE, InvoiceType.SALES_RETURN] },
            },
            select: {
              invoiceDate: true,
              grandTotal: true,
              deliveryMetadata: true,
            },
          })
        : Promise.resolve([]),
    ]);

    // 1. Period Sales & Net Sales (Ex-GST)
    const periodSalesTotal = periodSalesRows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const prevSalesTotal = prevPeriodSalesRows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const periodNetSalesExTax = periodSalesRows.reduce(
      (s, r) => s + Number(r.taxableAmount || 0),
      0,
    );
    const prevNetSalesExTax = prevPeriodSalesRows.reduce(
      (s, r) => s + Number(r.taxableAmount || 0),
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
        const isReversal = jl.journalEntry?.sourceType === 'REVERSAL';
        const isReversed = jl.journalEntry?.status === 'REVERSED';
        if (!isPosted || isReversal || isReversed) continue;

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

    let settledCreditAddBackAllTime = 0;
    let settledCreditAddBackAsOf = 0;
    for (const cn of postedCreditNotesRaw || []) {
      const meta =
        cn.deliveryMetadata && typeof cn.deliveryMetadata === 'object'
          ? (cn.deliveryMetadata as Record<string, any>)
          : {};
      const refunded = Number(meta.refundedAmount ?? meta.refundAmount ?? 0);
      const adjusted = Number(meta.adjustedAmount ?? 0);
      const addBack = Math.min(
        Math.abs(Number(cn.grandTotal || 0)),
        Math.max(0, refunded + adjusted),
      );
      settledCreditAddBackAllTime += addBack;
      if (!cn.invoiceDate || new Date(cn.invoiceDate).getTime() <= endDate.getTime()) {
        settledCreditAddBackAsOf += addBack;
      }
    }

    const totalReceivables =
      allTimeSalesTotal -
      Number(allTimeSales._sum.paidAmount || 0) +
      customerOpening +
      settledCreditAddBackAllTime;
    const totalPayables =
      allTimePurchasesTotal - Number(allTimePurchases._sum.paidAmount || 0) + supplierOpening;

    const customerOutstandingAsOf =
      Number(receivablesAsOfRaw._sum.grandTotal || 0) -
      Number(receivablesAsOfRaw._sum.paidAmount || 0) +
      customerOpening +
      settledCreditAddBackAsOf;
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

  async getGstr1Data(
    businessId: string,
    options: { month?: string; branchId?: string } = {},
  ) {
    const rawMonth =
      options.month && /^\d{4}-\d{2}$/.test(options.month)
        ? options.month
        : new Date().toISOString().slice(0, 7);
    const [yearStr, monthStr] = rawMonth.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;
    const periodStart = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
    const fp = `${monthStr}${yearStr}`;

    const [business, branches, invoices] = await Promise.all([
      this.prisma.business.findUnique({
        where: { id: businessId },
        select: { id: true, legalName: true, tradeName: true, stateCode: true },
      }),
      this.prisma.branch.findMany({
        where: { businessId, isActive: true, ...(options.branchId ? { id: options.branchId } : {}) },
        select: { id: true, name: true, code: true, gstin: true, stateCode: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.salesInvoice.findMany({
        where: {
          branch: { businessId, ...(options.branchId ? { id: options.branchId } : {}) },
          invoiceDate: { gte: periodStart, lt: periodEnd },
          invoiceType: { in: GST_REPORT_DOCUMENT_TYPES },
        },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              companyName: true,
              gstin: true,
              billingStateCode: true,
              shippingStateCode: true,
            },
          },
          branch: {
            select: { id: true, name: true, code: true, gstin: true, stateCode: true },
          },
          items: {
            include: {
              variant: {
                include: {
                  product: {
                    select: {
                      id: true,
                      name: true,
                      hsnCode: true,
                      unit: { select: { symbol: true, uqcCode: true } },
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: [{ invoiceDate: 'asc' }, { invoiceNumber: 'asc' }],
      }),
    ]);

    const selectedBranch = options.branchId
      ? branches.find((b) => b.id === options.branchId)
      : undefined;
    const supplierGstin =
      selectedBranch?.gstin || branches.find((b) => b.gstin)?.gstin || '';
    const supplierStateCode =
      selectedBranch?.stateCode || business?.stateCode || '33';
    const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

    const b2b: any[] = [];
    const b2cl: any[] = [];
    const b2csInvoices: any[] = [];
    const b2csMap = new Map<string, any>();
    const cdnr: any[] = [];
    const cdnur: any[] = [];
    const hsnMap = new Map<string, any>();
    const docIssueMap = new Map<
      string,
      {
        docType: string;
        fromNumber: string;
        toNumber: string;
        totalIssued: number;
        cancelled: number;
        netIssued: number;
      }
    >();
    const validationIssues: Array<{
      severity: 'ERROR' | 'WARNING';
      code: string;
      message: string;
      docId?: string;
      docNumber?: string;
      href?: string;
    }> = [];

    for (const inv of invoices) {
      if (inv.documentStatus === DocumentStatus.DRAFT) {
        validationIssues.push({
          severity: 'WARNING',
          code: 'UNPOSTED_DRAFT',
          message: `Draft ${inv.invoiceNumber} in ${rawMonth} is excluded until posted.`,
          docId: inv.id,
          docNumber: inv.invoiceNumber,
          href: `/sales/${inv.id}/edit`,
        });
        continue;
      }

      const docEntry = docIssueMap.get(inv.invoiceType) || {
        docType: inv.invoiceType,
        fromNumber: inv.invoiceNumber,
        toNumber: inv.invoiceNumber,
        totalIssued: 0,
        cancelled: 0,
        netIssued: 0,
      };
      docEntry.totalIssued += 1;
      docEntry.toNumber = inv.invoiceNumber;
      if (inv.documentStatus === DocumentStatus.CANCELLED) {
        docEntry.cancelled += 1;
      } else {
        docEntry.netIssued += 1;
      }
      docIssueMap.set(inv.invoiceType, docEntry);

      if (inv.documentStatus !== DocumentStatus.POSTED) continue;

      const customerGstin = (inv.customer?.gstin || '').trim().toUpperCase();
      if (customerGstin && !gstinRegex.test(customerGstin)) {
        validationIssues.push({
          severity: 'ERROR',
          code: 'INVALID_BUYER_GSTIN',
          message: `Invalid customer GSTIN "${customerGstin}" on ${inv.invoiceNumber}.`,
          docId: inv.id,
          docNumber: inv.invoiceNumber,
          href: `/sales/${inv.id}`,
        });
      }

      const posCode =
        inv.customer?.shippingStateCode ||
        inv.customer?.billingStateCode ||
        inv.branch?.stateCode ||
        supplierStateCode;
      const isInterState =
        Number(inv.igstAmount || 0) > 0 || posCode !== supplierStateCode;
      const isAdjustment = SALES_CREDIT_DOCUMENT_TYPES.has(inv.invoiceType) || inv.invoiceType === InvoiceType.DEBIT_NOTE;
      const isCredit = SALES_CREDIT_DOCUMENT_TYPES.has(inv.invoiceType);
      const sign = isCredit ? -1 : 1;

      const taxable = roundMoney(Number(inv.taxableAmount || 0));
      const cgst = roundMoney(Number(inv.cgstAmount || 0));
      const sgst = roundMoney(Number(inv.sgstAmount || 0));
      const igst = roundMoney(Number(inv.igstAmount || 0));
      const total = roundMoney(Number(inv.grandTotal || 0));
      const dateStr = new Date(inv.invoiceDate).toISOString().slice(0, 10);

      const itemBreakdowns = (inv.items || []).map((item) => {
        const hsn = (item.variant?.product?.hsnCode || '').trim();
        if (!hsn && inv.invoiceType !== InvoiceType.BILL_OF_SUPPLY) {
          validationIssues.push({
            severity: 'ERROR',
            code: 'MISSING_HSN',
            message: `Missing HSN/SAC on item "${item.variant?.product?.name || item.description || 'Item'}" in ${inv.invoiceNumber}.`,
            docId: inv.id,
            docNumber: inv.invoiceNumber,
            href: `/inventory`,
          });
        }
        const qty = Number(item.quantity || 0);
        const rate = Number(item.gstRate || 0);
        const uqc =
          item.variant?.product?.unit?.uqcCode ||
          item.variant?.product?.unit?.symbol ||
          item.unitName ||
          'OTH';
        const hsnKey = `${hsn || 'UNSPECIFIED'}::${uqc}::${rate}`;
        const existingHsn = hsnMap.get(hsnKey) || {
          hsnCode: hsn || 'UNSPECIFIED',
          description: item.variant?.product?.name || item.description || '',
          uqc,
          gstRate: rate,
          totalQty: 0,
          taxableValue: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalValue: 0,
        };
        existingHsn.totalQty = Number((existingHsn.totalQty + sign * qty).toFixed(3));
        existingHsn.taxableValue = roundMoney(existingHsn.taxableValue + sign * Number(item.taxableValue || 0));
        existingHsn.cgst = roundMoney(existingHsn.cgst + sign * Number(item.cgstAmount || 0));
        existingHsn.sgst = roundMoney(existingHsn.sgst + sign * Number(item.sgstAmount || 0));
        existingHsn.igst = roundMoney(existingHsn.igst + sign * Number(item.igstAmount || 0));
        existingHsn.totalValue = roundMoney(existingHsn.totalValue + sign * Number(item.totalAmount || 0));
        hsnMap.set(hsnKey, existingHsn);

        return {
          rate,
          taxableValue: roundMoney(Number(item.taxableValue || 0)),
          cgst: roundMoney(Number(item.cgstAmount || 0)),
          sgst: roundMoney(Number(item.sgstAmount || 0)),
          igst: roundMoney(Number(item.igstAmount || 0)),
        };
      });

      const baseRow = {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: dateStr,
        invoiceType: inv.invoiceType,
        customerName: inv.customer?.companyName || inv.customer?.name || 'Customer',
        customerGstin: customerGstin || null,
        posCode,
        supplyType: isInterState ? 'INTER' : 'INTRA',
        taxableValue: taxable,
        cgst,
        sgst,
        igst,
        totalTax: roundMoney(cgst + sgst + igst),
        productGstAmount: roundMoney(Number(inv.productGstAmount || 0)),
        freightGstAmount: roundMoney(Number(inv.freightGstAmount || 0)),
        invoiceValue: total,
        items: itemBreakdowns,
      };

      if (isAdjustment) {
        const noteRow = {
          ...baseRow,
          noteType: isCredit ? 'C' : 'D',
        };
        if (customerGstin) {
          cdnr.push(noteRow);
        } else {
          cdnur.push(noteRow);
        }
      } else if (customerGstin) {
        b2b.push(baseRow);
      } else if (isInterState && total > 100000) {
        b2cl.push(baseRow);
      } else {
        b2csInvoices.push(baseRow);
        for (const it of itemBreakdowns) {
          const b2csKey = `${isInterState ? 'INTER' : 'INTRA'}::${posCode}::${it.rate}`;
          const prev = b2csMap.get(b2csKey) || {
            supplyType: isInterState ? 'INTER' : 'INTRA',
            posCode,
            gstRate: it.rate,
            invoiceCount: 0,
            taxableValue: 0,
            cgst: 0,
            sgst: 0,
            igst: 0,
            totalValue: 0,
          };
          prev.taxableValue = roundMoney(prev.taxableValue + it.taxableValue);
          prev.cgst = roundMoney(prev.cgst + it.cgst);
          prev.sgst = roundMoney(prev.sgst + it.sgst);
          prev.igst = roundMoney(prev.igst + it.igst);
          prev.totalValue = roundMoney(prev.totalValue + it.taxableValue + it.cgst + it.sgst + it.igst);
          b2csMap.set(b2csKey, prev);
        }
        if (itemBreakdowns.length > 0) {
          const firstKey = `${isInterState ? 'INTER' : 'INTRA'}::${posCode}::${itemBreakdowns[0].rate}`;
          const firstEntry = b2csMap.get(firstKey);
          if (firstEntry) firstEntry.invoiceCount += 1;
        }
      }
    }

    const b2cs = Array.from(b2csMap.values()).sort(
      (a, b) => a.posCode.localeCompare(b.posCode) || a.gstRate - b.gstRate,
    );
    const hsnSummary = Array.from(hsnMap.values()).sort((a, b) =>
      a.hsnCode.localeCompare(b.hsnCode),
    );
    const docsIssued = Array.from(docIssueMap.values());

    const sumRows = (rows: any[], signMultiplier = 1) =>
      rows.reduce(
        (acc, r) => ({
          taxableValue: roundMoney(acc.taxableValue + signMultiplier * Number(r.taxableValue || 0)),
          cgst: roundMoney(acc.cgst + signMultiplier * Number(r.cgst || 0)),
          sgst: roundMoney(acc.sgst + signMultiplier * Number(r.sgst || 0)),
          igst: roundMoney(acc.igst + signMultiplier * Number(r.igst || 0)),
          totalValue: roundMoney(acc.totalValue + signMultiplier * Number(r.invoiceValue ?? r.totalValue ?? 0)),
        }),
        { taxableValue: 0, cgst: 0, sgst: 0, igst: 0, totalValue: 0 },
      );

    const b2bTotals = sumRows(b2b);
    const b2clTotals = sumRows(b2cl);
    const b2csTotals = sumRows(b2cs);
    const cdnrTotals = cdnr.reduce(
      (acc, r) => {
        const s = r.noteType === 'C' ? -1 : 1;
        return {
          taxableValue: roundMoney(acc.taxableValue + s * r.taxableValue),
          cgst: roundMoney(acc.cgst + s * r.cgst),
          sgst: roundMoney(acc.sgst + s * r.sgst),
          igst: roundMoney(acc.igst + s * r.igst),
          totalValue: roundMoney(acc.totalValue + s * r.invoiceValue),
        };
      },
      { taxableValue: 0, cgst: 0, sgst: 0, igst: 0, totalValue: 0 },
    );
    const cdnurTotals = cdnur.reduce(
      (acc, r) => {
        const s = r.noteType === 'C' ? -1 : 1;
        return {
          taxableValue: roundMoney(acc.taxableValue + s * r.taxableValue),
          cgst: roundMoney(acc.cgst + s * r.cgst),
          sgst: roundMoney(acc.sgst + s * r.sgst),
          igst: roundMoney(acc.igst + s * r.igst),
          totalValue: roundMoney(acc.totalValue + s * r.invoiceValue),
        };
      },
      { taxableValue: 0, cgst: 0, sgst: 0, igst: 0, totalValue: 0 },
    );

    const netTaxable = roundMoney(
      b2bTotals.taxableValue +
        b2clTotals.taxableValue +
        b2csTotals.taxableValue +
        cdnrTotals.taxableValue +
        cdnurTotals.taxableValue,
    );
    const netCgst = roundMoney(
      b2bTotals.cgst + b2clTotals.cgst + b2csTotals.cgst + cdnrTotals.cgst + cdnurTotals.cgst,
    );
    const netSgst = roundMoney(
      b2bTotals.sgst + b2clTotals.sgst + b2csTotals.sgst + cdnrTotals.sgst + cdnurTotals.sgst,
    );
    const netIgst = roundMoney(
      b2bTotals.igst + b2clTotals.igst + b2csTotals.igst + cdnrTotals.igst + cdnurTotals.igst,
    );

    const errorCount = validationIssues.filter((i) => i.severity === 'ERROR').length;
    const warningCount = validationIssues.filter((i) => i.severity === 'WARNING').length;

    return {
      period: rawMonth,
      fp,
      gstin: supplierGstin,
      legalName: business?.legalName || business?.tradeName || 'Business',
      branches,
      summary: {
        b2bCount: b2b.length,
        b2clCount: b2cl.length,
        b2csRowCount: b2cs.length,
        cdnrCount: cdnr.length,
        cdnurCount: cdnur.length,
        hsnCount: hsnSummary.length,
        netTaxable,
        netCgst,
        netSgst,
        netIgst,
        netTax: roundMoney(netCgst + netSgst + netIgst),
        errorCount,
        warningCount,
        readyToFile: errorCount === 0,
      },
      sections: {
        b2b,
        b2cl,
        b2cs,
        b2csInvoices,
        cdnr,
        cdnur,
        hsn: hsnSummary,
        docsIssued,
      },
      validationIssues,
    };
  }

  async getGstr3bData(
    businessId: string,
    options: { month?: string; branchId?: string } = {},
  ) {
    const rawMonth =
      options.month && /^\d{4}-\d{2}$/.test(options.month)
        ? options.month
        : new Date().toISOString().slice(0, 7);
    const [yearStr, monthStr] = rawMonth.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;
    const periodStart = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
    const fp = `${monthStr}${yearStr}`;
    const branchWhere = options.branchId
      ? { branchId: options.branchId }
      : { branch: { businessId } };

    const [business, branches, salesInvoices, purchaseInvoices, purchaseReturns, expenses] =
      await Promise.all([
        this.prisma.business.findUnique({
          where: { id: businessId },
          select: { id: true, legalName: true, tradeName: true, stateCode: true },
        }),
        this.prisma.branch.findMany({
          where: { businessId, isActive: true, ...(options.branchId ? { id: options.branchId } : {}) },
          select: { id: true, name: true, code: true, gstin: true, stateCode: true },
          orderBy: { name: 'asc' },
        }),
        this.prisma.salesInvoice.findMany({
          where: {
            ...branchWhere,
            documentStatus: DocumentStatus.POSTED,
            invoiceDate: { gte: periodStart, lt: periodEnd },
            invoiceType: { in: GST_REPORT_DOCUMENT_TYPES },
          },
          include: {
            customer: {
              select: {
                id: true,
                name: true,
                gstin: true,
                billingStateCode: true,
                shippingStateCode: true,
              },
            },
            branch: { select: { stateCode: true } },
          },
        }),
        this.prisma.purchaseInvoice.findMany({
          where: {
            ...branchWhere,
            isDeleted: false,
            status: { notIn: POSTED_PURCHASE_EXCLUDED_STATUSES },
            invoiceDate: { gte: periodStart, lt: periodEnd },
          },
          include: {
            supplier: { select: { id: true, name: true, gstin: true } },
          },
        }),
        this.prisma.purchaseReturn.findMany({
          where: {
            ...branchWhere,
            isDeleted: false,
            status: 'POSTED',
            returnDate: { gte: periodStart, lt: periodEnd },
          },
          include: {
            supplier: { select: { id: true, name: true, gstin: true } },
          },
        }),
        this.prisma.expense.findMany({
          where: {
            ...branchWhere,
            expenseDate: { gte: periodStart, lt: periodEnd },
            taxAmount: { gt: 0 },
          },
        }),
      ]);

    const selectedBranch = options.branchId
      ? branches.find((b) => b.id === options.branchId)
      : undefined;
    const supplierGstin =
      selectedBranch?.gstin || branches.find((b) => b.gstin)?.gstin || '';
    const supplierStateCode =
      selectedBranch?.stateCode || business?.stateCode || '33';

    // Table 3.1: Outward supplies
    const t31Taxable = { taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 };
    const t31NilExempt = { taxable: 0 };
    const t31NonGst = { taxable: 0 };
    const t32Map = new Map<string, { posCode: string; taxable: number; igst: number }>();

    for (const inv of salesInvoices) {
      const sign = SALES_CREDIT_DOCUMENT_TYPES.has(inv.invoiceType) ? -1 : 1;
      const taxable = roundMoney(sign * Math.abs(Number(inv.taxableAmount || 0)));
      const cgst = roundMoney(sign * Math.abs(Number(inv.cgstAmount || 0)));
      const sgst = roundMoney(sign * Math.abs(Number(inv.sgstAmount || 0)));
      const igst = roundMoney(sign * Math.abs(Number(inv.igstAmount || 0)));

      if (inv.invoiceType === InvoiceType.BILL_OF_SUPPLY) {
        t31NilExempt.taxable = roundMoney(t31NilExempt.taxable + taxable);
      } else if (inv.invoiceType === InvoiceType.NON_GST) {
        t31NonGst.taxable = roundMoney(t31NonGst.taxable + taxable);
      } else {
        t31Taxable.taxable = roundMoney(t31Taxable.taxable + taxable);
        t31Taxable.cgst = roundMoney(t31Taxable.cgst + cgst);
        t31Taxable.sgst = roundMoney(t31Taxable.sgst + sgst);
        t31Taxable.igst = roundMoney(t31Taxable.igst + igst);
      }

      const customerGstin = (inv.customer?.gstin || '').trim();
      const posCode =
        inv.customer?.shippingStateCode ||
        inv.customer?.billingStateCode ||
        inv.branch?.stateCode ||
        supplierStateCode;
      if (!customerGstin && Math.abs(Number(inv.igstAmount || 0)) > 0) {
        const entry = t32Map.get(posCode) || { posCode, taxable: 0, igst: 0 };
        entry.taxable = roundMoney(entry.taxable + taxable);
        entry.igst = roundMoney(entry.igst + igst);
        t32Map.set(posCode, entry);
      }
    }

    const table32 = Array.from(t32Map.values())
      .filter((r) => Math.abs(r.taxable) > 0 || Math.abs(r.igst) > 0)
      .sort((a, b) => a.posCode.localeCompare(b.posCode));

    // Table 4: Eligible ITC, Reversals & Ineligible
    const itcPurchases = { igst: 0, cgst: 0, sgst: 0, taxable: 0, count: 0 };
    const itcExpenses = { igst: 0, cgst: 0, sgst: 0, taxable: 0, count: 0 };
    const itcReversed = { igst: 0, cgst: 0, sgst: 0, taxable: 0, count: 0 };
    const ineligibleItc = { igst: 0, cgst: 0, sgst: 0, taxable: 0, count: 0 };
    const warnings: Array<{
      severity: 'WARNING';
      code: string;
      message: string;
      href?: string;
    }> = [];

    for (const pur of purchaseInvoices) {
      const hasGstin = Boolean((pur.supplier?.gstin || '').trim());
      const taxable = roundMoney(Number(pur.taxableAmount || 0));
      const cgst = roundMoney(Number(pur.cgstAmount || 0));
      const sgst = roundMoney(Number(pur.sgstAmount || 0));
      const igst = roundMoney(Number(pur.igstAmount || 0));
      if (hasGstin) {
        itcPurchases.count += 1;
        itcPurchases.taxable = roundMoney(itcPurchases.taxable + taxable);
        itcPurchases.cgst = roundMoney(itcPurchases.cgst + cgst);
        itcPurchases.sgst = roundMoney(itcPurchases.sgst + sgst);
        itcPurchases.igst = roundMoney(itcPurchases.igst + igst);
      } else if (cgst + sgst + igst > 0) {
        ineligibleItc.count += 1;
        ineligibleItc.taxable = roundMoney(ineligibleItc.taxable + taxable);
        ineligibleItc.cgst = roundMoney(ineligibleItc.cgst + cgst);
        ineligibleItc.sgst = roundMoney(ineligibleItc.sgst + sgst);
        ineligibleItc.igst = roundMoney(ineligibleItc.igst + igst);
        warnings.push({
          severity: 'WARNING',
          code: 'UNREGISTERED_PURCHASE_ITC',
          message: `Purchase bill ${pur.invoiceNumber} (${pur.supplier?.name || 'Supplier'}) has GST ₹${roundMoney(cgst + sgst + igst)} but no supplier GSTIN; excluded from eligible ITC.`,
          href: '/purchases',
        });
      }
    }

    for (const ret of purchaseReturns) {
      if (!(ret.supplier?.gstin || '').trim()) continue;
      itcReversed.count += 1;
      itcReversed.taxable = roundMoney(itcReversed.taxable + Math.abs(Number(ret.taxableAmount || 0)));
      itcReversed.cgst = roundMoney(itcReversed.cgst + Math.abs(Number(ret.cgstAmount || 0)));
      itcReversed.sgst = roundMoney(itcReversed.sgst + Math.abs(Number(ret.sgstAmount || 0)));
      itcReversed.igst = roundMoney(itcReversed.igst + Math.abs(Number(ret.igstAmount || 0)));
    }

    for (const exp of expenses) {
      const gst = roundMoney(Number(exp.taxAmount || 0));
      const expGstin = (exp.gstin || '').trim().toUpperCase();
      const base = roundMoney(Math.max(0, Number(exp.amount || 0) - gst));
      if (expGstin) {
        const isInter = expGstin.slice(0, 2) !== supplierStateCode;
        const igst = isInter ? gst : 0;
        const cgst = isInter ? 0 : roundMoney(gst / 2);
        const sgst = isInter ? 0 : roundMoney(gst - cgst);
        itcExpenses.count += 1;
        itcExpenses.taxable = roundMoney(itcExpenses.taxable + base);
        itcExpenses.igst = roundMoney(itcExpenses.igst + igst);
        itcExpenses.cgst = roundMoney(itcExpenses.cgst + cgst);
        itcExpenses.sgst = roundMoney(itcExpenses.sgst + sgst);
      } else {
        ineligibleItc.count += 1;
        ineligibleItc.taxable = roundMoney(ineligibleItc.taxable + base);
        const cgst = roundMoney(gst / 2);
        const sgst = roundMoney(gst - cgst);
        ineligibleItc.cgst = roundMoney(ineligibleItc.cgst + cgst);
        ineligibleItc.sgst = roundMoney(ineligibleItc.sgst + sgst);
        warnings.push({
          severity: 'WARNING',
          code: 'UNREGISTERED_EXPENSE_ITC',
          message: `Expense (${exp.category || 'Expense'}) has GST ₹${gst} without vendor GSTIN; excluded from eligible ITC.`,
          href: '/expenses',
        });
      }
    }

    const rawNetIgst = roundMoney(itcPurchases.igst + itcExpenses.igst - itcReversed.igst);
    const rawNetCgst = roundMoney(itcPurchases.cgst + itcExpenses.cgst - itcReversed.cgst);
    const rawNetSgst = roundMoney(itcPurchases.sgst + itcExpenses.sgst - itcReversed.sgst);

    const netItc = {
      igst: Math.max(0, rawNetIgst),
      cgst: Math.max(0, rawNetCgst),
      sgst: Math.max(0, rawNetSgst),
    };

    const excessRevIgst = rawNetIgst < 0 ? roundMoney(-rawNetIgst) : 0;
    const excessRevCgst = rawNetCgst < 0 ? roundMoney(-rawNetCgst) : 0;
    const excessRevSgst = rawNetSgst < 0 ? roundMoney(-rawNetSgst) : 0;
    if (excessRevIgst + excessRevCgst + excessRevSgst > 0) {
      warnings.push({
        severity: 'WARNING',
        code: 'EXCESS_ITC_REVERSAL',
        message: `ITC reversals exceed available ITC this period (IGST ₹${excessRevIgst}, CGST ₹${excessRevCgst}, SGST ₹${excessRevSgst}); excess added to tax payable in Table 6.1.`,
      });
    }
    if (
      t31Taxable.taxable < 0 ||
      t31Taxable.igst < 0 ||
      t31Taxable.cgst < 0 ||
      t31Taxable.sgst < 0
    ) {
      warnings.push({
        severity: 'WARNING',
        code: 'NEGATIVE_OUTWARD_LIABILITY',
        message: 'Credit notes exceed outward sales for this period; GSTN GSTR-3B does not accept negative Table 3.1(a) values.',
      });
    }

    // Table 6.1: Official GSTN Rule 88A ITC Set-off Waterfall
    let remIgstItc = netItc.igst;
    let remCgstItc = netItc.cgst;
    let remSgstItc = netItc.sgst;

    const outIgst = roundMoney(Math.max(0, t31Taxable.igst) + excessRevIgst);
    const outCgst = roundMoney(Math.max(0, t31Taxable.cgst) + excessRevCgst);
    const outSgst = roundMoney(Math.max(0, t31Taxable.sgst) + excessRevSgst);

    // 1. Set off Output IGST using Input IGST -> CGST -> SGST
    const igstPaidByIgst = roundMoney(Math.min(outIgst, remIgstItc));
    remIgstItc = roundMoney(remIgstItc - igstPaidByIgst);
    const igstPaidByCgst = roundMoney(Math.min(outIgst - igstPaidByIgst, remCgstItc));
    remCgstItc = roundMoney(remCgstItc - igstPaidByCgst);
    const igstPaidBySgst = roundMoney(
      Math.min(outIgst - igstPaidByIgst - igstPaidByCgst, remSgstItc),
    );
    remSgstItc = roundMoney(remSgstItc - igstPaidBySgst);
    const igstCash = roundMoney(
      Math.max(0, outIgst - igstPaidByIgst - igstPaidByCgst - igstPaidBySgst),
    );

    // 2. Set off Output CGST using remaining Input IGST -> CGST
    const cgstPaidByIgst = roundMoney(Math.min(outCgst, remIgstItc));
    remIgstItc = roundMoney(remIgstItc - cgstPaidByIgst);
    const cgstPaidByCgst = roundMoney(Math.min(outCgst - cgstPaidByIgst, remCgstItc));
    remCgstItc = roundMoney(remCgstItc - cgstPaidByCgst);
    const cgstCash = roundMoney(Math.max(0, outCgst - cgstPaidByIgst - cgstPaidByCgst));

    // 3. Set off Output SGST using remaining Input IGST -> SGST
    const sgstPaidByIgst = roundMoney(Math.min(outSgst, remIgstItc));
    remIgstItc = roundMoney(remIgstItc - sgstPaidByIgst);
    const sgstPaidBySgst = roundMoney(Math.min(outSgst - sgstPaidByIgst, remSgstItc));
    remSgstItc = roundMoney(remSgstItc - sgstPaidBySgst);
    const sgstCash = roundMoney(Math.max(0, outSgst - sgstPaidByIgst - sgstPaidBySgst));

    const totalOutputTax = roundMoney(outIgst + outCgst + outSgst);
    const totalEligibleItc = roundMoney(netItc.igst + netItc.cgst + netItc.sgst);
    const totalCashPayable = roundMoney(igstCash + cgstCash + sgstCash);
    const carryForwardItc = roundMoney(remIgstItc + remCgstItc + remSgstItc);

    return {
      period: rawMonth,
      fp,
      gstin: supplierGstin,
      legalName: business?.legalName || business?.tradeName || 'Business',
      branches,
      summary: {
        outwardTaxable: t31Taxable.taxable,
        nilExemptTaxable: t31NilExempt.taxable,
        nonGstTaxable: t31NonGst.taxable,
        totalOutputTax,
        totalEligibleItc,
        totalReversedItc: roundMoney(
          itcReversed.igst + itcReversed.cgst + itcReversed.sgst,
        ),
        totalIneligibleItc: roundMoney(
          ineligibleItc.igst + ineligibleItc.cgst + ineligibleItc.sgst,
        ),
        totalCashPayable,
        carryForwardItc,
      },
      table31: {
        outwardTaxable: t31Taxable,
        outwardZeroRated: { taxable: 0, igst: 0 },
        outwardNilExempt: t31NilExempt,
        inwardRcm: { taxable: 0, igst: 0, cgst: 0, sgst: 0 },
        outwardNonGst: t31NonGst,
      },
      table32,
      table4: {
        eligible: {
          purchases: itcPurchases,
          expenses: itcExpenses,
          allOtherItc: {
            igst: roundMoney(itcPurchases.igst + itcExpenses.igst),
            cgst: roundMoney(itcPurchases.cgst + itcExpenses.cgst),
            sgst: roundMoney(itcPurchases.sgst + itcExpenses.sgst),
          },
        },
        reversed: itcReversed,
        netItc,
        ineligible: ineligibleItc,
      },
      table61: [
        {
          head: 'IGST',
          taxPayable: outIgst,
          paidThroughIgst: igstPaidByIgst,
          paidThroughCgst: igstPaidByCgst,
          paidThroughSgst: igstPaidBySgst,
          taxPaidInCash: igstCash,
          closingItcBalance: remIgstItc,
        },
        {
          head: 'CGST',
          taxPayable: outCgst,
          paidThroughIgst: cgstPaidByIgst,
          paidThroughCgst: cgstPaidByCgst,
          paidThroughSgst: 0,
          taxPaidInCash: cgstCash,
          closingItcBalance: remCgstItc,
        },
        {
          head: 'SGST / UTGST',
          taxPayable: outSgst,
          paidThroughIgst: sgstPaidByIgst,
          paidThroughCgst: 0,
          paidThroughSgst: sgstPaidBySgst,
          taxPaidInCash: sgstCash,
          closingItcBalance: remSgstItc,
        },
      ],
      warnings,
    };
  }

  async getEComplianceList(
    businessId: string,
    options: { month?: string; branchId?: string } = {},
  ) {
    const rawMonth =
      options.month && /^\d{4}-\d{2}$/.test(options.month)
        ? options.month
        : new Date().toISOString().slice(0, 7);
    const [yearStr, monthStr] = rawMonth.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;
    const periodStart = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));

    const [business, branches, invoices] = await Promise.all([
      this.prisma.business.findUnique({
        where: { id: businessId },
        select: {
          id: true,
          legalName: true,
          tradeName: true,
          addressLine1: true,
          city: true,
          pincode: true,
          stateCode: true,
        },
      }),
      this.prisma.branch.findMany({
        where: { businessId, isActive: true, ...(options.branchId ? { id: options.branchId } : {}) },
        select: { id: true, name: true, code: true, gstin: true, stateCode: true, addressLine1: true, pincode: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.salesInvoice.findMany({
        where: {
          branch: { businessId, ...(options.branchId ? { id: options.branchId } : {}) },
          documentStatus: DocumentStatus.POSTED,
          invoiceDate: { gte: periodStart, lt: periodEnd },
          invoiceType: {
            in: [
              InvoiceType.TAX_INVOICE,
              InvoiceType.POS_RECEIPT,
              InvoiceType.BILL_OF_SUPPLY,
              InvoiceType.CREDIT_NOTE,
              InvoiceType.SALES_RETURN,
              InvoiceType.DEBIT_NOTE,
            ],
          },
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
              billingPincode: true,
              billingStateCode: true,
              shippingPincode: true,
              shippingStateCode: true,
            },
          },
          branch: {
            select: { id: true, name: true, code: true, gstin: true, stateCode: true, addressLine1: true, pincode: true },
          },
          items: {
            include: {
              variant: {
                include: {
                  product: {
                    select: {
                      id: true,
                      name: true,
                      hsnCode: true,
                      unit: { select: { symbol: true, uqcCode: true } },
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: [{ invoiceDate: 'desc' }, { invoiceNumber: 'desc' }],
      }),
    ]);

    const invoiceIds = invoices.map((i) => i.id);
    const complianceMap = new Map<string, any>();
    const ewayBillMap = new Map<string, any>();
    if (invoiceIds.length > 0) {
      const rows = await this.prisma.$queryRawUnsafe<any[]>(
        `SELECT id::text AS id, irn, ack_no AS "ackNo", ack_date AS "ackDate", signed_qr_code AS "signedQrCode", irn_status AS "irnStatus", eway_bill_no AS "ewayBillNo", eway_bill_date AS "ewayBillDate", eway_bill_valid_upto AS "ewayBillValidUpto", eway_bill_status AS "ewayBillStatus"
         FROM sales_invoices
         WHERE id = ANY($1::uuid[])`,
        invoiceIds,
      );
      for (const r of rows) complianceMap.set(r.id, r);

      await this.ensureEWayBillsTable();
      try {
        const ewbRows = await this.prisma.$queryRawUnsafe<any[]>(
          `SELECT DISTINCT ON (source_document_id)
             id::text AS id,
             source_document_id::text AS "sourceDocumentId",
             source_document_type AS "sourceDocumentType",
             sample_reference_number AS "sampleReferenceNumber",
             generation_mode AS "generationMode",
             status,
             document_snapshot AS "documentSnapshot",
             transport_details AS "transportDetails",
             generated_at AS "generatedAt"
           FROM eway_bills
           WHERE organization_id = $1::uuid AND source_document_id = ANY($2::uuid[])
           ORDER BY source_document_id, generated_at DESC`,
          businessId,
          invoiceIds,
        );
        for (const r of ewbRows || []) {
          ewayBillMap.set(r.sourceDocumentId, r);
        }
      } catch {
        // Ignore if table not available in unit test mock
      }
    }

    const selectedBranch = options.branchId
      ? branches.find((b) => b.id === options.branchId)
      : undefined;
    const supplierGstin =
      selectedBranch?.gstin || branches.find((b) => b.gstin)?.gstin || '';

    const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

    const mapped = invoices.map((inv) => {
      const comp = complianceMap.get(inv.id) || {};
      const customerGstin = (inv.customer?.gstin || '').trim().toUpperCase();
      const sellerGstin = (inv.branch?.gstin || supplierGstin || '').trim().toUpperCase();
      const total = roundMoney(Number(inv.grandTotal || 0));
      const absTotal = Math.abs(total);
      const isTaxableGstDoc =
        inv.invoiceType === InvoiceType.TAX_INVOICE ||
        inv.invoiceType === InvoiceType.CREDIT_NOTE ||
        inv.invoiceType === InvoiceType.SALES_RETURN ||
        inv.invoiceType === InvoiceType.DEBIT_NOTE ||
        inv.invoiceType === InvoiceType.POS_RECEIPT;
      const hasValidBuyerGstin = gstinRegex.test(customerGstin);
      const hasValidSellerGstin = gstinRegex.test(sellerGstin);
      const missingHsn = (inv.items || []).some(
        (it) => !(it.variant?.product?.hsnCode || '').trim(),
      );
      const eInvoiceEligible =
        isTaxableGstDoc &&
        hasValidBuyerGstin &&
        hasValidSellerGstin &&
        !missingHsn &&
        absTotal > 0;
      const eInvoiceIneligibleReason = !isTaxableGstDoc
        ? 'Only GST Tax Invoices, Credit Notes, and Debit Notes require E-Invoice'
        : !hasValidSellerGstin
          ? 'Valid 15-digit Seller GSTIN is required'
          : !customerGstin
            ? 'B2C supply (Customer GSTIN missing) — E-Invoice not required'
            : !hasValidBuyerGstin
              ? 'Customer GSTIN format is invalid'
              : missingHsn
                ? 'Missing HSN/SAC code on one or more items'
                : absTotal <= 0
                  ? 'Document value must be greater than zero'
                  : null;
      const isGoodsMovementDoc =
        inv.invoiceType === InvoiceType.TAX_INVOICE ||
        inv.invoiceType === InvoiceType.DELIVERY_CHALLAN ||
        inv.invoiceType === InvoiceType.POS_RECEIPT ||
        inv.invoiceType === InvoiceType.BILL_OF_SUPPLY ||
        inv.invoiceType === InvoiceType.SALES_RETURN;
      const ewayBillEligible =
        (inv.invoiceType === InvoiceType.DELIVERY_CHALLAN && absTotal > 0) ||
        (isGoodsMovementDoc && absTotal > 50000);
      const latestEwb = ewayBillMap.get(inv.id) || null;
      const posCode =
        (hasValidBuyerGstin ? customerGstin.slice(0, 2) : null) ||
        inv.customer?.shippingStateCode ||
        inv.customer?.billingStateCode ||
        inv.branch?.stateCode ||
        business?.stateCode ||
        '33';
      const dateStr = new Date(inv.invoiceDate).toISOString().slice(0, 10);
      const [y, m, d] = dateStr.split('-');
      const docDt = `${d}/${m}/${y}`;

      const nicPayload = {
        Version: '1.1',
        TranDtls: {
          TaxSch: 'GST',
          SupTyp: customerGstin ? 'B2B' : 'B2C',
          RegRev: 'N',
          IgstOnIntra: 'N',
        },
        DocDtls: {
          Typ:
            inv.invoiceType === InvoiceType.CREDIT_NOTE ||
            inv.invoiceType === InvoiceType.SALES_RETURN
              ? 'CRN'
              : inv.invoiceType === InvoiceType.DEBIT_NOTE
                ? 'DBN'
                : 'INV',
          No: inv.invoiceNumber,
          Dt: docDt,
        },
        SellerDtls: {
          Gstin: sellerGstin,
          LglNm: business?.legalName || business?.tradeName || 'Business',
          Addr1: inv.branch?.addressLine1 || business?.addressLine1 || 'Address',
          Loc: business?.city || 'City',
          Pin: Number(business?.pincode || 600001) || 600001,
          Stcd: inv.branch?.stateCode || business?.stateCode || '33',
        },
        BuyerDtls: {
          Gstin: customerGstin || 'URP',
          LglNm: inv.customer?.companyName || inv.customer?.name || 'Customer',
          Pos: posCode,
          Addr1: inv.customer?.billingStreet || 'Address',
          Loc: inv.customer?.billingCity || 'City',
          Pin: Number(inv.customer?.billingPincode || 600001) || 600001,
          Stcd: posCode,
        },
        ItemList: (inv.items || []).map((it, idx) => ({
          SlNo: String(idx + 1),
          PrdDesc: it.variant?.product?.name || it.description || 'Item',
          IsServc: 'N',
          HsnCd: it.variant?.product?.hsnCode || '',
          Qty: Number(it.quantity || 0),
          Unit:
            it.variant?.product?.unit?.uqcCode ||
            it.variant?.product?.unit?.symbol ||
            it.unitName ||
            'OTH',
          UnitPrice: Number(it.unitPrice || 0),
          TotAmt: roundMoney(Number(it.quantity || 0) * Number(it.unitPrice || 0)),
          Discount: roundMoney(Number(it.discountAmount || 0)),
          AssAmt: roundMoney(Number(it.taxableValue || 0)),
          GstRt: Number(it.gstRate || 0),
          IgstAmt: roundMoney(Number(it.igstAmount || 0)),
          CgstAmt: roundMoney(Number(it.cgstAmount || 0)),
          SgstAmt: roundMoney(Number(it.sgstAmount || 0)),
          TotItemVal: roundMoney(Number(it.totalAmount || 0)),
        })),
        ValDtls: {
          AssVal: roundMoney(Number(inv.taxableAmount || 0)),
          CgstVal: roundMoney(Number(inv.cgstAmount || 0)),
          SgstVal: roundMoney(Number(inv.sgstAmount || 0)),
          IgstVal: roundMoney(Number(inv.igstAmount || 0)),
          Discount: roundMoney(Number(inv.discountAmount || 0)),
          OthChrg: roundMoney(Number(inv.additionalCharges || 0)),
          RndOffAmt: roundMoney(Number(inv.roundOff || 0)),
          TotInvVal: total,
        },
      };

      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: dateStr,
        invoiceType: inv.invoiceType,
        customerName: inv.customer?.companyName || inv.customer?.name || 'Customer',
        customerGstin: customerGstin || null,
        posCode,
        taxableValue: roundMoney(Number(inv.taxableAmount || 0)),
        totalTax: roundMoney(Number(inv.totalTax || 0)),
        grandTotal: total,
        sellerGstin,
        sellerPincode: inv.branch?.pincode || business?.pincode || '',
        buyerPincode: inv.customer?.shippingPincode || inv.customer?.billingPincode || '',
        eInvoiceEligible,
        eInvoiceIneligibleReason,
        ewayBillEligible,
        missingHsn,
        deliveryMetadata: inv.deliveryMetadata || {},
        irn: comp.irn || null,
        ackNo: comp.ackNo || null,
        ackDate: comp.ackDate || null,
        signedQrCode: comp.signedQrCode || null,
        irnStatus: comp.irnStatus || (eInvoiceEligible ? 'PENDING' : 'NOT_APPLICABLE'),
        ewayBillId: latestEwb?.id || null,
        ewayBillNo: latestEwb ? null : (comp.ewayBillNo || null),
        sampleReferenceNumber: latestEwb?.sampleReferenceNumber || null,
        ewayBillGenerationMode: latestEwb?.generationMode || (comp.ewayBillStatus === 'GENERATED' ? 'OFFICIAL' : null),
        ewayBillDate: latestEwb?.generatedAt || comp.ewayBillDate || null,
        ewayBillValidUpto:
          latestEwb?.documentSnapshot?.illustrativeValidUpto ||
          comp.ewayBillValidUpto ||
          null,
        ewayBillStatus:
          latestEwb?.status ||
          comp.ewayBillStatus ||
          'NOT_GENERATED',
        ewayBillSnapshot: latestEwb?.documentSnapshot || null,
        ewayBillTransport: latestEwb?.transportDetails || null,
        nicPayload,
      };
    });

    const applicableInvoices = mapped.filter(
      (i) =>
        i.eInvoiceEligible ||
        i.ewayBillEligible ||
        i.irnStatus === 'GENERATED' ||
        i.ewayBillStatus === 'GENERATED' ||
        i.ewayBillStatus === 'SAMPLE_GENERATED',
    );

    return {
      period: rawMonth,
      gstin: supplierGstin,
      legalName: business?.legalName || business?.tradeName || 'Business',
      branches,
      summary: {
        totalDocuments: applicableInvoices.length,
        irnEligible: applicableInvoices.filter((i) => i.eInvoiceEligible).length,
        irnGenerated: applicableInvoices.filter((i) => i.irnStatus === 'GENERATED').length,
        irnPending: applicableInvoices.filter((i) => i.eInvoiceEligible && i.irnStatus === 'PENDING').length,
        ewbEligible: applicableInvoices.filter((i) => i.ewayBillEligible).length,
        ewbGenerated: applicableInvoices.filter(
          (i) => i.ewayBillStatus === 'GENERATED' || i.ewayBillStatus === 'SAMPLE_GENERATED',
        ).length,
        ewbPending: applicableInvoices.filter(
          (i) => i.ewayBillEligible && i.ewayBillStatus === 'NOT_GENERATED',
        ).length,
      },
      invoices: applicableInvoices,
    };
  }

  async generateEInvoiceIrn(
    businessId: string,
    invoiceId: string,
    body: { irn?: string; ackNo?: string } = {},
    branchId?: string,
  ) {
    const inv = await this.prisma.salesInvoice.findFirst({
      where: { id: invoiceId, ...(branchId ? { branchId } : {}), branch: { businessId } },
      include: {
        customer: { select: { gstin: true, name: true } },
        branch: { select: { gstin: true } },
        items: {
          include: {
            variant: { include: { product: { select: { hsnCode: true, name: true } } } },
          },
        },
      },
    });
    if (!inv) throw new NotFoundException('Sales invoice not found');
    if (inv.documentStatus !== DocumentStatus.POSTED) {
      throw new BadRequestException('Only posted invoices can generate an E-Invoice IRN');
    }
    if (
      inv.invoiceType === InvoiceType.BILL_OF_SUPPLY ||
      inv.invoiceType === InvoiceType.NON_GST
    ) {
      throw new BadRequestException(
        'E-Invoice IRN is not applicable for Bill of Supply or Non-GST documents',
      );
    }
    const existingIrnRows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT irn_status AS "irnStatus" FROM sales_invoices WHERE id = $1::uuid`,
      inv.id,
    );
    if (existingIrnRows?.[0]?.irnStatus === 'GENERATED') {
      throw new BadRequestException('E-Invoice IRN is already generated for this document');
    }
    const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
    const buyerGstin = (inv.customer?.gstin || '').trim().toUpperCase();
    if (!buyerGstin) {
      throw new BadRequestException('Customer GSTIN is required for E-Invoice IRN generation (B2B only)');
    }
    if (!gstinRegex.test(buyerGstin)) {
      throw new BadRequestException(`Customer GSTIN "${buyerGstin}" is not a valid 15-digit GSTIN`);
    }
    const sellerGstin = (inv.branch?.gstin || '').trim().toUpperCase();
    if (!sellerGstin || !gstinRegex.test(sellerGstin)) {
      throw new BadRequestException('Valid 15-digit Branch GSTIN must be configured before generating an IRN');
    }
    if (Math.abs(Number(inv.grandTotal || 0)) <= 0) {
      throw new BadRequestException('Document total must be greater than zero for E-Invoice IRN');
    }
    const missingHsnItem = (inv.items || []).find(
      (it) => !(it.variant?.product?.hsnCode || '').trim(),
    );
    if (missingHsnItem) {
      throw new BadRequestException(
        `Missing HSN/SAC code on "${missingHsnItem.variant?.product?.name || missingHsnItem.description || 'Item'}"`,
      );
    }

    const docTypeCode =
      inv.invoiceType === InvoiceType.CREDIT_NOTE ||
      inv.invoiceType === InvoiceType.SALES_RETURN
        ? 'CRN'
        : inv.invoiceType === InvoiceType.DEBIT_NOTE
          ? 'DBN'
          : 'INV';
    const fy = (() => {
      const d = new Date(inv.invoiceDate);
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + 1;
      const sy = m >= 4 ? y : y - 1;
      return `${sy}-${String((sy + 1) % 100).padStart(2, '0')}`;
    })();
    const irn =
      body.irn?.trim() ||
      createHash('sha256')
        .update(`${sellerGstin}|${fy}|${docTypeCode}|${inv.invoiceNumber}|${inv.id}`)
        .digest('hex');
    const ackNo = body.ackNo?.trim() || `1${String(Date.now()).slice(-13)}`;
    const ackDate = new Date();
    const signedQrCode = JSON.stringify({
      SellerGstin: sellerGstin,
      BuyerGstin: buyerGstin,
      DocNo: inv.invoiceNumber,
      DocDt: new Date(inv.invoiceDate).toISOString().slice(0, 10),
      TotInvVal: Number(inv.grandTotal || 0),
      Irn: irn,
      AckNo: ackNo,
    });

    await this.prisma.$executeRawUnsafe(
      `UPDATE sales_invoices
       SET irn = $1, ack_no = $2, ack_date = $3, signed_qr_code = $4, irn_status = 'GENERATED'
       WHERE id = $5::uuid`,
      irn,
      ackNo,
      ackDate,
      signedQrCode,
      inv.id,
    );

    return {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      irn,
      ackNo,
      ackDate,
      signedQrCode,
      irnStatus: 'GENERATED',
    };
  }

  async cancelEInvoiceIrn(businessId: string, invoiceId: string, reason?: string, branchId?: string) {
    const inv = await this.prisma.salesInvoice.findFirst({
      where: { id: invoiceId, ...(branchId ? { branchId } : {}), branch: { businessId } },
      select: { id: true, invoiceNumber: true },
    });
    if (!inv) throw new NotFoundException('Sales invoice not found');
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT irn_status AS "irnStatus", ack_date AS "ackDate" FROM sales_invoices WHERE id = $1::uuid`,
      inv.id,
    );
    const current = rows[0];
    if (!current || current.irnStatus !== 'GENERATED') {
      throw new BadRequestException('No active IRN found to cancel');
    }
    if (current.ackDate) {
      const hoursElapsed = (Date.now() - new Date(current.ackDate).getTime()) / 3600000;
      if (hoursElapsed > 24) {
        throw new BadRequestException(
          'NIC E-Invoice IRN can only be cancelled within 24 hours of generation. Issue a Credit Note instead.',
        );
      }
    }
    await this.prisma.$executeRawUnsafe(
      `UPDATE sales_invoices SET irn_status = 'CANCELLED' WHERE id = $1::uuid`,
      inv.id,
    );
    return { id: inv.id, irnStatus: 'CANCELLED', reason: reason || 'Cancelled by user' };
  }

  private readonly mockEwbProvider = new MockEWayBillProvider();
  private readonly officialEwbProvider = new OfficialEWayBillProvider();
  private ewbTableEnsured = false;

  private getEWayBillProvider(mode: EWayBillGenerationMode = 'MOCK'): EWayBillProvider {
    return mode === 'OFFICIAL' ? this.officialEwbProvider : this.mockEwbProvider;
  }

  private async ensureEWayBillsTable(): Promise<void> {
    if (this.ewbTableEnsured) return;
    try {
      await this.prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "eway_bills" (
          "id" UUID NOT NULL DEFAULT uuidv7(),
          "organization_id" UUID NOT NULL,
          "source_document_type" TEXT NOT NULL,
          "source_document_id" UUID NOT NULL,
          "sample_reference_number" TEXT NOT NULL,
          "generation_mode" TEXT NOT NULL DEFAULT 'MOCK',
          "status" TEXT NOT NULL DEFAULT 'SAMPLE_GENERATED',
          "document_snapshot" JSONB NOT NULL,
          "transport_details" JSONB NOT NULL,
          "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "eway_bills_pkey" PRIMARY KEY ("id")
        )
      `);
      await this.prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "eway_bills_organization_id_sample_reference_number_key"
        ON "eway_bills"("organization_id", "sample_reference_number")
      `);
      await this.prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "eway_bills_organization_id_source_document_id_generated_at_idx"
        ON "eway_bills"("organization_id", "source_document_id", "generated_at")
      `);
      this.ewbTableEnsured = true;
    } catch {
      // Ignore in mocked unit-test contexts where raw DDL is a no-op
    }
  }

  async generateEwayBill(
    businessId: string,
    invoiceId: string,
    body: {
      supplyType?: string;
      subSupplyType?: number;
      fromPincode?: string;
      toPincode?: string;
      transportMode?: string;
      distanceKm?: number;
      vehicleType?: string;
      vehicleNumber?: string;
      transporterId?: string;
      transporterName?: string;
      transDocNo?: string;
      transDocDate?: string;
      generationMode?: EWayBillGenerationMode;
      ewayBillNo?: string;
    },
    branchId?: string,
  ) {
    const inv = await this.prisma.salesInvoice.findFirst({
      where: { id: invoiceId, ...(branchId ? { branchId } : {}), branch: { businessId } },
      include: {
        branch: { include: { business: true } },
        customer: true,
        items: {
          include: {
            variant: {
              include: {
                product: {
                  include: { unit: { select: { symbol: true, uqcCode: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!inv) throw new NotFoundException('Sales invoice or delivery challan not found');
    if (inv.documentStatus !== DocumentStatus.POSTED) {
      throw new BadRequestException('Only posted documents can generate an E-Way Bill');
    }
    const absTotal = Math.abs(Number(inv.grandTotal || 0));
    if (inv.invoiceType !== InvoiceType.DELIVERY_CHALLAN && absTotal <= 50000) {
      throw new BadRequestException(
        'E-Way Bill is required only when consignment value exceeds ₹50,000',
      );
    }

    const fromPincode = (body.fromPincode || inv.branch?.pincode || '').trim();
    const toPincode = (body.toPincode || inv.customer?.shippingPincode || inv.customer?.billingPincode || '').trim();
    if (!/^[1-8]\d{5}$/.test(fromPincode)) {
      throw new BadRequestException('From Pincode must be 6 digits starting with 1-8');
    }
    if (!/^[1-8]\d{5}$/.test(toPincode)) {
      throw new BadRequestException('To Pincode must be 6 digits starting with 1-8');
    }

    const mode = (body.transportMode || 'ROAD').toUpperCase() as 'ROAD' | 'RAIL' | 'AIR' | 'SHIP';
    if (!['ROAD', 'RAIL', 'AIR', 'SHIP'].includes(mode)) {
      throw new BadRequestException('Transport mode must be ROAD, RAIL, AIR, or SHIP');
    }
    const distanceKm = Math.round(Number(body.distanceKm || 0));
    if (!Number.isFinite(distanceKm) || distanceKm < 1 || distanceKm > 4000) {
      throw new BadRequestException('Approximate distance must be between 1 and 4000 km');
    }
    const vehicleType: 'R' | 'O' = (body.vehicleType || 'R').toUpperCase() === 'O' ? 'O' : 'R';
    const vehicleNumber = (body.vehicleNumber || '').trim().toUpperCase();
    const transporterId = (body.transporterId || '').trim().toUpperCase();
    const transDocNo = (body.transDocNo || '').trim();
    const transDocDate = (body.transDocDate || '').trim();

    if (mode === 'ROAD') {
      if (!vehicleNumber && !transporterId) {
        throw new BadRequestException(
          'Provide either Vehicle Number or Transporter ID for Road E-Way Bill',
        );
      }
      if (
        vehicleNumber &&
        !/^([A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2}|[A-Z]{2}[0-9]{2}TR[0-9]{4})$/.test(
          vehicleNumber,
        )
      ) {
        throw new BadRequestException(
          'Vehicle Number must follow Indian registration format (e.g. TN01AB1234 or 22BH1234AA)',
        );
      }
      if (
        transporterId &&
        !/^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]|[0-9]{15}|[0-9]{2}[A-Z0-9]{13})$/.test(
          transporterId,
        )
      ) {
        throw new BadRequestException(
          'Transporter ID must be a valid 15-character GSTIN or 15-digit TRANSIN',
        );
      }
    } else {
      if (!transDocNo || !transDocDate) {
        throw new BadRequestException(
          `Transporter Document No and Date are mandatory for ${mode} transport`,
        );
      }
      if (
        transporterId &&
        !/^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]|[0-9]{15}|[0-9]{2}[A-Z0-9]{13})$/.test(
          transporterId,
        )
      ) {
        throw new BadRequestException(
          'Transporter ID must be a valid 15-character GSTIN or 15-digit TRANSIN',
        );
      }
    }

    const SUB_SUPPLY_LABELS: Record<number, string> = {
      1: 'Supply',
      2: 'Import',
      3: 'Export',
      4: 'Job Work',
      5: 'For Own Use',
      6: 'Job Work Returns',
      7: 'Sales Return',
      8: 'Others',
      9: 'SKD / CKD / Lots',
      10: 'Line Sales',
      11: 'Recipient Not Known',
      12: 'Exhibition or Fairs',
    };
    const subSupplyType = Number(
      body.subSupplyType || (inv.invoiceType === InvoiceType.SALES_RETURN ? 7 : 1),
    );
    const supplyType =
      (body.supplyType || 'OUTWARD').toUpperCase() === 'INWARD' ? 'INWARD' : 'OUTWARD';

    const transportDetails: EWayBillTransportDetails = {
      supplyType,
      subSupplyType,
      subSupplyTypeLabel: SUB_SUPPLY_LABELS[subSupplyType] || 'Supply',
      fromPincode,
      toPincode,
      distanceKm,
      transportMode: mode,
      vehicleType,
      vehicleNumber: vehicleNumber || undefined,
      transporterId: transporterId || undefined,
      transporterName: body.transporterName?.trim() || undefined,
      transDocNo: transDocNo || undefined,
      transDocDate: transDocDate || undefined,
    };

    const biz = inv.branch?.business;
    const consignorAddressParts = [
      inv.branch?.addressLine1 || biz?.addressLine1,
      inv.branch?.addressLine2 || biz?.addressLine2,
      inv.branch?.city || biz?.city,
      inv.branch?.state || biz?.state,
      fromPincode,
    ].filter(Boolean);
    const consigneeAddressParts = [
      inv.customer?.billingStreet || inv.billingAddress,
      inv.customer?.billingCity,
      inv.customer?.billingState,
      inv.customer?.billingPincode,
    ].filter(Boolean);
    const shipToAddressParts = [
      inv.customer?.shippingStreet,
      inv.customer?.shippingCity,
      inv.customer?.shippingState,
      inv.customer?.shippingPincode,
    ].filter(Boolean);

    const docTypeLabel =
      inv.invoiceType === InvoiceType.DELIVERY_CHALLAN
        ? 'Delivery Challan'
        : inv.invoiceType === InvoiceType.SALES_RETURN
          ? 'Sales Return / Credit Note'
          : inv.invoiceType === InvoiceType.BILL_OF_SUPPLY
            ? 'Bill of Supply'
            : 'Tax Invoice';

    const consignor = {
      name: biz?.legalName || biz?.tradeName || inv.branch?.name || 'Supplier',
      gstin: inv.branch?.gstin || null,
      address: consignorAddressParts.join(', ') || 'Registered Business Address',
      city: inv.branch?.city || biz?.city || null,
      state: inv.branch?.state || biz?.state || '',
      stateCode: inv.branch?.stateCode || biz?.stateCode || '33',
      pincode: fromPincode,
    };
    const consignee = {
      name: inv.customer?.companyName || inv.customer?.name || 'Recipient',
      gstin: inv.customer?.gstin || null,
      address: consigneeAddressParts.join(', ') || 'Customer Address',
      city: inv.customer?.billingCity || null,
      state: inv.customer?.billingState || '',
      stateCode:
        (inv.customer?.gstin && /^[0-9]{2}/.test(inv.customer.gstin)
          ? inv.customer.gstin.slice(0, 2)
          : inv.customer?.billingStateCode) ||
        consignor.stateCode,
      pincode: inv.customer?.billingPincode || toPincode,
    };
    const shipTo =
      shipToAddressParts.length > 0 &&
      shipToAddressParts.join(', ') !== consignee.address
        ? {
            name: inv.customer?.companyName || inv.customer?.name || 'Recipient',
            gstin: inv.customer?.gstin || null,
            address: shipToAddressParts.join(', '),
            city: inv.customer?.shippingCity || null,
            state: inv.customer?.shippingState || consignee.state,
            stateCode: inv.customer?.shippingStateCode || consignee.stateCode,
            pincode: toPincode,
          }
        : null;

    const items = (inv.items || []).map((it: any, idx: number) => ({
      slNo: idx + 1,
      productName: it.variant?.product?.name || it.description || 'Item',
      description: it.description || it.variant?.product?.name || null,
      hsnCode: it.variant?.product?.hsnCode || '-',
      quantity: Math.abs(Number(it.quantity || 0)),
      unit:
        it.variant?.product?.unit?.uqcCode ||
        it.variant?.product?.unit?.symbol ||
        it.unitName ||
        'NOS',
      taxableValue: roundMoney(Math.abs(Number(it.taxableValue || 0))),
      gstRate: Number(it.gstRate || 0),
      cgstAmount: roundMoney(Math.abs(Number(it.cgstAmount || 0))),
      sgstAmount: roundMoney(Math.abs(Number(it.sgstAmount || 0))),
      igstAmount: roundMoney(Math.abs(Number(it.igstAmount || 0))),
      totalAmount: roundMoney(Math.abs(Number(it.totalAmount || 0))),
    }));

    await this.ensureEWayBillsTable();
    let existingCount = 0;
    try {
      const countRows = await this.prisma.$queryRawUnsafe<Array<{ cnt: string | number }>>(
        `SELECT COUNT(*)::int AS cnt FROM eway_bills WHERE organization_id = $1::uuid`,
        businessId,
      );
      existingCount = Number(countRows?.[0]?.cnt || 0);
    } catch {
      existingCount = 0;
    }

    const provider = this.getEWayBillProvider(body.generationMode || 'MOCK');
    const result = await provider.generate({
      organizationId: businessId,
      sourceDocumentType: inv.invoiceType,
      sourceDocumentId: inv.id,
      snapshotBase: {
        documentType: docTypeLabel,
        sourceDocumentType: inv.invoiceType,
        documentNumber: inv.invoiceNumber,
        documentDate: new Date(inv.invoiceDate || Date.now()).toISOString(),
        consignor,
        consignee,
        dispatchFrom: null,
        shipTo,
        items,
        totals: {
          totalTaxableValue: roundMoney(Math.abs(Number(inv.taxableAmount || 0))),
          cgstAmount: roundMoney(Math.abs(Number(inv.cgstAmount || 0))),
          sgstAmount: roundMoney(Math.abs(Number(inv.sgstAmount || 0))),
          igstAmount: roundMoney(Math.abs(Number(inv.igstAmount || 0))),
          totalTax: roundMoney(Math.abs(Number(inv.totalTax || 0))),
          roundOff: roundMoney(Number(inv.roundOff || 0)),
          additionalCharges: roundMoney(Number(inv.additionalCharges || 0)),
          totalInvoiceValue: roundMoney(absTotal),
        },
      },
      transportDetails,
      sequenceNumber: existingCount + 1,
    });

    const ewayBillId = randomUUID();
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO eway_bills (
         id, organization_id, source_document_type, source_document_id,
         sample_reference_number, generation_mode, status,
         document_snapshot, transport_details, generated_at, created_at, updated_at
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4::uuid,
         $5, $6, $7,
         $8::jsonb, $9::jsonb, $10, $10, $10
       )`,
      ewayBillId,
      businessId,
      inv.invoiceType,
      inv.id,
      result.sampleReferenceNumber,
      result.generationMode,
      result.status,
      JSON.stringify(result.documentSnapshot),
      JSON.stringify(transportDetails),
      result.generatedAt,
    );

    return {
      id: ewayBillId,
      sourceDocumentId: inv.id,
      sourceDocumentType: inv.invoiceType,
      invoiceNumber: inv.invoiceNumber,
      sampleReferenceNumber: result.sampleReferenceNumber,
      generationMode: result.generationMode,
      status: result.status,
      ewayBillStatus: result.status,
      ewayBillDate: result.generatedAt,
      ewayBillValidUpto: new Date(result.documentSnapshot.illustrativeValidUpto),
      documentSnapshot: result.documentSnapshot,
      transportDetails,
    };
  }

  async getEWayBillsForDocument(businessId: string, invoiceId: string, branchId?: string) {
    const inv = await this.prisma.salesInvoice.findFirst({
      where: { id: invoiceId, ...(branchId ? { branchId } : {}), branch: { businessId } },
      select: { id: true, invoiceNumber: true, invoiceType: true },
    });
    if (!inv) throw new NotFoundException('Source document not found');
    await this.ensureEWayBillsTable();
    const records = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id::text AS id,
              organization_id::text AS "organizationId",
              source_document_type AS "sourceDocumentType",
              source_document_id::text AS "sourceDocumentId",
              sample_reference_number AS "sampleReferenceNumber",
              generation_mode AS "generationMode",
              status,
              document_snapshot AS "documentSnapshot",
              transport_details AS "transportDetails",
              generated_at AS "generatedAt",
              created_at AS "createdAt"
       FROM eway_bills
       WHERE organization_id = $1::uuid AND source_document_id = $2::uuid
       ORDER BY generated_at DESC`,
      businessId,
      inv.id,
    );
    return {
      sourceDocumentId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      sourceDocumentType: inv.invoiceType,
      records: records || [],
    };
  }

  async getEWayBillById(businessId: string, ewayBillId: string, branchId?: string) {
    await this.ensureEWayBillsTable();
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id::text AS id,
              organization_id::text AS "organizationId",
              source_document_type AS "sourceDocumentType",
              source_document_id::text AS "sourceDocumentId",
              sample_reference_number AS "sampleReferenceNumber",
              generation_mode AS "generationMode",
              status,
              document_snapshot AS "documentSnapshot",
              transport_details AS "transportDetails",
              generated_at AS "generatedAt",
              created_at AS "createdAt"
       FROM eway_bills
       WHERE id = $1::uuid AND organization_id = $2::uuid
       LIMIT 1`,
      ewayBillId,
      businessId,
    );
    if (!rows || rows.length === 0) {
      throw new NotFoundException('E-Way Bill record not found');
    }
    if (branchId && rows[0].sourceDocumentId) {
      const inv = await this.prisma.salesInvoice.findFirst({
        where: { id: rows[0].sourceDocumentId, branchId, branch: { businessId } },
        select: { id: true },
      });
      if (!inv) {
        throw new NotFoundException('E-Way Bill record not found');
      }
    }
    return rows[0];
  }

  async cancelEwayBill(businessId: string, invoiceId: string, reason?: string, branchId?: string) {
    const inv = await this.prisma.salesInvoice.findFirst({
      where: { id: invoiceId, ...(branchId ? { branchId } : {}), branch: { businessId } },
      select: { id: true },
    });
    if (!inv) throw new NotFoundException('Sales invoice not found');
    await this.ensureEWayBillsTable();
    await this.prisma.$executeRawUnsafe(
      `UPDATE eway_bills SET status = 'CANCELLED', updated_at = NOW()
       WHERE organization_id = $1::uuid AND source_document_id = $2::uuid AND status = 'SAMPLE_GENERATED'`,
      businessId,
      inv.id,
    );
    return { id: inv.id, ewayBillStatus: 'CANCELLED', reason: reason || 'Cancelled by user' };
  }

  async getOperationalAlerts(businessId: string, branchId?: string) {
    const branchWhere = branchId ? { branchId } : { branch: { businessId } };
    const now = new Date();
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dueSoonCutoff = new Date(todayStart.getTime() + 7 * 86400000);

    const [stockBalances, supplierBills, customerInvoices] = await Promise.all([
      this.prisma.stockBalance.findMany({
        where: {
          ...branchWhere,
          variant: {
            isActive: true,
            ...(branchId ? { branchId } : {}),
            product: { isActive: true },
          },
        },
        include: {
          branch: { select: { name: true } },
          variant: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  isActive: true,
                  minStockLevel: true,
                  unit: { select: { symbol: true } },
                },
              },
            },
          },
        },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: {
          ...branchWhere,
          isDeleted: false,
          status: { notIn: POSTED_PURCHASE_EXCLUDED_STATUSES },
          balanceAmount: { gt: 0 },
          dueDate: { lte: dueSoonCutoff },
        },
        include: { supplier: { select: { name: true } } },
        orderBy: { dueDate: 'asc' },
        take: 25,
      }),
      this.prisma.salesInvoice.findMany({
        where: {
          ...branchWhere,
          documentStatus: DocumentStatus.POSTED,
          cancelledAt: null,
          paymentStatus: { in: [PaymentStatus.UNPAID, PaymentStatus.PARTIALLY_PAID] },
          invoiceType: {
            in: [
              InvoiceType.TAX_INVOICE,
              InvoiceType.BILL_OF_SUPPLY,
              InvoiceType.NON_GST,
              InvoiceType.POS_RECEIPT,
              InvoiceType.DEBIT_NOTE,
            ],
          },
          dueDate: { lte: dueSoonCutoff },
        },
        include: { customer: { select: { name: true, companyName: true } } },
        orderBy: { dueDate: 'asc' },
        take: 25,
      }),
    ]);

    type AlertItem = {
      id: string;
      category: 'OUT_OF_STOCK' | 'LOW_STOCK' | 'SUPPLIER_PAYABLE' | 'CUSTOMER_DUE';
      severity: 'CRITICAL' | 'WARNING';
      title: string;
      message: string;
      href: string;
      date?: string;
    };

    const stockAlerts: AlertItem[] = [];
    const payableAlerts: AlertItem[] = [];
    const customerDueAlerts: AlertItem[] = [];
    let outOfStockCount = 0;
    let lowStockCount = 0;

    for (const sb of stockBalances) {
      if (!sb.variant || sb.variant.isActive === false || sb.variant.product?.isActive === false) {
        continue;
      }
      const qty = Number(sb.quantity || 0);
      const minLevel = Number(sb.variant.minStockLevel ?? sb.variant.product?.minStockLevel ?? 0);
      const unitSymbol = sb.variant.product?.unit?.symbol || 'PCS';
      const label =
        sb.variant.name && sb.variant.name !== 'Standard'
          ? `${sb.variant.product.name} (${sb.variant.name})`
          : sb.variant.product.name;

      if (qty <= 0) {
        outOfStockCount += 1;
        if (stockAlerts.length < 25) {
          stockAlerts.push({
            id: `oos:${sb.id}`,
            category: 'OUT_OF_STOCK',
            severity: 'CRITICAL',
            title: `Out of Stock: ${label}`,
            message: `${sb.variant.sku} · 0 ${unitSymbol} in ${sb.branch?.name || 'Branch'}`,
            href: '/inventory',
          });
        }
      } else if (minLevel > 0 && qty <= minLevel) {
        lowStockCount += 1;
        if (stockAlerts.length < 25) {
          stockAlerts.push({
            id: `low:${sb.id}`,
            category: 'LOW_STOCK',
            severity: 'WARNING',
            title: `Low Stock: ${label}`,
            message: `${sb.variant.sku} · ${qty} ${unitSymbol} left (min ${minLevel})`,
            href: '/inventory',
          });
        }
      }
    }

    let supplierPayableCount = 0;
    for (const bill of supplierBills) {
      const bal = roundMoney(Number(bill.balanceAmount || 0));
      if (bal <= 0.01) continue;
      supplierPayableCount += 1;
      const due = bill.dueDate ? new Date(bill.dueDate) : null;
      const isOverdue = Boolean(due && due < todayStart);
      const dueStr = due ? due.toISOString().slice(0, 10) : 'Immediate';
      payableAlerts.push({
        id: `pay:${bill.id}`,
        category: 'SUPPLIER_PAYABLE',
        severity: isOverdue ? 'CRITICAL' : 'WARNING',
        title: `${isOverdue ? 'Supplier Payable Overdue' : 'Supplier Payable Due'}: ${bill.supplier?.name || 'Supplier'}`,
        message: `${bill.invoiceNumber} · ₹${bal.toLocaleString('en-IN', { minimumFractionDigits: 2 })} · Due ${dueStr}`,
        href: '/purchases',
        date: dueStr,
      });
    }

    let customerDueCount = 0;
    for (const inv of customerInvoices) {
      const bal = roundMoney(Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));
      if (bal <= 0.01) continue;
      customerDueCount += 1;
      const due = inv.dueDate ? new Date(inv.dueDate) : null;
      const isOverdue = Boolean(due && due < todayStart);
      const dueStr = due ? due.toISOString().slice(0, 10) : 'Immediate';
      customerDueAlerts.push({
        id: `due:${inv.id}`,
        category: 'CUSTOMER_DUE',
        severity: isOverdue ? 'CRITICAL' : 'WARNING',
        title: `${isOverdue ? 'Customer Credit Overdue' : 'Customer Credit Due Soon'}: ${inv.customer?.companyName || inv.customer?.name || 'Customer'}`,
        message: `${inv.invoiceNumber} · ₹${bal.toLocaleString('en-IN', { minimumFractionDigits: 2 })} · Due ${dueStr}`,
        href: `/sales/${inv.id}`,
        date: dueStr,
      });
    }

    const alerts: AlertItem[] = [...payableAlerts, ...customerDueAlerts, ...stockAlerts];
    alerts.sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'CRITICAL' ? -1 : 1;
      if (a.date && b.date) return a.date.localeCompare(b.date);
      return 0;
    });

    return {
      counts: {
        total: outOfStockCount + lowStockCount + supplierPayableCount + customerDueCount,
        outOfStock: outOfStockCount,
        lowStock: lowStockCount,
        supplierPayables: supplierPayableCount,
        customerDues: customerDueCount,
      },
      alerts: alerts.slice(0, 75),
    };
  }
}
