import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { AccountingService } from '../../accounting/accounting.service';
import { PurchaseCoreService } from './purchase-core.service';
import {
  CreatePurchaseDebitNoteDto,
  CreateSupplierCreditNoteDto,
  SettlePurchaseAdjustmentDto,
} from '../dto/purchase-adjustment.dto';
import { PaymentMode, roundQuantity } from '@nirvagam/shared';

const roundMoney = (v: number) =>
  Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

@Injectable()
export class PurchaseAdjustmentsService {
  constructor(
    private prisma: PrismaService,
    private core: PurchaseCoreService,
    private accounting: AccountingService,
  ) {}

  async getInvoiceAdjustmentSummary(user: any, invoiceId: string) {
    const invoice = await this.prisma.purchaseInvoice.findFirst({
      where: {
        id: invoiceId,
        businessId: user.businessId,
        ...this.core.branchFilter(user),
        isDeleted: false,
      },
      include: {
        supplier: true,
        branch: true,
        items: {
          include: {
            variant: { include: { product: { include: { unit: true } } } },
          },
        },
        returns: {
          where: { isDeleted: false },
          include: { items: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Purchase invoice not found');
    }

    const activeAdjustments = (invoice.returns || []).filter(
      (r: any) => r.status !== 'CANCELLED',
    );
    const returnedQtyByItemId = new Map<string, number>();
    const returnedQtyByVariantId = new Map<string, number>();

    for (const adj of activeAdjustments) {
      if (adj.noteType !== 'PURCHASE_DEBIT_NOTE') continue;
      for (const item of adj.items || []) {
        if (item.invoiceItemId) {
          returnedQtyByItemId.set(
            item.invoiceItemId,
            roundQuantity(
              (returnedQtyByItemId.get(item.invoiceItemId) || 0) +
                Number(item.quantity || 0),
            ),
          );
        }
        if (item.variantId) {
          returnedQtyByVariantId.set(
            item.variantId,
            roundQuantity(
              (returnedQtyByVariantId.get(item.variantId) || 0) +
                Number(item.quantity || 0),
            ),
          );
        }
      }
    }

    const previouslyAdjustedAmount = roundMoney(
      activeAdjustments.reduce(
        (sum: number, adj: any) => sum + Number(adj.grandTotal || 0),
        0,
      ),
    );
    const originalTotal = roundMoney(Number(invoice.grandTotal || 0));
    const remainingAdjustableAmount = roundMoney(
      Math.max(0, originalTotal - previouslyAdjustedAmount),
    );

    const openSupplierInvoices = await this.prisma.purchaseInvoice.findMany({
      where: {
        businessId: user.businessId,
        supplierId: invoice.supplierId,
        isDeleted: false,
        status: { in: ['APPROVED', 'PARTIALLY_PAID'] },
      },
      select: {
        id: true,
        invoiceNumber: true,
        supplierBillNumber: true,
        invoiceDate: true,
        grandTotal: true,
        paidAmount: true,
        balanceAmount: true,
      },
    });

    const supplierOutstanding = roundMoney(
      openSupplierInvoices.reduce(
        (s, inv) => s + Number(inv.balanceAmount || 0),
        0,
      ) + Number(invoice.supplier?.openingBalance || 0),
    );

    const lines = (invoice.items || []).map((item: any) => {
      const originalQty = roundQuantity(Number(item.quantity || 0));
      const prevReturned = roundQuantity(
        item.id
          ? returnedQtyByItemId.get(item.id) || 0
          : item.variantId
            ? returnedQtyByVariantId.get(item.variantId) || 0
            : 0,
      );
      return {
        id: item.id,
        variantId: item.variantId,
        itemName:
          item.itemName ||
          item.variant?.product?.name ||
          item.description ||
          'Item',
        sku: item.variant?.sku || '',
        hsnCode: item.hsnCode || item.variant?.product?.hsnCode || '',
        unit: item.unit || item.variant?.product?.unit?.symbol || 'PCS',
        originalQty,
        previouslyReturnedQty: prevReturned,
        availableReturnQty: roundQuantity(Math.max(0, originalQty - prevReturned)),
        unitRate: roundMoney(Number(item.unitRate || 0)),
        discountAmount: roundMoney(Number(item.discountAmount || 0)),
        taxRate: Number(item.taxRate || 0),
        taxableValue: roundMoney(Number(item.taxableValue || 0)),
        cgstAmount: roundMoney(Number(item.cgstAmount || 0)),
        sgstAmount: roundMoney(Number(item.sgstAmount || 0)),
        igstAmount: roundMoney(Number(item.igstAmount || 0)),
        landedCost: Number(item.landedCost || item.unitRate || 0),
        totalAmount: roundMoney(Number(item.totalAmount || 0)),
      };
    });

    return {
      originalInvoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        supplierBillNumber: invoice.supplierBillNumber,
        invoiceDate: invoice.invoiceDate,
        status: invoice.status,
        isInterState: Number(invoice.igstAmount || 0) > 0,
        taxableAmount: roundMoney(Number(invoice.taxableAmount || 0)),
        cgstAmount: roundMoney(Number(invoice.cgstAmount || 0)),
        sgstAmount: roundMoney(Number(invoice.sgstAmount || 0)),
        igstAmount: roundMoney(Number(invoice.igstAmount || 0)),
        totalTax: roundMoney(Number(invoice.totalTax || 0)),
        grandTotal: originalTotal,
        paidAmount: roundMoney(Number(invoice.paidAmount || 0)),
        balanceAmount: roundMoney(Number(invoice.balanceAmount || 0)),
        supplier: invoice.supplier,
        branchId: invoice.branchId,
      },
      previouslyAdjustedAmount,
      remainingAdjustableAmount,
      supplierOutstanding,
      openSupplierInvoices: openSupplierInvoices.filter(
        (inv) => Number(inv.balanceAmount || 0) > 0.005,
      ),
      lines,
      adjustments: (invoice.returns || []).map((adj: any) => ({
        id: adj.id,
        returnNumber: adj.returnNumber,
        noteType: adj.noteType,
        returnDate: adj.returnDate,
        status: adj.status,
        reasonCode: adj.reasonCode || adj.reason,
        grandTotal: roundMoney(Number(adj.grandTotal || 0)),
        settlementMethod: adj.settlementMethod,
        settlementStatus: adj.settlementStatus,
        settledAmount: roundMoney(Number(adj.settledAmount || 0)),
        gstAdjustmentEligible: adj.gstAdjustmentEligible,
      })),
    };
  }

  async listAdjustments(user: any, query: { noteType?: string; purchaseInvoiceId?: string }) {
    return this.prisma.purchaseReturn.findMany({
      where: {
        businessId: user.businessId,
        ...this.core.branchFilter(user),
        isDeleted: false,
        ...(query.noteType ? { noteType: query.noteType } : {}),
        ...(query.purchaseInvoiceId ? { purchaseInvoiceId: query.purchaseInvoiceId } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, companyName: true } },
        purchaseInvoice: { select: { id: true, invoiceNumber: true, supplierBillNumber: true } },
        items: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getAdjustment(user: any, id: string) {
    const doc = await this.prisma.purchaseReturn.findFirst({
      where: { id, businessId: user.businessId, ...this.core.branchFilter(user), isDeleted: false },
      include: {
        supplier: true,
        branch: true,
        purchaseInvoice: true,
        items: { include: { variant: { include: { product: true } } } },
      },
    });
    if (!doc) throw new NotFoundException('Purchase adjustment not found');
    return doc;
  }

  async createDebitNote(user: any, dto: CreatePurchaseDebitNoteDto) {
    const created = await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.purchaseInvoice.findFirst({
        where: {
          id: dto.purchaseInvoiceId,
          businessId: user.businessId,
          ...this.core.branchFilter(user),
          isDeleted: false,
          status: { in: ['APPROVED', 'PARTIALLY_PAID', 'PAID'] },
        },
        include: { items: true, supplier: true },
      });
      if (!invoice) {
        throw new NotFoundException(
          'Posted purchase invoice not found or is cancelled/draft',
        );
      }
      if (!dto.items?.length) {
        throw new BadRequestException('At least one return/adjustment item is required');
      }

      const activeAdjustments = await tx.purchaseReturn.findMany({
        where: {
          purchaseInvoiceId: invoice.id,
          isDeleted: false,
          status: { not: 'CANCELLED' },
        },
        include: { items: true },
      });
      const prevReturnedByItem = new Map<string, number>();
      const prevAdjustedTotal = activeAdjustments.reduce(
        (s: number, a: any) => s + Number(a.grandTotal || 0),
        0,
      );
      for (const adj of activeAdjustments) {
        if (adj.noteType !== 'PURCHASE_DEBIT_NOTE') continue;
        for (const it of adj.items || []) {
          const key = it.invoiceItemId || it.variantId;
          if (key) {
            prevReturnedByItem.set(
              key,
              roundQuantity((prevReturnedByItem.get(key) || 0) + Number(it.quantity || 0)),
            );
          }
        }
      }

      const isInterState = Number(invoice.igstAmount || 0) > 0;
      const gstEligible = dto.gstAdjustmentEligible !== false;

      let totalTaxable = 0;
      let totalCgst = 0;
      let totalSgst = 0;
      let totalIgst = 0;

      const sourceItems: any[] = invoice.items || [];
      const itemsData = dto.items.map((line) => {
        const sourceItem = sourceItems.find(
          (it: any) =>
            (line.invoiceItemId && it.id === line.invoiceItemId) ||
            (line.variantId && it.variantId === line.variantId),
        );
        if (!sourceItem) {
          throw new BadRequestException('Adjustment item does not belong to original purchase invoice');
        }
        const key = sourceItem.id || sourceItem.variantId || '';
        const avail = roundQuantity(
          Number(sourceItem.quantity) - (prevReturnedByItem.get(key) || 0),
        );
        if (line.quantity > avail + 0.0005) {
          throw new BadRequestException(
            `Return quantity (${line.quantity}) exceeds available quantity (${avail}) for ${sourceItem.itemName || 'item'}`,
          );
        }
        prevReturnedByItem.set(key, roundQuantity((prevReturnedByItem.get(key) || 0) + line.quantity));

        const disc = roundMoney(Number(line.discountAmount || 0));
        const taxable = roundMoney(Math.max(0, line.quantity * line.unitRate - disc));
        const rate = gstEligible ? Number(line.taxRate ?? sourceItem.taxRate ?? 0) : 0;
        const cgst = isInterState ? 0 : roundMoney((taxable * (rate / 2)) / 100);
        const sgst = isInterState ? 0 : roundMoney((taxable * (rate / 2)) / 100);
        const igst = isInterState ? roundMoney((taxable * rate) / 100) : 0;
        const lineTotal = roundMoney(taxable + cgst + sgst + igst);

        totalTaxable = roundMoney(totalTaxable + taxable);
        totalCgst = roundMoney(totalCgst + cgst);
        totalSgst = roundMoney(totalSgst + sgst);
        totalIgst = roundMoney(totalIgst + igst);

        return {
          variantId: line.variantId || sourceItem.variantId,
          invoiceItemId: sourceItem.id,
          itemName: line.itemName || sourceItem.itemName,
          unit: line.unit || sourceItem.unit || 'PCS',
          hsnCode: line.hsnCode || sourceItem.hsnCode || undefined,
          description: line.description,
          quantity: line.quantity.toFixed(3),
          unitRate: line.unitRate.toFixed(4),
          discountAmount: disc.toFixed(2),
          taxableValue: taxable.toFixed(2),
          taxRate: rate.toFixed(2),
          cgstAmount: cgst.toFixed(2),
          sgstAmount: sgst.toFixed(2),
          igstAmount: igst.toFixed(2),
          landedCost: Number(sourceItem.landedCost || line.unitRate).toFixed(4),
          totalAmount: lineTotal.toFixed(2),
        };
      });

      const totalTax = roundMoney(totalCgst + totalSgst + totalIgst);
      const grandTotal = roundMoney(totalTaxable + totalTax);
      const remainingAdjustable = roundMoney(
        Math.max(0, Number(invoice.grandTotal) - prevAdjustedTotal),
      );
      if (grandTotal > remainingAdjustable + 0.01) {
        throw new BadRequestException(
          `Debit note total (${grandTotal.toFixed(2)}) exceeds remaining adjustable invoice amount (${remainingAdjustable.toFixed(2)})`,
        );
      }

      const returnNumber = await this.nextReturnNumber(
        tx,
        user.businessId,
        invoice.branchId,
        'PDN-',
      );

      return tx.purchaseReturn.create({
        data: {
          businessId: user.businessId,
          branchId: invoice.branchId,
          supplierId: invoice.supplierId,
          purchaseInvoiceId: invoice.id,
          returnNumber,
          returnDate: dto.returnDate ? new Date(dto.returnDate) : new Date(),
          noteType: 'PURCHASE_DEBIT_NOTE',
          status: 'DRAFT',
          reason: dto.reasonCode,
          reasonCode: dto.reasonCode,
          referenceNumber: dto.referenceNumber,
          remarks: dto.remarks,
          physicalReturn: Boolean(dto.physicalReturn),
          returnWarehouseId: dto.returnWarehouseId || invoice.branchId,
          dispatchDate: dto.dispatchDate ? new Date(dto.dispatchDate) : undefined,
          transporterDetails: dto.transporterDetails,
          gstAdjustmentEligible: gstEligible,
          taxableAmount: totalTaxable.toFixed(2),
          cgstAmount: totalCgst.toFixed(2),
          sgstAmount: totalSgst.toFixed(2),
          igstAmount: totalIgst.toFixed(2),
          totalTax: totalTax.toFixed(2),
          grandTotal: grandTotal.toFixed(2),
          createdById: user.id,
          items: { create: itemsData },
        },
        include: { items: true, supplier: true, purchaseInvoice: true },
      });
    });

    if (dto.postImmediately) {
      return this.postAdjustment(user, created.id);
    }
    return created;
  }

  async createSupplierCreditNote(user: any, dto: CreateSupplierCreditNoteDto) {
    const created = await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.purchaseInvoice.findFirst({
        where: {
          id: dto.purchaseInvoiceId,
          businessId: user.businessId,
          ...this.core.branchFilter(user),
          isDeleted: false,
          status: { in: ['APPROVED', 'PARTIALLY_PAID', 'PAID'] },
        },
        include: { supplier: true },
      });
      if (!invoice) {
        throw new NotFoundException(
          'Posted purchase invoice not found or is cancelled/draft',
        );
      }

      const gstEligible = dto.gstAdjustmentEligible !== false;
      const taxable = roundMoney(dto.taxableAmount);
      const cgst = gstEligible ? roundMoney(Number(dto.cgstAmount || 0)) : 0;
      const sgst = gstEligible ? roundMoney(Number(dto.sgstAmount || 0)) : 0;
      const igst = gstEligible ? roundMoney(Number(dto.igstAmount || 0)) : 0;
      const totalTax = roundMoney(cgst + sgst + igst);
      const grandTotal = roundMoney(taxable + totalTax);

      const returnNumber = await this.nextReturnNumber(
        tx,
        user.businessId,
        invoice.branchId,
        'SCN-',
      );

      return tx.purchaseReturn.create({
        data: {
          businessId: user.businessId,
          branchId: invoice.branchId,
          supplierId: invoice.supplierId,
          purchaseInvoiceId: invoice.id,
          returnNumber,
          returnDate: new Date(dto.supplierNoteDate),
          noteType: 'SUPPLIER_CREDIT_NOTE',
          status: 'DRAFT',
          reason: dto.reasonCode,
          reasonCode: dto.reasonCode,
          supplierNoteNumber: dto.supplierNoteNumber,
          supplierNoteDate: new Date(dto.supplierNoteDate),
          attachmentUrl: dto.attachmentUrl,
          settlementMethod: dto.settlementMethod || 'ADJUST_OUTSTANDING',
          remarks: dto.remarks,
          physicalReturn: false,
          gstAdjustmentEligible: gstEligible,
          taxableAmount: taxable.toFixed(2),
          cgstAmount: cgst.toFixed(2),
          sgstAmount: sgst.toFixed(2),
          igstAmount: igst.toFixed(2),
          totalTax: totalTax.toFixed(2),
          grandTotal: grandTotal.toFixed(2),
          createdById: user.id,
        },
        include: { supplier: true, purchaseInvoice: true },
      });
    });

    if (dto.postImmediately) {
      return this.postAdjustment(user, created.id);
    }
    return created;
  }

  async postAdjustment(user: any, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const doc = await tx.purchaseReturn.findFirst({
        where: { id, businessId: user.businessId, ...this.core.branchFilter(user), isDeleted: false },
        include: { items: true, supplier: true, purchaseInvoice: true },
      });
      if (!doc) throw new NotFoundException('Purchase adjustment not found');
      if (doc.status === 'POSTED') return doc;
      if (doc.status !== 'DRAFT') {
        throw new BadRequestException('Only draft adjustments can be posted');
      }

      const settings = await this.core.getSettings(user.businessId, tx);

      // Physical stock reduction for Purchase Debit Note returns
      if (doc.noteType === 'PURCHASE_DEBIT_NOTE' && doc.physicalReturn) {
        const warehouseId = doc.returnWarehouseId || doc.branchId;
        for (const item of doc.items || []) {
          if (!item.variantId) continue;
          await this.core.applyStockOut(tx, {
            branchId: warehouseId,
            variantId: item.variantId,
            quantity: Number(item.quantity),
            unitCost: Number(item.landedCost || item.unitRate),
            costingMethod: settings.costingMethod,
            blockOnInsufficient: settings.blockReturnOnInsufficientStock,
            movementType: 'RETURN_OUT_DEBIT_NOTE',
            referenceId: doc.id,
            referenceDocumentType: 'PURCHASE_DEBIT_NOTE',
            idempotencyKey: `PR:${doc.id}:${item.id}:OUT`,
            performedById: user.id,
            notes: `Returned via ${doc.returnNumber}`,
          });
        }
      }

      const apAcc = await this.accounting.resolveSystemAccount(
        tx,
        user.businessId,
        'AP_CONTROL',
        '2010',
      );
      const adjAccKey =
        doc.noteType === 'SUPPLIER_CREDIT_NOTE'
          ? 'PURCHASE_DISCOUNT'
          : doc.physicalReturn
            ? 'INVENTORY'
            : 'PURCHASE_RETURN';
      const adjAccCode =
        adjAccKey === 'PURCHASE_DISCOUNT'
          ? '5040'
          : adjAccKey === 'INVENTORY'
            ? '1020'
            : '5030';
      const adjAcc = await this.accounting.resolveSystemAccount(
        tx,
        user.businessId,
        adjAccKey,
        adjAccCode,
      );

      const lines: Array<{
        accountId: string;
        debit: number;
        credit: number;
        notes?: string;
        partyType?: string;
        partyId?: string;
        purchaseInvoiceId?: string;
      }> = [
        {
          accountId: apAcc.id,
          debit: Number(doc.grandTotal),
          credit: 0,
          partyType: 'SUPPLIER',
          partyId: doc.supplierId,
          purchaseInvoiceId: doc.purchaseInvoiceId,
          notes: `${doc.noteType === 'SUPPLIER_CREDIT_NOTE' ? 'Supplier Credit Note' : 'Purchase Debit Note'} ${doc.returnNumber}`,
        },
        {
          accountId: adjAcc.id,
          debit: 0,
          credit: Number(doc.taxableAmount),
          purchaseInvoiceId: doc.purchaseInvoiceId,
          notes: `${doc.reasonCode || 'Adjustment'} (${doc.returnNumber})`,
        },
      ];

      if (doc.gstAdjustmentEligible) {
        if (Number(doc.cgstAmount) > 0) {
          const cgstAcc = await this.accounting.resolveSystemAccount(
            tx,
            user.businessId,
            'INPUT_CGST',
            '1051',
          );
          lines.push({
            accountId: cgstAcc.id,
            debit: 0,
            credit: Number(doc.cgstAmount),
            purchaseInvoiceId: doc.purchaseInvoiceId,
            notes: `Input CGST reversal (${doc.returnNumber})`,
          });
        }
        if (Number(doc.sgstAmount) > 0) {
          const sgstAcc = await this.accounting.resolveSystemAccount(
            tx,
            user.businessId,
            'INPUT_SGST',
            '1052',
          );
          lines.push({
            accountId: sgstAcc.id,
            debit: 0,
            credit: Number(doc.sgstAmount),
            purchaseInvoiceId: doc.purchaseInvoiceId,
            notes: `Input SGST reversal (${doc.returnNumber})`,
          });
        }
        if (Number(doc.igstAmount) > 0) {
          const igstAcc = await this.accounting.resolveSystemAccount(
            tx,
            user.businessId,
            'INPUT_IGST',
            '1053',
          );
          lines.push({
            accountId: igstAcc.id,
            debit: 0,
            credit: Number(doc.igstAmount),
            purchaseInvoiceId: doc.purchaseInvoiceId,
            notes: `Input IGST reversal (${doc.returnNumber})`,
          });
        }
      }

      const journal = await this.core.createBalancedJournal(tx, {
        businessId: user.businessId,
        entryNumber: `JRN-${doc.returnNumber}`,
        date: doc.returnDate,
        branchId: doc.branchId,
        narration: `${doc.noteType === 'SUPPLIER_CREDIT_NOTE' ? 'Supplier Credit Note' : 'Purchase Debit Note'} ${doc.returnNumber} against ${doc.purchaseInvoice?.invoiceNumber || doc.purchaseInvoiceId}`,
        reference: doc.supplierNoteNumber || doc.returnNumber,
        sourceType: doc.noteType,
        sourceId: doc.id,
        purchaseInvoiceId: doc.purchaseInvoiceId,
        idempotencyKey: `PR:${doc.id}:POST`,
        lines,
      });

      return tx.purchaseReturn.update({
        where: { id: doc.id },
        data: {
          status: 'POSTED',
          postedAt: new Date(),
          journalEntryId: journal.id,
          updatedById: user.id,
          version: { increment: 1 },
        },
        include: { items: true, supplier: true, purchaseInvoice: true },
      });
    });
  }

