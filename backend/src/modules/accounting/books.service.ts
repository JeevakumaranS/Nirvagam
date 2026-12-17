import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceType, PaymentMode, PaymentStatus } from '@nirvagam/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from './accounting.service';

@Injectable()
export class BooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
  ) {}

  private async nextVoucherNumber(
    tx: any,
    businessId: string,
    branchId: string,
    documentType: string,
    prefix: string,
  ): Promise<string> {
    const seq = await tx.documentSequence.upsert({
      where: {
        businessId_branchId_documentType: {
          businessId,
          branchId,
          documentType,
        },
      },
      create: {
        businessId,
        branchId,
        documentType,
        prefix,
        padding: 4,
        nextNumber: 2,
      },
      update: {
        nextNumber: { increment: 1 },
      },
    });
    const num = seq.nextNumber - 1;
    let candidate = `${seq.prefix}${String(num).padStart(seq.padding, '0')}`;
    while (
      await tx.journalEntry.findFirst({
        where: { businessId, entryNumber: candidate },
        select: { id: true },
      })
    ) {
      const bump = await tx.documentSequence.update({
        where: { id: seq.id },
        data: { nextNumber: { increment: 1 } },
      });
      candidate = `${seq.prefix}${String(bump.nextNumber - 1).padStart(seq.padding, '0')}`;
    }
    return candidate;
  }

  private async resolveBranch(businessId: string, branchId?: string) {
    if (!branchId) {
      throw new BadRequestException('Active branch is required');
    }
    const branch = await this.prisma.branch.findFirst({
      where: {
        businessId,
        id: branchId,
        isActive: true,
      },
      include: { business: true },
    });
    if (!branch) {
      throw new BadRequestException('Active branch is required');
    }
    return branch;
  }

  /**
   * Older supplier payments could be posted as advances without a bill
   * allocation. Treat those credits as FIFO bill settlement in read/validation
   * paths so legacy data remains accurate while new payments require explicit
   * allocations.
   */
  private async legacyUnallocatedAppliedByBill(
    db: any,
    businessId: string,
    supplierId: string,
    branchId?: string,
  ): Promise<Map<string, number>> {
    const [bills, payments, orphanJournals] = await Promise.all([
      db.purchaseInvoice.findMany({
        where: {
          businessId,
          supplierId,
          ...(branchId ? { branchId } : {}),
          isDeleted: false,
          status: { notIn: ['DRAFT', 'CANCELLED', 'PAID'] },
          balanceAmount: { gt: 0 },
        },
        select: { id: true, balanceAmount: true, invoiceDate: true, invoiceNumber: true },
        orderBy: [{ invoiceDate: 'asc' }, { invoiceNumber: 'asc' }],
      }),
      db.purchasePayment.findMany({
        where: {
          businessId,
          supplierId,
          ...(branchId ? { branchId } : {}),
          status: 'POSTED',
          isDeleted: false,
        },
        select: {
          journalEntryId: true,
          amount: true,
          paymentDate: true,
          allocations: { select: { amount: true } },
        },
        orderBy: [{ paymentDate: 'asc' }],
      }),
      db.journalEntry.findMany({
        where: {
          businessId,
          OR: [
            { sourceType: { in: ['BOOKS_PAYMENT_SUPPLIER', 'SUPPLIER_PAYMENT'] } },
            { entryNumber: { startsWith: 'PAY-' } },
          ],
          status: 'POSTED',
          ...(branchId ? { branchId } : {}),
          lines: { some: { partyType: 'SUPPLIER', partyId: supplierId, debit: { gt: 0 } } },
        },
        select: {
          id: true,
          lines: { where: { partyType: 'SUPPLIER', partyId: supplierId, debit: { gt: 0 } }, select: { debit: true } },
          purchasePayments: { select: { id: true } },
        },
      }),
    ]);
    const paymentJournalIds = new Set((payments as any[]).map((payment) => payment.journalEntryId).filter(Boolean));
    let credit = (payments as any[]).reduce((sum: number, payment: any) => {
      const allocated = (payment.allocations || []).reduce((total: number, allocation: any) => total + Number(allocation.amount || 0), 0);
      return sum + Math.max(0, Number(payment.amount || 0) - allocated);
    }, 0);
    for (const journal of orphanJournals as any[]) {
      if (journal.purchasePayments?.length || paymentJournalIds.has(journal.id)) continue;
      credit += (journal.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
    }
    const applied = new Map<string, number>();
    for (const bill of bills) {
      if (credit <= 0.005) break;
      const amount = Math.min(credit, Number(bill.balanceAmount || 0));
      if (amount > 0) {
        applied.set(bill.id, Number(amount.toFixed(2)));
        credit = Number((credit - amount).toFixed(2));
      }
    }
    return applied;
  }

  async listReceipts(businessId: string, branchId: string | undefined, query: any = {}) {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    const search = String(query.search || '').trim();

    const entries = await this.prisma.journalEntry.findMany({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        OR: [
          // Include receipts created by Sales & Billing and POS.
          { sourceType: { in: ['BOOKS_RECEIPT_CUSTOMER', 'BOOKS_RECEIPT_INCOME', 'CUSTOMER_RECEIPT', 'SALES_INVOICE'] } },
          { entryNumber: { startsWith: 'RCT-' } },
        ],
        ...(from || to
          ? {
              date: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
        ...(search
          ? {
              AND: [
                {
                  OR: [
                    { entryNumber: { contains: search, mode: 'insensitive' } },
                    { narration: { contains: search, mode: 'insensitive' } },
                    { reference: { contains: search, mode: 'insensitive' } },
                  ],
                },
              ],
            }
          : {}),
      },
      include: {
        lines: {
          include: { account: { select: { id: true, code: true, name: true, isCash: true, isBank: true } } },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    const customerIds = Array.from(
      new Set(
        entries
          .flatMap((e) => e.lines)
          .filter((l) => l.partyType === 'CUSTOMER' && l.partyId)
          .map((l) => l.partyId as string),
      ),
    );
    const customers = customerIds.length
      ? await this.prisma.customer.findMany({
          where: { id: { in: customerIds } },
          select: { id: true, name: true },
        })
      : [];
    const customerMap = new Map(customers.map((c) => [c.id, c.name]));

    return entries
      .map((entry) => {
        const settlementLine = entry.lines.find((l) => (l.account?.isCash || l.account?.isBank) && Number(l.debit) > 0);
        const debitLine = settlementLine || entry.lines.find((l) => Number(l.debit) > 0);
        const creditLine = entry.lines.find((l) => Number(l.credit) > 0);
        const partyLine = entry.lines.find((l) => l.partyType === 'CUSTOMER' && l.partyId);
        const partyId = partyLine?.partyId || creditLine?.partyId || debitLine?.partyId || null;
        const amount = settlementLine
          ? Number(settlementLine.debit)
          : entry.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
        return {
          id: entry.id,
          sourceType: entry.sourceType,
          voucherNo: entry.entryNumber,
          date: entry.date,
          receiptType:
            entry.sourceType === 'BOOKS_RECEIPT_INCOME' ? 'OTHER_INCOME' : 'CUSTOMER_PAYMENT',
          partyId,
          partyName: partyId ? customerMap.get(partyId) || 'Customer' : creditLine?.account?.name || 'Other Income',
          accountId: debitLine?.accountId || null,
          accountName: debitLine?.account?.name || 'Cash / Bank',
          mode: debitLine?.account?.isCash ? 'CASH' : 'BANK',
          amount,
          status: entry.status,
          notes: entry.narration,
          reference: entry.reference,
          hasSettlement: Boolean(settlementLine),
        };
      })
      .filter((row) => {
        if (row.sourceType === 'SALES_INVOICE' && !row.hasSettlement) return false;
        if (query.customerId && row.partyId !== query.customerId) return false;
        if (query.mode && query.mode !== 'ALL' && row.mode !== query.mode) return false;
        return true;
      });
  }

  async createReceipt(
    businessId: string,
    branchId: string | undefined,
    userId: string,
    dto: {
      receiptType: 'CUSTOMER_PAYMENT' | 'OTHER_INCOME';
      date: string;
      amount: number;
      mode?: PaymentMode | 'BANK' | 'CASH' | 'UPI' | 'CARD' | 'CHEQUE';
      accountId: string;
      customerId?: string;
      incomeAccountId?: string;
      notes?: string;
      allocations?: Array<{ invoiceId: string; amount: number }>;
      idempotencyKey?: string;
    },
  ) {
    const amount = Number(dto.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const branch = await this.resolveBranch(businessId, branchId);
    const receiptDate = dto.date ? new Date(dto.date) : new Date();
    if (Number.isNaN(receiptDate.getTime())) throw new BadRequestException('A valid receipt date is required');

    const depositAccount = await this.prisma.chartOfAccount.findFirst({
      where: {
        ...(dto.accountId ? { id: dto.accountId } : { systemKey: 'CASH_DEFAULT' }),
        businessId,
        isActive: true,
        OR: [{ isCash: true }, { isBank: true }],
      },
    });
    if (!depositAccount) {
      throw new BadRequestException('Select an active Cash or Bank account');
    }
    const receiptMode: PaymentMode = dto.mode === 'CASH' ? PaymentMode.CASH : dto.mode === 'BANK' ? PaymentMode.BANK_TRANSFER : (dto.mode ? dto.mode as PaymentMode : (depositAccount.isCash ? PaymentMode.CASH : PaymentMode.BANK_TRANSFER));
    if (receiptMode === PaymentMode.CREDIT) throw new BadRequestException('Credit is not a valid receipt mode');
    if (receiptMode === PaymentMode.CASH && !depositAccount.isCash) throw new BadRequestException('Cash receipts must use a Cash account');
    if (receiptMode !== PaymentMode.CASH && !depositAccount.isBank) throw new BadRequestException('Non-cash receipts must use a Bank account');

    return this.prisma.$transaction(async (tx) => {
      if (dto.idempotencyKey) {
        const existing = await tx.journalEntry.findFirst({ where: { businessId, idempotencyKey: dto.idempotencyKey } });
        if (existing) return existing;
      }
      const voucherNo = await this.nextVoucherNumber(
        tx,
        businessId,
        branch.id,
        'BOOKS_RECEIPT',
        'RCT-',
      );

      if (dto.receiptType === 'CUSTOMER_PAYMENT') {
        if (!dto.customerId) {
          throw new BadRequestException('Customer is required for Customer Payment');
        }
        const customer = await tx.customer.findFirst({
          where: { id: dto.customerId, businessId },
        });
        if (!customer) throw new NotFoundException('Customer not found');

        const arAccount = await this.accounting.resolveSystemAccount(
          tx,
          businessId,
          'AR_CONTROL',
          '1030',
        );
        if (!arAccount) {
          throw new BadRequestException('Accounts Receivable account is not configured');
        }

        const journal = await this.accounting.createBalancedJournal(tx, {
          businessId,
          entryNumber: voucherNo,
          date: receiptDate,
          branchId: branch.id,
          narration: dto.notes?.trim() || `Receipt ${voucherNo} from ${customer.name}`,
          reference: voucherNo,
          sourceType: 'BOOKS_RECEIPT_CUSTOMER',
          idempotencyKey: dto.idempotencyKey,
          createdById: userId,
          lines: [
            {
              accountId: depositAccount.id,
              debit: amount,
              credit: 0,
              notes: `Received into ${depositAccount.name}`,
            },
            {
              accountId: arAccount.id,
              debit: 0,
              credit: amount,
              partyType: 'CUSTOMER',
              partyId: customer.id,
              notes: `Payment from ${customer.name}`,
            },
          ],
        });

        const payment = await tx.payment.create({
          data: {
            branchId: branch.id,
            type: 'CUSTOMER_RECEIPT',
            customerId: customer.id,
            mode: receiptMode,
            amount,
            paymentDate: receiptDate,
            reference: voucherNo,
            notes: dto.notes?.trim() || undefined,
            idempotencyKey: dto.idempotencyKey,
          },
        });

        const allocations = (dto.allocations || []).filter((a) => Number(a.amount) > 0);
        const totalAllocated = allocations.reduce((s, a) => s + Number(a.amount), 0);
        if (totalAllocated > amount + 0.01) {
          throw new BadRequestException('Allocated invoice amounts exceed receipt amount');
        }

        for (const alloc of allocations) {
          const inv = await tx.salesInvoice.findFirst({
            where: {
              id: alloc.invoiceId,
              customerId: customer.id,
              branchId: branch.id,
              documentStatus: 'POSTED',
            },
          });
          if (!inv) throw new NotFoundException('Allocated invoice not found');
          const outstanding = Number(inv.grandTotal) - Number(inv.paidAmount);
          if (Number(alloc.amount) > outstanding + 0.01) {
            throw new BadRequestException(
              `Allocation exceeds outstanding balance for ${inv.invoiceNumber}`,
            );
          }
          await tx.paymentAllocation.create({
            data: {
              paymentId: payment.id,
              salesInvoiceId: inv.id,
              amount: Number(alloc.amount),
            },
          });
          const nextPaid = Number(inv.paidAmount) + Number(alloc.amount);
          const nextPayStatus =
            nextPaid >= Number(inv.grandTotal) - 0.005
              ? PaymentStatus.PAID
              : PaymentStatus.PARTIALLY_PAID;
          await tx.salesInvoice.update({
            where: { id: inv.id },
            data: {
              paidAmount: nextPaid,
              paymentStatus: nextPayStatus,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            tenantId: branch.business.tenantId,
            businessId,
            userId,
            action: 'CREATE_RECEIPT',
            entityType: 'JournalEntry',
            entityId: journal.id,
            diff: { voucherNo, amount, customerId: customer.id },
          },
        });
        return journal;
      }

      // Other Income
      if (!dto.incomeAccountId) {
        throw new BadRequestException('Income account is required for Other Income');
      }
      const incomeAccount = await tx.chartOfAccount.findFirst({
        where: { id: dto.incomeAccountId, businessId, group: 'INCOME', isActive: true },
      });
      if (!incomeAccount) {
        throw new NotFoundException('Income account not found');
      }
      const journal = await this.accounting.createBalancedJournal(tx, {
        businessId,
        entryNumber: voucherNo,
        date: receiptDate,
        branchId: branch.id,
        narration: dto.notes?.trim() || `Other income ${voucherNo} (${incomeAccount.name})`,
        reference: voucherNo,
        sourceType: 'BOOKS_RECEIPT_INCOME',
        idempotencyKey: dto.idempotencyKey,
        createdById: userId,
        lines: [
          {
            accountId: depositAccount.id,
            debit: amount,
            credit: 0,
            notes: `Received into ${depositAccount.name}`,
          },
          {
            accountId: incomeAccount.id,
            debit: 0,
            credit: amount,
            notes: dto.notes?.trim() || incomeAccount.name,
          },
        ],
      });
      await tx.auditLog.create({
        data: {
          tenantId: branch.business.tenantId,
          businessId,
          userId,
          action: 'CREATE_RECEIPT',
          entityType: 'JournalEntry',
          entityId: journal.id,
          diff: { voucherNo, amount, incomeAccountId: incomeAccount.id },
        },
      });
      return journal;
    });
  }

  async listPayments(businessId: string, branchId: string | undefined, query: any = {}) {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    const search = String(query.search || '').trim();

    const entries = await this.prisma.journalEntry.findMany({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        OR: [
          {
            sourceType: {
              in: [
                'BOOKS_PAYMENT_SUPPLIER',
                'BOOKS_PAYMENT_EXPENSE',
                'BOOKS_FUND_TRANSFER',
                'BOOKS_PAYMENT_OTHER',
              ],
            },
          },
          { entryNumber: { startsWith: 'PAY-' } },
          { entryNumber: { startsWith: 'TRF-' } },
        ],
        ...(from || to
          ? {
              date: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
        ...(search
          ? {
              AND: [
                {
                  OR: [
                    { entryNumber: { contains: search, mode: 'insensitive' } },
                    { narration: { contains: search, mode: 'insensitive' } },
                    { reference: { contains: search, mode: 'insensitive' } },
                  ],
                },
              ],
            }
          : {}),
      },
      include: {
        lines: {
          include: { account: { select: { id: true, code: true, name: true, isCash: true, isBank: true } } },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    const supplierIds = Array.from(
      new Set(
        entries
          .flatMap((e) => e.lines)
          .filter((l) => l.partyType === 'SUPPLIER' && l.partyId)
          .map((l) => l.partyId as string),
      ),
    );
    const suppliers = supplierIds.length
      ? await this.prisma.supplier.findMany({
          where: { id: { in: supplierIds } },
          select: { id: true, name: true },
        })
      : [];
    const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));

    return entries
      .map((entry) => {
        const debitLine = entry.lines.find((l) => Number(l.debit) > 0);
        const creditLine = entry.lines.find((l) => Number(l.credit) > 0);
        const partyId = debitLine?.partyId || null;
        const amount = entry.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
        const paymentType =
          entry.sourceType === 'BOOKS_FUND_TRANSFER' || entry.entryNumber.startsWith('TRF-')
            ? 'FUND_TRANSFER'
            : entry.sourceType === 'BOOKS_PAYMENT_SUPPLIER'
              ? 'SUPPLIER_PAYMENT'
              : entry.sourceType === 'BOOKS_PAYMENT_EXPENSE'
                ? 'EXPENSE'
                : 'OTHER';
        return {
          id: entry.id,
          voucherNo: entry.entryNumber,
          date: entry.date,
          paymentType,
          partyId,
          paidTo: partyId
            ? supplierMap.get(partyId) || 'Supplier'
            : debitLine?.account?.name || 'Account',
          fromAccountId: creditLine?.accountId || null,
          fromAccountName: creditLine?.account?.name || 'Cash / Bank',
          mode: creditLine?.account?.isCash ? 'CASH' : 'BANK',
          amount,
          status: entry.status,
          notes: entry.narration,
        };
      })
      .filter((row) => {
        if (query.paymentType && query.paymentType !== 'ALL' && row.paymentType !== query.paymentType) {
          return false;
        }
        return true;
      });
  }

  async createPayment(
    businessId: string,
    branchId: string | undefined,
    userId: string,
    dto: {
      paymentType: 'SUPPLIER_PAYMENT' | 'EXPENSE' | 'FUND_TRANSFER' | 'OTHER';
      date: string;
      amount: number;
      fromAccountId: string;
      mode?: PaymentMode;
      supplierId?: string;
      targetAccountId?: string;
      notes?: string;
      allocations?: Array<{ billId: string; amount: number }>;
      idempotencyKey?: string;
    },
  ) {
    const amount = Number(dto.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const branch = await this.resolveBranch(businessId, branchId);
    const paymentDate = dto.date ? new Date(dto.date) : new Date();
    if (Number.isNaN(paymentDate.getTime())) throw new BadRequestException('A valid payment date is required');

    const fromAccount = await this.prisma.chartOfAccount.findFirst({
      where: {
        ...(dto.fromAccountId ? { id: dto.fromAccountId } : { systemKey: 'CASH_DEFAULT' }),
        businessId,
        isActive: true,
        OR: [{ isCash: true }, { isBank: true }],
      },
    });
    if (!fromAccount) {
      throw new BadRequestException('Select an active Paid From (Cash/Bank) account');
    }
    const paymentMode = dto.mode || (fromAccount.isCash ? PaymentMode.CASH : PaymentMode.BANK_TRANSFER);
    if (paymentMode === PaymentMode.CREDIT) throw new BadRequestException('Credit is not a valid payment mode');
    if (paymentMode === PaymentMode.CASH && !fromAccount.isCash) throw new BadRequestException('Cash payments must use a Cash account');
    if (paymentMode !== PaymentMode.CASH && !fromAccount.isBank) throw new BadRequestException('Non-cash payments must use a Bank account');

    return this.prisma.$transaction(async (tx) => {
      if (dto.idempotencyKey) {
        const existing = await tx.journalEntry.findFirst({ where: { businessId, idempotencyKey: dto.idempotencyKey } });
        if (existing) return existing;
      }
      const isTransfer = dto.paymentType === 'FUND_TRANSFER';
      const voucherNo = await this.nextVoucherNumber(
        tx,
        businessId,
        branch.id,
        isTransfer ? 'BOOKS_TRANSFER' : 'BOOKS_PAYMENT',
        isTransfer ? 'TRF-' : 'PAY-',
      );

      if (dto.paymentType === 'SUPPLIER_PAYMENT') {
        if (!dto.supplierId) {
          throw new BadRequestException('Supplier is required for Supplier Payment');
        }
        const supplier = await tx.supplier.findFirst({
          where: { id: dto.supplierId, businessId },
        });
        if (!supplier) throw new NotFoundException('Supplier not found');

        const apAccount = await this.accounting.resolveSystemAccount(
          tx,
          businessId,
          'AP_CONTROL',
          '2010',
        );
        if (!apAccount) {
          throw new BadRequestException('Accounts Payable account is not configured');
        }

        const rawAllocations = (dto.allocations || []).filter((a) => Number(a.amount) > 0);
        const openingAllocations = rawAllocations.filter((a) =>
          String(a.billId || '').startsWith('opening-balance:'),
        );
        const allocations = rawAllocations.filter(
          (a) => !String(a.billId || '').startsWith('opening-balance:'),
        );
        if (new Set(allocations.map((allocation) => allocation.billId)).size !== allocations.length) {
          throw new BadRequestException('Each open bill can be selected only once');
        }
        const totalBillAllocated = Number(
          allocations.reduce((s, a) => s + Number(a.amount), 0).toFixed(2),
        );
        const totalAllocated = totalBillAllocated;
        const explicitOpeningAllocated = Number(
          openingAllocations.reduce((s, a) => s + Number(a.amount), 0).toFixed(2),
        );
        const openingSettledSoFar = tx.purchasePayment?.findMany
          ? await tx.purchasePayment
              .findMany({
                where: {
                  businessId,
                  supplierId: supplier.id,
                  status: 'POSTED',
                  isDeleted: false,
                },
                select: { amount: true, allocations: { select: { amount: true } } },
              })
              .then((rows: any[]) =>
                rows.reduce((sum, p) => {
                  const alloc = (p.allocations || []).reduce(
                    (s: number, a: any) => s + Number(a.amount || 0),
                    0,
                  );
                  return sum + Math.max(0, Number(p.amount || 0) - alloc);
                }, 0),
              )
          : 0;
        const remainingOpeningBalance = Math.max(
          0,
          Number(supplier.openingBalance || 0) - openingSettledSoFar,
        );
        const unallocatedAmount = Number((amount - totalBillAllocated).toFixed(2));

        if (unallocatedAmount < -0.01) {
          throw new BadRequestException(
            `Allocated bill amounts (${totalBillAllocated.toFixed(2)}) exceed payment amount (${amount.toFixed(2)})`,
          );
        }
        if (explicitOpeningAllocated > remainingOpeningBalance + 0.01) {
          throw new BadRequestException(
            `Opening balance allocation exceeds remaining opening due (${remainingOpeningBalance.toFixed(2)})`,
          );
        }
        if (unallocatedAmount > 0.005 && unallocatedAmount > remainingOpeningBalance + 0.01) {
          if (allocations.length === 0) {
            throw new BadRequestException(
              'Select at least one open bill and allocate the payment amount before saving',
            );
          }
          throw new BadRequestException(
            `Allocate the full payment amount across open bills (${amount.toFixed(2)} required, ${totalBillAllocated.toFixed(2)} selected)`,
          );
        }

        const legacyAppliedByBill = await this.legacyUnallocatedAppliedByBill(
          tx,
          businessId,
          supplier.id,
          branch.id,
        );

        const validatedBills: Array<{ bill: any; allocAmount: number }> = [];
        const apLines: Array<{
          accountId: string;
          debit: number;
          credit: number;
          partyType: string;
          partyId: string;
          purchaseInvoiceId?: string;
          notes: string;
        }> = [];

        for (const alloc of allocations) {
          const bill = await tx.purchaseInvoice.findFirst({
            where: {
              id: alloc.billId,
              businessId,
              supplierId: supplier.id,
              branchId: branch.id,
              isDeleted: false,
              status: { in: ['APPROVED', 'PARTIALLY_PAID'] },
            },
          });
          if (!bill) throw new NotFoundException('Allocated open bill not found');
          const allocAmount = Number(Number(alloc.amount).toFixed(2));
          const outstanding = Math.max(
            0,
            Number(bill.balanceAmount) - (legacyAppliedByBill.get(bill.id) || 0),
          );
          if (allocAmount > outstanding + 0.01) {
            throw new BadRequestException(
              `Allocation exceeds balance for ${bill.invoiceNumber}`,
            );
          }
          validatedBills.push({ bill, allocAmount });
          apLines.push({
            accountId: apAccount.id,
            debit: allocAmount,
            credit: 0,
            partyType: 'SUPPLIER',
            partyId: supplier.id,
            purchaseInvoiceId: bill.id,
            notes: `Payment to ${supplier.name} (${bill.docNo || bill.invoiceNumber})`,
          });
        }

        if (unallocatedAmount > 0.005) {
          apLines.push({
            accountId: apAccount.id,
            debit: unallocatedAmount,
            credit: 0,
            partyType: 'SUPPLIER',
            partyId: supplier.id,
            notes: `Opening Balance payment to ${supplier.name}`,
          });
        }

        const primaryInvoiceId =
          validatedBills.length === 1 ? validatedBills[0].bill.id : undefined;

        const journal = await this.accounting.createBalancedJournal(tx, {
          businessId,
          entryNumber: voucherNo,
          date: paymentDate,
          branchId: branch.id,
          narration: dto.notes?.trim() || `Payment ${voucherNo} to ${supplier.name}`,
          reference:
            validatedBills.length === 1
              ? validatedBills[0].bill.docNo || validatedBills[0].bill.invoiceNumber
              : voucherNo,
          sourceType: 'BOOKS_PAYMENT_SUPPLIER',
          sourceId: primaryInvoiceId,
          purchaseInvoiceId: primaryInvoiceId,
          idempotencyKey: dto.idempotencyKey,
          createdById: userId,
          lines: [
            ...apLines,
            {
              accountId: fromAccount.id,
              debit: 0,
              credit: Number(amount.toFixed(2)),
              purchaseInvoiceId: primaryInvoiceId,
              notes: `Paid from ${fromAccount.name}`,
            },
          ],
        });

        const purchasePayment = await tx.purchasePayment.create({
          data: {
            businessId,
            branchId: branch.id,
            supplierId: supplier.id,
            paymentNumber: voucherNo,
            paymentDate,
            paymentType: 'BILL_PAYMENT',
            mode: paymentMode,
            amount: amount.toFixed(2),
            allocatedAmount: totalAllocated.toFixed(2),
            unallocatedAmount: unallocatedAmount.toFixed(2),
            status: 'POSTED',
            bankAccountId: fromAccount.id,
            journalEntryId: journal.id,
            reference: voucherNo,
            notes: dto.notes?.trim() || undefined,
            createdById: userId,
            idempotencyKey: dto.idempotencyKey,
          },
        });

        for (const { bill, allocAmount } of validatedBills) {
          await tx.purchasePaymentAllocation.create({
            data: {
              purchasePaymentId: purchasePayment.id,
              purchaseInvoiceId: bill.id,
              amount: allocAmount.toFixed(2),
            },
          });
          const nextPaid = Number((Number(bill.paidAmount) + allocAmount).toFixed(2));
          const nextBalance = Math.max(0, Number((Number(bill.grandTotal) - nextPaid).toFixed(2)));
          const updated = await tx.purchaseInvoice.updateMany({
            where: {
              id: bill.id,
              version: bill.version,
              balanceAmount: bill.balanceAmount,
            },
            data: {
              paidAmount: nextPaid.toFixed(2),
              balanceAmount: nextBalance.toFixed(2),
              status: nextBalance <= 0.01 ? 'PAID' : 'PARTIALLY_PAID',
              updatedById: userId,
              version: { increment: 1 },
            },
          });
          if (updated.count !== 1) {
            throw new BadRequestException(
              `Invoice ${bill.invoiceNumber} balance changed concurrently; please retry`,
            );
          }
        }

        await tx.auditLog.create({
          data: {
            tenantId: branch.business.tenantId,
            businessId,
            userId,
            action: 'CREATE_PAYMENT',
            entityType: 'JournalEntry',
            entityId: journal.id,
            diff: { voucherNo, amount, supplierId: supplier.id },
          },
        });
        return journal;
      }

      if (!dto.targetAccountId) {
        throw new BadRequestException('Destination / Expense account is required');
      }
      if (isTransfer && dto.targetAccountId === fromAccount.id) {
        throw new BadRequestException('Source and destination accounts must be different');
      }
      const targetAccount = await tx.chartOfAccount.findFirst({
        where: { id: dto.targetAccountId, businessId, isActive: true },
      });
      if (!targetAccount) {
        throw new NotFoundException('Target account not found');
      }

      const sourceType =
        dto.paymentType === 'EXPENSE'
          ? 'BOOKS_PAYMENT_EXPENSE'
          : isTransfer
            ? 'BOOKS_FUND_TRANSFER'
            : 'BOOKS_PAYMENT_OTHER';

      const journal = await this.accounting.createBalancedJournal(tx, {
        businessId,
        entryNumber: voucherNo,
        date: paymentDate,
        branchId: branch.id,
        narration:
          dto.notes?.trim() ||
          (isTransfer
            ? `Fund transfer ${voucherNo}: ${fromAccount.name} → ${targetAccount.name}`
            : `Payment ${voucherNo}: ${targetAccount.name}`),
        reference: voucherNo,
        sourceType,
        idempotencyKey: dto.idempotencyKey,
        createdById: userId,
        lines: [
          {
            accountId: targetAccount.id,
            debit: amount,
            credit: 0,
            notes: dto.notes?.trim() || targetAccount.name,
          },
          {
            accountId: fromAccount.id,
            debit: 0,
            credit: amount,
            notes: `Paid from ${fromAccount.name}`,
          },
        ],
      });

      await tx.auditLog.create({
        data: {
          tenantId: branch.business.tenantId,
          businessId,
          userId,
          action: isTransfer ? 'CREATE_TRANSFER' : 'CREATE_PAYMENT',
          entityType: 'JournalEntry',
          entityId: journal.id,
          diff: { voucherNo, amount, targetAccountId: targetAccount.id },
        },
      });
      return journal;
    });
  }

  async reverseVoucher(
    businessId: string,
    branchId: string | undefined,
    userId: string,
    journalId: string,
  ) {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id: journalId, businessId },
    });
    if (!entry) throw new NotFoundException('Voucher not found');
    if (entry.status === 'REVERSED') {
      throw new BadRequestException('Voucher is already reversed');
    }
    if (branchId && entry.branchId && entry.branchId !== branchId) {
      throw new BadRequestException('Voucher belongs to another branch');
    }
    return this.prisma.$transaction(async (tx) => {
      const reversal = await this.accounting.reverseJournal(
        tx,
        businessId,
        entry.id,
        `REV-${entry.entryNumber}`,
        `Reversal of ${entry.entryNumber}`,
        entry.branchId || branchId || undefined,
        userId,
      );
      if (entry.sourceType === 'BOOKS_RECEIPT_CUSTOMER') {
        const payment = await tx.payment.findFirst({ where: { branchId: entry.branchId || branchId, reference: entry.entryNumber }, include: { allocations: true } });
        for (const allocation of payment?.allocations || []) {
          if (!allocation.salesInvoiceId) continue;
          const invoice = await tx.salesInvoice.findUnique({ where: { id: allocation.salesInvoiceId } });
          if (!invoice) continue;
          const paidAmount = Math.max(0, Number(invoice.paidAmount) - Number(allocation.amount));
          await tx.salesInvoice.update({ where: { id: invoice.id }, data: { paidAmount, paymentStatus: paidAmount <= 0.01 ? PaymentStatus.UNPAID : paidAmount >= Number(invoice.grandTotal) - 0.005 ? PaymentStatus.PAID : PaymentStatus.PARTIALLY_PAID } });
        }
        if (payment) await tx.paymentAllocation.deleteMany({ where: { paymentId: payment.id } });
      }
      // BOOKS_PAYMENT_SUPPLIER & SUPPLIER_PAYMENT invoice/allocation rollbacks are handled atomically inside accounting.reverseJournal()
      return reversal;
    });
  }

  async getOpenInvoices(businessId: string, customerId?: string, branchId?: string) {
    return this.prisma.salesInvoice.findMany({
      where: {
        ...(branchId ? { branchId } : { branch: { businessId } }),
        ...(customerId ? { customerId } : {}),
        documentStatus: 'POSTED',
        invoiceType: {
          in: [
            InvoiceType.TAX_INVOICE,
            InvoiceType.BILL_OF_SUPPLY,
            InvoiceType.NON_GST,
            InvoiceType.POS_RECEIPT,
            InvoiceType.CREDIT_NOTE,
            InvoiceType.DEBIT_NOTE,
            InvoiceType.SALES_RETURN,
          ],
        },
        journalEntryId: { not: null },
        paymentStatus: { in: [PaymentStatus.UNPAID, PaymentStatus.PARTIALLY_PAID] },
      },
      select: {
        id: true,
        invoiceNumber: true,
        invoiceDate: true,
        dueDate: true,
        grandTotal: true,
        paidAmount: true,
        customerId: true,
        customer: { select: { id: true, name: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
  }

  async getOpenBills(businessId: string, supplierId?: string, branchId?: string) {
    const bills = await this.prisma.purchaseInvoice.findMany({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        ...(supplierId ? { supplierId } : {}),
        isDeleted: false,
        status: { notIn: ['DRAFT', 'CANCELLED', 'PAID'] },
        balanceAmount: { gt: 0 },
      },
      select: {
        id: true,
        docNo: true,
        invoiceNumber: true,
        invoiceDate: true,
        dueDate: true,
        grandTotal: true,
        paidAmount: true,
        balanceAmount: true,
        supplierId: true,
        supplier: { select: { id: true, name: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
    const appliedByBill = supplierId
      ? await this.legacyUnallocatedAppliedByBill(this.prisma, businessId, supplierId)
      : new Map<string, number>();
    return bills
      .map((bill: any) => ({
        ...bill,
        balanceAmount: Math.max(0, Number(bill.balanceAmount || 0) - (appliedByBill.get(bill.id) || 0)).toFixed(2),
      }))
      .filter((bill: any) => Number(bill.balanceAmount) > 0.005);
  }

  async getVoucherById(businessId: string, id: string, branchId?: string) {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id, businessId, ...(branchId ? { branchId } : {}) },
      include: {
        lines: {
          include: {
            account: { select: { id: true, code: true, name: true, group: true } },
          },
        },
      },
    });
    if (!entry) throw new NotFoundException('Voucher not found');

    let inventoryBreakdown: {
      documentNumber: string;
      documentType: string;
      totalQty: number;
      totalCost: number;
      items: Array<{
        productName: string;
        sku: string;
        branchName: string;
        movementType: string;
        quantity: number;
        unitCost: number;
        totalCost: number;
        remainingQty: number;
        remainingValue: number;
      }>;
    } | null = null;

    const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

    // 1. Check Sales Invoice linked to this journal entry
    const salesInv = await this.prisma.salesInvoice.findFirst({
      where: {
        OR: [
          { journalEntryId: entry.id },
          ...(entry.sourceId ? [{ id: entry.sourceId }] : []),
        ],
        branch: { businessId },
      },
      include: {
        items: {
          include: {
            variant: { include: { product: true } },
          },
        },
      },
    });

    if (salesInv && salesInv.items.length > 0) {
      const variantIds = Array.from(new Set(salesInv.items.map((i) => i.variantId)));
      const [movements, balances] = await Promise.all([
        this.prisma.stockMovement.findMany({
          where: {
            variantId: { in: variantIds },
            branch: { businessId },
            notes: { contains: salesInv.invoiceNumber, mode: 'insensitive' },
          },
          include: {
            branch: { select: { id: true, name: true } },
            variant: { include: { product: { select: { name: true } } } },
          },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.stockBalance.findMany({
          where: {
            variantId: { in: variantIds },
            branch: { businessId },
          },
          include: { branch: { select: { id: true, name: true } } },
        }),
      ]);

      const balanceMap = new Map<string, { qty: number; avgCost: number; branchName: string }>();
      for (const b of balances) {
        balanceMap.set(`${b.branchId}:${b.variantId}`, {
          qty: Number(b.quantity || 0),
          avgCost: Number(b.averageCost || 0),
          branchName: b.branch?.name || '—',
        });
      }

      if (movements.length > 0) {
        const rows = movements.map((m) => {
          const bal = balanceMap.get(`${m.branchId}:${m.variantId}`);
          const qty = Number(m.quantity || 0);
          const unitCost = round2(Number(m.unitCost || bal?.avgCost || 0));
          const totalCost = round2(Number(m.totalCost || qty * unitCost));
          const remainingQty = bal ? bal.qty : 0;
          const remainingValue = round2(remainingQty * (bal?.avgCost ?? unitCost));
          return {
            productName: m.variant?.product?.name || 'Item',
            sku: m.variant?.sku || '—',
            branchName: m.branch?.name || bal?.branchName || '—',
            movementType: m.type,
            quantity: qty,
            unitCost,
            totalCost,
            remainingQty,
            remainingValue,
          };
        });
        inventoryBreakdown = {
          documentNumber: salesInv.invoiceNumber,
          documentType: salesInv.invoiceType,
          totalQty: Number(rows.reduce((s, r) => s + r.quantity, 0).toFixed(3)),
          totalCost: round2(rows.reduce((s, r) => s + r.totalCost, 0)),
          items: rows,
        };
      } else {
        const rows = salesInv.items.map((item) => {
          const bal =
            balanceMap.get(`${salesInv.branchId}:${item.variantId}`) ||
            balances.find((b) => b.variantId === item.variantId && Number(b.averageCost || 0) > 0);
          const qty = Number(item.quantity || 0);
          const avgCost = Number((bal as any)?.avgCost ?? (bal as any)?.averageCost ?? item.variant?.purchasePrice ?? 0);
          const unitCost = round2(avgCost);
          const totalCost = round2(qty * unitCost);
          const remainingQty = Number((bal as any)?.qty ?? (bal as any)?.quantity ?? 0);
          return {
            productName: item.variant?.product?.name || 'Item',
            sku: item.variant?.sku || '—',
            branchName: (bal as any)?.branchName || (bal as any)?.branch?.name || '—',
            movementType: 'OUT_SALE',
            quantity: qty,
            unitCost,
            totalCost,
            remainingQty,
            remainingValue: round2(remainingQty * unitCost),
          };
        });
        inventoryBreakdown = {
          documentNumber: salesInv.invoiceNumber,
          documentType: salesInv.invoiceType,
          totalQty: Number(rows.reduce((s, r) => s + r.quantity, 0).toFixed(3)),
          totalCost: round2(rows.reduce((s, r) => s + r.totalCost, 0)),
          items: rows,
        };
      }
    }

    return {
      ...entry,
      inventoryBreakdown,
    };
  }
}
