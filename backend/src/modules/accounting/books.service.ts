import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentMode, PaymentStatus } from '@nirvagam/shared';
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
        branchId_documentType: {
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
    const branch = await this.prisma.branch.findFirst({
      where: {
        businessId,
        ...(branchId ? { id: branchId } : {}),
        isActive: true,
      },
      include: { business: true },
    });
    if (!branch) {
      throw new BadRequestException('Active branch is required');
    }
    return branch;
  }

  async listReceipts(businessId: string, query: any = {}) {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    const search = String(query.search || '').trim();

    const entries = await this.prisma.journalEntry.findMany({
      where: {
        businessId,
        OR: [
          { sourceType: { in: ['BOOKS_RECEIPT_CUSTOMER', 'BOOKS_RECEIPT_INCOME', 'CUSTOMER_RECEIPT'] } },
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
        const debitLine = entry.lines.find((l) => Number(l.debit) > 0);
        const creditLine = entry.lines.find((l) => Number(l.credit) > 0);
        const partyId = creditLine?.partyId || debitLine?.partyId || null;
        const amount = entry.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
        return {
          id: entry.id,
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
        };
      })
      .filter((row) => {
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
      mode: 'CASH' | 'BANK';
      accountId: string;
      customerId?: string;
      incomeAccountId?: string;
      notes?: string;
      allocations?: Array<{ invoiceId: string; amount: number }>;
    },
  ) {
    const amount = Number(dto.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const branch = await this.resolveBranch(businessId, branchId);
    const receiptDate = dto.date ? new Date(dto.date) : new Date();

    const depositAccount = await this.prisma.chartOfAccount.findFirst({
      where: {
        id: dto.accountId,
        businessId,
        isActive: true,
        OR: [{ isCash: true }, { isBank: true }],
      },
    });
    if (!depositAccount) {
      throw new BadRequestException('Select an active Cash or Bank account');
    }

    return this.prisma.$transaction(async (tx) => {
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
            mode: dto.mode === 'CASH' ? PaymentMode.CASH : PaymentMode.BANK_TRANSFER,
            amount,
            paymentDate: receiptDate,
            reference: voucherNo,
            notes: dto.notes?.trim() || undefined,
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

  async listPayments(businessId: string, query: any = {}) {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    const search = String(query.search || '').trim();

    const entries = await this.prisma.journalEntry.findMany({
      where: {
        businessId,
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
      supplierId?: string;
      targetAccountId?: string;
      notes?: string;
      allocations?: Array<{ billId: string; amount: number }>;
    },
  ) {
    const amount = Number(dto.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const branch = await this.resolveBranch(businessId, branchId);
    const paymentDate = dto.date ? new Date(dto.date) : new Date();

    const fromAccount = await this.prisma.chartOfAccount.findFirst({
      where: {
        id: dto.fromAccountId,
        businessId,
        isActive: true,
        OR: [{ isCash: true }, { isBank: true }],
      },
    });
    if (!fromAccount) {
      throw new BadRequestException('Select an active Paid From (Cash/Bank) account');
    }

    return this.prisma.$transaction(async (tx) => {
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

        const journal = await this.accounting.createBalancedJournal(tx, {
          businessId,
          entryNumber: voucherNo,
          date: paymentDate,
          branchId: branch.id,
          narration: dto.notes?.trim() || `Payment ${voucherNo} to ${supplier.name}`,
          reference: voucherNo,
          sourceType: 'BOOKS_PAYMENT_SUPPLIER',
          createdById: userId,
          lines: [
            {
              accountId: apAccount.id,
              debit: amount,
              credit: 0,
              partyType: 'SUPPLIER',
              partyId: supplier.id,
              notes: `Payment to ${supplier.name}`,
            },
            {
              accountId: fromAccount.id,
              debit: 0,
              credit: amount,
              notes: `Paid from ${fromAccount.name}`,
            },
          ],
        });

        const allocations = (dto.allocations || []).filter((a) => Number(a.amount) > 0);
        const totalAllocated = allocations.reduce((s, a) => s + Number(a.amount), 0);
        if (totalAllocated > amount + 0.01) {
          throw new BadRequestException('Allocated bill amounts exceed payment amount');
        }

        const purchasePayment = await tx.purchasePayment.create({
          data: {
            businessId,
            branchId: branch.id,
            supplierId: supplier.id,
            paymentNumber: voucherNo,
            paymentDate,
            paymentType: 'BILL_PAYMENT',
            mode: fromAccount.isCash ? PaymentMode.CASH : PaymentMode.BANK_TRANSFER,
            amount,
            allocatedAmount: totalAllocated,
            unallocatedAmount: Math.max(0, amount - totalAllocated),
            status: 'POSTED',
            bankAccountId: fromAccount.id,
            journalEntryId: journal.id,
            reference: voucherNo,
            notes: dto.notes?.trim() || undefined,
            createdById: userId,
          },
        });

        for (const alloc of allocations) {
          const bill = await tx.purchaseInvoice.findFirst({
            where: {
              id: alloc.billId,
              businessId,
              supplierId: supplier.id,
              isDeleted: false,
            },
          });
          if (!bill) throw new NotFoundException('Allocated bill not found');
          const outstanding = Number(bill.balanceAmount);
          if (Number(alloc.amount) > outstanding + 0.01) {
            throw new BadRequestException(
              `Allocation exceeds balance for ${bill.invoiceNumber}`,
            );
          }
          await tx.purchasePaymentAllocation.create({
            data: {
              purchasePaymentId: purchasePayment.id,
              purchaseInvoiceId: bill.id,
              amount: Number(alloc.amount),
            },
          });
          const nextPaid = Number(bill.paidAmount) + Number(alloc.amount);
          const nextBalance = Math.max(0, Number(bill.grandTotal) - nextPaid);
          await tx.purchaseInvoice.update({
            where: { id: bill.id },
            data: {
              paidAmount: nextPaid,
              balanceAmount: nextBalance,
              status: nextBalance <= 0.01 ? 'PAID' : 'PARTIALLY_PAID',
            },
          });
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
    return this.prisma.$transaction(async (tx) => {
      return this.accounting.reverseJournal(
        tx,
        businessId,
        entry.id,
        `REV-${entry.entryNumber}`,
        `Reversal of ${entry.entryNumber}`,
        branchId || entry.branchId || undefined,
        userId,
      );
    });
  }

  async getOpenInvoices(businessId: string, customerId?: string) {
    return this.prisma.salesInvoice.findMany({
      where: {
        branch: { businessId },
        ...(customerId ? { customerId } : {}),
        documentStatus: 'POSTED',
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

  async getOpenBills(businessId: string, supplierId?: string) {
    return this.prisma.purchaseInvoice.findMany({
      where: {
        businessId,
        ...(supplierId ? { supplierId } : {}),
        isDeleted: false,
        status: { notIn: ['DRAFT', 'CANCELLED', 'PAID'] },
        balanceAmount: { gt: 0 },
      },
      select: {
        id: true,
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
  }

  async getVoucherById(businessId: string, id: string) {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id, businessId },
      include: {
        lines: {
          include: {
            account: { select: { id: true, code: true, name: true, group: true } },
          },
        },
      },
    });
    if (!entry) throw new NotFoundException('Voucher not found');
    return entry;
  }
}
