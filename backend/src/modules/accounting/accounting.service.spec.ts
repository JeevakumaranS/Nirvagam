import { BadRequestException } from '@nestjs/common';
import { AccountingService } from './accounting.service';

describe('AccountingService expense category creation', () => {
  const makeTransaction = () => ({
    $executeRawUnsafe: jest.fn().mockResolvedValue(0),
    chartOfAccount: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([{ code: '5010' }, { code: '5090' }]),
      update: jest.fn(),
      create: jest.fn().mockResolvedValue({
        id: 'category-1',
        code: '5100',
        name: 'Staff Meals',
        group: 'EXPENSE',
        isExpenseCategory: true,
      }),
    },
    business: { findUnique: jest.fn().mockResolvedValue({ tenantId: 'tenant-1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  });

  it('creates a custom expense ledger with the next unused code', async () => {
    const tx = makeTransaction();
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(service.createExpenseCategory('business-1', ' Staff Meals ', 'user-1')).resolves.toEqual(
      expect.objectContaining({ code: '5100', name: 'Staff Meals', group: 'EXPENSE' }),
    );
    expect(tx.chartOfAccount.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'business-1',
        code: '5100',
        name: 'Staff Meals',
        group: 'EXPENSE',
        isExpenseCategory: true,
        isSystem: false,
        isActive: true,
      }),
    });
  });

  it('returns an existing custom category on a retry', async () => {
    const tx = makeTransaction();
    const existing = {
      id: 'existing-category',
      code: '5100',
      name: 'Staff Meals',
      group: 'EXPENSE',
      isExpenseCategory: true,
    };
    tx.chartOfAccount.findFirst.mockResolvedValue(existing);
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(service.createExpenseCategory('business-1', 'Staff Meals')).resolves.toBe(existing);
    expect(tx.chartOfAccount.create).not.toHaveBeenCalled();
  });

  it('marks a matching existing expense ledger as a category instead of duplicating it', async () => {
    const tx = makeTransaction();
    const existingAccount = { id: 'electricity', name: 'Electricity Charges', group: 'EXPENSE' };
    const category = { ...existingAccount, isExpenseCategory: true };
    tx.chartOfAccount.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingAccount);
    tx.chartOfAccount.update.mockResolvedValue(category);
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(service.createExpenseCategory('business-1', 'Electricity Charges')).resolves.toBe(category);
    expect(tx.chartOfAccount.update).toHaveBeenCalledWith({
      where: { id: 'electricity' },
      data: { isExpenseCategory: true },
    });
    expect(tx.chartOfAccount.create).not.toHaveBeenCalled();
  });
});

describe('AccountingService income category creation', () => {
  it('creates an income ledger with an unused income code', async () => {
    const tx = {
      $executeRawUnsafe: jest.fn().mockResolvedValue(0),
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([{ code: '4010' }, { code: '4100' }]),
        create: jest.fn().mockResolvedValue({
          id: 'income-category-1',
          code: '4110',
          name: 'Consulting Income',
          group: 'INCOME',
        }),
      },
      business: { findUnique: jest.fn().mockResolvedValue({ tenantId: 'tenant-1' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(
      service.createIncomeCategory('business-1', ' Consulting Income ', 'user-1'),
    ).resolves.toEqual(
      expect.objectContaining({ code: '4110', name: 'Consulting Income', group: 'INCOME' }),
    );
    expect(tx.chartOfAccount.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'business-1',
        code: '4110',
        name: 'Consulting Income',
        group: 'INCOME',
        isSystem: false,
        isActive: true,
      }),
    });
  });

  it('returns an existing income category instead of creating a duplicate', async () => {
    const existing = { id: 'existing-income', name: 'Consulting Income', group: 'INCOME' };
    const tx = {
      $executeRawUnsafe: jest.fn().mockResolvedValue(0),
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue(existing),
        findMany: jest.fn(),
        create: jest.fn(),
      },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(
      service.createIncomeCategory('business-1', 'Consulting Income'),
    ).resolves.toBe(existing);
    expect(tx.chartOfAccount.create).not.toHaveBeenCalled();
  });
});