  async settleAdjustment(user: any, id: string, dto: SettlePurchaseAdjustmentDto) {
    return this.prisma.$transaction(async (tx) => {
      const doc = await tx.purchaseReturn.findFirst({
        where: { id, businessId: user.businessId, ...this.core.branchFilter(user), isDeleted: false },
        include: { supplier: true },
      });
      if (!doc) throw new NotFoundException('Purchase adjustment not found');
      if (doc.status !== 'POSTED') {
        throw new BadRequestException('Only posted adjustments can be settled');
      }

      const total = roundMoney(Number(doc.grandTotal || 0));
      const alreadySettled = roundMoney(Number(doc.settledAmount || 0));
      const available = roundMoney(Math.max(0, total - alreadySettled));
      const amount = roundMoney(Number(dto.amount || 0));
      if (amount <= 0 || amount > available + 0.005) {
        throw new BadRequestException(
          `Settlement amount (${amount.toFixed(2)}) exceeds available credit (${available.toFixed(2)})`,
        );
      }

      if (dto.settlementMethod === 'ADJUST_OUTSTANDING') {
        const targetId = dto.allocateToInvoiceId || doc.purchaseInvoiceId;
        const targetInv = await tx.purchaseInvoice.findFirst({
          where: {
            id: targetId,
            businessId: user.businessId,
            supplierId: doc.supplierId,
            isDeleted: false,
            status: { in: ['APPROVED', 'PARTIALLY_PAID'] },
          },
        });
        if (!targetInv) {
          throw new NotFoundException('Target purchase invoice not found or already paid');
        }
        const bal = roundMoney(Number(targetInv.balanceAmount || 0));
        if (amount > bal + 0.005) {
          throw new BadRequestException(
            `Allocation (${amount.toFixed(2)}) exceeds invoice balance (${bal.toFixed(2)})`,
          );
        }
        const nextPaid = roundMoney(Number(targetInv.paidAmount || 0) + amount);
        const nextBal = roundMoney(Math.max(0, bal - amount));
        await tx.purchaseInvoice.update({
          where: { id: targetInv.id },
          data: {
            paidAmount: nextPaid.toFixed(2),
            balanceAmount: nextBal.toFixed(2),
            status: nextBal <= 0.005 ? 'PAID' : 'PARTIALLY_PAID',
          },
        });
      } else if (
        dto.settlementMethod === 'CASH_REFUND' ||
        dto.settlementMethod === 'BANK_REFUND'
      ) {
        const isCash = dto.settlementMethod === 'CASH_REFUND';
        const apAcc = await this.accounting.resolveSystemAccount(
          tx,
          user.businessId,
          'AP_CONTROL',
          '2010',
        );
        const settleAcc = dto.accountId
          ? await tx.chartOfAccount.findFirst({
              where: { id: dto.accountId, businessId: user.businessId, isActive: true },
            })
          : await this.accounting.resolveSettlementAccount(
              tx,
              user.businessId,
              isCash ? PaymentMode.CASH : PaymentMode.BANK_TRANSFER,
            );
        if (!settleAcc) {
          throw new BadRequestException('Selected refund account was not found');
        }
        const refundDate = dto.settlementDate
          ? new Date(dto.settlementDate)
          : new Date();
        await this.core.createBalancedJournal(tx, {
          businessId: user.businessId,
          entryNumber: `JRN-PREF-${doc.returnNumber}-${Date.now().toString().slice(-4)}`,
          date: refundDate,
          branchId: doc.branchId,
          narration: `Supplier refund received for ${doc.returnNumber}`,
          reference: dto.reference || doc.returnNumber,
          sourceType: 'SUPPLIER_REFUND',
          sourceId: doc.id,
          purchaseInvoiceId: doc.purchaseInvoiceId,
          idempotencyKey: `PR:${doc.id}:REFUND:${alreadySettled}:${amount}`,
          lines: [
            {
              accountId: settleAcc.id,
              debit: amount,
              credit: 0,
              notes: dto.reference || `Refund received via ${isCash ? 'Cash' : 'Bank'}`,
            },
            {
              accountId: apAcc.id,
              debit: 0,
              credit: amount,
              partyType: 'SUPPLIER',
              partyId: doc.supplierId,
              purchaseInvoiceId: doc.purchaseInvoiceId,
              notes: `Refund from ${doc.supplier?.name || 'Supplier'}`,
            },
          ],
        });
      }

      const nextSettled = roundMoney(alreadySettled + amount);
      const nextStatus =
        dto.settlementMethod === 'CREDIT_BALANCE'
          ? 'UNAPPLIED'
          : nextSettled >= total - 0.005
            ? 'SETTLED'
            : 'PARTIAL';

      return tx.purchaseReturn.update({
        where: { id: doc.id },
        data: {
          settlementMethod: dto.settlementMethod,
          settledAmount: nextSettled.toFixed(2),
          settlementStatus: nextStatus,
          updatedById: user.id,
          version: { increment: 1 },
        },
      });
    });
  }

