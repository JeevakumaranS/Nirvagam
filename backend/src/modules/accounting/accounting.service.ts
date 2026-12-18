import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/tenant-client';
import { createHash } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateJournalDto } from './dto/create-journal.dto';
import { InvoiceType, PaginationParams, PaymentMode } from '@nirvagam/shared';
import { ImportBankStatementDto } from './dto/bank-reconciliation.dto';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';

export interface AccountingJournalLineInput {
  accountId: string;
  debit: string | number;
  credit: string | number;
  notes?: string;
  partyType?: string;
  partyId?: string;
  purchaseInvoiceId?: string;
  grnId?: string;
}

export interface AccountingJournalInput {
  businessId: string;
  entryNumber: string;
  date: Date;
  narration: string;
  reference?: string;
  branchId?: string;
  sourceType?: string;
  sourceId?: string;
  purchaseInvoiceId?: string;
  grnId?: string;
  idempotencyKey?: string;
  status?: 'DRAFT' | 'PENDING_APPROVAL' | 'POSTED';
  createdById?: string;
  reversalOfId?: string;
  financialYearId?: string;
  skipBackdatedCheck?: boolean;
  lines: AccountingJournalLineInput[];
}

const ESSENTIAL_SYSTEM_ACCOUNTS = [
  { key: 'AR_CONTROL', code: '1030', name: 'Accounts Receivable', group: 'ASSET', subGroup: 'AR' },
  { key: 'AP_CONTROL', code: '2010', name: 'Accounts Payable', group: 'LIABILITY', subGroup: 'AP' },
  { key: 'INVENTORY', code: '1020', name: 'Inventory', group: 'ASSET', subGroup: 'Inventory' },
  { key: 'SALES_REVENUE', code: '4010', name: 'Sales Revenue', group: 'INCOME', subGroup: 'Sales' },
  { key: 'SALES_RETURN', code: '4015', name: 'Sales Returns & Allowances', group: 'INCOME', subGroup: 'Sales Returns & Allowances' },
  { key: 'SERVICE_INCOME', code: '4020', name: 'Service Income', group: 'INCOME', subGroup: 'Service Income' },
  { key: 'COGS', code: '5010', name: 'Cost of Goods Sold (COGS)', group: 'EXPENSE', subGroup: 'COGS' },
  { key: 'PURCHASES', code: '5020', name: 'Purchase Expenses', group: 'EXPENSE', subGroup: 'Purchases' },
  { key: 'FREIGHT_CHARGES', code: '4030', name: 'Freight Charges', group: 'INCOME', subGroup: 'Other Income' },
  { key: 'OTHER_INCOME', code: '4040', name: 'Other Income', group: 'INCOME', subGroup: 'Other Income' },
  { key: 'INVENTORY_WRITE_OFF', code: '5060', name: 'Inventory Write-off / Damaged Stock Loss', group: 'EXPENSE', subGroup: 'Inventory Write-off' },
  { key: 'PURCHASE_RETURN', code: '5030', name: 'Purchase Return', group: 'EXPENSE', subGroup: 'Purchase Return' },
  { key: 'PURCHASE_DISCOUNT', code: '5040', name: 'Purchase Discount', group: 'EXPENSE', subGroup: 'Purchase Discount' },
  { key: 'ROUNDING', code: '5090', name: 'Round-off Account', group: 'EXPENSE', subGroup: 'Rounding' },
  { key: 'CUSTOMER_CREDIT_BALANCE', code: '2030', name: 'Customer Advances / Credit Balance', group: 'LIABILITY', subGroup: 'Customer Credits' },
  { key: 'INPUT_CGST', code: '1051', name: 'Input CGST', group: 'ASSET', subGroup: 'Input GST' },
  { key: 'INPUT_SGST', code: '1052', name: 'Input SGST', group: 'ASSET', subGroup: 'Input GST' },
  { key: 'INPUT_IGST', code: '1053', name: 'Input IGST', group: 'ASSET', subGroup: 'Input GST' },
  { key: 'OUTPUT_CGST', code: '2021', name: 'Output CGST', group: 'LIABILITY', subGroup: 'GST Payable' },
  { key: 'OUTPUT_SGST', code: '2022', name: 'Output SGST', group: 'LIABILITY', subGroup: 'GST Payable' },
  { key: 'OUTPUT_IGST', code: '2023', name: 'Output IGST', group: 'LIABILITY', subGroup: 'GST Payable' },
  { key: 'RETAINED_EARNINGS', code: '3020', name: 'Retained Earnings', group: 'EQUITY', subGroup: 'Retained Earnings' },
  { key: 'OWNER_CAPITAL', code: '3010', name: "Owner's Capital", group: 'EQUITY', subGroup: "Owner's Capital" },
  { key: 'OWNER_DRAWINGS', code: '3030', name: "Owner's Drawings", group: 'EQUITY', subGroup: "Owner's Drawings" },
  { key: 'CURRENT_YEAR_PROFIT_LOSS', code: '3040', name: 'Current Year Profit/Loss', group: 'EQUITY', subGroup: 'Current Year Profit/Loss' },
] as const;

const ACCOUNTING_RECEIVABLE_DOCUMENT_TYPES = [
  InvoiceType.TAX_INVOICE,
  InvoiceType.BILL_OF_SUPPLY,
  InvoiceType.NON_GST,
  InvoiceType.POS_RECEIPT,
  InvoiceType.CREDIT_NOTE,
  InvoiceType.DEBIT_NOTE,
  InvoiceType.SALES_RETURN,
];

@Injectable()
export class AccountingService {
  constructor(private prisma: PrismaService) {}

  private decimal(value: unknown): Prisma.Decimal {
    return new Prisma.Decimal(value === undefined || value === null || value === '' ? '0' : String(value));
  }

  private money(value: Prisma.Decimal): string {
    return value.toFixed(2);
  }

  /**
   * Return an account's balance in its normal (positive) direction.
   * Assets and expenses normally carry debit balances; liabilities, equity,
   * and income normally carry credit balances.
   */
  private normalBalance(group: string, debit: Prisma.Decimal, credit: Prisma.Decimal): Prisma.Decimal {
    const net = debit.sub(credit);
    return ['LIABILITY', 'EQUITY', 'INCOME'].includes(group) ? net.neg() : net;
  }