describe('AccountingService income invoice payment history', () => {
  it('returns actual payment allocations for an invoice in the requested business', async () => {
    const allocation = {
      amount: '25.00',
      payment: {
        id: 'payment-1',
        mode: 'UPI',
        amount: '25.00',
        paymentDate: new Date('2026-12-01T00:00:00.000Z'),
        reference: 'UPI-1',
      },
    };
    const prisma = {
      salesInvoice: { findFirst: jest.fn().mockResolvedValue({ id: 'invoice-1' }) },
      paymentAllocation: { findMany: jest.fn().mockResolvedValue([allocation]) },
    };
    const service = new AccountingService(prisma as any);

    await expect(
      service.getIncomeInvoicePayments('business-1', 'invoice-1'),
    ).resolves.toEqual([
      {
        id: 'payment-1',
        mode: 'UPI',
        amount: '25.00',
        paymentDate: allocation.payment.paymentDate,
        reference: 'UPI-1',
      },
    ]);
    expect(prisma.salesInvoice.findFirst).toHaveBeenCalledWith({
      where: { id: 'invoice-1', branch: { businessId: 'business-1' } },
      select: { id: true },
    });
    expect(prisma.paymentAllocation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          salesInvoiceId: 'invoice-1',
          payment: { type: 'CUSTOMER_RECEIPT', branch: { businessId: 'business-1' } },
        },
      }),
    );
  });

  it('does not return payment records for an invoice outside the business', async () => {
    const prisma = {
      salesInvoice: { findFirst: jest.fn().mockResolvedValue(null) },
      paymentAllocation: { findMany: jest.fn() },
    };
    const service = new AccountingService(prisma as any);

    await expect(
      service.getIncomeInvoicePayments('business-1', 'other-business-invoice'),
    ).rejects.toThrow('Income invoice not found');
    expect(prisma.paymentAllocation.findMany).not.toHaveBeenCalled();
  });
});

