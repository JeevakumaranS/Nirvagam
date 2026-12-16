import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { PurchaseCoreService } from './purchase-core.service';
import { buildBranchWhereFilter, requireBranchScope } from '../../../common/utils/branch-scope.util';

@Injectable()
export class PurchaseFinancialsReportsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly core?: PurchaseCoreService,
  ) {}

  private branchWhere(user: any): Record<string, any> {
    if (this.core) return this.branchWhere(user);
    return user ? buildBranchWhereFilter(requireBranchScope(user)) : {};
  }

  /* -------------------------------------------------------------------------- */
  /*                     SUPPLIER SELECTION & LAST PRICE                        */
  /* -------------------------------------------------------------------------- */

  async searchSuppliersWithMetrics(user: any, query: { search?: string; variantId?: string }) {
    const suppliers = await this.prisma.supplier.findMany({
      where: {
        businessId: user.businessId,
        ...this.branchWhere(user),
        isActive: true,
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { companyName: { contains: query.search, mode: 'insensitive' } },
                { gstin: { contains: query.search, mode: 'insensitive' } },
                { phone: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        purchaseInvoices: {
          where: { isDeleted: false, status: { not: 'CANCELLED' } },
          select: { id: true, balanceAmount: true, grandTotal: true },
        },
      },
      orderBy: [{ rating: 'desc' }, { name: 'asc' }],
    });

    const lastPrices = new Map<string, { rate: string; date: Date }>();
    if (query.variantId) {
      const items = await this.prisma.purchaseInvoiceItem.findMany({
        where: {
          variantId: query.variantId,
          purchaseInvoice: { businessId: user.businessId, isDeleted: false, status: { not: 'CANCELLED' } },
        },
        select: {
          unitRate: true,
          purchaseInvoice: { select: { supplierId: true, invoiceDate: true } },
        },
        orderBy: { purchaseInvoice: { invoiceDate: 'desc' } },
      });
      for (const item of items) {
        if (!lastPrices.has(item.purchaseInvoice.supplierId)) {
          lastPrices.set(item.purchaseInvoice.supplierId, {
            rate: String(item.unitRate),
            date: item.purchaseInvoice.invoiceDate,
          });
        }
      }
    }

    return suppliers.map((s) => {
      const outstanding = s.purchaseInvoices.reduce((sum, inv) => sum + Number(inv.balanceAmount), 0) + Number(s.openingBalance || 0);
      const last = lastPrices.get(s.id) || null;
      return {
        id: s.id,
        name: s.name,
        companyName: s.companyName,
        gstin: s.gstin,
        stateCode: s.stateCode,
        rating: Number(s.rating),
        creditLimit: Number(s.creditLimit),
        creditPeriodDays: s.creditPeriodDays,
        outstanding: Number(outstanding.toFixed(2)),
        overCreditLimit: Number(s.creditLimit) > 0 && outstanding > Number(s.creditLimit),
        lastPurchasePrice: last ? Number(last.rate) : null,
        lastPurchaseDate: last ? last.date : null,
      };
    });
  }

  /* -------------------------------------------------------------------------- */
  /*                             PRINT VOUCHER DATA                             */
  /* -------------------------------------------------------------------------- */

  async getPrintData(user: any, documentType: 'PO' | 'GRN' | 'INVOICE', id: string) {
    const business = await this.prisma.business.findUnique({ where: { id: user.businessId } });
    let doc: any = null;
    if (documentType === 'PO') {
      doc = await this.prisma.purchaseOrder.findFirst({
        where: { id, businessId: user.businessId, ...this.branchWhere(user) },
        select: {
          id: true,
          chainId: true,
          purchaseRequestId: true,
          orderNumber: true,
          docNo: true,
          orderDate: true,
          status: true,
          currencyCode: true,
          taxableAmount: true,
          totalTax: true,
          additionalCharges: true,
          grandTotal: true,
          supplier: true,
          branch: true,
          charges: true,
          items: {
            select: {
              id: true,
              variantId: true,
              itemName: true,
              description: true,
              quantity: true,
              unitRate: true,
              taxRate: true,
              totalAmount: true,
              variant: { select: { name: true, product: { select: { name: true } } } },
            },
          },
        },
      });
    } else if (documentType === 'GRN') {
      doc = await this.prisma.grn.findFirst({
        where: { id, businessId: user.businessId, ...this.branchWhere(user) },
        select: {
          id: true,
          chainId: true,
          purchaseOrderId: true,
          grnNumber: true,
          docNo: true,
          grnDate: true,
          deliveryDate: true,
          status: true,
          totalAmount: true,
          taxableAmount: true,
          totalTax: true,
          grandTotal: true,
          notes: true,
          supplier: true,
          branch: true,
          purchaseOrder: { select: { docNo: true, orderNumber: true } },
          items: {
            select: {
              id: true,
              variantId: true,
              itemName: true,
              unit: true,
              quantity: true,
              rejectedQuantity: true,
              unitCost: true,
              taxRate: true,
              taxableValue: true,
              totalTax: true,
              variant: {
                select: {
                  name: true,
                  product: { select: { name: true, hsnCode: true } },
                },
              },
            },
          },
        },
      });
    } else if (documentType === 'INVOICE') {
      doc = await this.prisma.purchaseInvoice.findFirst({
        where: { id, businessId: user.businessId, ...this.branchWhere(user) },
        select: {
          id: true,
          chainId: true,
          purchaseOrderId: true,
          grnId: true,
          invoiceNumber: true,
          docNo: true,
          supplierBillNumber: true,
          invoiceDate: true,
          dueDate: true,
          status: true,
          mode: true,
          currencyCode: true,
          discountAmount: true,
          roundOff: true,
          taxableAmount: true,
          cgstAmount: true,
          sgstAmount: true,
          igstAmount: true,
          totalTax: true,
          additionalCharges: true,
          grandTotal: true,
          paidAmount: true,
          balanceAmount: true,
          notes: true,
          terms: true,
          supplier: true,
          branch: true,
          charges: true,
          items: {
            select: {
              id: true,
              variantId: true,
              itemName: true,
              description: true,
              unit: true,
              quantity: true,
              unitRate: true,
              taxRate: true,
              taxableValue: true,
              totalAmount: true,
              variant: {
                select: {
                  name: true,
                  product: { select: { name: true, hsnCode: true } },
                },
              },
            },
          },
        },
      });
    }
    if (!doc) throw new NotFoundException(`${documentType} not found`);

    // Single chain query when chainId is present; fallback to link walk for legacy rows
    if (doc.chainId && typeof this.prisma.purchaseRequest?.findFirst === 'function') {
      const conversionTrail = await this.getChain(user, doc.chainId);
      return { business, documentType, document: doc, conversionTrail };
    }

    // Build upstream/downstream conversion trail (PR -> PO -> GRN -> Invoice)
    const conversionTrail: {
      purchaseRequest?: { id: string; requestNumber: string; requestDate: Date; status: string } | null;
      purchaseOrder?: { id: string; orderNumber: string; orderDate: Date; status: string; grandTotal: any } | null;
      grns: Array<{ id: string; grnNumber: string; grnDate: Date; status: string; grandTotal: any; purchaseOrderId?: string | null }>;
      invoices: Array<{ id: string; invoiceNumber: string; invoiceDate: Date; status: string; grandTotal: any }>;
    } = { grns: [], invoices: [] };

    let poId: string | null =
      documentType === 'PO' ? doc.id : doc.purchaseOrderId || null;

    if (documentType === 'INVOICE' && !poId && doc.id) {
      const invLinks = await this.prisma.purchaseInvoiceGrn.findMany({
        where: { purchaseInvoiceId: doc.id },
        include: {
          grn: {
            select: { id: true, grnNumber: true, grnDate: true, status: true, grandTotal: true, purchaseOrderId: true },
          },
        },
      });
      conversionTrail.grns = invLinks.map((l) => l.grn).filter(Boolean);
      poId = conversionTrail.grns.find((g: any) => g.purchaseOrderId)?.purchaseOrderId || null;
    } else if (documentType === 'GRN') {
      conversionTrail.grns = [
        { id: doc.id, grnNumber: doc.grnNumber, grnDate: doc.grnDate, status: doc.status, grandTotal: doc.grandTotal },
      ];
      const invLinks = await this.prisma.purchaseInvoiceGrn.findMany({
        where: { grnId: doc.id },
        include: {
          purchaseInvoice: {
            select: { id: true, invoiceNumber: true, invoiceDate: true, status: true, grandTotal: true },
          },
        },
      });
      conversionTrail.invoices = invLinks.map((l) => l.purchaseInvoice).filter(Boolean);
    }

    if (poId) {
      const po = await this.prisma.purchaseOrder.findFirst({
        where: { id: poId, businessId: user.businessId },
        select: { id: true, orderNumber: true, orderDate: true, status: true, grandTotal: true, purchaseRequestId: true },
      });
      if (po) {
        conversionTrail.purchaseOrder = {
          id: po.id,
          orderNumber: po.orderNumber,
          orderDate: po.orderDate,
          status: po.status,
          grandTotal: po.grandTotal,
        };
        if (po.purchaseRequestId) {
          conversionTrail.purchaseRequest = await this.prisma.purchaseRequest.findFirst({
            where: { id: po.purchaseRequestId, businessId: user.businessId },
            select: { id: true, requestNumber: true, requestDate: true, status: true },
          });
        }
        if (documentType === 'PO') {
          conversionTrail.grns = this.prisma.grn?.findMany
            ? await this.prisma.grn.findMany({
                where: { purchaseOrderId: po.id, isDeleted: false },
                select: { id: true, grnNumber: true, grnDate: true, status: true, grandTotal: true },
              })
            : [];
          conversionTrail.invoices = this.prisma.purchaseInvoice?.findMany
            ? await this.prisma.purchaseInvoice.findMany({
                where: { purchaseOrderId: po.id, isDeleted: false },
                select: { id: true, invoiceNumber: true, invoiceDate: true, status: true, grandTotal: true },
              })
            : [];
        }
      }
    }

    if (documentType === 'INVOICE') {
      conversionTrail.invoices = [
        { id: doc.id, invoiceNumber: doc.invoiceNumber, invoiceDate: doc.invoiceDate, status: doc.status, grandTotal: doc.grandTotal },
      ];
    }

    return { business, documentType, document: doc, conversionTrail };
  }

  /**
   * Single query returning the full procurement chain (PR, all POs, all GRNs, all Invoices)
   * sharing a common chainId.
   */
  async getChain(user: any, chainId: string) {
    const bf = this.branchWhere(user);
    const [purchaseRequest, purchaseOrders, grns, invoices] = await Promise.all([
      this.prisma.purchaseRequest.findFirst({
        where: { chainId, businessId: user.businessId, ...bf, isDeleted: false },
        select: { id: true, chainId: true, requestNumber: true, docNo: true, requestDate: true, status: true },
      }),
      this.prisma.purchaseOrder.findMany({
        where: { chainId, businessId: user.businessId, ...bf, isDeleted: false },
        select: {
          id: true,
          chainId: true,
          purchaseRequestId: true,
          orderNumber: true,
          docNo: true,
          orderDate: true,
          status: true,
          grandTotal: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.grn.findMany({
        where: { chainId, businessId: user.businessId, ...bf, isDeleted: false },
        select: {
          id: true,
          chainId: true,
          purchaseOrderId: true,
          grnNumber: true,
          docNo: true,
          grnDate: true,
          status: true,
          grandTotal: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: { chainId, businessId: user.businessId, isDeleted: false },
        select: {
          id: true,
          chainId: true,
          purchaseOrderId: true,
          grnId: true,
          invoiceNumber: true,
          docNo: true,
          invoiceDate: true,
          status: true,
          grandTotal: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return {
      chainId,
      purchaseRequest: purchaseRequest || null,
      purchaseOrders,
      purchaseOrder: purchaseOrders[0] || null,
      grns,
      invoices,
    };
  }
}