  /** Treat date-only UI filters as full calendar days in UTC storage. */
  private queryDate(value: unknown, endOfDay = false): Date {
    const raw = String(value || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return new Date(`${raw}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
    }
    return new Date(raw);
  }

  private async reportDates(businessId: string, query: any, defaultFrom?: Date, defaultTo = new Date()) {
    if (query.financialYearId && this.prisma.financialYear?.findFirst) {
      const year = await this.prisma.financialYear.findFirst({ where: { id: String(query.financialYearId), businessId, isActive: true } });
      if (!year) throw new BadRequestException('Financial year not found');
      return { from: year.startDate as Date, to: year.endDate as Date, financialYear: year };
    }
    return {
      from: query.from ? this.queryDate(query.from) : (defaultFrom || new Date('1970-01-01T00:00:00.000Z')),
      to: query.to ? this.queryDate(query.to, true) : defaultTo,
      financialYear: null,
    };
  }

  /**
   * Serialize journal numbering across branches and skip values already used
   * by legacy entries or another journal source.
   */
  private async nextJournalNumber(tx: any, businessId: string, branchId?: string, date = new Date(), prefix = 'JRN-MANUAL-') {
    if (!branchId) {
      throw new BadRequestException('A branch is required for journal numbering');
    }
    await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `accounting-journal:${businessId}:${branchId}`);
    const documentType =
      prefix === 'JRN-MANUAL-'
        ? 'JRN'
        : prefix === 'JRN-OPENING-STOCK-'
          ? 'JRN-OPENING-STOCK'
          : 'JRN-REVERSAL';
    const currentYear = date.getUTCFullYear();
    const series = await tx.documentNumberSeries.findFirst({
      where: { businessId, branchId, documentType, isActive: true },
    });
    const seriesPrefix = series?.prefix || prefix;
    const padding = series?.padding || 6;
    const suffix = series?.suffix || '';
    let next = series && !(series.resetPeriod === 'YEAR' && series.resetYear !== currentYear)
      ? series.currentNumber
      : 1;
    let entryNumber: string;

    while (true) {
      const candidate = `${seriesPrefix}${String(next).padStart(padding, '0')}${suffix}`;
      const existing = await tx.journalEntry.findFirst({
        where: { businessId, entryNumber: candidate },
        select: { id: true },
      });
      if (!existing) {
        entryNumber = candidate;
        break;
      }
      next += 1;
    }

    let activeSeries = series;
    if (!activeSeries) {
      const firstNumber = `${prefix}${String(1).padStart(6, '0')}`;
      const firstUsed = await tx.journalEntry.findFirst({ where: { businessId, entryNumber: firstNumber }, select: { id: true } });
      const created = await tx.documentNumberSeries.create({
        data: {
          businessId,
          branchId,
          documentType,
          prefix,
          currentNumber: next + 1,
          padding,
          resetPeriod: 'YEAR',
          resetYear: currentYear,
          isActive: true,
        },
      });
      activeSeries = created;
      next = firstUsed ? 2 : 1;
    } else {
      next = activeSeries.resetPeriod === 'YEAR' && activeSeries.resetYear !== currentYear ? 1 : activeSeries.currentNumber;
    }

    let candidate = `${activeSeries.prefix}${String(next).padStart(activeSeries.padding, '0')}${activeSeries.suffix || ''}`;
    while (await tx.journalEntry.findFirst({ where: { businessId, entryNumber: candidate }, select: { id: true } })) {
      next += 1;
      candidate = `${activeSeries.prefix}${String(next).padStart(activeSeries.padding, '0')}${activeSeries.suffix || ''}`;
    }
    if (tx.documentNumberSeries.update) {
      await tx.documentNumberSeries.update({
        where: { id: activeSeries.id },
        data: { currentNumber: next + 1, resetYear: currentYear },
      });
    }
    return candidate;
  }

  private async resolveAccountingContext(tx: any, businessId: string, date: Date, financialYearId?: string) {
    const fiscalPeriod = await tx.fiscalPeriod.findFirst({
      where: { businessId, isActive: true, startDate: { lte: date }, endDate: { gte: date } },
      ...(tx.fiscalPeriod.findFirst ? { select: { id: true, name: true, isLocked: true, financialYearId: true } } : {}),
    });
    if (!fiscalPeriod) throw new BadRequestException('No fiscal period is configured for this accounting date');
    if (fiscalPeriod.isLocked) throw new BadRequestException(`Accounting period "${fiscalPeriod.name}" is locked`);

    let year: any = null;
    if (tx.financialYear?.findFirst) {
      year = await tx.financialYear.findFirst({
        where: financialYearId
          ? { id: financialYearId, businessId, isActive: true }
          : { businessId, isActive: true, startDate: { lte: date }, endDate: { gte: date } },
      });
      if (!year) throw new BadRequestException('No financial year is configured for this accounting date');
      if (year.startDate > date || year.endDate < date) throw new BadRequestException('Accounting date does not belong to the selected financial year');
      if (year.isClosed) throw new BadRequestException(`Financial year "${year.name}" is closed`);
      if (fiscalPeriod.financialYearId && fiscalPeriod.financialYearId !== year.id) throw new BadRequestException('Accounting period does not belong to the selected financial year');
    }
    return { fiscalPeriod, financialYear: year };
  }

  private async assertOpenFiscalPeriod(tx: any, businessId: string, date: Date, financialYearId?: string) {
    return this.resolveAccountingContext(tx, businessId, date, financialYearId);
  }

  private async assertManualPostingDate(tx: any, businessId: string, date: Date) {
    if (!tx.accountingSettings?.findUnique) return;
    const settings = await tx.accountingSettings.findUnique({ where: { businessId }, select: { allowBackdatedPosting: true } });
    if (!settings || settings.allowBackdatedPosting) return;
    const today = new Date();
    const dateKey = date.toISOString().slice(0, 10);
    const todayKey = today.toISOString().slice(0, 10);
    if (dateKey < todayKey) throw new BadRequestException('Backdated posting is disabled in Accounting Settings');
  }

  private async assertAccounts(tx: any, businessId: string, lines: CreateJournalDto['lines']) {
    const ids = [...new Set(lines.map((line) => line.accountId))];
    const accounts = await tx.chartOfAccount.findMany({
      where: { businessId, id: { in: ids }, isActive: true },
      select: { id: true, children: { select: { id: true }, take: 1 } },
    });
    if (accounts.length !== ids.length) {
      throw new BadRequestException('Every journal line must reference an active account in this business');
    }
    if (accounts.some((account: { children?: Array<{ id: string }> }) => (account.children || []).length > 0)) {
      throw new BadRequestException('Journals must post to leaf accounts, not account groups with child accounts');
    }
  }

  private async assertManualControlParties(tx: any, businessId: string, lines: CreateJournalDto['lines']) {
    const accountIds = [...new Set(lines.map((line) => line.accountId))];
    const accounts = await tx.chartOfAccount.findMany({
      where: { businessId, id: { in: accountIds } },
      select: { id: true, systemKey: true },
    });
    const controlKeys = new Map<string, string | null>(accounts.map((account: { id: string; systemKey: string | null }) => [account.id, account.systemKey]));
    for (const line of lines) {
      const systemKey = controlKeys.get(line.accountId);
      if (!['AR_CONTROL', 'AP_CONTROL'].includes(systemKey || '')) continue;
      if (!line.partyId || !['CUSTOMER', 'SUPPLIER'].includes(line.partyType || '')) {
        throw new BadRequestException(`${systemKey === 'AR_CONTROL' ? 'Accounts Receivable' : 'Accounts Payable'} lines require a customer or supplier party reference`);
      }
      const model = line.partyType === 'CUSTOMER' ? tx.customer : tx.supplier;
      const party = await model.findFirst({ where: { id: line.partyId, businessId, isActive: true }, select: { id: true } });
      if (!party) throw new BadRequestException('Journal party does not belong to this business or is inactive');
    }
  }

  private async assertVoucherSemantics(tx: any, businessId: string, sourceType: string | undefined, lines: CreateJournalDto['lines']) {
    if (!sourceType || !['MANUAL_CONTRA', 'CUSTOMER_RECEIPT', 'SUPPLIER_PAYMENT'].includes(sourceType)) return;
    const accounts = await tx.chartOfAccount.findMany({
      where: { businessId, id: { in: [...new Set(lines.map((line) => line.accountId))] } },
      select: { id: true, isCash: true, isBank: true },
    });
    const byId = new Map<string, { isCash: boolean; isBank: boolean }>(accounts.map((account: { id: string; isCash: boolean; isBank: boolean }) => [account.id, { isCash: account.isCash, isBank: account.isBank }]));
    const cashOrBank = (accountId: string) => {
      const account = byId.get(accountId);
      return Boolean(account?.isCash || account?.isBank);
    };
    if (sourceType === 'MANUAL_CONTRA') {
      if (new Set(lines.map((line) => line.accountId)).size < 2 || lines.some((line) => !cashOrBank(line.accountId))) {
        throw new BadRequestException('Contra vouchers require at least two distinct cash or bank accounts');
      }
      return;
    }
    if (sourceType === 'CUSTOMER_RECEIPT' && !lines.some((line) => cashOrBank(line.accountId) && this.decimal(line.debit).gt(0))) {
      throw new BadRequestException('Receipt vouchers require a cash or bank debit line');
    }
    if (sourceType === 'SUPPLIER_PAYMENT' && !lines.some((line) => cashOrBank(line.accountId) && this.decimal(line.credit).gt(0))) {
      throw new BadRequestException('Payment vouchers require a cash or bank credit line');
    }
  }

  private validateSystemAccountMapping(systemKey: string, account: { group: string; isCash?: boolean; isBank?: boolean }) {
    const expectedGroup: Record<string, string> = {
      AR_CONTROL: 'ASSET', INVENTORY: 'ASSET', INPUT_CGST: 'ASSET', INPUT_SGST: 'ASSET', INPUT_IGST: 'ASSET',
      AP_CONTROL: 'LIABILITY', OUTPUT_CGST: 'LIABILITY', OUTPUT_SGST: 'LIABILITY', OUTPUT_IGST: 'LIABILITY',
      SALES_REVENUE: 'INCOME', SERVICE_INCOME: 'INCOME', COGS: 'EXPENSE', PURCHASES: 'EXPENSE', FREIGHT_CHARGES: 'INCOME', RETAINED_EARNINGS: 'EQUITY',
    };
    if (systemKey === 'CASH_DEFAULT' && !account.isCash) throw new BadRequestException('CASH_DEFAULT must map to an account marked as cash');
    if (systemKey === 'BANK_DEFAULT' && !account.isBank) throw new BadRequestException('BANK_DEFAULT must map to an account marked as bank');
    if (expectedGroup[systemKey] && account.group !== expectedGroup[systemKey]) {
      throw new BadRequestException(`${systemKey} must map to a ${expectedGroup[systemKey].toLowerCase()} account`);
    }
  }

  private async recordAudit(tx: any, businessId: string, action: string, entityId: string, userId?: string, diff?: unknown, entityType = 'JournalEntry') {
    if (!tx.auditLog?.create || !tx.business?.findUnique) return;
    const business = await tx.business.findUnique({ where: { id: businessId }, select: { tenantId: true } });
    if (!business) return;
    await tx.auditLog.create({
      data: { tenantId: business.tenantId, businessId, userId: userId || null, action, entityType, entityId, diff: diff as any },
    });
  }

  async createAccount(businessId: string, dto: any, actorId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const code = dto.code.trim();
      const existingCode = await tx.chartOfAccount.findFirst({
        where: { businessId, code },
        select: { id: true, name: true, isActive: true },
      });
      if (existingCode) {
        throw new BadRequestException(
          `Account code ${code} is already used by ${existingCode.name}. Use a different code or edit the existing account.`,
        );
      }
      await this.assertAccountParent(tx, businessId, dto.parentId, dto.group);
      const targetBranchId = (dto as any).branchId || (await tx.branch.findFirst({ where: { businessId, isActive: true }, orderBy: [{ isHeadOffice: 'desc' }, { createdAt: 'asc' }], select: { id: true } }))?.id;
      if (!targetBranchId) throw new BadRequestException('An active branch is required');
      const account = await tx.chartOfAccount.create({
        data: {
          businessId,
          branchId: targetBranchId,
          code,
          name: dto.name.trim(),
          group: dto.group,
          subGroup: dto.subGroup?.trim() || null,
          parentId: dto.parentId || null,
          isCash: Boolean(dto.isCash),
          isBank: Boolean(dto.isBank),
          isSystem: false,
          isActive: true,
        },
      });
      await this.recordAudit(tx, businessId, 'CREATE', account.id, actorId, { code: account.code, name: account.name, group: account.group }, 'ChartOfAccount');
      return account;
    });
  }

  async createExpenseCategory(businessId: string, name: string, actorId?: string, description?: string) {
    const categoryName = name.trim();
    if (!categoryName) throw new BadRequestException('Expense category name is required');
    const categoryDescription = description?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        `accounting-expense-category:${businessId}`,
      );
      const existing = await tx.chartOfAccount.findFirst({
        where: {
          businessId,
          group: 'EXPENSE',
          isExpenseCategory: true,
          isActive: true,
          name: { equals: categoryName, mode: 'insensitive' },
        },
      });
      if (existing) return existing;

      const existingAccount = await tx.chartOfAccount.findFirst({
        where: {
          businessId,
          group: 'EXPENSE',
          isActive: true,
          name: { equals: categoryName, mode: 'insensitive' },
        },
      });
      if (existingAccount) {
        const category = await tx.chartOfAccount.update({
          where: { id: existingAccount.id },
          data: {
            isExpenseCategory: true,
            ...(categoryDescription && !existingAccount.description ? { description: categoryDescription } : {}),
          },
        });
        await this.recordAudit(
          tx,
          businessId,
          'CREATE',
          category.id,
          actorId,
          { code: category.code, name: category.name, group: category.group },
          'ExpenseCategory',
        );
        return category;
      }

      const accounts = await tx.chartOfAccount.findMany({
        where: { businessId },
        select: { code: true },
      });
      const usedCodes = new Set<string>(accounts.map((account: { code: string }) => account.code));
      const largestCode = accounts.reduce((largest: number, account: { code: string }) => {
        const code = Number(account.code);
        return Number.isSafeInteger(code) && code > largest ? code : largest;
      }, 5000);
      let nextCode = largestCode + 10;
      while (usedCodes.has(String(nextCode))) nextCode += 10;

      const targetBranchId = (await tx.branch.findFirst({ where: { businessId, isActive: true }, orderBy: [{ isHeadOffice: 'desc' }, { createdAt: 'asc' }], select: { id: true } }))?.id;
      if (!targetBranchId) throw new BadRequestException('An active branch is required');
      const account = await tx.chartOfAccount.create({
        data: {
          businessId,
          branchId: targetBranchId,
          code: String(nextCode),
          name: categoryName,
          description: categoryDescription,
          group: 'EXPENSE',
          isCash: false,
          isBank: false,
          isExpenseCategory: true,
          isSystem: false,
          isActive: true,
        },
      });
      await this.recordAudit(
        tx,
        businessId,
        'CREATE',
        account.id,
        actorId,
        { code: account.code, name: account.name, group: account.group },
        'ExpenseCategory',
      );
      return account;
    });
  }

  async getIncomeCategories(businessId: string) {
    const categories = await this.prisma.chartOfAccount.findMany({
        where: { businessId, group: 'INCOME' },
        orderBy: [{ code: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          group: true,
          isActive: true,
          isSystem: true,
        },
      });
    const categoryIds = categories.map((category) => category.id);
    const [journalLines, invoiceUsage] = categoryIds.length
      ? await Promise.all([
          this.prisma.journalLine.findMany({
          where: {
            accountId: { in: categoryIds },
            journalEntry: { businessId, status: 'POSTED' },
          },
          select: { accountId: true, journalEntryId: true },
          distinct: ['accountId', 'journalEntryId'],
          }),
          this.prisma.salesInvoice.groupBy({
            by: ['incomeAccountId'],
            where: { incomeAccountId: { in: categoryIds } },
            _count: { _all: true },
          }),
        ])
      : [[], []];
    const transactionCounts = new Map<string, number>();
    journalLines.forEach((line) => {
      transactionCounts.set(
        line.accountId,
        (transactionCounts.get(line.accountId) || 0) + 1,
      );
    });
    const invoiceCounts = new Map(
      invoiceUsage
        .filter((usage) => usage.incomeAccountId)
        .map((usage) => [usage.incomeAccountId!, usage._count._all]),
    );

    return categories.map((category) => ({
      ...category,
      transactionCount: transactionCounts.get(category.id) || 0,
      invoiceCount: invoiceCounts.get(category.id) || 0,
    }));
  }

  async getIncomeInvoicePayments(businessId: string, invoiceId: string, branchId?: string) {
    const invoice = await this.prisma.salesInvoice.findFirst({
      where: { id: invoiceId, ...(branchId ? { branchId } : { branch: { businessId } }) },
      select: { id: true },
    });
    if (!invoice) throw new NotFoundException('Income invoice not found');

    const allocations = await this.prisma.paymentAllocation.findMany({
      where: {
        salesInvoiceId: invoice.id,
        payment: {
          type: 'CUSTOMER_RECEIPT',
          branch: { businessId },
        },
      },
      include: {
        payment: {
          select: {
            id: true,
            mode: true,
            amount: true,
            paymentDate: true,
            reference: true,
          },
        },
      },
      orderBy: { payment: { paymentDate: 'desc' } },
    });

    return allocations.map((allocation) => ({
      id: allocation.payment.id,
      mode: allocation.payment.mode,
      amount: allocation.amount,
      paymentDate: allocation.payment.paymentDate,
      reference: allocation.payment.reference,
    }));
  }

  async ensureDefaultIncomeCategories(businessId: string, actorId?: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        `accounting-income-category:${businessId}`,
      );
      const existing = await tx.chartOfAccount.findMany({
        where: { businessId, group: 'INCOME' },
        select: { code: true, name: true },
      });
      const usedNames = new Set(existing.map((account) => account.name.toLowerCase()));
      const usedCodes = new Set(
        (await tx.chartOfAccount.findMany({
          where: { businessId },
          select: { code: true },
        })).map((account) => account.code),
      );
      let nextCode = 4100;

      const targetBranchId = (await tx.branch.findFirst({ where: { businessId, isActive: true }, orderBy: [{ isHeadOffice: 'desc' }, { createdAt: 'asc' }], select: { id: true } }))?.id;
      if (!targetBranchId) throw new BadRequestException('An active branch is required');
      for (const name of ['Sales Revenue', 'Service Income', 'Other Income']) {
        if (usedNames.has(name.toLowerCase())) continue;
        while (usedCodes.has(String(nextCode))) nextCode += 10;
        const account = await tx.chartOfAccount.create({
          data: {
            businessId,
            branchId: targetBranchId,
            code: String(nextCode),
            name,
            group: 'INCOME',
            isSystem: false,
            isActive: true,
          },
        });
        usedNames.add(name.toLowerCase());
        usedCodes.add(account.code);
        nextCode += 10;
        await this.recordAudit(
          tx,
          businessId,
          'CREATE',
          account.id,
          actorId,
          { code: account.code, name: account.name, group: account.group },
          'IncomeCategory',
        );
      }

    });
    return this.getIncomeCategories(businessId);
  }

  async createIncomeCategory(businessId: string, name: string, actorId?: string, description?: string) {
    const categoryName = name.trim();
    if (!categoryName) throw new BadRequestException('Income category name is required');
    const categoryDescription = description?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        `accounting-income-category:${businessId}`,
      );
      const existing = await tx.chartOfAccount.findFirst({
        where: {
          businessId,
          group: 'INCOME',
          name: { equals: categoryName, mode: 'insensitive' },
        },
      });
      if (existing) return existing;

      const accounts = await tx.chartOfAccount.findMany({
        where: { businessId },
        select: { code: true },
      });
      const usedCodes = new Set(accounts.map((account) => account.code));
      let nextCode = 4100;
      while (usedCodes.has(String(nextCode))) nextCode += 10;

      const targetBranchId = (await tx.branch.findFirst({ where: { businessId, isActive: true }, orderBy: [{ isHeadOffice: 'desc' }, { createdAt: 'asc' }], select: { id: true } }))?.id;
      if (!targetBranchId) throw new BadRequestException('An active branch is required');
      const account = await tx.chartOfAccount.create({
        data: {
          businessId,
          branchId: targetBranchId,
          code: String(nextCode),
          name: categoryName,
          description: categoryDescription,
          group: 'INCOME',
          isCash: false,
          isBank: false,
          isSystem: false,
          isActive: true,
        },
      });
      await this.recordAudit(
        tx,
        businessId,
        'CREATE',
        account.id,
        actorId,
        { code: account.code, name: account.name, group: account.group },
        'IncomeCategory',
      );
      return account;
    });
  }

  private async assertAccountParent(tx: any, businessId: string, parentId?: string | null, group?: string, accountId?: string) {
    if (!parentId) return;
    const seen = new Set<string>();
    let currentId: string | null = parentId;
    while (currentId) {
      if (currentId === accountId || seen.has(currentId)) {
        throw new BadRequestException('Account hierarchy cannot contain a circular reference');
      }
      seen.add(currentId);
      const parent: { id: string; group: string; parentId: string | null } | null = await tx.chartOfAccount.findFirst({ where: { id: currentId, businessId }, select: { id: true, group: true, parentId: true } });
      if (!parent) throw new BadRequestException('Parent account does not belong to this business');
      if (group && parent.group !== group) throw new BadRequestException('Parent and child accounts must use the same account group');
      currentId = parent.parentId;
    }
  }

  async updateAccount(businessId: string, id: string, dto: any, actorId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.chartOfAccount.findFirst({ where: { id, businessId } });
      if (!account) throw new BadRequestException('Account not found');
      if (dto.code !== undefined) {
        const duplicate = await tx.chartOfAccount.findFirst({
          where: { businessId, code: dto.code.trim(), NOT: { id } },
          select: { name: true },
        });
        if (duplicate) throw new BadRequestException(`Account code ${dto.code.trim()} is already used by ${duplicate.name}`);
      }
      if (account.isSystem && (dto.code !== undefined || dto.group !== undefined)) {
        throw new BadRequestException('System account codes and groups cannot be changed');
      }
      const group = dto.group || account.group;
      await this.assertAccountParent(tx, businessId, dto.parentId === undefined ? account.parentId : dto.parentId, group, id);
      const updated = await tx.chartOfAccount.update({
        where: { id },
        data: {
          ...(dto.code !== undefined ? { code: dto.code.trim() } : {}),
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          ...(dto.group !== undefined ? { group: dto.group } : {}),
          ...(dto.parentId !== undefined ? { parentId: dto.parentId } : {}),
          ...(dto.subGroup !== undefined ? { subGroup: dto.subGroup?.trim() || null } : {}),
          ...(dto.isCash !== undefined ? { isCash: dto.isCash } : {}),
          ...(dto.isBank !== undefined ? { isBank: dto.isBank } : {}),
        },
      });
      await this.recordAudit(tx, businessId, 'UPDATE', id, actorId, { changed: Object.keys(dto) }, 'ChartOfAccount');
      return updated;
    });
  }

  async updateCategoryName(
    businessId: string,
    id: string,
    name: string,
    actorId?: string,
  ) {
    const categoryName = name.trim();
    if (!categoryName) {
      throw new BadRequestException('Category name is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const account = await tx.chartOfAccount.findFirst({
        where: { id, businessId },
      });
      if (!account || (account.group !== 'EXPENSE' && account.group !== 'INCOME')) {
        throw new BadRequestException('Income or expense category not found');
      }

      const updated = await tx.chartOfAccount.update({
        where: { id },
        data: { name: categoryName },
      });
      await this.recordAudit(
        tx,
        businessId,
        'UPDATE',
        id,
        actorId,
        { changed: ['name'], from: account.name, to: categoryName },
        account.group === 'INCOME' ? 'IncomeCategory' : 'ExpenseCategory',
      );
      return updated;
    });
  }

  async deleteAccount(
    businessId: string,
    id: string,
    actorId?: string,
    categoryOnly = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.chartOfAccount.findFirst({ where: { id, businessId } });
      if (!account) throw new BadRequestException('Account not found');
      if (categoryOnly && account.group !== 'EXPENSE' && account.group !== 'INCOME') {
        throw new BadRequestException('Business owners can only delete income or expense categories');
      }
      if (account.isSystem) throw new BadRequestException('System accounts cannot be deleted');
      const [children, journalLines, salesInvoices] = await Promise.all([
        tx.chartOfAccount.count({ where: { businessId, parentId: id } }),
        tx.journalLine.count({ where: { accountId: id } }),
        tx.salesInvoice.count({ where: { incomeAccountId: id } }),
      ]);
      if (children > 0) throw new BadRequestException('Move or delete child accounts before deleting this account');
      if (journalLines > 0 || salesInvoices > 0) {
        if (!categoryOnly) {
          if (journalLines > 0) throw new BadRequestException('Accounts with transaction history cannot be deleted; deactivate them instead');
          throw new BadRequestException('Accounts assigned to invoices cannot be deleted; deactivate them instead');
        }
        if (account.isActive) {
          await tx.chartOfAccount.update({
            where: { id },
            data: { isActive: false },
          });
          await this.recordAudit(
            tx,
            businessId,
            'DEACTIVATE',
            id,
            actorId,
            { from: true, to: false, reason: 'Category has transaction history' },
            account.group === 'INCOME' ? 'IncomeCategory' : 'ExpenseCategory',
          );
        }
        return { deleted: false, deactivated: true };
      }
      await tx.chartOfAccount.delete({ where: { id } });
      await this.recordAudit(tx, businessId, 'DELETE', id, actorId, { code: account.code, name: account.name }, 'ChartOfAccount');
      return { deleted: true };
    });
  }

  async setAccountActive(businessId: string, id: string, isActive: boolean, actorId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.chartOfAccount.findFirst({ where: { id, businessId } });
      if (!account) throw new BadRequestException('Account not found');
      if (!isActive && account.isSystem) throw new BadRequestException('System accounts cannot be deactivated');
      const updated = await tx.chartOfAccount.update({ where: { id }, data: { isActive } });
      await this.recordAudit(tx, businessId, isActive ? 'ACTIVATE' : 'DEACTIVATE', id, actorId, { from: account.isActive, to: isActive }, 'ChartOfAccount');
      return updated;
    });
  }

  async getFiscalPeriods(businessId: string) {
    return this.prisma.fiscalPeriod.findMany({ where: { businessId }, orderBy: [{ startDate: 'desc' }, { endDate: 'desc' }] });
  }

  async getAccountingContext(businessId: string) {
    const [branches, fiscalPeriods, financialYears] = await Promise.all([
      this.prisma.branch.findMany({ where: { businessId, isActive: true }, select: { id: true, name: true }, orderBy: { isHeadOffice: 'desc' } }),
      this.getFiscalPeriods(businessId),
      this.prisma.financialYear?.findMany ? this.prisma.financialYear.findMany({ where: { businessId, isActive: true }, orderBy: { startDate: 'desc' } }) : Promise.resolve([]),
    ]);
    return { branches, fiscalPeriods, financialYears };
  }

  async getAccountingSettings(businessId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.ensureEssentialAccountsAndMappings(tx, businessId);
      return tx.accountingSettings.findUniqueOrThrow({ where: { businessId } });
    });
  }

  private async ensureEssentialAccountsAndMappings(tx: any, businessId: string) {
    // Freight Outward is no longer a system-managed account. Keep any old
    // ledger for historical reporting, but make it an ordinary COA account.
    if (typeof tx.chartOfAccount?.findMany === 'function' && typeof tx.chartOfAccount?.update === 'function') {
      const legacyFreightOutward = await tx.chartOfAccount.findMany({
        where: { businessId, systemKey: 'FREIGHT_OUTWARD' },
        select: { id: true },
      });
      for (const account of legacyFreightOutward) {
        await tx.chartOfAccount.update({
          where: { id: account.id },
          data: { systemKey: null, isSystem: false },
        });
      }
    }
    const accountsByKey = new Map<string, any>();
    for (const definition of ESSENTIAL_SYSTEM_ACCOUNTS) {
      let account = await tx.chartOfAccount.findFirst({ where: { businessId, systemKey: definition.key } });
      if (account && !account.isActive) {
        account = await tx.chartOfAccount.update({ where: { id: account.id }, data: { isActive: true, isSystem: true } });
      }
      if (!account) {
        account = await tx.chartOfAccount.findFirst({ where: { businessId, code: definition.code } });
        const canAdoptLegacyFreightCharges =
          definition.key === 'FREIGHT_CHARGES' && account?.systemKey === 'FREIGHT_OUTWARD_INCOME';
        if (account && account.group === definition.group && (!account.systemKey || canAdoptLegacyFreightCharges)) {
          account = await tx.chartOfAccount.update({ where: { id: account.id }, data: { systemKey: definition.key, isActive: true, isSystem: true } });
        }
      }
      if (!account) {
        account = await tx.chartOfAccount.create({
          data: {
            businessId,
            code: definition.code,
            name: definition.name,
            group: definition.group,
            subGroup: definition.subGroup,
            systemKey: definition.key,
            isSystem: true,
            isActive: true,
            description: 'System account provisioned for accounting mappings',
          },
        });
      } else if (account.group !== definition.group) {
        const safeCode = `SYS_${definition.key}`;
        account = await tx.chartOfAccount.findFirst({ where: { businessId, systemKey: definition.key } })
          || await tx.chartOfAccount.create({
            data: {
              businessId,
              code: safeCode,
              name: definition.name,
              group: definition.group,
              subGroup: definition.subGroup,
              systemKey: definition.key,
              isSystem: true,
              isActive: true,
              description: 'System account provisioned for accounting mappings',
            },
          });
      }
      accountsByKey.set(definition.key, account);
    }

    const existing = await tx.accountingSettings.findUnique({ where: { businessId } });
    const current = (existing?.accountMappings || {}) as Record<string, unknown>;
    const mappings: Record<string, string> = {};
    for (const definition of ESSENTIAL_SYSTEM_ACCOUNTS) {
      const configured = current[definition.key];
      const configuredAccount = typeof configured === 'string'
        ? await tx.chartOfAccount.findFirst({ where: { businessId, id: configured, isActive: true } })
        : null;
      if (configuredAccount) {
        try {
          this.validateSystemAccountMapping(definition.key, configuredAccount);
          mappings[definition.key] = configuredAccount.id;
        } catch {
          mappings[definition.key] = accountsByKey.get(definition.key).id;
        }
      } else {
        mappings[definition.key] = accountsByKey.get(definition.key).id;
      }
    }
    const mergedMappings = { ...current, ...mappings };
    delete mergedMappings.FREIGHT_OUTWARD;
    if (!existing) {
      return tx.accountingSettings.create({ data: { businessId, accountMappings: mergedMappings } });
    }
    return tx.accountingSettings.update({ where: { businessId }, data: { accountMappings: mergedMappings } });
  }

  async updateAccountingSettings(businessId: string, dto: any, actorId?: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.ensureEssentialAccountsAndMappings(tx, businessId);
      const accountIds = [dto.defaultCashAccountId, dto.defaultBankAccountId].filter(Boolean);
      if (accountIds.length) {
        const accounts = await tx.chartOfAccount.findMany({ where: { businessId, id: { in: accountIds }, isActive: true }, select: { id: true, isCash: true, isBank: true } });
        if (accounts.length !== accountIds.length) throw new BadRequestException('Configured accounting accounts must belong to this business and be active');
        if (dto.defaultCashAccountId && !accounts.find((account) => account.id === dto.defaultCashAccountId && account.isCash)) throw new BadRequestException('Default cash account must be marked as cash');
        if (dto.defaultBankAccountId && !accounts.find((account) => account.id === dto.defaultBankAccountId && account.isBank)) throw new BadRequestException('Default bank account must be marked as bank');
      }
      const mappingIds = Object.values(dto.accountMappings || {}).filter(Boolean) as string[];
      if (mappingIds.length) {
        const mappedAccounts = await tx.chartOfAccount.findMany({ where: { businessId, id: { in: mappingIds }, isActive: true }, select: { id: true, group: true, isCash: true, isBank: true } });
        if (mappedAccounts.length !== new Set(mappingIds).size) throw new BadRequestException('Every account mapping must reference an active account in this business');
        const mappedById = new Map(mappedAccounts.map((account: any) => [account.id, account]));
        for (const [systemKey, accountId] of Object.entries(dto.accountMappings || {})) {
          if (accountId) this.validateSystemAccountMapping(systemKey, mappedById.get(accountId as string));
        }
      }
      if (dto.cashFlowClassifications) {
        const validClasses = new Set(['OPERATING', 'INVESTING', 'FINANCING', 'NON_CASH']);
        if (Object.values(dto.cashFlowClassifications as Record<string, unknown>).some((value) => typeof value !== 'string' || !validClasses.has(value))) throw new BadRequestException('Cash-flow classifications must be OPERATING, INVESTING, FINANCING, or NON_CASH');
      }
      const settings = await tx.accountingSettings.upsert({ where: { businessId }, create: { businessId, ...dto }, update: dto });
      await this.recordAudit(tx, businessId, 'UPDATE', settings.id, actorId, { changed: Object.keys(dto) }, 'AccountingSettings');
      return settings;
    });
  }

  async createFiscalPeriod(businessId: string, dto: { name: string; startDate: string; endDate: string }, actorId?: string) {
    const name = dto.name?.trim();
    const startDate = new Date(`${dto.startDate}T00:00:00.000Z`);
    const endDate = new Date(`${dto.endDate}T23:59:59.999Z`);
    if (!name || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      throw new BadRequestException('Fiscal period dates are invalid');
    }
    return this.prisma.$transaction(async (tx) => {
      const overlap = await tx.fiscalPeriod.findFirst({
        where: { businessId, startDate: { lte: endDate }, endDate: { gte: startDate } },
      });
      if (overlap) throw new BadRequestException(`Fiscal period overlaps ${overlap.name}`);
      let financialYear: any = null;
      if (tx.financialYear?.findFirst) {
        financialYear = await tx.financialYear.findFirst({ where: { businessId, name } });
        if (financialYear?.isClosed) throw new BadRequestException(`Financial year "${name}" is closed`);
        if (!financialYear) {
          financialYear = await tx.financialYear.create({ data: { businessId, name, startDate, endDate, isActive: true } });
        } else if (financialYear.startDate.getTime() !== startDate.getTime() || financialYear.endDate.getTime() !== endDate.getTime()) {
          financialYear = await tx.financialYear.update({ where: { id: financialYear.id }, data: { startDate, endDate, isActive: true } });
        }
      }
      const periods: Array<{ name: string; startDate: Date; endDate: Date }> = [];
      let cursor = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1));
      while (cursor <= endDate) {
        const monthStart = new Date(cursor);
        const nextMonth = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
        const monthEnd = new Date(nextMonth.getTime() - 1);
        const periodStart = monthStart < startDate ? new Date(startDate) : monthStart;
        const periodEnd = monthEnd > endDate ? new Date(endDate) : monthEnd;
        const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(monthStart);
        periods.push({ name: `${name} · ${monthLabel}`, startDate: periodStart, endDate: periodEnd });
        cursor = nextMonth;
      }
      const created = [];
      for (const periodInput of periods) {
        const period = await tx.fiscalPeriod.create({ data: { businessId, ...periodInput, isActive: true, ...(financialYear ? { financialYearId: financialYear.id } : {}) } });
        await this.recordAudit(tx, businessId, 'CREATE', period.id, actorId, periodInput, 'FiscalPeriod');
        created.push(period);
      }
      return created;
    });
  }

  async setFiscalPeriodLock(businessId: string, id: string, isLocked: boolean, actorId?: string, reason?: string) {
    const normalizedReason = reason?.trim();
    if (!normalizedReason) throw new BadRequestException('A reason is required when locking or reopening an accounting period');
    return this.prisma.$transaction(async (tx) => {
      const period = await tx.fiscalPeriod.findFirst({ where: { id, businessId } });
      if (!period) throw new BadRequestException('Fiscal period not found');
      if (period.isLocked === isLocked) throw new BadRequestException(`Fiscal period is already ${isLocked ? 'locked' : 'open'}`);
      if (!isLocked && period.financialYearId && tx.financialYear?.findFirst) {
        const year = await tx.financialYear.findFirst({ where: { id: period.financialYearId, businessId } });
        if (year?.isClosed) throw new BadRequestException('Financial year is closed; use the authorized financial year reopen action');
      }
      const updated = await tx.fiscalPeriod.update({ where: { id }, data: { isLocked } });
      await this.recordAudit(tx, businessId, isLocked ? 'LOCK' : 'REOPEN', id, actorId, { from: period.isLocked, to: isLocked, reason: normalizedReason }, 'FiscalPeriod');
      return updated;
    });
  }

  async deleteFinancialYear(businessId: string, id: string, actorId?: string) {
    if (!this.prisma.financialYear?.findFirst) {
      throw new BadRequestException('Financial Year management is unavailable until the Accounting migration is applied');
    }
    return this.prisma.$transaction(async (tx) => {
      const year = await tx.financialYear.findFirst({ where: { id, businessId, isActive: true } });
      if (!year) throw new BadRequestException('Financial year not found');

      // Include date-based matches so legacy journals/opening balances that pre-date
      // the FY migration cannot be detached from their accounting year accidentally.
      const [journalCount, openingBalanceCount] = await Promise.all([
        tx.journalEntry.count({
          where: {
            businessId,
            OR: [
              { financialYearId: id },
              { date: { gte: year.startDate, lte: year.endDate } },
            ],
          },
        }),
        tx.openingBalanceBatch.count({
          where: {
            businessId,
            OR: [
              { financialYearId: id },
              { openingDate: { gte: year.startDate, lte: year.endDate } },
            ],
          },
        }),
      ]);

      if (journalCount || openingBalanceCount) {
        throw new BadRequestException(
          `Financial year cannot be deleted because it contains ${journalCount} journal entr${journalCount === 1 ? 'y' : 'ies'} and ${openingBalanceCount} opening balance batch${openingBalanceCount === 1 ? '' : 'es'}`,
        );
      }

      await tx.fiscalPeriod.deleteMany({
        where: {
          businessId,
          OR: [
            { financialYearId: id },
            { name: year.name },
            { name: { startsWith: `${year.name} ·` } },
          ],
        },
      });
      await tx.financialYear.delete({ where: { id } });
      await this.recordAudit(tx, businessId, 'DELETE', id, actorId, { name: year.name, startDate: year.startDate, endDate: year.endDate }, 'FinancialYear');
      return { deleted: true, id, name: year.name };
    });
  }

  async reopenFiscalYear(businessId: string, id: string, actorId?: string, reason?: string) {
    const normalizedReason = reason?.trim();
    if (!normalizedReason) throw new BadRequestException('A reason is required when reopening a financial year');
    if (!this.prisma.financialYear?.findFirst) throw new BadRequestException('Financial Year management is unavailable until the Accounting migration is applied');
    return this.prisma.$transaction(async (tx) => {
      const year = await tx.financialYear.findFirst({ where: { id, businessId, isActive: true } });
      if (!year) throw new BadRequestException('Financial year not found');
      if (!year.isClosed) throw new BadRequestException('Financial year is already open');
      await tx.financialYear.update({ where: { id }, data: { isClosed: false, closedAt: null, closedById: null, closeReason: null } });
      const periods = await tx.fiscalPeriod.updateMany({ where: { businessId, financialYearId: id }, data: { isLocked: false } });
      await this.recordAudit(tx, businessId, 'REOPEN', id, actorId, { reason: normalizedReason, unlockedPeriods: periods.count }, 'FinancialYear');
      return { id, name: year.name, reopened: true, unlockedPeriods: periods.count };
    });
  }

  async closeFiscalYear(businessId: string, id: string, actorId?: string, reason?: string) {
    const normalizedReason = reason?.trim();
    if (!normalizedReason) throw new BadRequestException('A reason is required when closing a financial year');
    const requested = await this.prisma.fiscalPeriod.findFirst({ where: { id, businessId, isActive: true } });
    if (!requested) throw new BadRequestException('Financial year period not found');
    const yearName = requested.name.split(' · ')[0];
    const financialYear = this.prisma.financialYear?.findFirst
      ? await this.prisma.financialYear.findFirst({ where: { businessId, id: requested.financialYearId || undefined, name: requested.financialYearId ? undefined : yearName, isActive: true } })
      : null;
    const yearPeriods = await this.prisma.fiscalPeriod.findMany({
      where: { businessId, isActive: true, OR: [{ name: yearName }, { name: { startsWith: `${yearName} ·` } }] },
      orderBy: { startDate: 'asc' },
    });
    const yearStart = yearPeriods.reduce((min, period) => period.startDate < min ? period.startDate : min, requested.startDate);
    const yearEnd = yearPeriods.reduce((max, period) => period.endDate > max ? period.endDate : max, requested.endDate);
    const pendingEntries = await this.prisma.journalEntry.count({ where: { businessId, status: { in: ['DRAFT', 'PENDING_APPROVAL'] }, date: { gte: yearStart, lte: yearEnd } } });
    if (pendingEntries) throw new BadRequestException(`${pendingEntries} pending accounting entr${pendingEntries === 1 ? 'y remains' : 'ies remain'} in this financial year`);
    const trialBalance = await this.getTrialBalance(businessId, { to: yearEnd });
    if (!trialBalance.isBalanced) throw new BadRequestException('Trial Balance is not balanced; resolve the discrepancy before closing this financial year');
    const reconciliation = await this.getReconciliationHealth(businessId, { to: yearEnd });
    const reconciliationIssues = reconciliation.filter((check: any) => check.status === 'MISMATCH');
    if (reconciliationIssues.length) throw new BadRequestException(`Resolve ${reconciliationIssues.length} reconciliation discrepanc${reconciliationIssues.length === 1 ? 'y' : 'ies'} before closing this financial year`);
    return this.prisma.$transaction(async (tx) => {
      const year = await tx.fiscalPeriod.findFirst({ where: { id, businessId, isActive: true } });
      if (!year) throw new BadRequestException('Financial year period not found');
      const existingClose = await tx.journalEntry.findFirst({ where: { businessId, sourceType: 'YEAR_END_CLOSE', sourceId: id, status: 'POSTED' } });
      const yearRecord = tx.financialYear?.findFirst
        ? await tx.financialYear.findFirst({ where: { businessId, ...((financialYear?.id || year.financialYearId) ? { id: financialYear?.id || year.financialYearId || undefined } : { name: yearName }) } })
        : null;
      if (yearRecord?.isClosed && existingClose) return { id, name: yearName, closed: true, lockedPeriods: 0, journalEntryId: existingClose.id };
      if (year.isLocked && existingClose) return { id, name: yearName, closed: true, lockedPeriods: 0, journalEntryId: existingClose.id };
      if (year.isLocked) throw new BadRequestException('Financial year is already locked and has no recorded closing entry');

      const profitAndLossLines = await tx.journalLine.findMany({
        where: { journalEntry: { businessId, status: 'POSTED', date: { gte: yearStart, lte: yearEnd } }, account: { group: { in: ['INCOME', 'EXPENSE'] } } },
        select: { accountId: true, debit: true, credit: true, account: { select: { group: true } } },
      });
      const totals = new Map<string, { group: string; debit: Prisma.Decimal; credit: Prisma.Decimal }>();
      for (const line of profitAndLossLines) {
        const current = totals.get(line.accountId) || { group: line.account.group, debit: this.decimal(0), credit: this.decimal(0) };
        current.debit = current.debit.add(this.decimal(line.debit));
        current.credit = current.credit.add(this.decimal(line.credit));
        totals.set(line.accountId, current);
      }
      const closingLines: AccountingJournalLineInput[] = [];
      let currentYearProfitLoss = this.decimal(0);
      for (const [accountId, total] of totals) {
        const balance = total.group === 'INCOME' ? total.credit.sub(total.debit) : total.debit.sub(total.credit);
        if (balance.isZero()) continue;
        if (total.group === 'INCOME') {
          closingLines.push({ accountId, debit: balance.gt(0) ? balance.toFixed(2) : 0, credit: balance.lt(0) ? balance.abs().toFixed(2) : 0, notes: `Year-end closing ${yearName}` });
          currentYearProfitLoss = currentYearProfitLoss.add(balance);
        } else {
          closingLines.push({ accountId, debit: balance.lt(0) ? balance.abs().toFixed(2) : 0, credit: balance.gt(0) ? balance.toFixed(2) : 0, notes: `Year-end closing ${yearName}` });
          currentYearProfitLoss = currentYearProfitLoss.sub(balance);
        }
      }
      const drawingsAccount = await this.resolveSystemAccount(tx, businessId, 'OWNER_DRAWINGS', '3030');
      const capitalAccount = await this.resolveSystemAccount(tx, businessId, 'OWNER_CAPITAL', '3010');
      const currentYearAccount = await this.resolveSystemAccount(tx, businessId, 'CURRENT_YEAR_PROFIT_LOSS', '3040');
      const drawingsLines = await tx.journalLine.findMany({
        where: { accountId: drawingsAccount.id, journalEntry: { businessId, status: 'POSTED', date: { gte: yearStart, lte: yearEnd }, sourceType: { not: 'YEAR_END_CLOSE' } } },
        select: { debit: true, credit: true },
      });
      const drawingsBalance = drawingsLines.reduce((sum: Prisma.Decimal, line: any) => sum.add(this.decimal(line.debit)).sub(this.decimal(line.credit)), this.decimal(0));
      if (!currentYearProfitLoss.isZero()) {
        closingLines.push({ accountId: currentYearAccount.id, debit: currentYearProfitLoss.lt(0) ? currentYearProfitLoss.abs().toFixed(2) : 0, credit: currentYearProfitLoss.gt(0) ? currentYearProfitLoss.toFixed(2) : 0, notes: `Current year profit/loss ${yearName}` });
        const retainedEarnings = await this.resolveSystemAccount(tx, businessId, 'RETAINED_EARNINGS', '3020');
        closingLines.push({ accountId: currentYearAccount.id, debit: currentYearProfitLoss.gt(0) ? currentYearProfitLoss.toFixed(2) : 0, credit: currentYearProfitLoss.lt(0) ? currentYearProfitLoss.abs().toFixed(2) : 0, notes: `Transfer current year profit/loss ${yearName}` });
        closingLines.push({ accountId: retainedEarnings.id, debit: currentYearProfitLoss.lt(0) ? currentYearProfitLoss.abs().toFixed(2) : 0, credit: currentYearProfitLoss.gt(0) ? currentYearProfitLoss.toFixed(2) : 0, notes: `Retained earnings carry-forward ${yearName}` });
      }
      if (!drawingsBalance.isZero()) {
        closingLines.push({ accountId: drawingsAccount.id, debit: drawingsBalance.lt(0) ? drawingsBalance.abs().toFixed(2) : 0, credit: drawingsBalance.gt(0) ? drawingsBalance.toFixed(2) : 0, notes: `Drawings adjustment ${yearName}` });
        closingLines.push({ accountId: capitalAccount.id, debit: drawingsBalance.gt(0) ? drawingsBalance.toFixed(2) : 0, credit: drawingsBalance.lt(0) ? drawingsBalance.abs().toFixed(2) : 0, notes: `Drawings adjustment against capital ${yearName}` });
      }
      let journalEntryId: string | null = null;
      let carryForwardJournalId: string | null = null;
      if (closingLines.length) {
        await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `accounting-year-close:${businessId}:${id}`);
        const entryNumber = await this.nextJournalNumber(tx, businessId, undefined, yearEnd, 'JRN-CLOSE-');
        const journal = await this.createBalancedJournal(tx, { businessId, entryNumber, date: yearEnd, financialYearId: yearRecord?.id, skipBackdatedCheck: true, narration: `Year-end closing ${yearName}`, reference: yearName, sourceType: 'YEAR_END_CLOSE', sourceId: id, idempotencyKey: `year-end-close:${id}`, createdById: actorId, lines: closingLines });
        journalEntryId = journal.id;
      }
      if (yearRecord && tx.financialYear?.findFirst) {
        const nextYear = await tx.financialYear.findFirst({ where: { businessId, isActive: true, startDate: { gt: yearEnd } }, orderBy: { startDate: 'asc' } });
        if (nextYear) {
          const existingCarryForward = await tx.journalEntry.findFirst({ where: { businessId, idempotencyKey: `opening-carry-forward:${yearRecord.id}:${nextYear.id}` }, select: { id: true } });
          if (!existingCarryForward) {
            const balanceLines = await tx.journalLine.findMany({
              where: { journalEntry: { businessId, status: 'POSTED', date: { lte: yearEnd }, OR: [{ sourceType: null }, { sourceType: { not: 'REVERSAL' } }] }, account: { group: { in: ['ASSET', 'LIABILITY', 'EQUITY'] } } },
              select: { accountId: true, debit: true, credit: true },
            });
            const balances = new Map<string, Prisma.Decimal>();
            for (const line of balanceLines) balances.set(line.accountId, (balances.get(line.accountId) || this.decimal(0)).add(this.decimal(line.debit)).sub(this.decimal(line.credit)));
            const carryForwardLines = [...balances.entries()].filter(([, balance]) => !balance.isZero()).map(([accountId, balance]) => ({ accountId, debit: balance.gt(0) ? balance.toFixed(2) : 0, credit: balance.lt(0) ? balance.abs().toFixed(2) : 0, notes: `Opening balance carried forward from ${yearName}` }));
            if (carryForwardLines.length) {
              const entryNumber = await this.nextJournalNumber(tx, businessId, undefined, nextYear.startDate, 'JRN-CARRY-');
              const carryForward = await this.createBalancedJournal(tx, { businessId, entryNumber, date: nextYear.startDate, financialYearId: nextYear.id, skipBackdatedCheck: true, narration: `Opening balances carried forward from ${yearName}`, reference: nextYear.name, sourceType: 'OPENING_BALANCE_CARRY_FORWARD', sourceId: nextYear.id, idempotencyKey: `opening-carry-forward:${yearRecord.id}:${nextYear.id}`, createdById: actorId, lines: carryForwardLines });
              carryForwardJournalId = carryForward.id;
            }
          } else {
            carryForwardJournalId = existingCarryForward.id;
          }
        }
      }
      const result = await tx.fiscalPeriod.updateMany({
        where: { businessId, isActive: true, OR: [{ name: yearName }, { name: { startsWith: `${yearName} ·` } }], isLocked: false },
        data: { isLocked: true },
      });
      if (yearRecord && tx.financialYear?.update) {
        await tx.financialYear.update({ where: { id: yearRecord.id }, data: { isClosed: true, closedAt: new Date(), closedById: actorId || null, closeReason: normalizedReason } });
      }
      await this.recordAudit(tx, businessId, 'CLOSE', id, actorId, { lockedPeriods: result.count, journalEntryId, carryForwardJournalId, startDate: yearStart, endDate: yearEnd, reason: normalizedReason }, 'FiscalYear');
      return { id, name: yearName, closed: true, lockedPeriods: result.count, journalEntryId, carryForwardJournalId };
    });
  }

  async getOpeningBalanceBatches(businessId: string) {
    return this.prisma.openingBalanceBatch.findMany({ where: { businessId }, include: { lines: { include: { account: true } }, branch: true, journalEntry: true }, orderBy: { openingDate: 'desc' } });
  }

  async createOpeningBalance(businessId: string, dto: any, createdById?: string) {
    const openingDate = new Date(dto.openingDate);
    if (Number.isNaN(openingDate.getTime())) throw new BadRequestException('A valid opening date is required');
    const lines = dto.lines || [];
    this.validateLines(lines);
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({ where: { id: dto.branchId, businessId, isActive: true } });
      if (!branch) throw new BadRequestException('Opening balance branch does not belong to this business');
      const accountingContext = await this.assertOpenFiscalPeriod(tx, businessId, openingDate, dto.financialYearId);
      const existing = await tx.openingBalanceBatch.findFirst({ where: { businessId, branchId: dto.branchId, openingDate } });
      if (existing) throw new BadRequestException('An opening balance batch already exists for this branch and date');
      const accountIds = Array.from(new Set<string>(lines.map((line: any) => String(line.accountId))));
      const accounts = await tx.chartOfAccount.findMany({ where: { businessId, id: { in: accountIds }, isActive: true }, select: { id: true } });
      if (accounts.length !== new Set(lines.map((line: any) => line.accountId)).size) throw new BadRequestException('Every opening balance line must reference an active account in this business');
      await this.assertManualControlParties(tx, businessId, lines);
      const batch = await tx.openingBalanceBatch.create({ data: { businessId, branchId: dto.branchId, openingDate, financialYearId: accountingContext.financialYear?.id || dto.financialYearId || null, status: dto.finalize ? 'FINALIZED' : 'DRAFT', createdById: createdById || null, finalizedAt: dto.finalize ? new Date() : null, lines: { create: lines.map((line: any) => ({ accountId: line.accountId, debit: this.money(this.decimal(line.debit)), credit: this.money(this.decimal(line.credit)), partyType: line.partyType || null, partyId: line.partyId || null })) } } });
      if (!dto.finalize) return tx.openingBalanceBatch.findUnique({ where: { id: batch.id }, include: { lines: true } });
      await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `accounting-journal:${businessId}`);
      const entryNumber = await this.nextJournalNumber(tx, businessId, dto.branchId, openingDate, 'JRN-OPENING-');
      const journal = await this.createBalancedJournal(tx, { businessId, entryNumber, date: openingDate, financialYearId: accountingContext.financialYear?.id, branchId: dto.branchId, narration: 'Opening balance entry', reference: batch.id, sourceType: 'OPENING_BALANCE', sourceId: batch.id, idempotencyKey: `opening-balance:${batch.id}`, createdById, lines: lines.map((line: any) => ({ accountId: line.accountId, debit: line.debit, credit: line.credit, partyType: line.partyType, partyId: line.partyId })) });
      await tx.openingBalanceBatch.update({ where: { id: batch.id }, data: { journalEntryId: journal.id } });
      await this.recordAudit(tx, businessId, 'POST', journal.id, createdById, { openingBalanceBatchId: batch.id });
      return tx.openingBalanceBatch.findUnique({ where: { id: batch.id }, include: { lines: true, journalEntry: true } });
    });
  }

  async finalizeOpeningBalance(businessId: string, batchId: string, createdById?: string) {
    return this.prisma.$transaction(async (tx) => {
      const batch = await tx.openingBalanceBatch.findFirst({ where: { id: batchId, businessId, status: 'DRAFT' }, include: { lines: true } });
      if (!batch) throw new BadRequestException('Only an existing draft opening balance batch can be finalized');
      this.validateLines(batch.lines as any);
      await this.assertManualControlParties(tx, businessId, batch.lines as any);
      const accountingContext = await this.assertOpenFiscalPeriod(tx, businessId, batch.openingDate, (batch as any).financialYearId || undefined);
      await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `accounting-journal:${businessId}`);
      const entryNumber = await this.nextJournalNumber(tx, businessId, batch.branchId, batch.openingDate, 'JRN-OPENING-');
      const journal = await this.createBalancedJournal(tx, { businessId, entryNumber, date: batch.openingDate, financialYearId: accountingContext.financialYear?.id, branchId: batch.branchId, narration: 'Opening balance entry', reference: batch.id, sourceType: 'OPENING_BALANCE', sourceId: batch.id, idempotencyKey: `opening-balance:${batch.id}`, createdById, lines: batch.lines.map((line) => ({ accountId: line.accountId, debit: line.debit.toString(), credit: line.credit.toString(), partyType: line.partyType || undefined, partyId: line.partyId || undefined })) });
      const finalized = await tx.openingBalanceBatch.update({ where: { id: batch.id }, data: { status: 'FINALIZED', journalEntryId: journal.id, finalizedAt: new Date() }, include: { lines: true, journalEntry: true } });
      await this.recordAudit(tx, businessId, 'FINALIZE', batch.id, createdById, { journalEntryId: journal.id }, 'OpeningBalanceBatch');
      return finalized;
    });
  }

  private validateLines(lines: CreateJournalDto['lines']) {
    if (!Array.isArray(lines) || lines.length < 2) {
      throw new BadRequestException('A journal entry must contain at least two lines');
    }
    let debit = this.decimal(0);
    let credit = this.decimal(0);
    for (const line of lines) {
      const dr = this.decimal(line.debit);
      const cr = this.decimal(line.credit);
      if (dr.lt(0) || cr.lt(0) || (dr.gt(0) && cr.gt(0)) || dr.add(cr).eq(0)) {
        throw new BadRequestException('Each journal line must contain exactly one positive debit or credit amount');
      }
      debit = debit.add(dr);
      credit = credit.add(cr);
    }
    if (!debit.eq(credit)) {
      throw new BadRequestException(`Unbalanced journal: debit ${this.money(debit)} must equal credit ${this.money(credit)}`);
    }
  }

  /** Shared posting primitive for sales, purchases, POS and future income/expense adapters. */
  async createBalancedJournal(tx: any, params: AccountingJournalInput) {
    const lines = params.lines as CreateJournalDto['lines'];
    this.validateLines(lines);
    if (!(params.date instanceof Date) || Number.isNaN(params.date.getTime())) {
      throw new BadRequestException('A valid journal date is required');
    }
    if (!params.skipBackdatedCheck) await this.assertManualPostingDate(tx, params.businessId, params.date);
    const accountingContext = await this.assertOpenFiscalPeriod(tx, params.businessId, params.date, params.financialYearId);
    await this.assertAccounts(tx, params.businessId, lines);
    await this.assertVoucherSemantics(tx, params.businessId, params.sourceType, lines);
    if (params.branchId) {
      const branch = await tx.branch.findFirst({ where: { id: params.branchId, businessId: params.businessId, isActive: true } });
      if (!branch) throw new BadRequestException('Journal branch does not belong to this business');
    }
    if (params.idempotencyKey) {
      const existing = await tx.journalEntry.findFirst({ where: { businessId: params.businessId, idempotencyKey: params.idempotencyKey } });
      if (existing) return existing;
    }
    const status = params.status || 'POSTED';
    const entry = await tx.journalEntry.create({
      data: {
        businessId: params.businessId,
        financialYearId: accountingContext.financialYear?.id || params.financialYearId || null,
        entryNumber: params.entryNumber,
        date: params.date,
        narration: params.narration,
        reference: params.reference || null,
        branchId: params.branchId || null,
        sourceType: params.sourceType || null,
        sourceId: params.sourceId || null,
        purchaseInvoiceId: params.purchaseInvoiceId || null,
        grnId: params.grnId || null,
        idempotencyKey: params.idempotencyKey || null,
        status: status as any,
        isPosted: status === 'POSTED',
        createdById: params.createdById || null,
        postedById: status === 'POSTED' ? params.createdById || null : null,
        reversalOfId: params.reversalOfId || null,
      },
    });
    const resolvedLines = await this.normalizeBranchAccountLines(
      tx,
      params.businessId,
      params.branchId || undefined,
      params.lines,
    );
    await tx.journalLine.createMany({
      data: resolvedLines.map((line) => ({
        journalEntryId: entry.id,
        accountId: line.accountId,
        debit: this.money(this.decimal(line.debit)),
        credit: this.money(this.decimal(line.credit)),
        notes: line.notes,
        partyType: line.partyType,
        partyId: line.partyId,
        purchaseInvoiceId: line.purchaseInvoiceId || params.purchaseInvoiceId || null,
        grnId: line.grnId || params.grnId || null,
      })),
    });
    await this.recordAudit(tx, params.businessId, status === 'POSTED' ? 'POST' : 'CREATE', entry.id, params.createdById);
    return entry;
  }

  /**
   * Records migrated/opening inventory stock in Accounting without touching
   * Purchases or Accounts Payable: Dr 1020 Inventory / Cr 3010 Owner's Capital.
   */
  async postOpeningStockJournal(
    tx: any,
    params: {
      businessId: string;
      branchId?: string | null;
      date?: Date;
      amount: number;
      reference?: string;
      narration?: string;
      idempotencyKey?: string;
      actorId?: string;
    },
  ) {
    const roundedAmount = Number(this.decimal(params.amount || 0).toFixed(2));
    if (roundedAmount <= 0) return null;

    if (params.idempotencyKey && tx.journalEntry?.findFirst) {
      const existing = await tx.journalEntry.findFirst({
        where: { businessId: params.businessId, idempotencyKey: params.idempotencyKey },
      });
      if (existing) return existing;
    }

    const [inventoryAcc, ownerCapitalAcc, retainedEarningsAcc] = await Promise.all([
      this.findSystemAccount(tx, params.businessId, 'INVENTORY', '1020', params.branchId || undefined),
      this.findSystemAccount(tx, params.businessId, 'OWNER_CAPITAL', '3010', params.branchId || undefined),
      this.findSystemAccount(tx, params.businessId, 'RETAINED_EARNINGS', '3020', params.branchId || undefined),
    ]);
    const equityAcc = ownerCapitalAcc || retainedEarningsAcc;
    if (!inventoryAcc || !equityAcc) return null;

    const postingDate = params.date && !Number.isNaN(params.date.getTime()) ? params.date : new Date();
    const entryNumber = await this.nextJournalNumber(
      tx,
      params.businessId,
      params.branchId || undefined,
      postingDate,
      'JRN-OPENING-STOCK-',
    );

    return this.createBalancedJournal(tx, {
      businessId: params.businessId,
      entryNumber,
      date: postingDate,
      branchId: params.branchId || undefined,
      skipBackdatedCheck: true,
      narration: params.narration || 'Opening stock inventory valuation',
      reference: params.reference || 'OPENING-STOCK',
      sourceType: 'OPENING_STOCK',
      idempotencyKey: params.idempotencyKey,
      createdById: params.actorId,
      lines: [
        {
          accountId: inventoryAcc.id,
          debit: roundedAmount,
          credit: 0,
          notes: params.narration || 'Opening inventory stock balance',
        },
        {
          accountId: equityAcc.id,
          debit: 0,
          credit: roundedAmount,
          notes: 'Opening stock capital offset',
        },
      ],
    });
  }

  async resolveSystemAccount(tx: any, businessId: string, systemKey: string, fallbackCode?: string, branchId?: string) {
    const configured = tx.accountingSettings?.findUnique
      ? await tx.accountingSettings.findUnique({ where: { businessId }, select: { accountMappings: true } })
      : null;
    const mappedId = (configured?.accountMappings as Record<string, unknown> | null)?.[systemKey];
    if (typeof mappedId === 'string' && mappedId) {
      const mapped = await tx.chartOfAccount.findFirst({ where: { businessId, id: mappedId, isActive: true } });
      if (!mapped) throw new BadRequestException(`Configured accounting account mapping ${systemKey} is invalid or inactive`);
      this.validateSystemAccountMapping(systemKey, mapped);
      if (branchId && mapped.branchId && mapped.branchId !== branchId) {
        const branchSibling = await tx.chartOfAccount.findFirst({
          where: {
            businessId,
            branchId,
            isActive: true,
            OR: [
              ...(mapped.systemKey ? [{ systemKey: mapped.systemKey }] : []),
              { code: mapped.code },
            ],
          },
        });
        if (branchSibling) return branchSibling;
      }
      return mapped;
    }
    const account = await tx.chartOfAccount.findFirst({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        isActive: true,
        OR: [{ systemKey }, ...(fallbackCode ? [{ code: fallbackCode }] : [])],
      },
    });
    if (!account) {
      const def = ESSENTIAL_SYSTEM_ACCOUNTS.find((d) => d.key === systemKey);
      if (def && tx.chartOfAccount?.create) {
        const resolvedBranchId =
          branchId ||
          (await tx.branch?.findFirst?.({
            where: { businessId, isActive: true },
            orderBy: [{ isHeadOffice: 'desc' }, { createdAt: 'asc' }],
            select: { id: true },
          }))?.id;
        return tx.chartOfAccount.create({
          data: {
            businessId,
            ...(resolvedBranchId ? { branchId: resolvedBranchId } : {}),
            code: def.code,
            name: def.name,
            group: def.group,
            subGroup: def.subGroup,
            systemKey: def.key,
            isSystem: true,
            isActive: true,
          },
        });
      }
      throw new BadRequestException(`Accounting account mapping ${systemKey} is not configured`);
    }
    return account;
  }

  /**
   * Create, update, or clear the balanced double-entry journal for a Partner's
   * opening outstanding balance (balance-sheet only: AR/AP vs Opening Balance Equity).
   */
  async syncPartnerOpeningBalanceJournal(
    tx: any,
    params: {
      businessId: string;
      branchId?: string | null;
      partyType: 'CUSTOMER' | 'SUPPLIER';
      partyId: string;
      partyName: string;
      signedAmount: number;
      asOfDate: Date;
      actorId?: string;
    },
  ) {
    const signed = Number(Number(params.signedAmount || 0).toFixed(2));
    const existingJournal = await tx.journalEntry.findFirst({
      where: {
        businessId: params.businessId,
        sourceType: { in: ['opening_balance', 'OPENING_BALANCE'] },
        sourceId: params.partyId,
        status: 'POSTED',
        lines: { some: { partyType: params.partyType, partyId: params.partyId } },
      },
      include: { lines: true },
      orderBy: { createdAt: 'asc' },
    });

    const previousLine = existingJournal?.lines?.find(
      (l: any) => l.partyType === params.partyType && l.partyId === params.partyId,
    );
    const previousSigned = previousLine
      ? params.partyType === 'CUSTOMER'
        ? Number(previousLine.debit || 0) - Number(previousLine.credit || 0)
        : Number(previousLine.credit || 0) - Number(previousLine.debit || 0)
      : 0;

    if (Math.abs(signed) < 0.01) {
      if (existingJournal) {
        await tx.journalLine.deleteMany({ where: { journalEntryId: existingJournal.id } });
        await tx.journalEntry.delete({ where: { id: existingJournal.id } });
        await this.recordAudit(tx, params.businessId, 'OPENING_BALANCE_CLEARED', existingJournal.id, params.actorId, {
          partyType: params.partyType,
          partyId: params.partyId,
          previousAmount: previousSigned,
          newAmount: 0,
        });
      }
      return null;
    }

    const branchId =
      params.branchId ||
      existingJournal?.branchId ||
      (await tx.branch?.findFirst?.({
        where: { businessId: params.businessId, isActive: true },
        orderBy: [{ isHeadOffice: 'desc' }, { createdAt: 'asc' }],
        select: { id: true },
      }))?.id;
    if (!branchId) {
      throw new BadRequestException('A valid branch is required to post partner opening balance');
    }

    const [controlAccount, equityAccount] = await Promise.all([
      params.partyType === 'CUSTOMER'
        ? this.resolveSystemAccount(tx, params.businessId, 'AR_CONTROL', '1030', branchId)
        : this.resolveSystemAccount(tx, params.businessId, 'AP_CONTROL', '2010', branchId),
      this.resolveSystemAccount(tx, params.businessId, 'OWNER_CAPITAL', '3010', branchId),
    ]);

    const absAmount = this.money(this.decimal(Math.abs(signed)));
    const isDue = signed > 0;
    const partyIsDebit = params.partyType === 'CUSTOMER' ? isDue : !isDue;

    const lines = partyIsDebit
      ? [
          {
            accountId: controlAccount.id,
            debit: absAmount,
            credit: '0.00',
            partyType: params.partyType,
            partyId: params.partyId,
            notes: `Opening Balance (${params.partyName})`,
          },
          {
            accountId: equityAccount.id,
            debit: '0.00',
            credit: absAmount,
            notes: `Opening Balance Equity (${params.partyName})`,
          },
        ]
      : [
          {
            accountId: equityAccount.id,
            debit: absAmount,
            credit: '0.00',
            notes: `Opening Balance Equity (${params.partyName})`,
          },
          {
            accountId: controlAccount.id,
            debit: '0.00',
            credit: absAmount,
            partyType: params.partyType,
            partyId: params.partyId,
            notes: `Opening Balance (${params.partyName})`,
          },
        ];

    const accountingContext = await this.resolveAccountingContext(tx, params.businessId, params.asOfDate);

    if (existingJournal) {
      await tx.journalLine.deleteMany({ where: { journalEntryId: existingJournal.id } });
      const updated = await tx.journalEntry.update({
        where: { id: existingJournal.id },
        data: {
          date: params.asOfDate,
          branchId,
          financialYearId: accountingContext.financialYear?.id || existingJournal.financialYearId,
          narration: 'Opening Balance',
          reference: `${params.partyType}:${params.partyId}`,
          sourceType: 'opening_balance',
          sourceId: params.partyId,
          lines: {
            create: lines.map((line) => ({
              accountId: line.accountId,
              debit: this.money(this.decimal(line.debit)),
              credit: this.money(this.decimal(line.credit)),
              notes: line.notes,
              partyType: line.partyType || null,
              partyId: line.partyId || null,
            })),
          },
        },
        include: { lines: true },
      });
      await this.recordAudit(tx, params.businessId, 'OPENING_BALANCE_UPDATED', updated.id, params.actorId, {
        partyType: params.partyType,
        partyId: params.partyId,
        previousAmount: previousSigned,
        newAmount: signed,
        asOfDate: params.asOfDate.toISOString(),
      });
      return updated;
    }

    const entryNumber = await this.nextJournalNumber(tx, params.businessId, branchId, params.asOfDate, 'JRN-OB-');
    const created = await this.createBalancedJournal(tx, {
      businessId: params.businessId,
      entryNumber,
      date: params.asOfDate,
      financialYearId: accountingContext.financialYear?.id,
      branchId,
      skipBackdatedCheck: true,
      narration: 'Opening Balance',
      reference: `${params.partyType}:${params.partyId}`,
      sourceType: 'opening_balance',
      sourceId: params.partyId,
      createdById: params.actorId,
      lines,
    });
    await this.recordAudit(tx, params.businessId, 'OPENING_BALANCE_CREATED', created.id, params.actorId, {
      partyType: params.partyType,
      partyId: params.partyId,
      previousAmount: 0,
      newAmount: signed,
      asOfDate: params.asOfDate.toISOString(),
    });
    return created;
  }

  /** Resolve the actual cash/bank ledger selected in Accounting Setup. */
  async resolveSettlementAccount(tx: any, businessId: string, mode: PaymentMode) {
    const isCash = mode === PaymentMode.CASH;
    const systemKey = isCash ? 'CASH_DEFAULT' : 'BANK_DEFAULT';
    const fallbackCode = isCash ? '1010' : '1000';
    const settings = tx.accountingSettings?.findUnique
      ? await tx.accountingSettings.findUnique({
          where: { businessId },
          select: { defaultCashAccountId: true, defaultBankAccountId: true },
        })
      : null;
    const selectedId = isCash ? settings?.defaultCashAccountId : settings?.defaultBankAccountId;
    const account = selectedId
      ? await tx.chartOfAccount.findFirst({ where: { id: selectedId, businessId, isActive: true } })
      : await this.resolveSystemAccount(tx, businessId, systemKey, fallbackCode);
    if (!account) throw new BadRequestException(`${isCash ? 'Cash' : 'Bank'} settlement account is not configured`);
    if (account.group !== 'ASSET' || (isCash ? !account.isCash : !account.isBank)) {
      throw new BadRequestException(`Selected ${isCash ? 'cash' : 'bank'} settlement account is not an active ${isCash ? 'cash' : 'bank'} asset account`);
    }
    return account;
  }

  async findSystemAccount(tx: any, businessId: string, systemKey: string, fallbackCode?: string, branchId?: string) {
    const configured = tx.accountingSettings?.findUnique
      ? await tx.accountingSettings.findUnique({ where: { businessId }, select: { accountMappings: true, defaultCashAccountId: true, defaultBankAccountId: true } })
      : null;
    const selectedId = systemKey === 'CASH_DEFAULT'
      ? configured?.defaultCashAccountId
      : systemKey === 'BANK_DEFAULT'
        ? configured?.defaultBankAccountId
        : null;
    if (selectedId) {
      const selected = await tx.chartOfAccount.findFirst({ where: { businessId, id: selectedId, isActive: true } });
      if (!selected) throw new BadRequestException(`Selected ${systemKey === 'CASH_DEFAULT' ? 'cash' : 'bank'} account is invalid or inactive`);
      this.validateSystemAccountMapping(systemKey, selected);
      if (branchId && selected.branchId && selected.branchId !== branchId) {
        const sibling = await tx.chartOfAccount.findFirst({
          where: {
            businessId,
            branchId,
            isActive: true,
            OR: [...(selected.systemKey ? [{ systemKey: selected.systemKey }] : []), { code: selected.code }],
          },
        });
        if (sibling) return sibling;
      }
      return selected;
    }
    const mappedId = (configured?.accountMappings as Record<string, unknown> | null)?.[systemKey];
    if (typeof mappedId === 'string' && mappedId) {
      const mapped = await tx.chartOfAccount.findFirst({ where: { businessId, id: mappedId, isActive: true } });
      if (mapped) {
        this.validateSystemAccountMapping(systemKey, mapped);
        if (branchId && mapped.branchId && mapped.branchId !== branchId) {
          const sibling = await tx.chartOfAccount.findFirst({
            where: {
              businessId,
              branchId,
              isActive: true,
              OR: [...(mapped.systemKey ? [{ systemKey: mapped.systemKey }] : []), { code: mapped.code }],
            },
          });
          if (sibling) return sibling;
        }
        return mapped;
      }
    }

    if (systemKey === 'FREIGHT_CHARGES') {
      const freightCharges = await tx.chartOfAccount.findFirst({
        where: {
          businessId,
          isActive: true,
          group: 'INCOME',
          OR: [
            { systemKey: 'FREIGHT_CHARGES' },
            { systemKey: 'FREIGHT_OUTWARD_INCOME' },
            { code: '4030' },
          ],
        },
      });
      if (freightCharges) return freightCharges;

      if (typeof tx.chartOfAccount?.create === 'function') {
        const existingCodes = await tx.chartOfAccount.findMany({
          where: { businessId },
          select: { code: true },
        });
        const usedCodes = new Set(existingCodes.map((account: { code: string }) => account.code));
        let codeNumber = 4030;
        while (usedCodes.has(String(codeNumber))) codeNumber += 10;
        return tx.chartOfAccount.create({
          data: {
            businessId,
            code: String(codeNumber),
            name: 'Freight Charges',
            group: 'INCOME',
            subGroup: 'Other Income',
            systemKey: 'FREIGHT_CHARGES',
            isSystem: true,
            isActive: true,
            description: 'Customer-collected freight and additional charges',
          },
        });
      }
    }

    return tx.chartOfAccount.findFirst({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        isActive: true,
        OR: [{ systemKey }, ...(fallbackCode ? [{ code: fallbackCode }] : [])],
      },
    });
  }

  async reverseJournal(tx: any, businessId: string, journalId: string, entryNumber: string, reason: string, branchId?: string, actorId?: string) {
    const original = await tx.journalEntry.findFirst({ where: { id: journalId, businessId, status: 'POSTED' }, include: { lines: true } });
    if (!original) throw new BadRequestException('Posted journal was not found or was already reversed');
    const reversal = await this.createBalancedJournal(tx, {
      businessId,
      entryNumber,
      date: new Date(),
      branchId: branchId || original.branchId || undefined,
      narration: `Reversal of ${original.entryNumber}: ${reason}`,
      reference: original.reference || original.entryNumber,
      sourceType: 'REVERSAL',
      sourceId: original.id,
      purchaseInvoiceId: original.purchaseInvoiceId || undefined,
      grnId: original.grnId || undefined,
      reversalOfId: original.id,
      createdById: actorId,
      lines: original.lines.map((line: any) => ({
        accountId: line.accountId,
        debit: line.credit,
        credit: line.debit,
        notes: `Reversal: ${line.notes || original.entryNumber}`,
        partyType: line.partyType,
        partyId: line.partyId,
        purchaseInvoiceId: line.purchaseInvoiceId || original.purchaseInvoiceId || undefined,
        grnId: line.grnId || original.grnId || undefined,
      })),
    });
    await tx.journalEntry.update({ where: { id: original.id }, data: { status: 'REVERSED', isPosted: false, reversedById: reversal.id } });
    if (original.sourceType === 'CUSTOMER_RECEIPT' && (original.sourceId || original.idempotencyKey?.startsWith('sales-payment:'))) {
      const legacyPaymentId = !original.sourceId && original.idempotencyKey?.startsWith('sales-payment:')
        ? original.idempotencyKey.slice('sales-payment:'.length)
        : null;
      const payment = await tx.payment.findFirst({
        where: { id: original.sourceId || legacyPaymentId || undefined, branch: { businessId } },
        include: { allocations: true },
      });
      for (const allocation of payment?.allocations || []) {
        if (!allocation.salesInvoiceId) continue;
        const invoice = await tx.salesInvoice.findUnique({ where: { id: allocation.salesInvoiceId } });
        if (!invoice) continue;
        const paidAmount = Math.max(0, Number((Number(invoice.paidAmount) - Number(allocation.amount)).toFixed(2)));
        await tx.salesInvoice.update({
          where: { id: invoice.id },
          data: {
            paidAmount,
            paymentStatus: paidAmount <= 0.01
              ? 'UNPAID'
              : paidAmount >= Number(invoice.grandTotal) - 0.005
                ? 'PAID'
                : 'PARTIALLY_PAID',
          },
        });
      }
      if (payment) await tx.paymentAllocation.deleteMany({ where: { paymentId: payment.id } });
    }
    if (original.sourceType === 'SALES_INVOICE' && original.sourceId) {
      const salesInv = await tx.salesInvoice.findUnique({
        where: { id: original.sourceId },
        select: { id: true, invoiceType: true, paidAmount: true },
      });
      if (salesInv && salesInv.invoiceType === 'POS_RECEIPT' && Number(salesInv.paidAmount) > 0) {
        await tx.paymentAllocation.deleteMany({ where: { salesInvoiceId: salesInv.id } });
        await tx.salesInvoice.update({
          where: { id: salesInv.id },
          data: { paidAmount: 0, paymentStatus: 'UNPAID' },
        });
      }
    }
    if (original.sourceType === 'SUPPLIER_PAYMENT' || original.sourceType === 'BOOKS_PAYMENT_SUPPLIER') {
      const purchasePayment = await tx.purchasePayment.findFirst({
        where: { businessId, journalEntryId: original.id, isDeleted: false },
        include: { allocations: true },
      });
      if (purchasePayment) {
        const affectedInvoiceIds = purchasePayment.allocations.map((a: any) => a.purchaseInvoiceId);
        await tx.purchasePaymentAllocation.deleteMany({ where: { purchasePaymentId: purchasePayment.id } });
        await tx.purchasePayment.update({
          where: { id: purchasePayment.id },
          data: {
            status: 'CANCELLED',
            allocatedAmount: '0.00',
            unallocatedAmount: '0.00',
            cancelledAt: new Date(),
            cancellationReason: reason,
            version: { increment: 1 },
          },
        });
        for (const invoiceId of affectedInvoiceIds) {
          const bill = await tx.purchaseInvoice.findUnique({
            where: { id: invoiceId },
            include: {
              paymentAllocations: {
                include: { purchasePayment: { select: { status: true, isDeleted: true } } },
              },
            },
          });
          if (!bill || bill.status === 'CANCELLED') continue;
          const activePaid = (bill.paymentAllocations || [])
            .filter((a: any) => !a.purchasePayment?.isDeleted && a.purchasePayment?.status === 'POSTED')
            .reduce((sum: number, a: any) => sum + Number(a.amount || 0), 0);
          const paidAmount = Number(activePaid.toFixed(2));
          const grandTotal = Number(bill.grandTotal);
          const balanceAmount = Math.max(0, Number((grandTotal - paidAmount).toFixed(2)));
          await tx.purchaseInvoice.update({
            where: { id: bill.id },
            data: {
              paidAmount: paidAmount.toFixed(2),
              balanceAmount: balanceAmount.toFixed(2),
              status: balanceAmount <= 0.01 ? 'PAID' : paidAmount > 0.005 ? 'PARTIALLY_PAID' : 'APPROVED',
              version: { increment: 1 },
            },
          });
        }
      }
    }
    if (original.sourceType === 'PURCHASE_INVOICE' && original.purchaseInvoiceId) {
      const bill = await tx.purchaseInvoice.findUnique({
        where: { id: original.purchaseInvoiceId },
        include: { paymentAllocations: true },
      });
      if (bill && bill.status !== 'CANCELLED') {
        if ((bill.paymentAllocations?.length || 0) > 0) {
          throw new BadRequestException('Reverse supplier payments before reversing this purchase invoice journal');
        }
        await tx.purchaseInvoice.update({
          where: { id: bill.id },
          data: {
            status: 'CANCELLED',
            cancelledAt: new Date(),
            cancellationReason: reason,
            balanceAmount: '0.00',
            version: { increment: 1 },
          },
        });
      }
    }
    await this.recordAudit(tx, businessId, 'REVERSE', original.id, actorId, { reversalId: reversal.id, reason }, 'JournalEntry');
    return reversal;
  }

  /**
   * Ensure journal lines posted for a specific branch point to that branch's
   * ChartOfAccount row (matching systemKey or code) when branch-scoped COA rows exist.
   */
  async normalizeBranchAccountLines<T extends { accountId: string }>(
    tx: any,
    businessId: string,
    branchId: string | undefined,
    lines: T[],
  ): Promise<T[]> {
    if (!branchId || typeof tx.chartOfAccount?.findMany !== 'function') return lines;
    const accountIds = [...new Set(lines.map((l) => l.accountId))];
    if (!accountIds.length) return lines;
    const sourceAccounts = await tx.chartOfAccount.findMany({
      where: { businessId, id: { in: accountIds } },
      select: { id: true, branchId: true, systemKey: true, code: true },
    });
    const mismatched = sourceAccounts.filter((a: any) => a.branchId && a.branchId !== branchId);
    if (!mismatched.length) return lines;

    const branchAccounts = await tx.chartOfAccount.findMany({
      where: { businessId, branchId, isActive: true },
      select: { id: true, systemKey: true, code: true },
    });
    const bySystemKey = new Map<string, string>();
    const byCode = new Map<string, string>();
    for (const ba of branchAccounts) {
      if (ba.systemKey) bySystemKey.set(ba.systemKey, ba.id);
      if (ba.code) byCode.set(ba.code, ba.id);
    }

    const remap = new Map<string, string>();
    for (const src of mismatched) {
      const targetId =
        (src.systemKey && bySystemKey.get(src.systemKey)) ||
        (src.code && byCode.get(src.code));
      if (targetId && targetId !== src.id) {
        remap.set(src.id, targetId);
      }
    }
    if (!remap.size) return lines;
    return lines.map((line) => ({
      ...line,
      accountId: remap.get(line.accountId) || line.accountId,
    }));
  }

  /**
   * Canonical filter for posted journal entries used across COA, GL, Trial Balance,
   * Balance Sheet, P&L, Cash/Bank Books, and Health Check.
   */
  private getPostedJournalEntryWhere(
    businessId: string,
    opts: {
      branchId?: string;
      from?: Date;
      to?: Date;
      before?: Date;
      includeYearEndClose?: boolean;
      includeDraft?: boolean;
    } = {},
  ): Prisma.JournalEntryWhereInput {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (opts.before) {
      dateFilter.lt = opts.before;
    } else {
      if (opts.from) dateFilter.gte = opts.from;
      if (opts.to) dateFilter.lte = opts.to;
    }
    const excludedSourceTypes = opts.includeYearEndClose
      ? ['REVERSAL']
      : ['REVERSAL', 'YEAR_END_CLOSE'];

    return {
      businessId,
      ...(opts.includeDraft ? {} : { status: 'POSTED' as const }),
      OR: [
        { sourceType: null },
        { sourceType: { notIn: excludedSourceTypes } },
      ],
      ...(Object.keys(dateFilter).length ? { date: dateFilter } : {}),
      ...(opts.branchId && opts.branchId !== 'ALL' ? { branchId: opts.branchId } : {}),
    };
  }

  /**
   * Resolve all ChartOfAccount IDs belonging to the same logical account
   * (shared systemKey or code across branch COA rows).
   */
  private async resolveLogicalAccountIds(businessId: string, accountId: string) {
    const account = await this.prisma.chartOfAccount.findFirst({
      where: { id: accountId, businessId },
      include: { branch: { select: { id: true, isHeadOffice: true, createdAt: true } } },
    });
    if (!account) throw new BadRequestException('Account not found');

    const siblings = await this.prisma.chartOfAccount.findMany({
      where: {
        businessId,
        ...(account.systemKey
          ? { OR: [{ systemKey: account.systemKey }, { code: account.code }] }
          : { code: account.code }),
      },
      select: { id: true },
    });
    const siblingIds = siblings.length ? siblings.map((s) => s.id) : [account.id];
    return { account, siblingIds };
  }

  /**
   * Merge per-branch ChartOfAccount rows into one logical account per systemKey/code,
   * combining their journalLines and preferring the Head Office / earliest branch row.
   */
  private mergeLogicalAccounts<
    T extends {
      id: string;
      code: string;
      systemKey: string | null;
      branch?: { isHeadOffice?: boolean | null; createdAt?: Date | null } | null;
      journalLines?: Array<any>;
    },
  >(accounts: T[]): T[] {
    const logicalAccounts = new Map<string, T>();
    for (const account of accounts) {
      const key = account.systemKey || account.code;
      const existing = logicalAccounts.get(key);
      if (!existing) {
        logicalAccounts.set(key, account);
        continue;
      }
      const existingCreated = existing.branch?.createdAt ? new Date(existing.branch.createdAt).getTime() : 0;
      const nextCreated = account.branch?.createdAt ? new Date(account.branch.createdAt).getTime() : 0;
      const existingIsPreferred = Boolean(existing.branch?.isHeadOffice) || existingCreated <= nextCreated;
      const preferred = existingIsPreferred ? existing : account;
      const journalLines = [...(existing.journalLines || []), ...(account.journalLines || [])];
      logicalAccounts.set(key, { ...preferred, journalLines });
    }
    return Array.from(logicalAccounts.values());
  }

  /**
   * Single source of truth for any account's balance across COA, GL, reports, and health checks.
   */
  async getAccountBalance(
    businessId: string,
    accountId: string,
    opts: {
      from?: Date;
      to?: Date;
      branchId?: string;
      includeDraft?: boolean;
      includeYearEndClose?: boolean;
    } = {},
  ) {
    const { account, siblingIds } = await this.resolveLogicalAccountIds(businessId, accountId);
    const lines = await this.prisma.journalLine.findMany({
      where: {
        accountId: { in: siblingIds },
        journalEntry: this.getPostedJournalEntryWhere(businessId, opts),
      },
      select: { debit: true, credit: true },
    });
    const totalDebit = lines.reduce((sum, l) => sum.add(this.decimal(l.debit)), this.decimal(0));
    const totalCredit = lines.reduce((sum, l) => sum.add(this.decimal(l.credit)), this.decimal(0));
    const netBalance = this.normalBalance(account.group, totalDebit, totalCredit);
    return {
      account,
      siblingIds,
      totalDebit: this.money(totalDebit),
      totalCredit: this.money(totalCredit),
      netBalance: this.money(netBalance),
    };
  }

  async getChartOfAccounts(businessId: string, query: any = {}) {
    const to = query.to ? this.queryDate(query.to, true) : undefined;
    const from = query.from ? this.queryDate(query.from) : undefined;
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: {
        businessId,
        AND: [
          { OR: [{ systemKey: null }, { systemKey: { not: 'INPUT_VAT' } }] },
          { code: { not: '1054' } },
        ],
        ...(query.includeInactive ? {} : { isActive: true }),
      },
      include: {
        branch: { select: { id: true, isHeadOffice: true, createdAt: true } },
        journalLines: {
          where: {
            journalEntry: this.getPostedJournalEntryWhere(businessId, {
              branchId: query.branchId,
              from,
              to,
            }),
          },
          select: { debit: true, credit: true },
        },
      },
      orderBy: { code: 'asc' },
    });

    return this.mergeLogicalAccounts(accounts).map((acc) => {
      const totalDebit = acc.journalLines.reduce((sum, jl) => sum.add(this.decimal(jl.debit)), this.decimal(0));
      const totalCredit = acc.journalLines.reduce((sum, jl) => sum.add(this.decimal(jl.credit)), this.decimal(0));
      const netBalance = this.normalBalance(acc.group, totalDebit, totalCredit);

      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        description: acc.description,
        group: acc.group,
        subGroup: acc.subGroup,
        systemKey: acc.systemKey,
        isExpenseCategory: acc.isExpenseCategory,
        parentId: acc.parentId,
        isCash: acc.isCash,
        isBank: acc.isBank,
        isActive: acc.isActive,
        isSystem: acc.isSystem,
        totalDebit: this.money(totalDebit),
        totalCredit: this.money(totalCredit),
        netBalance: this.money(netBalance),
      };
    });
  }

  async getJournals(businessId: string, params: PaginationParams) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const skip = (page - 1) * limit;

    const where: any = {
      businessId,
      ...((params as any).branchId ? { branchId: (params as any).branchId } : {}),
      ...((params as any).financialYearId ? { financialYearId: String((params as any).financialYearId) } : {}),
      ...((params as any).sourceType ? { sourceType: { in: String((params as any).sourceType).split(',').filter(Boolean) } } : {}),
      ...((params as any).status && (params as any).status !== 'ALL' ? { status: (params as any).status } : !(params as any).status ? { status: 'POSTED' } : {}),
      ...(params.search && {
        OR: [
          { entryNumber: { contains: params.search, mode: 'insensitive' } },
          { narration: { contains: params.search, mode: 'insensitive' } },
          { reference: { contains: params.search, mode: 'insensitive' } },
        ],
      }),
    };

    const [total, entries] = await Promise.all([
      this.prisma.journalEntry.count({ where }),
      this.prisma.journalEntry.findMany({
        where,
        skip,
        take: limit,
        include: {
          lines: {
            include: { account: true },
          },
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { entryNumber: 'desc' }],
      }),
    ]);

    const formatted = entries.map((j) => {
      const totalAmount = j.lines.reduce((sum, line) => sum.add(this.decimal(line.debit)), this.decimal(0));
      return {
        ...j,
        totalAmount: this.money(totalAmount),
      };
    });

    const totalPages = Math.ceil(total / limit);

    return {
      data: formatted,
      meta: { total, page, limit, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
    };
  }

  async getJournal(businessId: string, id: string, branchId?: string) {
    const journal = await this.prisma.journalEntry.findFirst({
      where: { id, businessId, ...(branchId ? { branchId } : {}) },
      include: { lines: { include: { account: true } }, branch: true, reversals: true },
    });
    if (!journal) throw new NotFoundException('Journal entry not found');
    return journal;
  }

  async getAuditHistory(businessId: string, query: { entityType?: string; entityId?: string; page?: string | number; limit?: string | number } = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
    const where = {
      businessId,
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
    };
    const [total, entries] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const totalPages = Math.ceil(total / limit);
    return { data: entries, meta: { total, page, limit, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 } };
  }

  async reverseJournalById(businessId: string, id: string, reason: string, actorId?: string, branchId?: string) {
    if (!reason?.trim()) throw new BadRequestException('A reversal reason is required');
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `accounting-reversal:${businessId}:${id}`);
      const original = await tx.journalEntry.findFirst({ where: { id, businessId, ...(branchId ? { branchId } : {}) }, select: { entryNumber: true } });
      if (!original) throw new NotFoundException('Journal entry not found');
      const source = await tx.journalEntry.findFirst({ where: { id, businessId, ...(branchId ? { branchId } : {}) }, select: { branchId: true, date: true } });
      const entryNumber = await this.nextJournalNumber(tx, businessId, source?.branchId || undefined, new Date(), 'JRN-REVERSAL-');
      return this.reverseJournal(tx, businessId, id, entryNumber, reason.trim(), source?.branchId || undefined, actorId);
    });
  }

  async createJournal(businessId: string, dto: CreateJournalDto, createdById?: string) {
    return this.prisma.$transaction(async (tx) => {
      this.validateLines(dto.lines);
      const date = dto.date ? new Date(dto.date) : new Date();
      if (Number.isNaN(date.getTime())) throw new BadRequestException('A valid journal date is required');
      await this.assertManualPostingDate(tx, businessId, date);
      const accountingContext = await this.assertOpenFiscalPeriod(tx, businessId, date, (dto as any).financialYearId);
      await this.assertAccounts(tx, businessId, dto.lines);
      await this.assertManualControlParties(tx, businessId, dto.lines);
      await this.assertVoucherSemantics(tx, businessId, dto.sourceType, dto.lines);

      if (!dto.branchId) {
        throw new BadRequestException('A branch is required for journal entries');
      }
      const branch = await tx.branch.findFirst({ where: { id: dto.branchId, businessId, isActive: true } });
      if (!branch) throw new BadRequestException('Branch does not belong to this business');
      const requiredBranchId = dto.branchId;
      if (dto.idempotencyKey) {
        const existing = await tx.journalEntry.findFirst({ where: { businessId, idempotencyKey: dto.idempotencyKey } });
        if (existing) return existing;
      }

      // Serialize manual sequence allocation inside the transaction.
      await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `accounting-journal:${businessId}`);
      const entryNumber = await this.nextJournalNumber(tx, businessId, dto.branchId, date);
      const status = dto.status || 'POSTED';
      const entry = await tx.journalEntry.create({
        data: {
          businessId,
          financialYearId: accountingContext.financialYear?.id || (dto as any).financialYearId || null,
          entryNumber,
          date,
          narration: dto.narration.trim(),
          reference: dto.reference?.trim() || null,
          branchId: requiredBranchId,
          sourceType: dto.sourceType || 'MANUAL_JOURNAL',
          sourceId: dto.sourceId || null,
          idempotencyKey: dto.idempotencyKey || null,
          status: status as any,
          isPosted: status === 'POSTED',
          createdById: createdById || null,
          postedById: status === 'POSTED' ? createdById || null : null,
        },
      });
      await tx.journalLine.createMany({
        data: dto.lines.map((line) => ({
          journalEntryId: entry.id,
          accountId: line.accountId,
          debit: this.money(this.decimal(line.debit)),
          credit: this.money(this.decimal(line.credit)),
          notes: line.notes,
          partyType: line.partyType,
          partyId: line.partyId,
        })),
      });
      await this.recordAudit(tx, businessId, status === 'POSTED' ? 'POST' : 'CREATE', entry.id, createdById);
      return entry;
    });
  }

  async updateDraftJournal(businessId: string, id: string, dto: CreateJournalDto, actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.journalEntry.findFirst({ where: { id, businessId, ...(branchId ? { branchId } : {}) } });
      if (!existing) throw new NotFoundException('Journal entry not found');
      if (existing.status !== 'DRAFT') throw new BadRequestException('Only an existing draft journal can be edited');
      this.validateLines(dto.lines);
      const date = dto.date ? new Date(dto.date) : existing.date;
      if (Number.isNaN(date.getTime())) throw new BadRequestException('A valid journal date is required');
      await this.assertManualPostingDate(tx, businessId, date);
      const accountingContext = await this.assertOpenFiscalPeriod(tx, businessId, date, (dto as any).financialYearId || (existing as any).financialYearId);
      await this.assertAccounts(tx, businessId, dto.lines);
      await this.assertManualControlParties(tx, businessId, dto.lines);
      await this.assertVoucherSemantics(tx, businessId, dto.sourceType, dto.lines);
      if (!dto.branchId) {
        throw new BadRequestException('A branch is required for journal entries');
      }
      const branch = await tx.branch.findFirst({ where: { id: dto.branchId, businessId, isActive: true } });
      if (!branch) throw new BadRequestException('Branch does not belong to this business');
      const requiredBranchId = dto.branchId;
      const nextStatus = dto.status === 'POSTED' ? 'POSTED' : dto.status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : 'DRAFT';
      await tx.journalEntry.update({
        where: { id },
        data: {
          date,
          financialYearId: accountingContext.financialYear?.id || (dto as any).financialYearId || (existing as any).financialYearId || null,
          narration: dto.narration.trim(),
          reference: dto.reference?.trim() || null,
          branchId: dto.branchId || existing.branchId,
          sourceType: dto.sourceType || 'MANUAL_JOURNAL',
          sourceId: dto.sourceId || null,
          status: nextStatus,
          isPosted: nextStatus === 'POSTED',
          approvedById: nextStatus === 'POSTED' ? actorId || null : null,
          postedById: nextStatus === 'POSTED' ? actorId || null : null,
        },
      });
      await tx.journalLine.deleteMany({ where: { journalEntryId: id } });
      await tx.journalLine.createMany({ data: dto.lines.map((line) => ({ journalEntryId: id, accountId: line.accountId, debit: this.money(this.decimal(line.debit)), credit: this.money(this.decimal(line.credit)), notes: line.notes, partyType: line.partyType, partyId: line.partyId })) });
      await this.recordAudit(tx, businessId, nextStatus === 'POSTED' ? 'APPROVE_AND_POST' : nextStatus === 'PENDING_APPROVAL' ? 'SUBMIT_FOR_APPROVAL' : 'EDIT', id, actorId);
      return tx.journalEntry.findUnique({ where: { id }, include: { lines: true } });
    });
  }

  async approveJournal(businessId: string, id: string, approvedById: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `accounting-approval:${businessId}:${id}`);
      const journal = await tx.journalEntry.findFirst({
        where: { id, businessId, ...(branchId ? { branchId } : {}) },
        include: { lines: true },
      });
      if (!journal) throw new NotFoundException('Journal entry not found');
      if (journal.status !== 'PENDING_APPROVAL') throw new BadRequestException('Only a journal pending approval can be posted');
      await this.assertManualPostingDate(tx, businessId, journal.date);
      const accountingContext = await this.assertOpenFiscalPeriod(tx, businessId, journal.date, journal.financialYearId || undefined);
      this.validateLines(journal.lines.map((line: any) => ({ accountId: line.accountId, debit: line.debit, credit: line.credit })));
      await this.assertAccounts(tx, businessId, journal.lines as any);
      await this.assertManualControlParties(tx, businessId, journal.lines as any);
      await this.assertVoucherSemantics(tx, businessId, journal.sourceType || undefined, journal.lines as any);
      const posted = await tx.journalEntry.update({
        where: { id: journal.id },
        data: { status: 'POSTED', isPosted: true, financialYearId: accountingContext.financialYear?.id || journal.financialYearId || null, approvedById, postedById: approvedById },
      });
      await this.recordAudit(tx, businessId, 'APPROVE_AND_POST', journal.id, approvedById);
      return posted;
    });
  }

  async deleteDraftJournal(businessId: string, id: string, actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const draft = await tx.journalEntry.findFirst({ where: { id, businessId, ...(branchId ? { branchId } : {}) }, select: { id: true, entryNumber: true, status: true } });
      if (!draft) throw new NotFoundException('Journal entry not found');
      if (draft.status !== 'DRAFT') throw new BadRequestException('Only draft journals can be deleted');
      await tx.journalEntry.delete({ where: { id: draft.id } });
      await this.recordAudit(tx, businessId, 'DELETE_DRAFT', draft.id, actorId, { entryNumber: draft.entryNumber });
      return { deleted: true };
    });
  }

  async getGeneralLedger(businessId: string, query: any) {
    const accountId = query.accountId as string | undefined;
    if (!accountId) throw new BadRequestException('accountId is required');
    const { from, to } = await this.reportDates(businessId, query);
    const { account, siblingIds } = await this.resolveLogicalAccountIds(businessId, accountId);
    const baseEntryWhere = this.getPostedJournalEntryWhere(businessId, {
      branchId: query.branchId,
      includeYearEndClose: false,
    });
    const [before, rows] = await Promise.all([
      this.prisma.journalLine.findMany({
        where: {
          accountId: { in: siblingIds },
          journalEntry: { ...baseEntryWhere, date: { lt: from } },
        },
        include: { journalEntry: true },
        orderBy: { journalEntry: { date: 'asc' } },
      }),
      this.prisma.journalLine.findMany({
        where: {
          accountId: { in: siblingIds },
          journalEntry: { ...baseEntryWhere, date: { gte: from, lte: to } },
        },
        include: { journalEntry: true },
        orderBy: [{ journalEntry: { date: 'asc' } }, { journalEntry: { createdAt: 'asc' } }, { id: 'asc' }],
      }),
    ]);
    const openingDebit = before.reduce((sum, line) => sum.add(this.decimal(line.debit)), this.decimal(0));
    const openingCredit = before.reduce((sum, line) => sum.add(this.decimal(line.credit)), this.decimal(0));
    const opening = this.normalBalance(account.group, openingDebit, openingCredit);
    let running = opening;
    const entries = rows.map((line) => {
      const debit = this.decimal(line.debit);
      const credit = this.decimal(line.credit);
      running = running.add(this.normalBalance(account.group, debit, credit));
      return { id: line.id, voucherId: line.journalEntryId, date: line.journalEntry.date, voucherNumber: line.journalEntry.entryNumber, reference: line.journalEntry.reference, narration: line.journalEntry.narration, debit: this.money(debit), credit: this.money(credit), runningBalance: this.money(running) };
    });
    // Build balances oldest-first, but present the ledger newest-first for list views.
    return { account, openingBalance: this.money(opening), closingBalance: this.money(running), entries: entries.reverse() };
  }

  async getCashBook(businessId: string, query: any) {
    return this.getBookByAccountFlag(businessId, query, 'isCash');
  }

  async getBankBook(businessId: string, query: any) {
    return this.getBookByAccountFlag(businessId, query, 'isBank');
  }

  async getReceivables(businessId: string, query: any = {}) {
    const asOf = query.asOf ? this.queryDate(query.asOf, true) : new Date();
    const branchFilter = query.branchId && query.branchId !== 'ALL' ? { branchId: query.branchId } : {};
    const invoices = await this.prisma.salesInvoice.findMany({
      where: {
        branch: { businessId },
        ...branchFilter,
        invoiceDate: { lte: asOf },
        documentStatus: 'POSTED',
        invoiceType: { in: ACCOUNTING_RECEIVABLE_DOCUMENT_TYPES },
        journalEntryId: { not: null },
      },
      include: {
        customer: { select: { id: true, name: true, phone: true, gstin: true } },
        allocations: { include: { payment: { select: { amount: true, paymentDate: true } } } },
      },
      orderBy: [{ invoiceDate: 'desc' }, { dueDate: 'desc' }, { invoiceNumber: 'desc' }],
    });

    const openingCustomers = this.prisma.customer?.findMany
      ? await this.prisma.customer.findMany({
          where: {
            businessId,
            ...branchFilter,
            isActive: true,
            openingBalance: { not: 0 },
          },
          select: { id: true, name: true, phone: true, gstin: true, branchId: true, openingBalance: true, createdAt: true },
        })
      : [];
    const openingJournals = openingCustomers.length && this.prisma.journalEntry?.findMany
      ? await this.prisma.journalEntry.findMany({
          where: {
            businessId,
            sourceType: { in: ['opening_balance', 'OPENING_BALANCE'] },
            sourceId: { in: openingCustomers.map((c) => c.id) },
            status: 'POSTED',
          },
          select: { sourceId: true, date: true },
        })
      : [];
    const openingDateByCustomer = new Map<string, Date>(
      openingJournals.filter((j) => j.sourceId).map((j) => [j.sourceId as string, j.date]),
    );

    // The customer statement also includes customer receipts posted as
    // advances/unapplied payments. Fetch those receipts here as well so the
    // customer-level receivables table does not overstate the balance when a
    // receipt has not been allocated directly to a sales invoice.
    const customerIds = [
      ...new Set([
        ...invoices.map((invoice) => invoice.customerId),
        ...openingCustomers.map((c) => c.id),
      ]),
    ];
    const receivableInvoiceIds = new Set(invoices.map((invoice) => invoice.id));
    const customerPayments = customerIds.length
      ? await this.prisma.payment.findMany({
          where: {
            customerId: { in: customerIds },
            type: 'CUSTOMER_RECEIPT',
            branch: { businessId, ...(query.branchId && query.branchId !== 'ALL' ? { id: query.branchId } : {}) },
            paymentDate: { lte: asOf },
          },
          select: {
            customerId: true,
            amount: true,
            allocations: { select: { amount: true, salesInvoiceId: true } },
          },
        })
      : [];

    const unappliedByCustomer = new Map<string, any>();
    for (const payment of customerPayments) {
      if (!payment.customerId) continue;
      const allocated = payment.allocations.reduce(
        (sum, allocation) =>
          allocation.salesInvoiceId && receivableInvoiceIds.has(allocation.salesInvoiceId)
            ? sum.add(this.decimal(allocation.amount))
            : sum,
        this.decimal(0),
      );
      const unapplied = this.decimal(payment.amount).sub(allocated);
      if (unapplied.gt(0)) {
        unappliedByCustomer.set(
          payment.customerId,
          (unappliedByCustomer.get(payment.customerId) || this.decimal(0)).add(unapplied),
        );
      }
    }

    // Apply unapplied receipts FIFO to the customer's invoices. The table is
    // grouped by customer, so the exact invoice assignment is less important
    // than ensuring the summed customer balance matches the statement.
    const invoiceRows = invoices.map((invoice) => {
      const isCreditDoc =
        invoice.invoiceType === InvoiceType.CREDIT_NOTE ||
        invoice.invoiceType === InvoiceType.SALES_RETURN;
      if (isCreditDoc) {
        const meta =
          invoice.deliveryMetadata && typeof invoice.deliveryMetadata === 'object'
            ? (invoice.deliveryMetadata as Record<string, any>)
            : {};
        const refunded = this.decimal(meta.refundedAmount ?? meta.refundAmount ?? 0);
        const adjusted = this.decimal(meta.adjustedAmount ?? 0);
        const customerAdvance = this.decimal(
          meta.customerCreditAmount ?? meta.customerAdvanceAmount ?? 0,
        );
        const remainingCredit = this.decimal(invoice.grandTotal)
          .abs()
          .sub(refunded)
          .sub(adjusted)
          .sub(customerAdvance);
        const netNeg = remainingCredit.gt(0.005) ? remainingCredit.neg() : this.decimal(0);
        return { invoice, total: netNeg, paid: this.decimal(0), balance: netNeg };
      }
      const totalAllocatedAllTime = invoice.allocations.reduce(
        (sum, allocation) => sum.add(this.decimal(allocation.amount)),
        this.decimal(0),
      );
      const allocatedAsOf = invoice.allocations
        .filter((allocation) => allocation.payment.paymentDate <= asOf)
        .reduce((sum, allocation) => sum.add(this.decimal(allocation.amount)), this.decimal(0));
      const creditAdjusted = this.decimal(invoice.paidAmount || 0).sub(totalAllocatedAllTime);
      const paid = creditAdjusted.gt(0.005)
        ? allocatedAsOf.add(creditAdjusted)
        : allocatedAsOf;
      const total = this.decimal(invoice.grandTotal);
      return { invoice, total, paid, balance: total.sub(paid) };
    });

    for (const cust of openingCustomers) {
      const obDate = openingDateByCustomer.get(cust.id) || cust.createdAt;
      if (obDate > asOf) continue;
      const obAmount = this.decimal(cust.openingBalance || 0);
      if (obAmount.abs().lte(0.005)) continue;
      invoiceRows.push({
        invoice: {
          id: `opening-balance:${cust.id}`,
          invoiceNumber: 'OPENING-BAL',
          invoiceDate: obDate,
          dueDate: obDate,
          customerId: cust.id,
          customer: { id: cust.id, name: cust.name, phone: cust.phone, gstin: cust.gstin },
          branchId: cust.branchId || '',
        } as any,
        total: obAmount,
        paid: this.decimal(0),
        balance: obAmount,
      });
    }

    const unappliedRemaining = new Map(unappliedByCustomer);
    for (const row of [...invoiceRows].sort((a, b) => {
      const dateDifference = a.invoice.invoiceDate.getTime() - b.invoice.invoiceDate.getTime();
      return dateDifference || a.invoice.invoiceNumber.localeCompare(b.invoice.invoiceNumber);
    })) {
      const credit = unappliedRemaining.get(row.invoice.customerId);
      if (!credit?.gt(0) || !row.balance.gt(0)) continue;
      const applied = credit.gt(row.balance) ? row.balance : credit;
      row.paid = row.paid.add(applied);
      row.balance = row.balance.sub(applied);
      unappliedRemaining.set(row.invoice.customerId, credit.sub(applied));
    }

    return invoiceRows.map(({ invoice, total, paid, balance }) => {
      return {
        id: invoice.id,
        billNumber: invoice.invoiceNumber,
        date: invoice.invoiceDate,
        dueDate: invoice.dueDate,
        partyId: invoice.customerId,
        partyType: 'CUSTOMER',
        party: invoice.customer,
        branchId: invoice.branchId,
        total: this.money(total),
        paid: this.money(paid),
        balance: this.money(balance),
        overdueDays: Math.max(0, Math.floor((asOf.getTime() - invoice.dueDate.getTime()) / 86400000)),
        status: balance.lt(0) ? 'CUSTOMER_CREDIT' : balance.lte(0) ? 'PAID' : paid.gt(0) ? 'PARTIALLY_PAID' : 'UNPAID',
      };
    }).filter((invoice) => this.decimal(invoice.balance).abs().gt(0.005));
  }

  async getPayables(businessId: string, query: any = {}) {
    const asOf = query.asOf ? this.queryDate(query.asOf, true) : new Date();
    const includeSettled = query.includeSettled === true || query.includeSettled === 'true';
    const branchFilter = query.branchId && query.branchId !== 'ALL' ? { branchId: query.branchId } : {};
    const invoices = await this.prisma.purchaseInvoice.findMany({
      where: {
        businessId,
        ...branchFilter,
        invoiceDate: { lte: asOf },
        status: { notIn: ['DRAFT', 'CANCELLED'] },
        isDeleted: false,
      },
      include: {
        supplier: { select: { id: true, name: true, phone: true, gstin: true } },
        paymentAllocations: {
          include: {
            purchasePayment: {
              select: { amount: true, paymentDate: true, status: true, isDeleted: true },
            },
          },
        },
      },
      orderBy: [{ invoiceDate: 'desc' }, { dueDate: 'desc' }, { invoiceNumber: 'desc' }],
    });

    const openingSuppliers = this.prisma.supplier?.findMany
      ? await this.prisma.supplier.findMany({
          where: {
            businessId,
            ...branchFilter,
            isActive: true,
            openingBalance: { not: 0 },
          },
          select: { id: true, name: true, phone: true, gstin: true, branchId: true, openingBalance: true, createdAt: true },
        })
      : [];
    const openingSupplierJournals = openingSuppliers.length && this.prisma.journalEntry?.findMany
      ? await this.prisma.journalEntry.findMany({
          where: {
            businessId,
            sourceType: { in: ['opening_balance', 'OPENING_BALANCE'] },
            sourceId: { in: openingSuppliers.map((s) => s.id) },
            status: 'POSTED',
          },
          select: { sourceId: true, date: true },
        })
      : [];
    const openingDateBySupplier = new Map<string, Date>(
      openingSupplierJournals.filter((j) => j.sourceId).map((j) => [j.sourceId as string, j.date]),
    );

    // Include advances created by older versions of supplier payments. Those
    // payments had no bill allocation, so apply their credit FIFO for display
    // and reconciliation until they are explicitly allocated.
    const supplierIds = [
      ...new Set([
        ...invoices.map((invoice) => invoice.supplierId),
        ...openingSuppliers.map((s) => s.id),
      ]),
    ];
    const legacyPayments = supplierIds.length
      ? await this.prisma.purchasePayment.findMany({
          where: {
            businessId,
            supplierId: { in: supplierIds },
            ...(query.branchId && query.branchId !== 'ALL' ? { branchId: query.branchId } : {}),
            status: 'POSTED',
            isDeleted: false,
            paymentDate: { lte: asOf },
          },
          select: {
            supplierId: true,
            journalEntryId: true,
            amount: true,
            paymentDate: true,
            allocations: { select: { amount: true } },
          },
          orderBy: [{ paymentDate: 'asc' }],
        })
      : [];
    const legacyPaymentJournalIds = new Set(
      legacyPayments.map((payment: any) => payment.journalEntryId).filter(Boolean),
    );
    const orphanSupplierPaymentJournals = supplierIds.length
      ? await this.prisma.journalEntry.findMany({
          where: {
            businessId,
            OR: [
              { sourceType: { in: ['BOOKS_PAYMENT_SUPPLIER', 'SUPPLIER_PAYMENT'] } },
              { entryNumber: { startsWith: 'PAY-' } },
            ],
            status: 'POSTED',
            date: { lte: asOf },
            ...(query.branchId && query.branchId !== 'ALL' ? { branchId: query.branchId } : {}),
            lines: { some: { partyType: 'SUPPLIER', partyId: { in: supplierIds }, debit: { gt: 0 } } },
          },
          select: {
            id: true,
            lines: { where: { partyType: 'SUPPLIER', partyId: { in: supplierIds }, debit: { gt: 0 } }, select: { partyId: true, debit: true } },
            purchasePayments: { select: { id: true } },
          },
        })
      : [];
    const legacyCredit = new Map<string, number>();
    for (const payment of legacyPayments as any[]) {
      const allocated = (payment.allocations || []).reduce((sum: number, allocation: any) => sum + Number(allocation.amount || 0), 0);
      const unallocated = Math.max(0, Number(payment.amount || 0) - allocated);
      if (unallocated > 0.005) {
        legacyCredit.set(payment.supplierId, (legacyCredit.get(payment.supplierId) || 0) + unallocated);
      }
    }
    for (const journal of orphanSupplierPaymentJournals as any[]) {
      if (journal.purchasePayments?.length || legacyPaymentJournalIds.has(journal.id)) continue;
      for (const line of journal.lines || []) {
        legacyCredit.set(line.partyId, (legacyCredit.get(line.partyId) || 0) + Number(line.debit || 0));
      }
    }
    const openingSupplierRows = openingSuppliers
      .map((sup) => {
        const obDate = openingDateBySupplier.get(sup.id) || sup.createdAt;
        if (obDate > asOf) return null;
        const obAmount = Number(sup.openingBalance || 0);
        if (Math.abs(obAmount) <= 0.005) return null;
        let paidOnOb = 0;
        if (obAmount > 0) {
          const avail = legacyCredit.get(sup.id) || 0;
          if (avail > 0.005) {
            paidOnOb = Math.min(avail, obAmount);
            legacyCredit.set(sup.id, Number((avail - paidOnOb).toFixed(2)));
          }
        }
        const totalDec = this.decimal(obAmount);
        const paidDec = this.decimal(paidOnOb);
        const balanceDec = totalDec.sub(paidDec);
        return {
          id: `opening-balance:${sup.id}`,
          billNumber: 'Opening Balance',
          invoiceNumber: 'OPENING-BAL',
          docNo: 'OPENING-BAL',
          date: obDate,
          dueDate: obDate,
          partyId: sup.id,
          partyType: 'SUPPLIER',
          party: { id: sup.id, name: sup.name, phone: sup.phone, gstin: sup.gstin },
          branchId: sup.branchId || '',
          total: this.money(totalDec),
          paid: this.money(paidDec),
          balance: this.money(balanceDec),
          overdueDays: Math.max(0, Math.floor((asOf.getTime() - obDate.getTime()) / 86400000)),
          status: balanceDec.lt(0) ? 'SUPPLIER_ADVANCE' : balanceDec.lte(0) ? 'PAID' : paidDec.gt(0) ? 'PARTIALLY_PAID' : 'UNPAID',
        };
      })
      .filter(Boolean) as any[];

    const legacyApplied = new Map<string, number>();
    for (const invoice of [...invoices].sort((a, b) => a.invoiceDate.getTime() - b.invoiceDate.getTime())) {
      const available = legacyCredit.get(invoice.supplierId) || 0;
      if (available <= 0.005) continue;
      const explicitPaid = invoice.paymentAllocations
        .filter((allocation) => !allocation.purchasePayment?.isDeleted && allocation.purchasePayment?.status === 'POSTED' && allocation.purchasePayment.paymentDate <= asOf)
        .reduce((sum, allocation) => sum + Number(allocation.amount || 0), 0);
      const remaining = Math.max(0, Number(invoice.grandTotal) - explicitPaid);
      const applied = Math.min(available, remaining);
      if (applied > 0) {
        legacyApplied.set(invoice.id, Number(applied.toFixed(2)));
        legacyCredit.set(invoice.supplierId, Number((available - applied).toFixed(2)));
      }
    }

    return [
      ...openingSupplierRows,
      ...invoices.map((invoice) => {
        const paid = invoice.paymentAllocations
          .filter(
            (allocation) =>
              !allocation.purchasePayment?.isDeleted &&
              allocation.purchasePayment?.status === 'POSTED' &&
              allocation.purchasePayment.paymentDate <= asOf,
          )
          .reduce((sum, allocation) => sum.add(this.decimal(allocation.amount)), this.decimal(0));
        const legacyPaid = this.decimal(legacyApplied.get(invoice.id) || 0);
        const total = this.decimal(invoice.grandTotal);
        const balance = total.sub(paid).sub(legacyPaid);
        const paidTotal = paid.add(legacyPaid);
        return {
          id: invoice.id,
          billNumber: invoice.docNo || invoice.invoiceNumber,
          invoiceNumber: invoice.invoiceNumber,
          docNo: invoice.docNo,
          date: invoice.invoiceDate,
          dueDate: invoice.dueDate,
          partyId: invoice.supplierId,
          partyType: 'SUPPLIER',
          party: invoice.supplier,
          branchId: invoice.branchId,
          total: this.money(total),
          paid: this.money(paidTotal),
          balance: this.money(balance),
          overdueDays: Math.max(0, Math.floor((asOf.getTime() - invoice.dueDate.getTime()) / 86400000)),
          status: balance.lte(0) ? 'PAID' : paidTotal.gt(0) ? 'PARTIALLY_PAID' : 'UNPAID',
        };
      }),
    ].filter((invoice) => includeSettled || this.decimal(invoice.balance).abs().gt(0.005));
  }

  /**
   * Per-invoice reconciliation across Purchase, GRN, and Accounting:
   * asserts Purchase total = GRN-received/invoiced value (+ tax/charges/variance) = Accounting payable + paid.
   */
  async getPurchaseReconciliation(businessId: string, query: any = {}) {
    const branchFilter = query.branchId && query.branchId !== 'ALL' ? { branchId: query.branchId } : {};
    const apAccount = await this.findSystemAccount(this.prisma, businessId, 'AP_CONTROL', '2010');
    const invoices = await this.prisma.purchaseInvoice.findMany({
      where: {
        businessId,
        ...branchFilter,
        isDeleted: false,
        status: { notIn: ['DRAFT', 'CANCELLED'] },
      },
      include: {
        supplier: { select: { id: true, name: true } },
        items: true,
        journalEntry: { select: { id: true, purchaseInvoiceId: true, status: true } },
        journalLines: {
          where: {
            journalEntry: {
              status: 'POSTED',
              OR: [{ sourceType: null }, { sourceType: { not: 'REVERSAL' } }],
            },
          },
          select: { accountId: true, debit: true, credit: true, purchaseInvoiceId: true },
        },
        paymentAllocations: {
          include: {
            purchasePayment: { select: { id: true, status: true, isDeleted: true } },
          },
        },
      },
      orderBy: [{ invoiceDate: 'desc' }, { invoiceNumber: 'desc' }],
    });

    const grnItemIds = Array.from(
      new Set(
        invoices.flatMap((inv: any) =>
          (inv.items || []).map((it: any) => it.grnItemId).filter(Boolean),
        ),
      ),
    );
    const grnItems =
      grnItemIds.length > 0
        ? await this.prisma.grnItem.findMany({ where: { id: { in: grnItemIds } } })
        : [];
    const grnItemMap = new Map(grnItems.map((gi: any) => [gi.id, gi]));

    const rows = invoices.map((invoice: any) => {
      const purchaseTotal = Number(Number(invoice.grandTotal).toFixed(2));
      const grnReceivedValue =
        invoice.mode === 'AGAINST_PO_GRN'
          ? Number(
              (invoice.items || [])
                .reduce((sum: number, it: any) => {
                  const grnItem = it.grnItemId ? grnItemMap.get(it.grnItemId) : null;
                  return (
                    sum +
                    (grnItem
                      ? Number(it.quantity) *
                        Number(grnItem.landedCost || grnItem.unitCost || 0)
                      : 0)
                  );
                }, 0)
                .toFixed(2),
            )
          : purchaseTotal;

      const accountingPaid = Number(
        invoice.paymentAllocations
          .filter((a: any) => !a.purchasePayment?.isDeleted && a.purchasePayment?.status === 'POSTED')
          .reduce((sum: number, a: any) => sum + Number(a.amount || 0), 0)
          .toFixed(2),
      );
      const accountingPayable = Math.max(0, Number((purchaseTotal - accountingPaid).toFixed(2)));
      const storedPaid = Number(Number(invoice.paidAmount).toFixed(2));
      const storedBalance = Number(Number(invoice.balanceAmount).toFixed(2));

      const apLedgerNet = apAccount
        ? Number(
            invoice.journalLines
              .filter((l: any) => l.accountId === apAccount.id)
              .reduce((sum: number, l: any) => sum + Number(l.credit || 0) - Number(l.debit || 0), 0)
              .toFixed(2),
          )
        : null;

      const mismatches: string[] = [];
      if (!invoice.journalEntryId || invoice.journalEntry?.purchaseInvoiceId !== invoice.id) {
        mismatches.push('MISSING_JOURNAL_FK');
      }
      if (
        Math.abs(storedPaid - accountingPaid) > 0.01 ||
        Math.abs(storedBalance - accountingPayable) > 0.01
      ) {
        mismatches.push('INVOICE_BALANCE_DRIFT');
      }
      if (apLedgerNet !== null && Math.abs(apLedgerNet - accountingPayable) > 0.01) {
        mismatches.push('AP_LEDGER_DRIFT');
      }
      if (Math.abs(purchaseTotal - (accountingPayable + accountingPaid)) > 0.01) {
        mismatches.push('TOTAL_MISMATCH');
      }

      return {
        purchaseInvoiceId: invoice.id,
        docNo: invoice.docNo || invoice.invoiceNumber,
        invoiceNumber: invoice.invoiceNumber,
        mode: invoice.mode,
        status: invoice.status,
        supplierName: invoice.supplier?.name || null,
        purchaseTotal: purchaseTotal.toFixed(2),
        grnReceivedValue: grnReceivedValue.toFixed(2),
        accountingPayable: accountingPayable.toFixed(2),
        accountingPaid: accountingPaid.toFixed(2),
        apLedgerNet: apLedgerNet !== null ? apLedgerNet.toFixed(2) : null,
        reconciled: mismatches.length === 0,
        mismatches,
      };
    });

    const mismatchCount = rows.filter((r) => !r.reconciled).length;
    return {
      totalInvoices: rows.length,
      matchedCount: rows.length - mismatchCount,
      mismatchCount,
      rows,
    };
  }

  async getPartyLedger(businessId: string, query: any = {}) {
    const partyType = query.partyType === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER';
    if (!query.partyId) throw new BadRequestException('partyId is required');
    const { from, to } = await this.reportDates(businessId, query);
    const branch = query.branchId && query.branchId !== 'ALL' ? { branchId: query.branchId } : {};
    const branchId = query.branchId && query.branchId !== 'ALL' ? query.branchId : undefined;
    const baseWhere: any = {
      partyType,
      partyId: query.partyId,
      journalEntry: { businessId, status: 'POSTED', OR: [{ sourceType: null }, { sourceType: { not: 'REVERSAL' } }], ...branch, date: { lte: to } },
    };
    const [openingLines, lines, customerPayments] = await Promise.all([
      this.prisma.journalLine.findMany({ where: { ...baseWhere, journalEntry: { ...baseWhere.journalEntry, date: { lt: from } } }, include: { journalEntry: true, account: { select: { isCash: true, isBank: true } } } }),
      this.prisma.journalLine.findMany({ where: { ...baseWhere, journalEntry: { ...baseWhere.journalEntry, date: { gte: from, lte: to } } }, include: { journalEntry: true, account: { select: { isCash: true, isBank: true } } }, orderBy: [{ journalEntry: { date: 'asc' } }, { journalEntry: { createdAt: 'asc' } }, { id: 'asc' }] }),
      partyType === 'CUSTOMER'
        ? this.prisma.payment.findMany({
            where: {
              customerId: query.partyId,
              type: 'CUSTOMER_RECEIPT',
              branch: { businessId, ...(branchId ? { id: branchId } : {}) },
              paymentDate: { lte: to },
            },
            include: {
              allocations: {
                include: { salesInvoice: { select: { invoiceNumber: true, branchId: true, documentStatus: true, grandTotal: true, journalEntryId: true } } },
              },
            },
            orderBy: { paymentDate: 'asc' },
          })
        : Promise.resolve([]),
    ]);
    const partyGroup = partyType === 'CUSTOMER' ? 'ASSET' : 'LIABILITY';
    const partyAmounts = (line: any) => {
      const debit = this.decimal(line.debit);
      const credit = this.decimal(line.credit);
      // Billing-time receipts carry the customer reference on the selected
      // Cash/Bank debit line. Present that cash movement as an AR credit in
      // the customer subledger while leaving the GL posting unchanged.
      if (partyType === 'CUSTOMER' && (line.account?.isCash || line.account?.isBank) && debit.gt(0)) {
        return { debit: this.decimal(0), credit: debit };
      }
      return { debit, credit };
    };
    const openingRaw = openingLines.reduce((sum, line) => {
      const amounts = partyAmounts(line);
      return sum.add(amounts.debit).sub(amounts.credit);
    }, this.decimal(0));
    let opening = this.normalBalance(partyGroup, openingRaw, this.decimal(0));
    let running = opening;
    const entries = lines.map((line) => {
      const amounts = partyAmounts(line);
      const debit = amounts.debit;
      const credit = amounts.credit;
      running = running.add(this.normalBalance(partyGroup, debit, credit));
      return { id: line.id, voucherId: line.journalEntryId, date: line.journalEntry.date, voucherNumber: line.journalEntry.entryNumber, reference: line.journalEntry.reference, narration: line.journalEntry.narration, debit: this.money(debit), credit: this.money(credit), runningBalance: this.money(running) };
    });

    // Billing-time customer receipts are allocated to the invoice, but the
    // sale journal only carries the outstanding AR line. Include those real
    // allocations in the party history without changing posted journals.
    if (partyType === 'CUSTOMER') {
      const statementJournalIds = new Set<string>([
        ...openingLines.map((line: any) => line.journalEntryId),
        ...lines.map((line: any) => line.journalEntryId),
      ]);
      const representedPaymentIds = new Set<string>();
      for (const line of lines as any[]) {
        const key = line.journalEntry?.idempotencyKey;
        if (!key) continue;
        const normalizedKey = String(key);
        representedPaymentIds.add(normalizedKey);
        if (normalizedKey.startsWith('sales-payment:')) {
          representedPaymentIds.add(normalizedKey.slice('sales-payment:'.length));
        }
      }
      for (const payment of customerPayments as any[]) {
        const representedByPartyLine = lines.some((line: any) =>
          line.partyType === 'CUSTOMER' &&
          line.partyId === query.partyId &&
          (this.decimal(line.credit).eq(this.decimal(payment.amount)) || this.decimal(line.debit).eq(this.decimal(payment.amount))),
        );
        if (representedPaymentIds.has(payment.id) || (payment.idempotencyKey && representedPaymentIds.has(payment.idempotencyKey)) || representedByPartyLine) continue;
        const allocations = (payment.allocations || []).filter((allocation: any) => {
          const invoice = allocation.salesInvoice;
          const amount = this.decimal(allocation.amount);
          return invoice?.documentStatus === 'POSTED' &&
            (!branchId || invoice.branchId === branchId) &&
            Boolean(invoice.journalEntryId && statementJournalIds.has(invoice.journalEntryId)) &&
            amount.gt(0) &&
            amount.lte(this.decimal(invoice.grandTotal));
        });
        for (const allocation of allocations) {
          const amount = this.decimal(allocation.amount);
          if (!amount.gt(0)) continue;
          const synthetic = {
            id: `payment-allocation:${payment.id}:${allocation.id}`,
            voucherId: payment.id,
            date: payment.paymentDate,
            voucherNumber: payment.reference || `PAY-${payment.id}`,
            reference: payment.reference,
            narration: `Payment received for ${allocation.salesInvoice?.invoiceNumber || 'customer invoice'}`,
            debit: this.money(this.decimal(0)),
            credit: this.money(amount),
            runningBalance: '',
          };
          if (payment.paymentDate < from) {
            opening = opening.sub(amount);
          } else {
            entries.push(synthetic);
          }
        }
      }
      entries.sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime() || String(a.id).localeCompare(String(b.id)));
      running = opening;
      for (const entry of entries) {
        running = running.add(this.normalBalance(partyGroup, this.decimal(entry.debit), this.decimal(entry.credit)));
        entry.runningBalance = this.money(running);
      }
    }
    // Running balances are calculated in chronological order; list consumers should
    // see the latest party activity first.
    return { partyType, partyId: query.partyId, openingBalance: this.money(opening), closingBalance: this.money(running), entries: entries.reverse() };
  }

  private async getBookByAccountFlag(businessId: string, query: any, flag: 'isCash' | 'isBank') {
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { businessId, isActive: true, [flag]: true },
      select: {
        id: true,
        code: true,
        systemKey: true,
        branch: { select: { isHeadOffice: true, createdAt: true } },
      },
      orderBy: { code: 'asc' },
    } as any);
    const logical = this.mergeLogicalAccounts(
      accounts.map((a: any) => ({ ...a, journalLines: [] })),
    );
    const rows = [];
    for (const account of logical) {
      rows.push(await this.getGeneralLedger(businessId, { ...query, accountId: account.id }));
    }
    return { accounts: rows };
  }

  async getBalanceSheet(businessId: string, query: any) {
    const { from, to: asOf } = await this.reportDates(businessId, query);
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { businessId },
      include: {
        branch: { select: { id: true, isHeadOffice: true, createdAt: true } },
        journalLines: {
          where: {
            journalEntry: this.getPostedJournalEntryWhere(businessId, {
              branchId: query.branchId,
              to: asOf,
            }),
          },
          select: { debit: true, credit: true },
        },
      },
      orderBy: { code: 'asc' },
    });
    const rows = this.mergeLogicalAccounts(accounts).map((account) => {
      const totalDebit = account.journalLines.reduce((sum, line) => sum.add(this.decimal(line.debit)), this.decimal(0));
      const totalCredit = account.journalLines.reduce((sum, line) => sum.add(this.decimal(line.credit)), this.decimal(0));
      const normal = this.normalBalance(account.group, totalDebit, totalCredit);
      return { id: account.id, code: account.code, name: account.name, group: account.group, balance: this.money(normal) };
    });
    const statementRows = rows.filter((row) => ['ASSET', 'LIABILITY', 'EQUITY'].includes(row.group));
    const assetTotal = statementRows
      .filter((row) => row.group === 'ASSET')
      .reduce((sum, row) => sum.add(this.decimal(row.balance)), this.decimal(0));
    const liabilityTotal = statementRows
      .filter((row) => row.group === 'LIABILITY')
      .reduce((sum, row) => sum.add(this.decimal(row.balance)), this.decimal(0));
    const equityTotal = statementRows
      .filter((row) => row.group === 'EQUITY')
      .reduce((sum, row) => sum.add(this.decimal(row.balance)), this.decimal(0));
    const income = await this.getProfitLoss(businessId, { from, to: asOf, ...(query.financialYearId ? { financialYearId: query.financialYearId } : {}), ...(query.branchId ? { branchId: query.branchId } : {}) });
    const totalEquity = equityTotal.add(this.decimal(income.netProfit));
    return {
      asOf,
      rows: statementRows,
      totals: {
        assets: this.money(assetTotal),
        liabilities: this.money(liabilityTotal),
        equity: this.money(totalEquity),
        liabilitiesAndEquity: this.money(liabilityTotal.add(totalEquity)),
      },
      isBalanced: assetTotal.eq(liabilityTotal.add(totalEquity)),
    };
  }

  async getCashFlow(businessId: string, query: any = {}) {
    const { from, to } = await this.reportDates(businessId, query);
    const [cashAccounts, settings] = await Promise.all([
      this.prisma.chartOfAccount.findMany({ where: { businessId, OR: [{ isCash: true }, { isBank: true }] }, select: { id: true, group: true } }),
      this.prisma.accountingSettings.findUnique({ where: { businessId }, select: { cashFlowClassifications: true } }),
    ]);
    const configuredClassifications = (settings?.cashFlowClassifications || {}) as Record<string, string>;
    const cashIds = new Set(cashAccounts.map((account) => account.id));
    const [openingRows, rows] = await Promise.all([
      this.prisma.journalEntry.findMany({ where: this.getPostedJournalEntryWhere(businessId, { branchId: query.branchId, before: from }), include: { lines: { select: { accountId: true, debit: true, credit: true } } } }),
      this.prisma.journalEntry.findMany({ where: this.getPostedJournalEntryWhere(businessId, { branchId: query.branchId, from, to }), include: { lines: { include: { account: { select: { id: true, group: true } } } } }, orderBy: [{ date: 'asc' }, { entryNumber: 'asc' }] }),
    ]);
    const openingCash = openingRows.reduce((total, journal) => total.add(journal.lines.filter((line) => cashIds.has(line.accountId)).reduce((sum, line) => sum.add(this.decimal(line.debit).sub(this.decimal(line.credit))), this.decimal(0))), this.decimal(0));
    let operatingInflow = this.decimal(0);
    let operatingOutflow = this.decimal(0);
    let investing = this.decimal(0);
    let financing = this.decimal(0);
    for (const journal of rows) {
      const cashLines = journal.lines.filter((line) => cashIds.has(line.accountId));
      if (!cashLines.length) continue;
      const nonCashLines = journal.lines.filter((line) => !cashIds.has(line.accountId));
      if (nonCashLines.length === 0) continue; // internal cash/bank transfer
      const cashDelta = cashLines.reduce((sum, line) => sum.add(this.decimal(line.debit).sub(this.decimal(line.credit))), this.decimal(0));
      const classifications = new Set(nonCashLines.map((line) => configuredClassifications[line.account.id] || configuredClassifications[line.account.group] || (line.account.group === 'EQUITY' || line.account.group === 'LIABILITY' ? 'FINANCING' : line.account.group === 'ASSET' ? 'INVESTING' : 'OPERATING')));
      if (classifications.has('FINANCING')) financing = financing.add(cashDelta);
      else if (classifications.has('INVESTING')) investing = investing.add(cashDelta);
      else operatingInflow = operatingInflow.add(cashDelta.gt(0) ? cashDelta : this.decimal(0)), operatingOutflow = operatingOutflow.add(cashDelta.lt(0) ? cashDelta.abs() : this.decimal(0));
    }
    const netOperating = operatingInflow.sub(operatingOutflow);
    const netChange = netOperating.add(investing).add(financing);
    return { from, to, openingCash: this.money(openingCash), operatingInflow: this.money(operatingInflow), operatingOutflow: this.money(operatingOutflow), netOperating: this.money(netOperating), investing: this.money(investing), financing: this.money(financing), netChange: this.money(netChange), closingCash: this.money(openingCash.add(netChange)) };
  }

  async getBankReconciliation(businessId: string, query: any = {}) {
    const from = query.from ? this.queryDate(query.from) : undefined;
    const to = query.to ? this.queryDate(query.to, true) : undefined;
    const where: any = {
      businessId,
      ...(query.bankAccountId ? { bankAccountId: query.bankAccountId } : {}),
      ...(query.branchId && query.branchId !== 'ALL' ? { branchId: query.branchId } : {}),
      ...(from || to ? { statementEnd: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    };
    const statements = await this.prisma.bankStatement.findMany({ where, include: { lines: { orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }] }, bankAccount: { select: { id: true, code: true, name: true } } }, orderBy: [{ statementEnd: 'desc' }, { createdAt: 'desc' }] });
    return Promise.all(statements.map(async (statement) => ({
      ...statement,
      reconciliation: await this.getBankStatementReconciliation(this.prisma, statement, businessId),
    })));
  }

  private async getBankStatementReconciliation(tx: any, statement: any, businessId: string) {
    const statementMovement = statement.lines.reduce(
      (sum: Prisma.Decimal, line: any) => sum.add(this.decimal(line.credit)).sub(this.decimal(line.debit)),
      this.decimal(0),
    );
    const periodStart = new Date(statement.statementStart);
    periodStart.setHours(0, 0, 0, 0);
    const periodEnd = new Date(statement.statementEnd);
    periodEnd.setHours(23, 59, 59, 999);
    const bookLines = await tx.journalLine.findMany({
      where: {
        accountId: statement.bankAccountId,
        journalEntry: {
          businessId,
          branchId: statement.branchId,
          status: 'POSTED',
          OR: [{ sourceType: null }, { sourceType: { not: 'OPENING_BALANCE' } }],
          NOT: { sourceType: 'REVERSAL' },
          date: { gte: periodStart, lte: periodEnd },
        },
      },
      select: { debit: true, credit: true },
    });
    const bookMovement = bookLines.reduce(
      (sum: Prisma.Decimal, line: any) => sum.add(this.decimal(line.debit)).sub(this.decimal(line.credit)),
      this.decimal(0),
    );
    const difference = statementMovement.sub(bookMovement);
    const matchedCount = statement.lines.filter((line: any) => line.isMatched).length;
    const unmatchedCount = statement.lines.length - matchedCount;
    return {
      statementMovement: this.money(statementMovement),
      bookMovement: this.money(bookMovement),
      difference: this.money(difference),
      matchedCount,
      unmatchedCount,
      isBalanced: difference.abs().lte(this.decimal('0.005')),
      canFinalize: unmatchedCount === 0 && difference.abs().lte(this.decimal('0.005')),
    };
  }

  async importBankStatement(businessId: string, dto: ImportBankStatementDto, createdById?: string) {
    const start = new Date(dto.statementStart);
    const end = new Date(dto.statementEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new BadRequestException('Statement start date and end date must be valid dates');
    if (end < start) throw new BadRequestException('Statement end must not precede statement start');
    if (!dto.lines?.length) throw new BadRequestException('At least one bank statement line is required');
    if (dto.lines.some((line) => !line.description?.trim())) throw new BadRequestException('Every bank statement line requires a description');
    const openingBalance = this.decimal(dto.openingBalance);
    const closingBalance = this.decimal(dto.closingBalance);
    const orderedLines = [...dto.lines].sort((a, b) => new Date(a.transactionDate).getTime() - new Date(b.transactionDate).getTime());
    const movement = orderedLines.reduce((sum, line) => sum.add(this.decimal(line.credit)).sub(this.decimal(line.debit)), this.decimal(0));
    if (!openingBalance.add(movement).eq(closingBalance)) throw new BadRequestException('Statement opening balance plus movements must equal closing balance');
    let running = openingBalance;
    for (const [index, line] of orderedLines.entries()) {
      const debit = this.decimal(line.debit);
      const credit = this.decimal(line.credit);
      if (debit.lt(0) || credit.lt(0) || (debit.gt(0) && credit.gt(0)) || debit.add(credit).eq(0)) {
        throw new BadRequestException(`Statement line ${index + 1} must contain exactly one positive debit or credit amount`);
      }
      running = running.add(credit).sub(debit);
      if (line.runningBalance !== undefined && !running.eq(this.decimal(line.runningBalance))) {
        throw new BadRequestException(`Running balance does not match on statement line ${index + 1}`);
      }
      const transactionDate = new Date(line.transactionDate);
      if (transactionDate < start || transactionDate > end) throw new BadRequestException(`Statement line ${index + 1} is outside the statement period`);
    }
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({ where: { id: dto.branchId, businessId, isActive: true } });
      if (!branch) throw new BadRequestException('Statement branch does not belong to this business');
      const account = await tx.chartOfAccount.findFirst({ where: { id: dto.bankAccountId, businessId, isActive: true, isBank: true } });
      if (!account) throw new BadRequestException('Statement account must be an active configured bank account');
      const duplicate = await tx.bankStatement.findFirst({ where: { businessId, bankAccountId: dto.bankAccountId, statementStart: start, statementEnd: end, importHash: dto.importHash }, select: { id: true } });
      if (duplicate) throw new BadRequestException('This bank statement has already been imported for the selected account and period');
      const overlap = await tx.bankStatement.findFirst({ where: { businessId, bankAccountId: dto.bankAccountId, statementStart: { lte: end }, statementEnd: { gte: start } }, select: { id: true, statementStart: true, statementEnd: true } });
      if (overlap) throw new BadRequestException(`Statement period overlaps ${overlap.statementStart.toISOString().slice(0, 10)} to ${overlap.statementEnd.toISOString().slice(0, 10)}`);
      const statement = await tx.bankStatement.create({ data: { businessId, branchId: dto.branchId, bankAccountId: dto.bankAccountId, statementStart: start, statementEnd: end, openingBalance: this.money(openingBalance), closingBalance: this.money(closingBalance), importHash: dto.importHash, createdById: createdById || null } });
      await tx.bankStatementLine.createMany({ data: dto.lines.map((line, index) => {
        const debit = this.decimal(line.debit);
        const credit = this.decimal(line.credit);
        if (debit.lt(0) || credit.lt(0) || (debit.gt(0) && credit.gt(0)) || debit.add(credit).eq(0)) throw new BadRequestException(`Statement line ${index + 1} must contain exactly one positive amount`);
        const raw = `${index}|${line.transactionDate}|${line.description}|${line.reference || ''}|${debit.toFixed(2)}|${credit.toFixed(2)}`;
        return { statementId: statement.id, transactionDate: new Date(line.transactionDate), description: line.description.trim(), reference: line.reference?.trim() || null, debit: this.money(debit), credit: this.money(credit), runningBalance: line.runningBalance === undefined ? null : this.money(this.decimal(line.runningBalance)), lineHash: createHash('sha256').update(raw).digest('hex') };
      }) });
      await this.recordAudit(tx, businessId, 'IMPORT', statement.id, createdById, { lineCount: dto.lines.length }, 'BankStatement');
      return tx.bankStatement.findUnique({ where: { id: statement.id }, include: { lines: true, bankAccount: { select: { id: true, code: true, name: true } } } });
    });
  }

  async importBankStatementFile(
    businessId: string,
    file: { originalname: string; size: number; buffer: Buffer },
    body: { branchId: string; bankAccountId: string; openingBalance?: string | number; closingBalance?: string | number; mapping?: string; statementStart?: string; statementEnd?: string },
    createdById?: string,
  ) {
    if (!body.branchId) throw new BadRequestException('Branch is required before importing a bank statement');
    if (!body.bankAccountId) throw new BadRequestException('Bank account is required before importing a bank statement');
    const parsed = this.parseBankStatementWorkbook(file);
    if (parsed.errors.length) throw new BadRequestException(parsed.errors.map((error) => `Excel row ${error.row}: ${error.message}`).join('; '));
    const lines = parsed.lines;
    if (!lines.length) throw new BadRequestException('The worksheet contains no bank statement rows');
    const statementStart = body.statementStart || parsed.statementStart;
    const statementEnd = body.statementEnd || parsed.statementEnd;
    const openingBalance = String(body.openingBalance ?? '').trim() === '' ? parsed.openingBalance : Number(body.openingBalance);
    const closingBalance = String(body.closingBalance ?? '').trim() === '' ? parsed.closingBalance : Number(body.closingBalance);
    if (!statementStart || !statementEnd || openingBalance === undefined || closingBalance === undefined) {
      throw new BadRequestException('Statement dates and balances could not be derived; review and provide the statement metadata');
    }
    const dto: ImportBankStatementDto = {
      branchId: body.branchId,
      bankAccountId: body.bankAccountId,
      openingBalance: Number(openingBalance),
      closingBalance: Number(closingBalance),
      statementStart,
      statementEnd,
      importHash: `sha256:${createHash('sha256').update(file.buffer).digest('hex')}`,
      lines,
    };
    if (!Number.isFinite(dto.openingBalance) || !Number.isFinite(dto.closingBalance)) throw new BadRequestException('Opening and closing balances must be numeric');
    return this.importBankStatement(businessId, dto, createdById);
  }

  async validateBankStatementFile(
    businessId: string,
    file: { originalname: string; size: number; buffer: Buffer },
    body: { branchId: string; bankAccountId: string; openingBalance?: string | number; closingBalance?: string | number; statementStart?: string; statementEnd?: string },
  ) {
    const parsed = this.parseBankStatementWorkbook(file);
    const openingText = String(body.openingBalance ?? '').trim();
    const closingText = String(body.closingBalance ?? '').trim();
    const opening = openingText === '' ? Number(parsed.openingBalance) : Number(openingText);
    const closing = closingText === '' ? Number(parsed.closingBalance) : Number(closingText);
    const statementStart = body.statementStart || parsed.statementStart || '';
    const statementEnd = body.statementEnd || parsed.statementEnd || '';
    const errors = [...parsed.errors];
    if (!body.branchId) errors.push({ row: 0, message: 'Branch is required' });
    if (!body.bankAccountId) errors.push({ row: 0, message: 'Bank account is required' });
    if (!statementStart) errors.push({ row: 0, message: 'Statement start date is required and could not be derived' });
    if (!statementEnd) errors.push({ row: 0, message: 'Statement end date is required and could not be derived' });
    const start = statementStart ? new Date(statementStart) : null;
    const end = statementEnd ? new Date(statementEnd) : null;
    if (start && Number.isNaN(start.getTime())) errors.push({ row: 0, message: 'Statement start date is invalid' });
    if (end && Number.isNaN(end.getTime())) errors.push({ row: 0, message: 'Statement end date is invalid' });
    if (start && end && !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end < start) errors.push({ row: 0, message: 'Statement end date must not precede the start date' });
    if (!Number.isFinite(opening)) errors.push({ row: 0, message: 'Opening balance is required or could not be derived from running balances' });
    if (!Number.isFinite(closing)) errors.push({ row: 0, message: 'Closing balance is required or could not be derived from running balances' });
    const [branch, account] = await Promise.all([
      body.branchId ? this.prisma.branch.findFirst({ where: { id: body.branchId, businessId, isActive: true }, select: { id: true } }) : null,
      body.bankAccountId ? this.prisma.chartOfAccount.findFirst({ where: { id: body.bankAccountId, businessId, isActive: true, isBank: true }, select: { id: true } }) : null,
    ]);
    if (body.branchId && !branch) errors.push({ row: 0, message: 'Selected branch is not active or does not belong to this business' });
    if (body.bankAccountId && !account) errors.push({ row: 0, message: 'Selected bank account is not active or eligible for reconciliation' });
    if (start && end && !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      parsed.lines.forEach((line) => { const date = new Date(line.transactionDate); if (date < start || date > end) errors.push({ row: line.rowNumber, message: 'Transaction date is outside the statement period' }); });
      if (body.bankAccountId) {
        const importHash = `sha256:${createHash('sha256').update(file.buffer).digest('hex')}`;
        const duplicate = await this.prisma.bankStatement.findFirst({ where: { businessId, bankAccountId: body.bankAccountId, statementStart: start, statementEnd: end, importHash }, select: { id: true } });
        if (duplicate) errors.push({ row: 0, message: 'This bank statement has already been imported for the selected account and period' });
        const overlap = await this.prisma.bankStatement.findFirst({ where: { businessId, bankAccountId: body.bankAccountId, statementStart: { lte: end }, statementEnd: { gte: start } }, select: { statementStart: true, statementEnd: true } });
        if (overlap && !duplicate) errors.push({ row: 0, message: `Statement period overlaps an existing import from ${overlap.statementStart.toISOString().slice(0, 10)} to ${overlap.statementEnd.toISOString().slice(0, 10)}` });
      }
    }
    if (Number.isFinite(opening) && Number.isFinite(closing) && parsed.lines.length) {
      const movement = parsed.lines.reduce((sum, line) => sum + Number(line.credit) - Number(line.debit), 0);
      const expectedClosing = opening + movement;
      if (Math.abs(expectedClosing - closing) > 0.005) errors.push({ row: 0, message: `Opening balance + deposits − withdrawals should be ${expectedClosing.toFixed(2)}, but closing balance is ${closing.toFixed(2)}` });
      let running = opening;
      [...parsed.lines].sort((a, b) => a.transactionDate.localeCompare(b.transactionDate) || a.rowNumber - b.rowNumber).forEach((line) => {
        running += Number(line.credit) - Number(line.debit);
        if (Number.isFinite(Number(line.runningBalance)) && Math.abs(running - Number(line.runningBalance)) > 0.005) errors.push({ row: line.rowNumber, message: `Running balance should be ${running.toFixed(2)}, but the file contains ${Number(line.runningBalance).toFixed(2)}` });
      });
    }
    return {
      valid: errors.length === 0,
      errors,
      totalRows: parsed.lines.length,
      preview: parsed.lines.slice(0, 100),
      statementStart,
      statementEnd,
      openingBalance: Number.isFinite(opening) ? opening.toFixed(2) : '',
      closingBalance: Number.isFinite(closing) ? closing.toFixed(2) : '',
      totalWithdrawals: parsed.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0).toFixed(2),
      totalDeposits: parsed.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0).toFixed(2),
    };
  }

  async downloadBankStatementTemplate() {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Nirvagam';
    workbook.created = new Date();
    const headerFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF0F766E' } };
    const headerFont = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    const border = { style: 'thin' as const, color: { argb: 'FFD1D5DB' } };
    const styleHeader = (sheet: ExcelJS.Worksheet, rowNumber: number) => {
      const row = sheet.getRow(rowNumber);
      row.height = 28;
      row.eachCell((cell) => { cell.fill = headerFill; cell.font = headerFont; cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; cell.border = { top: border, bottom: border, left: border, right: border }; });
    };

    const instructions = workbook.addWorksheet('Instructions');
    instructions.columns = [{ width: 25 }, { width: 105 }];
    instructions.mergeCells('A1:B1');
    instructions.getCell('A1').value = 'Nirvagam Bank Statement Import Template';
    instructions.getCell('A1').font = { name: 'Aptos Display', size: 16, bold: true, color: { argb: 'FF0F766E' } };
    instructions.getCell('A1').alignment = { vertical: 'middle' };
    instructions.getRow(1).height = 30;
    [['Step', 'Instructions'], ['1', 'Enter transactions only in the Bank Statement sheet.'], ['2', 'Do not copy the example row from the Examples sheet into Bank Statement.'], ['3', 'Required columns: Transaction Date, Reference Number, Description, Debit (Withdrawal), Credit (Deposit), Running Balance.'], ['4', 'Enter exactly one positive amount in Debit or Credit for each transaction.'], ['5', 'Running Balance = Opening Balance + Credits - Debits, in transaction-date order.'], ['6', 'Only .xlsx files are accepted. CSV and legacy .xls files are not supported.']].forEach((row) => instructions.addRow(row));
    styleHeader(instructions, 2);
    instructions.getColumn(1).alignment = { vertical: 'top', horizontal: 'center' };
    instructions.getColumn(2).alignment = { vertical: 'top', wrapText: true };
    instructions.eachRow((row, index) => { if (index > 2) row.height = 24; });

    const headers = ['Transaction Date', 'Reference Number', 'Description', 'Debit (Withdrawal)', 'Credit (Deposit)', 'Running Balance'];
    const statement = workbook.addWorksheet('Bank Statement');
    statement.columns = [{ header: headers[0], key: 'date', width: 19 }, { header: headers[1], key: 'reference', width: 24 }, { header: headers[2], key: 'description', width: 46 }, { header: headers[3], key: 'debit', width: 22 }, { header: headers[4], key: 'credit', width: 20 }, { header: headers[5], key: 'balance', width: 20 }];
    styleHeader(statement, 1);
    statement.views = [{ state: 'frozen', ySplit: 1 }];
    statement.autoFilter = { from: 'A1', to: 'F1' };
    statement.getRow(2).height = 22;
    statement.getCell('A2').note = 'Enter dates as YYYY-MM-DD.';
    statement.getCell('D2').note = 'Enter a positive withdrawal amount, or leave blank.';
    statement.getCell('E2').note = 'Enter a positive deposit amount, or leave blank.';
    statement.getCell('F2').note = 'Enter the balance after this transaction.';
    for (let row = 2; row <= 501; row++) {
      statement.getCell(`A${row}`).numFmt = 'yyyy-mm-dd';
      ['D', 'E', 'F'].forEach((column) => { statement.getCell(`${column}${row}`).numFmt = '₹#,##0.00;[Red]-₹#,##0.00'; statement.getCell(`${column}${row}`).alignment = { horizontal: 'right' }; });
      statement.getCell(`A${row}`).alignment = { horizontal: 'center' };
    }

    const examples = workbook.addWorksheet('Examples');
    examples.columns = [{ header: headers[0], key: 'date', width: 19 }, { header: headers[1], key: 'reference', width: 24 }, { header: headers[2], key: 'description', width: 46 }, { header: headers[3], key: 'debit', width: 22 }, { header: headers[4], key: 'credit', width: 20 }, { header: headers[5], key: 'balance', width: 20 }];
    examples.addRow(['Transaction Date', 'Reference Number', 'Description', 'Debit (Withdrawal)', 'Credit (Deposit)', 'Running Balance']);
    examples.addRow(['2026-04-01', 'EXAMPLE-001', 'Example deposit — remove this row', '', 1000, 101000]);
    styleHeader(examples, 1);
    examples.views = [{ state: 'frozen', ySplit: 1 }];
    examples.autoFilter = { from: 'A1', to: 'F2' };
    examples.getRow(2).font = { name: 'Aptos', italic: true, color: { argb: 'FF6B7280' } };
    examples.getRow(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };
    examples.getCell('A2').numFmt = 'yyyy-mm-dd';
    examples.getCell('E2').numFmt = '₹#,##0.00';
    examples.getCell('F2').numFmt = '₹#,##0.00';
    return { fileName: 'nirvagam-bank-statement-template.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: Buffer.from(await workbook.xlsx.writeBuffer()) };
  }

  private parseBankStatementWorkbook(file: { originalname: string; size: number; buffer: Buffer }) {
    if (!file || !file.buffer) throw new BadRequestException('An Excel bank statement file is required');
    if (file.size > 10 * 1024 * 1024 || !/\.xlsx$/i.test(file.originalname)) throw new BadRequestException('Only .xlsx bank statement files up to 10 MB are accepted. CSV and .xls files are not supported.');
    let workbook: XLSX.WorkBook;
    try { workbook = XLSX.read(file.buffer, { type: 'buffer', cellDates: true }); } catch { throw new BadRequestException('The uploaded Excel workbook could not be read'); }
    const sheetName = workbook.SheetNames.find((name) => !['instructions', 'examples', 'reference data'].includes(name.trim().toLowerCase()));
    if (!sheetName) throw new BadRequestException('The workbook has no Bank Statement worksheet');
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, defval: null, raw: true }) as unknown[][];
    if (rows.length < 2) throw new BadRequestException('The Bank Statement worksheet must contain a header row and at least one transaction row');
    const headers = rows[0].map((header) => String(header ?? '').trim().toLowerCase());
    const normalize = (value: string) => value.replace(/[^a-z0-9]/g, '');
    const required = ['transactiondate', 'referencenumber', 'description', 'debitwithdrawal', 'creditdeposit', 'runningbalance'];
    const indexes = required.map((header) => headers.findIndex((value) => normalize(value) === header));
    const missing = required.filter((_, index) => indexes[index] < 0);
    if (missing.length) throw new BadRequestException(`Missing required Excel headers: ${missing.join(', ')}`);
    const parseAmount = (value: unknown) => value === null || value === undefined || value === '' ? 0 : typeof value === 'number' ? value : Number(String(value).replace(/[₹,$\s]/g, '').replace(/^\((.*)\)$/, '-$1'));
    const parseDate = (value: unknown) => {
      if (value instanceof Date) return value.toISOString().slice(0, 10);
      if (typeof value === 'number') { const parsed = XLSX.SSF.parse_date_code(value); if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`; }
      const date = new Date(String(value ?? '')); return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
    };
    const errors: Array<{ row: number; message: string }> = [];
    const lines: any[] = [];
    const duplicateKeys = new Map<string, number>();
    rows.slice(1).forEach((row, index) => {
      const rowNumber = index + 2;
      if (!row.some((value) => value !== null && value !== '')) return;
      const transactionDate = parseDate(row[indexes[0]]);
      const debit = parseAmount(row[indexes[3]]);
      const credit = parseAmount(row[indexes[4]]);
      const runningRaw = row[indexes[5]];
      const runningBalance = runningRaw === null || runningRaw === undefined || runningRaw === '' ? undefined : parseAmount(runningRaw);
      if (!transactionDate) errors.push({ row: rowNumber, message: 'Transaction Date is invalid' });
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || runningBalance === undefined || !Number.isFinite(runningBalance)) errors.push({ row: rowNumber, message: 'Debit, Credit and Running Balance must be numeric and Running Balance is required' });
      if (debit < 0 || credit < 0 || (debit > 0 && credit > 0) || (debit <= 0 && credit <= 0)) errors.push({ row: rowNumber, message: 'Enter exactly one positive Debit or Credit amount' });
      if (!String(row[indexes[2]] ?? '').trim()) errors.push({ row: rowNumber, message: 'Description is required' });
      const reference = String(row[indexes[1]] ?? '').trim() || undefined;
      const duplicateKey = `${transactionDate}|${reference || ''}|${String(row[indexes[2]] ?? '').trim().toLowerCase()}|${debit}|${credit}`;
      const previousRow = duplicateKeys.get(duplicateKey);
      if (previousRow) errors.push({ row: rowNumber, message: `Duplicate transaction; it is also present on Excel row ${previousRow}` });
      else duplicateKeys.set(duplicateKey, rowNumber);
      lines.push({ rowNumber, transactionDate, reference, description: String(row[indexes[2]] ?? '').trim(), debit, credit, runningBalance });
    });
    const ordered = [...lines].filter((line) => line.transactionDate).sort((a, b) => a.transactionDate.localeCompare(b.transactionDate) || a.rowNumber - b.rowNumber);
    const statementStart = ordered[0]?.transactionDate;
    const statementEnd = ordered[ordered.length - 1]?.transactionDate;
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    const openingBalance = first && Number.isFinite(Number(first.runningBalance)) ? Number(first.runningBalance) - Number(first.credit) + Number(first.debit) : undefined;
    const closingBalance = last && Number.isFinite(Number(last.runningBalance)) ? Number(last.runningBalance) : undefined;
    return { lines, errors, statementStart, statementEnd, openingBalance, closingBalance };
  }

  async matchBankStatementLine(businessId: string, lineId: string, journalEntryId: string, actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const line = await tx.bankStatementLine.findFirst({ where: { id: lineId, statement: { businessId } }, include: { statement: true } });
      if (!line) throw new BadRequestException('Bank statement line not found');
      if (branchId && line.statement.branchId !== branchId) throw new BadRequestException('Bank statement belongs to another branch');
      if (line.isLocked) throw new BadRequestException('Locked statement lines cannot be changed');
      if (line.isMatched) throw new BadRequestException('This statement line is already matched');
      const journal = await tx.journalEntry.findFirst({ where: { id: journalEntryId, businessId, status: 'POSTED' }, include: { lines: true } });
      if (!journal) throw new BadRequestException('Posted journal entry not found');
      if (line.statement.branchId !== journal.branchId) throw new BadRequestException('Statement and journal branch do not match');
      const statementAmount = this.decimal(line.credit).sub(this.decimal(line.debit)).abs();
      const statementDirection = this.decimal(line.credit).sub(this.decimal(line.debit));
      const journalDirection = journal.lines
        .filter((item) => item.accountId === line.statement.bankAccountId)
        .reduce((sum, item) => sum.add(this.decimal(item.debit)).sub(this.decimal(item.credit)), this.decimal(0));
      if (statementDirection.isZero() || journalDirection.isZero() || statementDirection.gt(0) !== journalDirection.gt(0)) {
        throw new BadRequestException('Bank statement credits must match bank debits, and statement debits must match bank credits');
      }
      const journalAmount = journalDirection.abs();
      const existingMatches = await tx.bankStatementLine.findMany({ where: { matchedJournalEntryId: journalEntryId, isMatched: true, id: { not: lineId }, statement: { businessId, bankAccountId: line.statement.bankAccountId } }, select: { debit: true, credit: true } });
      const allocated = existingMatches.reduce((sum, item) => sum.add(this.decimal(item.credit).sub(this.decimal(item.debit)).abs()), this.decimal(0));
      if (allocated.add(statementAmount).gt(journalAmount)) throw new BadRequestException('Matching this line would over-allocate the posted journal entry');
      const updated = await tx.bankStatementLine.update({ where: { id: lineId }, data: { matchedJournalEntryId: journalEntryId, isMatched: true } });
      await this.recordAudit(tx, businessId, 'MATCH', line.statementId, actorId, { lineId, journalEntryId }, 'BankStatementLine');
      return updated;
    });
  }

  async unmatchBankStatementLine(businessId: string, lineId: string, actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const line = await tx.bankStatementLine.findFirst({ where: { id: lineId, statement: { businessId } }, include: { statement: true } });
      if (!line) throw new BadRequestException('Bank statement line not found');
      if (branchId && line.statement.branchId !== branchId) throw new BadRequestException('Bank statement belongs to another branch');
      if (line.isLocked) throw new BadRequestException('Locked statement lines cannot be changed');
      const updated = await tx.bankStatementLine.update({ where: { id: lineId }, data: { matchedJournalEntryId: null, isMatched: false } });
      await this.recordAudit(tx, businessId, 'UNMATCH', line.statementId, actorId, { lineId }, 'BankStatementLine');
      return updated;
    });
  }

  async setBankStatementStatus(businessId: string, statementId: string, status: 'FINALIZED' | 'REOPENED', actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const statement = await tx.bankStatement.findFirst({ where: { id: statementId, businessId }, include: { lines: true } });
      if (!statement) throw new BadRequestException('Bank statement not found');
      if (branchId && statement.branchId !== branchId) throw new BadRequestException('Bank statement belongs to another branch');
      if (status === 'FINALIZED') {
        const reconciliation = await this.getBankStatementReconciliation(tx, statement, businessId);
        if (reconciliation.unmatchedCount > 0) throw new BadRequestException(`Statement cannot be finalized while ${reconciliation.unmatchedCount} bank transaction(s) remain unmatched`);
        if (!reconciliation.isBalanced) throw new BadRequestException(`Statement cannot be finalized while the adjusted difference is ${reconciliation.difference}`);
      }
      const updated = await tx.bankStatement.update({ where: { id: statementId }, data: { status } });
      await tx.bankStatementLine.updateMany({ where: { statementId }, data: { isLocked: status === 'FINALIZED' } });
      await this.recordAudit(tx, businessId, status === 'FINALIZED' ? 'FINALIZE' : 'REOPEN', statementId, actorId, { status }, 'BankStatement');
      return updated;
    });
  }

  private async getReconciliationBalanceSheet(businessId: string, query: any) {
    const to = query.to as Date;
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { businessId },
      include: {
        branch: { select: { id: true, isHeadOffice: true, createdAt: true } },
        journalLines: {
          where: {
            journalEntry: this.getPostedJournalEntryWhere(businessId, {
              branchId: query.branchId,
              to,
            }),
          },
          select: { debit: true, credit: true },
        },
      },
    });
    const balances = this.mergeLogicalAccounts(accounts).map((account) => {
      const totalDebit = account.journalLines.reduce((sum, line) => sum.add(this.decimal(line.debit)), this.decimal(0));
      const totalCredit = account.journalLines.reduce((sum, line) => sum.add(this.decimal(line.credit)), this.decimal(0));
      return { group: account.group, balance: this.normalBalance(account.group, totalDebit, totalCredit) };
    });
    const assets = balances.filter((row) => row.group === 'ASSET').reduce((sum, row) => sum.add(row.balance), this.decimal(0));
    const liabilities = balances.filter((row) => row.group === 'LIABILITY').reduce((sum, row) => sum.add(row.balance), this.decimal(0));
    const equity = balances.filter((row) => row.group === 'EQUITY').reduce((sum, row) => sum.add(row.balance), this.decimal(0));
    const income = balances.filter((row) => row.group === 'INCOME').reduce((sum, row) => sum.add(row.balance), this.decimal(0));
    const expenses = balances.filter((row) => row.group === 'EXPENSE').reduce((sum, row) => sum.add(row.balance), this.decimal(0));
    const liabilitiesAndEquity = liabilities.add(equity).add(income).sub(expenses);
    return { assets, liabilitiesAndEquity, isBalanced: assets.sub(liabilitiesAndEquity).abs().lte(this.decimal('0.005')) };
  }

  async getReconciliationHealth(businessId: string, query: any = {}) {
    const requestedTo = query.to ? new Date(query.to) : new Date();
    const to = Number.isNaN(requestedTo.getTime()) ? new Date() : requestedTo;
    const branchId = query.branchId && query.branchId !== 'ALL' ? query.branchId : undefined;
    const scopedQuery = { ...query, to, ...(branchId ? { branchId } : { branchId: undefined }) };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const historicalInventory = to < today;
    const [trialBalance, balanceSheet, receivables, payables, bankStatements, duplicateJournals, inventoryBalances, settings] = await Promise.all([
      this.getTrialBalance(businessId, scopedQuery),
      this.getReconciliationBalanceSheet(businessId, scopedQuery),
      this.getReceivables(businessId, { ...scopedQuery, asOf: to }),
      this.getPayables(businessId, { ...scopedQuery, asOf: to }),
      this.getBankReconciliation(businessId, scopedQuery),
      this.prisma.journalEntry.findMany({ where: { businessId, status: 'POSTED', sourceType: { notIn: ['REVERSAL'] }, sourceId: { not: null }, date: { lte: to }, ...(branchId ? { branchId } : {}) }, select: { sourceType: true, sourceId: true } }),
      historicalInventory ? Promise.resolve(null) : this.prisma.stockBalance.findMany({ where: { branch: { businessId }, ...(branchId ? { branchId } : {}) }, select: { quantity: true, averageCost: true } }),
      this.prisma.accountingSettings.findUnique({ where: { businessId }, select: { inventoryMethod: true } }),
    ]);
    const tolerance = this.decimal('0.005');
    const ar = await this.findSystemAccount(this.prisma, businessId, 'AR_CONTROL', '1030');
    const ap = await this.findSystemAccount(this.prisma, businessId, 'AP_CONTROL', '2010');
    const inventory = await this.findSystemAccount(this.prisma, businessId, 'INVENTORY', '1020');
    const arLedger = ar ? await this.getGeneralLedger(businessId, { accountId: ar.id, to, branchId }) : null;
    const apLedger = ap ? await this.getGeneralLedger(businessId, { accountId: ap.id, to, branchId }) : null;
    const arSubledger = receivables.reduce((sum, row) => sum.add(this.decimal(row.balance)), this.decimal(0));
    const apSubledger = payables.reduce((sum, row) => sum.add(this.decimal(row.balance)), this.decimal(0));
    const arControl = arLedger ? this.decimal(arLedger.closingBalance) : null;
    const apControl = apLedger ? this.decimal(apLedger.closingBalance).neg() : null;
    const inventoryLedger = inventory ? await this.getGeneralLedger(businessId, { accountId: inventory.id, to, branchId }) : null;
    const inventorySubledger = inventoryBalances
      ? inventoryBalances.reduce((sum, row) => sum.add(this.decimal(row.quantity).mul(this.decimal(row.averageCost))), this.decimal(0))
      : null;
    const inventoryControl = inventoryLedger ? this.decimal(inventoryLedger.closingBalance) : null;
    const latestStatements = new Map<string, any>();
    for (const statement of bankStatements) {
      const current = latestStatements.get(statement.bankAccountId);
      if (!current || new Date(statement.statementEnd).getTime() > new Date(current.statementEnd).getTime()) latestStatements.set(statement.bankAccountId, statement);
    }
    const bankComparisons = await Promise.all([...latestStatements.values()].map(async (statement) => {
      const statementTo = new Date(statement.statementEnd);
      statementTo.setHours(23, 59, 59, 999);
      const book = await this.getGeneralLedger(businessId, { accountId: statement.bankAccountId, to: statementTo, branchId: statement.branchId });
      const unmatchedMovement = (statement.lines || [])
        .filter((line: any) => !line.isMatched)
        .reduce((sum: Prisma.Decimal, line: any) => sum.add(this.decimal(line.credit)).sub(this.decimal(line.debit)), this.decimal(0));
      return { book: this.decimal(book.closingBalance), statement: this.decimal(statement.closingBalance), unmatchedMovement };
    }));
    const bookBankBalance = bankComparisons.reduce((sum, row) => sum.add(row.book), this.decimal(0));
    const statementBankBalance = bankComparisons.reduce((sum, row) => sum.add(row.statement), this.decimal(0));
    const bankBalanceDifference = bankComparisons.reduce((sum, row) => sum.add(row.book.sub(row.statement).abs()), this.decimal(0));
    const bankBalanceAdjustedDifference = bankComparisons.reduce((sum, row) => sum.add(row.book.sub(row.statement).add(row.unmatchedMovement).abs()), this.decimal(0));
    const unmatchedBank = bankStatements.reduce((sum, statement) => sum + (statement.lines || []).filter((line: any) => !line.isMatched).length, 0);
    const duplicateGroups = new Map<string, number>();
    for (const journal of duplicateJournals) {
      const key = `${journal.sourceType}:${journal.sourceId}`;
      duplicateGroups.set(key, (duplicateGroups.get(key) || 0) + 1);
    }
    const duplicateCount = [...duplicateGroups.values()].filter((count) => count > 1).length;
    const difference = (expected: Prisma.Decimal | null, actual: Prisma.Decimal | null) => expected && actual ? this.money(expected.sub(actual).abs()) : null;
    return [
      { id: 'tb-balance', label: 'Trial Balance equality', expected: trialBalance.totalDebit, actual: trialBalance.totalCredit, difference: this.money(this.decimal(trialBalance.totalDebit).sub(this.decimal(trialBalance.totalCredit)).abs()), status: trialBalance.isBalanced ? 'MATCHED' : 'MISMATCH', detail: 'Posted debits and credits, including finalized opening-balance journals, through the selected date.' },
      { id: 'bs-balance', label: 'Balance Sheet equality', expected: this.money(balanceSheet.assets), actual: this.money(balanceSheet.liabilitiesAndEquity), difference: this.money(balanceSheet.assets.sub(balanceSheet.liabilitiesAndEquity).abs()), status: balanceSheet.isBalanced ? 'MATCHED' : 'MISMATCH', detail: 'Assets compared with liabilities, equity, and current-period earnings using the selected branch and date.' },
      { id: 'ar-subledger', label: 'Accounts Receivable control vs customer outstanding', expected: arControl?.toFixed(2) ?? null, actual: arSubledger.toFixed(2), difference: difference(arControl, arSubledger), status: arControl && arControl.sub(arSubledger).abs().lte(tolerance) ? 'MATCHED' : arControl ? 'MISMATCH' : 'UNAVAILABLE', detail: ar ? 'AR control balance compared with posted customer invoice balances after payments.' : 'AR control account mapping is not configured.' },
      { id: 'ap-subledger', label: 'Accounts Payable control vs supplier outstanding', expected: apControl?.toFixed(2) ?? null, actual: apSubledger.toFixed(2), difference: difference(apControl, apSubledger), status: apControl && apControl.sub(apSubledger).abs().lte(tolerance) ? 'MATCHED' : apControl ? 'MISMATCH' : 'UNAVAILABLE', detail: ap ? 'AP control balance compared with posted supplier invoice balances after payments.' : 'AP control account mapping is not configured.' },
      { id: 'inventory-control', label: 'Inventory control vs stock valuation', expected: inventoryControl?.toFixed(2) ?? null, actual: inventorySubledger?.toFixed(2) ?? null, difference: difference(inventoryControl, inventorySubledger), status: historicalInventory || !inventory ? 'UNAVAILABLE' : inventoryControl && inventoryControl.sub(inventorySubledger as Prisma.Decimal).abs().lte(tolerance) ? 'MATCHED' : 'MISMATCH', detail: !inventory ? 'Inventory control account mapping is not configured.' : historicalInventory ? 'Historical stock valuation is unavailable because only the current stock snapshot is stored.' : `Inventory control compared with current stock quantity × average cost using the ${settings?.inventoryMethod || 'configured'} inventory method.` },
      { id: 'bank-reconciliation', label: 'Bank reconciliation unmatched lines', expected: 0, actual: unmatchedBank, difference: unmatchedBank, status: bankStatements.length === 0 ? 'UNAVAILABLE' : unmatchedBank === 0 ? 'MATCHED' : 'MISMATCH', detail: bankStatements.length === 0 ? 'No bank statement has been imported for the selected scope.' : 'All imported statement lines in the selected scope that are not matched to posted journals.' },
      { id: 'bank-book-statement', label: 'Bank book vs statement closing balance', expected: this.money(bookBankBalance), actual: this.money(statementBankBalance), difference: this.money(bankBalanceDifference), status: latestStatements.size === 0 ? 'UNAVAILABLE' : bankBalanceAdjustedDifference.lte(tolerance) ? 'MATCHED' : 'MISMATCH', detail: latestStatements.size === 0 ? 'No statement closing balance is available for comparison.' : bankBalanceAdjustedDifference.lte(tolerance) && bankBalanceDifference.gt(tolerance) ? 'The raw variance is fully explained by unmatched statement movements; review the unmatched-lines check separately.' : 'Each bank account is compared with its latest statement closing date; any unexplained variance remains a mismatch.' },
      { id: 'source-duplicates', label: 'Duplicate source postings', expected: 0, actual: duplicateCount, difference: duplicateCount, status: duplicateCount === 0 ? 'MATCHED' : 'MISMATCH', detail: 'Counts repeated posted sourceType/sourceId pairs within the selected business, branch, and date scope; legitimate reversal journals are excluded.' },
    ];
  }

  /**
   * Comprehensive Accounting Health Check (Step 3):
   * Verifies Trial Balance, COA vs GL parity for every account, AR/AP subledgers,
   * Inventory valuation, unbalanced journals, cross-branch account lines, and duplicate postings.
   */
  async getAccountingHealthCheck(businessId: string, query: any = {}) {
    const requestedTo = query.to ? new Date(query.to) : new Date();
    const to = Number.isNaN(requestedTo.getTime()) ? new Date() : requestedTo;
    const branchId = query.branchId && query.branchId !== 'ALL' ? query.branchId : undefined;
    const scopedQuery = { ...query, to, ...(branchId ? { branchId } : { branchId: undefined }) };

    const [
      trialBalance,
      balanceSheet,
      coaList,
      receivables,
      payables,
      inventoryBalances,
      postedEntries,
    ] = await Promise.all([
      this.getTrialBalance(businessId, scopedQuery),
      this.getReconciliationBalanceSheet(businessId, scopedQuery),
      this.getChartOfAccounts(businessId, { ...scopedQuery, includeInactive: true }),
      this.getReceivables(businessId, { ...scopedQuery, asOf: to }),
      this.getPayables(businessId, { ...scopedQuery, asOf: to }),
      this.prisma.stockBalance.findMany({
        where: { branch: { businessId }, ...(branchId ? { branchId } : {}) },
        select: { quantity: true, averageCost: true },
      }),
      this.prisma.journalEntry.findMany({
        where: { businessId, status: 'POSTED', date: { lte: to }, ...(branchId ? { branchId } : {}) },
        select: {
          id: true,
          entryNumber: true,
          branchId: true,
          sourceType: true,
          sourceId: true,
          lines: {
            select: {
              debit: true,
              credit: true,
              accountId: true,
              account: { select: { branchId: true } },
            },
          },
        },
      }),
    ]);

    const tolerance = this.decimal('0.005');
    const accountMismatches: Array<{
      code: string;
      name: string;
      coaBalance: string;
      glBalance: string;
      tbBalance: string;
      difference: string;
    }> = [];

    const tbById = new Map((trialBalance.accounts || []).map((a: any) => [a.id, a]));
    for (const coa of coaList) {
      const gl = await this.getGeneralLedger(businessId, { accountId: coa.id, to, branchId });
      const tbRow: any = tbById.get(coa.id);
      const tbRaw = tbRow
        ? this.decimal(tbRow.closingDebit).sub(this.decimal(tbRow.closingCredit))
        : this.decimal(0);
      const tbNormal = coa.group === 'ASSET' || coa.group === 'EXPENSE' ? tbRaw : tbRaw.neg();
      const coaDec = this.decimal(coa.netBalance);
      const glDec = this.decimal(gl.closingBalance);
      const diff = coaDec.sub(glDec).abs().gt(coaDec.sub(tbNormal).abs())
        ? coaDec.sub(glDec).abs()
        : coaDec.sub(tbNormal).abs();
      if (diff.gt(tolerance)) {
        accountMismatches.push({
          code: coa.code,
          name: coa.name,
          coaBalance: coa.netBalance,
          glBalance: gl.closingBalance,
          tbBalance: this.money(tbNormal),
          difference: this.money(diff),
        });
      }
    }

    const ar = await this.findSystemAccount(this.prisma, businessId, 'AR_CONTROL', '1030');
    const ap = await this.findSystemAccount(this.prisma, businessId, 'AP_CONTROL', '2010');
    const inv = await this.findSystemAccount(this.prisma, businessId, 'INVENTORY', '1020');
    const [arGl, apGl, invGl] = await Promise.all([
      ar ? this.getGeneralLedger(businessId, { accountId: ar.id, to, branchId }) : null,
      ap ? this.getGeneralLedger(this.prisma ? businessId : businessId, { accountId: ap.id, to, branchId }) : null,
      inv ? this.getGeneralLedger(businessId, { accountId: inv.id, to, branchId }) : null,
    ]);

    const arSubledger = receivables.reduce((s, r) => s.add(this.decimal(r.balance)), this.decimal(0));
    const apSubledger = payables.reduce((s, r) => s.add(this.decimal(r.balance)), this.decimal(0));
    const invSubledger = inventoryBalances.reduce(
      (s, b) => s.add(this.decimal(b.quantity).mul(this.decimal(b.averageCost))),
      this.decimal(0),
    );

    const unbalancedJournals: string[] = [];
    const crossBranchLines: Array<{ entryNumber: string; accountId: string }> = [];
    const sourceGroups = new Map<string, number>();

    for (const je of postedEntries) {
      const dr = je.lines.reduce((s, l) => s.add(this.decimal(l.debit)), this.decimal(0));
      const cr = je.lines.reduce((s, l) => s.add(this.decimal(l.credit)), this.decimal(0));
      if (dr.sub(cr).abs().gt(tolerance)) unbalancedJournals.push(je.entryNumber);
      for (const l of je.lines) {
        if (je.branchId && l.account?.branchId && je.branchId !== l.account.branchId) {
          crossBranchLines.push({ entryNumber: je.entryNumber, accountId: l.accountId });
        }
      }
      if (je.sourceId && je.sourceType && je.sourceType !== 'REVERSAL') {
        const key = `${je.sourceType}:${je.sourceId}`;
        sourceGroups.set(key, (sourceGroups.get(key) || 0) + 1);
      }
    }
    const duplicateSourceCount = [...sourceGroups.values()].filter((c) => c > 1).length;

    return {
      asOf: to.toISOString(),
      branchId: branchId || 'ALL',
      trialBalance: {
        totalDebit: trialBalance.totalDebit,
        totalCredit: trialBalance.totalCredit,
        isBalanced: trialBalance.isBalanced,
      },
      balanceSheet: {
        assets: this.money(balanceSheet.assets),
        liabilitiesAndEquity: this.money(balanceSheet.liabilitiesAndEquity),
        isBalanced: balanceSheet.isBalanced,
      },
      coaGlTbParity: {
        totalAccountsChecked: coaList.length,
        mismatchCount: accountMismatches.length,
        mismatches: accountMismatches,
      },
      controlAccounts: {
        ar: {
          glBalance: arGl?.closingBalance ?? null,
          subledgerBalance: this.money(arSubledger),
          matched: arGl ? this.decimal(arGl.closingBalance).sub(arSubledger).abs().lte(tolerance) : false,
        },
        ap: {
          glBalance: apGl?.closingBalance ?? null,
          subledgerBalance: this.money(apSubledger),
          matched: apGl ? this.decimal(apGl.closingBalance).sub(apSubledger).abs().lte(tolerance) : false,
        },
        inventory: {
          glBalance: invGl?.closingBalance ?? null,
          stockValuation: this.money(invSubledger),
          matched: invGl ? this.decimal(invGl.closingBalance).sub(invSubledger).abs().lte(tolerance) : false,
        },
      },
      integrity: {
        unbalancedJournalCount: unbalancedJournals.length,
        unbalancedJournals,
        crossBranchLineCount: crossBranchLines.length,
        crossBranchLines,
        duplicateSourceCount,
      },
    };
  }

  async getTrialBalance(businessId: string, query: any = {}) {
    const { from, to } = await this.reportDates(businessId, query);
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { businessId },
      include: {
        branch: { select: { id: true, isHeadOffice: true, createdAt: true } },
        journalLines: {
          where: {
            journalEntry: this.getPostedJournalEntryWhere(businessId, {
              branchId: query.branchId,
              to,
            }),
          },
          select: { debit: true, credit: true, journalEntry: { select: { date: true } } },
        },
      },
      orderBy: { code: 'asc' },
    });
    let totalDebit = this.decimal(0);
    let totalCredit = this.decimal(0);
    const rows = this.mergeLogicalAccounts(accounts).map((account) => {
      const openingNet = account.journalLines.filter((line) => line.journalEntry.date < from).reduce((sum, line) => sum.add(this.decimal(line.debit).sub(this.decimal(line.credit))), this.decimal(0));
      const periodNet = account.journalLines.filter((line) => line.journalEntry.date >= from).reduce((sum, line) => sum.add(this.decimal(line.debit).sub(this.decimal(line.credit))), this.decimal(0));
      const closingNet = openingNet.add(periodNet);
      const toDrCr = (net: Prisma.Decimal) => ({
        debit: net.gt(0) ? net : this.decimal(0),
        credit: net.lt(0) ? net.abs() : this.decimal(0),
      });
      const opening = toDrCr(openingNet);
      const period = toDrCr(periodNet);
      const closing = toDrCr(closingNet);
      totalDebit = totalDebit.add(closing.debit);
      totalCredit = totalCredit.add(closing.credit);
      return {
        id: account.id, code: account.code, name: account.name, group: account.group, isActive: account.isActive,
        openingDebit: this.money(opening.debit), openingCredit: this.money(opening.credit),
        periodDebit: this.money(period.debit), periodCredit: this.money(period.credit),
        closingDebit: this.money(closing.debit), closingCredit: this.money(closing.credit),
        debit: this.money(closing.debit), credit: this.money(closing.credit),
      };
    });
    return { accounts: rows, totalDebit: this.money(totalDebit), totalCredit: this.money(totalCredit), isBalanced: totalDebit.eq(totalCredit) };
  }

  async getProfitLoss(businessId: string, query: any = {}) {
    const { from, to } = await this.reportDates(businessId, query);
    const coa = await this.getChartOfAccounts(businessId, { ...query, from, to, includeInactive: true });

    const incomeAccounts = coa.filter((a) => a.group === 'INCOME');
    const expenseAccounts = coa.filter((a) => a.group === 'EXPENSE');

    const totalRevenue = incomeAccounts.reduce((sum, a) => sum.add(this.decimal(a.netBalance)), this.decimal(0));
    const totalExpenses = expenseAccounts.reduce((sum, a) => sum.add(this.decimal(a.netBalance)), this.decimal(0));
    const netProfit = totalRevenue.sub(totalExpenses);

    return {
      totalRevenue: this.money(totalRevenue),
      totalExpenses: this.money(totalExpenses),
      netProfit: this.money(netProfit),
      incomeAccounts,
      expenseAccounts,
    };
  }

  private assertManualTransactionShape(
    kind: 'EXPENSE' | 'INCOME',
    lines: Array<{
      account: { group: string; isCash: boolean; isBank: boolean };
      debit: unknown;
      credit: unknown;
    }>,
  ) {
    if (lines.length !== 2) {
      throw new BadRequestException('Only single-category cash or bank transactions can be changed here');
    }

    const categoryGroup = kind === 'EXPENSE' ? 'EXPENSE' : 'INCOME';
    const categoryLines = lines.filter((line) => line.account.group === categoryGroup);
    const paymentLines = lines.filter(
      (line) =>
        line.account.group === 'ASSET' &&
        (line.account.isCash || line.account.isBank),
    );
    if (categoryLines.length !== 1 || paymentLines.length !== 1) {
      throw new BadRequestException('Transaction lines do not match a manual income or expense');
    }

    const categoryLine = categoryLines[0];
    const paymentLine = paymentLines[0];
    const categoryDebit = this.decimal(categoryLine.debit);
    const categoryCredit = this.decimal(categoryLine.credit);
    const paymentDebit = this.decimal(paymentLine.debit);
    const paymentCredit = this.decimal(paymentLine.credit);
    const validDirection =
      kind === 'EXPENSE'
        ? categoryDebit.gt(0) && categoryCredit.eq(0) && paymentDebit.eq(0) && paymentCredit.gt(0)
        : categoryCredit.gt(0) && categoryDebit.eq(0) && paymentCredit.eq(0) && paymentDebit.gt(0);
    if (!validDirection) {
      throw new BadRequestException('Transaction lines do not match the selected transaction type');
    }
  }

  private async validateManualTransactionLines(
    tx: any,
    businessId: string,
    kind: 'EXPENSE' | 'INCOME',
    lines: CreateJournalDto['lines'],
  ) {
    this.validateLines(lines);
    const accountIds = [...new Set(lines.map((line) => line.accountId))];
    type ManualTransactionAccount = {
      id: string;
      group: string;
      isCash: boolean;
      isBank: boolean;
      children: Array<{ id: string }>;
    };
    const accounts: ManualTransactionAccount[] = await tx.chartOfAccount.findMany({
      where: { businessId, id: { in: accountIds }, isActive: true },
      select: {
        id: true,
        group: true,
        isCash: true,
        isBank: true,
        children: { select: { id: true }, take: 1 },
      },
    });
    if (accounts.length !== accountIds.length) {
      throw new BadRequestException('Every journal line must reference an active account in this business');
    }
    if (accounts.some((account: { children: Array<{ id: string }> }) => account.children.length > 0)) {
      throw new BadRequestException('Journals must post to leaf accounts, not account groups with child accounts');
    }
    const accountsById = new Map<string, ManualTransactionAccount>(
      accounts.map((account) => [account.id, account]),
    );
    const linesWithAccounts = lines.map((line) => {
      const account = accountsById.get(line.accountId);
      if (!account) {
        throw new BadRequestException('Every journal line must reference an active account in this business');
      }
      return { ...line, account };
    });
    this.assertManualTransactionShape(kind, linesWithAccounts);
  }

  private async findEditableManualTransaction(
    tx: any,
    businessId: string,
    id: string,
    kind: 'EXPENSE' | 'INCOME',
    branchId?: string,
  ) {
    const existing = await tx.journalEntry.findFirst({
      where: { id, businessId, ...(branchId ? { branchId } : {}) },
      include: {
        lines: { include: { account: true } },
        salesInvoices: { select: { id: true } },
        purchaseInvoices: { select: { id: true } },
        reversals: { select: { id: true } },
        openingBalanceBatch: { select: { id: true } },
      },
    });
    if (!existing) throw new NotFoundException('Transaction not found');
    if (existing.status !== 'POSTED' || existing.sourceType !== 'MANUAL_JOURNAL') {
      throw new BadRequestException('Only posted manual transactions can be changed here');
    }
    if (
      existing.salesInvoices.length > 0 ||
      existing.purchaseInvoices.length > 0 ||
      existing.openingBalanceBatch ||
      existing.reversalOfId ||
      existing.reversals.length > 0
    ) {
      throw new BadRequestException('Linked accounting entries cannot be changed here');
    }
    this.assertManualTransactionShape(kind, existing.lines);

    const matchedBankLine = await tx.bankStatementLine.findFirst({
      where: { matchedJournalEntryId: id, isMatched: true },
      select: { id: true },
    });
    if (matchedBankLine) {
      throw new BadRequestException('Unmatch this transaction from bank reconciliation before changing it');
    }
    await this.assertOpenFiscalPeriod(tx, businessId, existing.date);
    return existing;
  }

  async updateExpenseTransaction(businessId: string, id: string, dto: CreateJournalDto, actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.findEditableManualTransaction(tx, businessId, id, 'EXPENSE', branchId);
      const date = dto.date ? new Date(dto.date) : existing.date;
      if (Number.isNaN(date.getTime())) throw new BadRequestException('A valid date is required');
      await this.assertOpenFiscalPeriod(tx, businessId, date);
      if (date.toISOString().slice(0, 10) !== existing.date.toISOString().slice(0, 10)) {
        await this.assertManualPostingDate(tx, businessId, date);
      }
      await this.validateManualTransactionLines(tx, businessId, 'EXPENSE', dto.lines);

      await tx.journalEntry.update({
        where: { id },
        data: {
          date,
          narration: dto.narration.trim(),
          reference: dto.reference?.trim() || null,
        },
      });
      await tx.journalLine.deleteMany({ where: { journalEntryId: id } });
      await tx.journalLine.createMany({
        data: dto.lines.map((line) => ({
          journalEntryId: id,
          accountId: line.accountId,
          debit: this.money(this.decimal(line.debit)),
          credit: this.money(this.decimal(line.credit)),
          notes: line.notes,
        })),
      });
      await this.recordAudit(tx, businessId, 'EDIT_EXPENSE', id, actorId, { entryNumber: existing.entryNumber });
      return tx.journalEntry.findUnique({ where: { id }, include: { lines: { include: { account: true } } } });
    });
  }

  async deleteExpenseTransaction(businessId: string, id: string, actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.findEditableManualTransaction(tx, businessId, id, 'EXPENSE', branchId);
      await tx.journalLine.deleteMany({ where: { journalEntryId: id } });
      await tx.journalEntry.delete({ where: { id } });
      await this.recordAudit(tx, businessId, 'DELETE_EXPENSE', id, actorId, { entryNumber: existing.entryNumber });
      return { deleted: true };
    });
  }

  async updateIncomeTransaction(businessId: string, id: string, dto: CreateJournalDto, actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.findEditableManualTransaction(tx, businessId, id, 'INCOME', branchId);
      const date = dto.date ? new Date(dto.date) : existing.date;
      if (Number.isNaN(date.getTime())) throw new BadRequestException('A valid date is required');
      await this.assertOpenFiscalPeriod(tx, businessId, date);
      if (date.toISOString().slice(0, 10) !== existing.date.toISOString().slice(0, 10)) {
        await this.assertManualPostingDate(tx, businessId, date);
      }
      await this.validateManualTransactionLines(tx, businessId, 'INCOME', dto.lines);

      await tx.journalEntry.update({
        where: { id },
        data: {
          date,
          narration: dto.narration.trim(),
          reference: dto.reference?.trim() || null,
        },
      });
      await tx.journalLine.deleteMany({ where: { journalEntryId: id } });
      await tx.journalLine.createMany({
        data: dto.lines.map((line) => ({
          journalEntryId: id,
          accountId: line.accountId,
          debit: this.money(this.decimal(line.debit)),
          credit: this.money(this.decimal(line.credit)),
          notes: line.notes,
        })),
      });
      await this.recordAudit(tx, businessId, 'EDIT_INCOME', id, actorId, { entryNumber: existing.entryNumber });
      return tx.journalEntry.findUnique({ where: { id }, include: { lines: { include: { account: true } } } });
    });
  }

  async deleteIncomeTransaction(businessId: string, id: string, actorId?: string, branchId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.findEditableManualTransaction(tx, businessId, id, 'INCOME', branchId);
      await tx.journalLine.deleteMany({ where: { journalEntryId: id } });
      await tx.journalEntry.delete({ where: { id } });
      await this.recordAudit(tx, businessId, 'DELETE_INCOME', id, actorId, { entryNumber: existing.entryNumber });
      return { deleted: true };
    });
  }

  private nextRecurringRunDate(current: Date, frequency: string): Date {
    const next = new Date(current.getTime());
    switch (frequency) {
      case 'DAILY':
        next.setUTCDate(next.getUTCDate() + 1);
        return next;
      case 'WEEKLY':
        next.setUTCDate(next.getUTCDate() + 7);
        return next;
      case 'YEARLY':
        next.setUTCFullYear(next.getUTCFullYear() + 1);
        return next;
      case 'MONTHLY':
      default:
        next.setUTCMonth(next.getUTCMonth() + 1);
        return next;
    }
  }

  async getRecurringIncomes(businessId: string) {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT r.id, r.business_id AS "businessId", r.title,
             r.category_account_id AS "categoryAccountId",
             ca.name AS "categoryName", ca.code AS "categoryCode",
             r.payment_account_id AS "paymentAccountId",
             pa.name AS "paymentAccountName", pa.code AS "paymentAccountCode",
             r.payment_mode AS "paymentMode",
             r.amount, r.frequency,
             r.start_date AS "startDate",
             r.next_run_date AS "nextRunDate",
             r.last_generated_at AS "lastGeneratedAt",
             r.reference, r.notes,
             r.is_active AS "isActive",
             r.created_at AS "createdAt"
      FROM recurring_incomes r
      JOIN chart_of_accounts ca ON ca.id = r.category_account_id
      JOIN chart_of_accounts pa ON pa.id = r.payment_account_id
      WHERE r.business_id = ${businessId}::uuid
      ORDER BY r.is_active DESC, r.next_run_date ASC, r.created_at DESC
    `;
    return rows.map((row) => ({ ...row, amount: Number(row.amount || 0) }));
  }

  async createRecurringIncome(businessId: string, body: any, actorId?: string) {
    const title = String(body?.title || '').trim();
    const amount = Number(body?.amount);
    const frequency = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(String(body?.frequency || '').toUpperCase())
      ? String(body.frequency).toUpperCase()
      : 'MONTHLY';
    if (!title) throw new BadRequestException('Title is required');
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Amount must be greater than zero');
    if (!body?.categoryAccountId || !body?.paymentAccountId) {
      throw new BadRequestException('Category and payment account are required');
    }

    const startDate = body?.startDate ? new Date(`${String(body.startDate).slice(0, 10)}T00:00:00.000Z`) : new Date();
    const nextRunDate = body?.nextRunDate
      ? new Date(`${String(body.nextRunDate).slice(0, 10)}T00:00:00.000Z`)
      : startDate;
    const paymentMode = String(body?.paymentMode || 'BANK').toUpperCase();

    const inserted = await this.prisma.$queryRaw<any[]>`
      INSERT INTO recurring_incomes (
        business_id, title, category_account_id, payment_account_id, payment_mode,
        amount, frequency, start_date, next_run_date, reference, notes, is_active, created_at, updated_at
      ) VALUES (
        ${businessId}::uuid, ${title}, ${body.categoryAccountId}::uuid, ${body.paymentAccountId}::uuid, ${paymentMode},
        ${amount}, ${frequency}, ${startDate}, ${nextRunDate}, ${body?.reference?.trim() || null}, ${body?.notes?.trim() || null},
        ${body?.isActive !== false}, NOW(), NOW()
      )
      RETURNING id
    `;
    const id = inserted[0]?.id;
    if (id) {
      await this.recordAudit(this.prisma, businessId, 'CREATE_RECURRING_INCOME', id, actorId, { title, amount, frequency });
    }
    const all = await this.getRecurringIncomes(businessId);
    return all.find((item) => item.id === id) || all[0];
  }

  async updateRecurringIncome(businessId: string, id: string, body: any, actorId?: string) {
    const title = String(body?.title || '').trim();
    const amount = Number(body?.amount);
    const frequency = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(String(body?.frequency || '').toUpperCase())
      ? String(body.frequency).toUpperCase()
      : 'MONTHLY';
    if (!title) throw new BadRequestException('Title is required');
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Amount must be greater than zero');

    const startDate = body?.startDate ? new Date(`${String(body.startDate).slice(0, 10)}T00:00:00.000Z`) : new Date();
    const nextRunDate = body?.nextRunDate
      ? new Date(`${String(body.nextRunDate).slice(0, 10)}T00:00:00.000Z`)
      : startDate;
    const paymentMode = String(body?.paymentMode || 'BANK').toUpperCase();

    await this.prisma.$executeRaw`
      UPDATE recurring_incomes
      SET title = ${title},
          category_account_id = ${body.categoryAccountId}::uuid,
          payment_account_id = ${body.paymentAccountId}::uuid,
          payment_mode = ${paymentMode},
          amount = ${amount},
          frequency = ${frequency},
          start_date = ${startDate},
          next_run_date = ${nextRunDate},
          reference = ${body?.reference?.trim() || null},
          notes = ${body?.notes?.trim() || null},
          is_active = ${body?.isActive !== false},
          updated_at = NOW()
      WHERE id = ${id}::uuid AND business_id = ${businessId}::uuid
    `;
    await this.recordAudit(this.prisma, businessId, 'UPDATE_RECURRING_INCOME', id, actorId, { title, amount, frequency });
    const all = await this.getRecurringIncomes(businessId);
    return all.find((item) => item.id === id);
  }

  async toggleRecurringIncome(businessId: string, id: string, actorId?: string) {
    await this.prisma.$executeRaw`
      UPDATE recurring_incomes
      SET is_active = NOT is_active, updated_at = NOW()
      WHERE id = ${id}::uuid AND business_id = ${businessId}::uuid
    `;
    await this.recordAudit(this.prisma, businessId, 'TOGGLE_RECURRING_INCOME', id, actorId);
    const all = await this.getRecurringIncomes(businessId);
    return all.find((item) => item.id === id);
  }

  async deleteRecurringIncome(businessId: string, id: string, actorId?: string) {
    await this.prisma.$executeRaw`
      DELETE FROM recurring_incomes
      WHERE id = ${id}::uuid AND business_id = ${businessId}::uuid
    `;
    await this.recordAudit(this.prisma, businessId, 'DELETE_RECURRING_INCOME', id, actorId);
    return { deleted: true };
  }

  async generateRecurringIncome(businessId: string, id: string, actorId?: string) {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT id, title, category_account_id AS "categoryAccountId",
             payment_account_id AS "paymentAccountId", payment_mode AS "paymentMode",
             amount, frequency, next_run_date AS "nextRunDate", reference, notes, is_active AS "isActive"
      FROM recurring_incomes
      WHERE id = ${id}::uuid AND business_id = ${businessId}::uuid
      LIMIT 1
    `;
    const rec = rows[0];
    if (!rec) throw new BadRequestException('Recurring income record not found');

    const runDate = new Date();
    const amountStr = Number(rec.amount).toFixed(2);
    const entry = await this.createJournal(
      businessId,
      {
        date: runDate.toISOString().slice(0, 10),
        narration: `${rec.title}${rec.notes ? ` — ${rec.notes}` : ''} (Recurring ${rec.frequency})`,
        reference: rec.reference || `REC-${rec.frequency}`,
        status: 'POSTED',
        sourceType: 'MANUAL_JOURNAL',
        lines: [
          {
            accountId: rec.paymentAccountId,
            debit: Number(amountStr),
            credit: 0,
            notes: `Recurring income received via ${rec.paymentMode}`,
          },
          {
            accountId: rec.categoryAccountId,
            debit: 0,
            credit: Number(amountStr),
            notes: rec.title,
          },
        ],
      },
      actorId,
    );

    const nextDate = this.nextRecurringRunDate(new Date(rec.nextRunDate || runDate), rec.frequency);
    await this.prisma.$executeRaw`
      UPDATE recurring_incomes
      SET last_generated_at = NOW(), next_run_date = ${nextDate}, updated_at = NOW()
      WHERE id = ${id}::uuid AND business_id = ${businessId}::uuid
    `;
    return { journal: entry, nextRunDate: nextDate };
  }
}