describe('AccountingService posting invariants', () => {
  const makeTransaction = (settings?: { allowBackdatedPosting: boolean }, accounts: Array<{ id: string; isCash?: boolean; isBank?: boolean }> = [{ id: 'cash' }, { id: 'sales' }]) => ({
    fiscalPeriod: { findFirst: jest.fn().mockResolvedValue({ name: 'FY 2026-2027', isLocked: false }) },
    chartOfAccount: { findMany: jest.fn().mockResolvedValue(accounts) },
    accountingSettings: { findUnique: jest.fn().mockResolvedValue(settings || null) },
    customer: { findFirst: jest.fn().mockResolvedValue({ id: 'customer-1' }) },
    supplier: { findFirst: jest.fn().mockResolvedValue({ id: 'supplier-1' }) },
    branch: { findFirst: jest.fn().mockResolvedValue({ id: 'branch-1' }) },
    journalEntry: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'journal-1', entryNumber: 'JRN-1' }),
      count: jest.fn().mockResolvedValue(0),
    },
    documentNumberSeries: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ prefix: 'JRN-MANUAL-', padding: 6 }),
      update: jest.fn().mockResolvedValue({}),
    },
    journalLine: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
    $executeRawUnsafe: jest.fn().mockResolvedValue(0),
  });

  it('accepts an exactly balanced journal using decimal arithmetic', async () => {
    const service = new AccountingService({ $transaction: (callback: any) => callback(makeTransaction()) } as any);

    await expect(service.createJournal('business-1', {
      narration: 'Cash sale',
      branchId: 'branch-1',
      lines: [
        { accountId: 'cash', debit: 100.01, credit: 0 },
        { accountId: 'sales', debit: 0, credit: 100.01 },
      ],
    })).resolves.toEqual(expect.objectContaining({ id: 'journal-1' }));
  });

  it('skips journal numbers already used anywhere in the business', async () => {
    const tx = makeTransaction();
    tx.documentNumberSeries.findFirst.mockResolvedValue({
      id: 'series-1',
      prefix: 'JRN-MANUAL-',
      currentNumber: 1,
      padding: 6,
      resetPeriod: 'YEAR',
      resetYear: new Date().getUTCFullYear(),
    });
    tx.journalEntry.findFirst.mockImplementation(({ where }: any) =>
      Promise.resolve(where.entryNumber === 'JRN-MANUAL-000001' ? { id: 'existing-journal' } : null),
    );
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    await service.createJournal('business-1', {
      narration: 'Income journal',
      branchId: 'branch-1',
      lines: [
        { accountId: 'cash', debit: 100, credit: 0 },
        { accountId: 'sales', debit: 0, credit: 100 },
      ],
    });

    expect(tx.journalEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ entryNumber: 'JRN-MANUAL-000002' }),
      }),
    );
    expect(tx.documentNumberSeries.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { currentNumber: 3, resetYear: new Date().getUTCFullYear() } }),
    );
  });

  it('rejects a one-paise imbalance', async () => {
    const service = new AccountingService({ $transaction: (callback: any) => callback(makeTransaction()) } as any);

    await expect(service.createJournal('business-1', {
      narration: 'Unbalanced entry',
      lines: [
        { accountId: 'cash', debit: 100.01, credit: 0 },
        { accountId: 'sales', debit: 0, credit: 100.00 },
      ],
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects posting when no fiscal period covers the accounting date', async () => {
    const tx = makeTransaction();
    tx.fiscalPeriod.findFirst.mockResolvedValue(null);
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    await expect(service.createJournal('business-1', {
      narration: 'Outside configured year',
      lines: [
        { accountId: 'cash', debit: 100, credit: 0 },
        { accountId: 'sales', debit: 0, credit: 100 },
      ],
    })).rejects.toThrow('No fiscal period is configured');
  });

  it('rejects a line containing both debit and credit', async () => {
    const service = new AccountingService({ $transaction: (callback: any) => callback(makeTransaction()) } as any);

    await expect(service.createJournal('business-1', {
      narration: 'Invalid line',
      lines: [
        { accountId: 'cash', debit: 1, credit: 1 },
        { accountId: 'sales', debit: 0, credit: 2 },
      ],
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a backdated manual journal when the setting is disabled', async () => {
    const service = new AccountingService({ $transaction: (callback: any) => callback(makeTransaction({ allowBackdatedPosting: false })) } as any);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    await expect(service.createJournal('business-1', {
      narration: 'Backdated entry',
      date: yesterday,
      lines: [
        { accountId: 'cash', debit: 100, credit: 0 },
        { accountId: 'sales', debit: 0, credit: 100 },
      ],
    })).rejects.toThrow('Backdated posting is disabled');
  });

  it('requires distinct cash or bank accounts for contra vouchers', async () => {
    const tx = makeTransaction(undefined, [{ id: 'cash', isCash: true, isBank: false }, { id: 'sales', isCash: false, isBank: false }]);
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    await expect(service.createJournal('business-1', {
      narration: 'Invalid contra',
      sourceType: 'MANUAL_CONTRA',
      lines: [
        { accountId: 'cash', debit: 100, credit: 0 },
        { accountId: 'sales', debit: 0, credit: 100 },
      ],
    })).rejects.toThrow('cash or bank accounts');
  });

  it('requires a cash or bank debit for receipt vouchers', async () => {
    const tx = makeTransaction(undefined, [{ id: 'cash', isCash: true, isBank: false }, { id: 'sales', isCash: false, isBank: false }]);
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    await expect(service.createJournal('business-1', {
      narration: 'Invalid receipt',
      sourceType: 'CUSTOMER_RECEIPT',
      lines: [
        { accountId: 'sales', debit: 100, credit: 0 },
        { accountId: 'cash', debit: 0, credit: 100 },
      ],
    })).rejects.toThrow('cash or bank debit');
  });

  it('accepts a payment voucher with a cash or bank credit', async () => {
    const tx = makeTransaction(undefined, [{ id: 'cash', isCash: true, isBank: false }, { id: 'sales', isCash: false, isBank: false }]);
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    await expect(service.createJournal('business-1', {
      narration: 'Supplier payment',
      sourceType: 'SUPPLIER_PAYMENT',
      lines: [
        { accountId: 'sales', debit: 100, credit: 0 },
        { accountId: 'cash', debit: 0, credit: 100 },
      ],
    })).resolves.toEqual(expect.objectContaining({ id: 'journal-1' }));
  });
});