  async cancelAdjustment(user: any, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const doc = await tx.purchaseReturn.findFirst({
        where: { id, businessId: user.businessId, ...this.core.branchFilter(user), isDeleted: false },
        include: { items: true },
      });
      if (!doc) throw new NotFoundException('Purchase adjustment not found');
      if (doc.status === 'CANCELLED') {
        throw new BadRequestException('Adjustment is already cancelled');
      }
      if (Number(doc.settledAmount || 0) > 0) {
        throw new BadRequestException(
          'Reverse settlements before cancelling this adjustment',
        );
      }

      if (doc.status === 'POSTED' && doc.journalEntryId) {
        await this.core.reverseJournal(
          tx,
          user.businessId,
          doc.journalEntryId,
          `REV-${doc.returnNumber}`,
          reason,
        );
      }

      if (
        doc.status === 'POSTED' &&
        doc.noteType === 'PURCHASE_DEBIT_NOTE' &&
        doc.physicalReturn
      ) {
        const warehouseId = doc.returnWarehouseId || doc.branchId;
        for (const item of doc.items || []) {
          if (!item.variantId) continue;
          await tx.stockBalance.updateMany({
            where: { branchId: warehouseId, variantId: item.variantId },
            data: { quantity: { increment: Number(item.quantity) } },
          });
          await tx.stockMovement.create({
            data: {
              branchId: warehouseId,
              variantId: item.variantId,
              type: 'ADJUSTMENT_ADD',
              quantity: Number(item.quantity),
              unitCost: Number(item.landedCost || item.unitRate),
              totalCost: roundMoney(
                Number(item.quantity) * Number(item.landedCost || item.unitRate),
              ),
              referenceId: doc.id,
              notes: `Cancelled ${doc.returnNumber}: ${reason}`,
            },
          });
        }
      }

      return tx.purchaseReturn.update({
        where: { id: doc.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: reason,
          updatedById: user.id,
          version: { increment: 1 },
        },
      });
    });
  }

  async reversePostedInvoice(user: any, invoiceId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.purchaseInvoice.findFirst({
        where: { id: invoiceId, businessId: user.businessId, ...this.core.branchFilter(user), isDeleted: false },
        include: { items: true, paymentAllocations: true },
      });
      if (!invoice) throw new NotFoundException('Purchase invoice not found');
      if (invoice.status === 'CANCELLED') {
        throw new BadRequestException('Purchase invoice is already cancelled/reversed');
      }
      if (!['APPROVED', 'PARTIALLY_PAID', 'PAID'].includes(invoice.status)) {
        throw new BadRequestException('Only posted purchase invoices can be reversed');
      }
      if ((invoice.paymentAllocations?.length || 0) > 0 || Number(invoice.paidAmount || 0) > 0) {
        throw new BadRequestException(
          'Reverse supplier payments before reversing this purchase invoice',
        );
      }
      const adjCount = await tx.purchaseReturn.count({
        where: { purchaseInvoiceId: invoice.id, status: { not: 'CANCELLED' }, isDeleted: false },
      });
      if (adjCount > 0) {
        throw new BadRequestException(
          'Cancel active Debit Notes / Supplier Credit Notes before reversing this invoice',
        );
      }

      const settings = await this.core.getSettings(user.businessId, tx);
      if (invoice.mode === 'DIRECT') {
        for (const item of invoice.items) {
          if (item.variantId) {
            await this.core.applyStockOut(tx, {
              branchId: invoice.branchId,
              variantId: item.variantId,
              quantity: Number(item.quantity),
              unitCost: Number(item.landedCost),
              costingMethod: settings.costingMethod,
              blockOnInsufficient: settings.blockReturnOnInsufficientStock,
              movementType: 'ADJUSTMENT_SUB',
              referenceId: invoice.id,
              referenceDocumentType: 'PURCHASE_INVOICE_REVERSE',
              idempotencyKey: `INVOICE:${invoice.id}:${item.id}:REVERSE`,
              performedById: user.id,
              notes: reason,
            });
          }
        }
      } else if (invoice.mode === 'AGAINST_PO_GRN') {
        for (const item of invoice.items) {
          if (item.grnItemId) {
            const gi = await tx.grnItem.findUnique({ where: { id: item.grnItemId } });
            if (gi) {
              await tx.grnItem.update({
                where: { id: gi.id },
                data: {
                  invoicedQuantity: Math.max(
                    0,
                    Number(gi.invoicedQuantity) - Number(item.quantity),
                  ).toFixed(3),
                },
              });
            }
          }
          if (item.purchaseOrderItemId) {
            const poi = await tx.purchaseOrderItem.findUnique({
              where: { id: item.purchaseOrderItemId },
            });
            if (poi) {
              await tx.purchaseOrderItem.update({
                where: { id: poi.id },
                data: {
                  invoicedQuantity: Math.max(
                    0,
                    Number(poi.invoicedQuantity) - Number(item.quantity),
                  ).toFixed(3),
                },
              });
            }
          }
        }
      }

      if (invoice.journalEntryId) {
        await this.core.reverseJournal(
          tx,
          user.businessId,
          invoice.journalEntryId,
          `REV-${invoice.invoiceNumber}`,
          reason,
        );
      }

      return tx.purchaseInvoice.update({
        where: { id: invoice.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: reason,
          updatedById: user.id,
          version: { increment: 1 },
        },
      });
    });
  }

  private async nextReturnNumber(
    tx: any,
    businessId: string,
    branchId: string,
    prefix: string,
  ): Promise<string> {
    const count = await tx.purchaseReturn.count({ where: { businessId } });
    let seq = 1001 + count;
    let candidate = `${prefix}${seq}`;
    while (
      await tx.purchaseReturn.findFirst({
        where: { branchId, returnNumber: candidate },
        select: { id: true },
      })
    ) {
      seq += 1;
      candidate = `${prefix}${seq}`;
    }
    return candidate;
  }
}
