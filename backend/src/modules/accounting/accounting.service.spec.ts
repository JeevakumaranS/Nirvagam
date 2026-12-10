import { BadRequestException } from '@nestjs/common';
import { PaymentMode } from '@nirvagam/shared';
import { AccountingService } from './accounting.service';

describe('AccountingService settlement account resolution', () => {
  const service = new AccountingService({} as any);

  it('uses the configured cash ledger instead of the system fallback', async () => {
    const tx = {
      accountingSettings: { findUnique: jest.fn().mockResolvedValue({ defaultCashAccountId: 'cash-2', defaultBankAccountId: 'bank-2' }) },
      chartOfAccount: { findFirst: jest.fn().mockResolvedValue({ id: 'cash-2', group: 'ASSET', isCash: true, isBank: false }) },
    };
    await expect(service.resolveSettlementAccount(tx, 'business-1', PaymentMode.CASH)).resolves.toEqual(expect.objectContaining({ id: 'cash-2' }));
    expect(tx.chartOfAccount.findFirst).toHaveBeenCalledWith({ where: { id: 'cash-2', businessId: 'business-1', isActive: true } });
  });

  it('uses the configured bank ledger and rejects a wrong account type', async () => {
    const tx = {
      accountingSettings: { findUnique: jest.fn().mockResolvedValue({ defaultCashAccountId: 'cash-2', defaultBankAccountId: 'cash-2' }) },
      chartOfAccount: { findFirst: jest.fn().mockResolvedValue({ id: 'cash-2', group: 'ASSET', isCash: true, isBank: false }) },
    };
    await expect(service.resolveSettlementAccount(tx, 'business-1', PaymentMode.UPI)).rejects.toThrow('bank asset account');
  });

  it('resolves FREIGHT_OUTWARD as a plain expense account without redirecting to income', async () => {
    const create = jest.fn();
    const tx = {
      accountingSettings: {
        findUnique: jest.fn().mockResolvedValue({
          accountMappings: { FREIGHT_OUTWARD: 'freight-outward-expense' },
        }),
      },
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValueOnce({
          id: 'freight-outward-expense',
          code: '5045',
          name: 'Freight Outward',
          group: 'EXPENSE',
          systemKey: 'FREIGHT_OUTWARD',
          isActive: true,
        }),
        create,
      },
    };

    await expect(
      service.findSystemAccount(tx, 'business-1', 'FREIGHT_OUTWARD', '5045'),
    ).resolves.toEqual(expect.objectContaining({ id: 'freight-outward-expense', group: 'EXPENSE' }));
    expect(create).not.toHaveBeenCalled();
  });

  it('resolves and provisions FREIGHT_CHARGES as an income ledger for customer-billed freight', async () => {
    const create = jest.fn().mockResolvedValue({
      id: 'freight-income',
      code: '4030',
      group: 'INCOME',
      systemKey: 'FREIGHT_CHARGES',
      isActive: true,
    });
    const tx = {
      accountingSettings: {
        findUnique: jest.fn().mockResolvedValue({ accountMappings: {} }),
      },
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValueOnce(null),
        findMany: jest.fn().mockResolvedValue([]),
        create,
      },
    };

    await expect(
      service.findSystemAccount(tx, 'business-1', 'FREIGHT_CHARGES', '4030'),
    ).resolves.toEqual(expect.objectContaining({ id: 'freight-income', group: 'INCOME' }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        name: 'Freight Charges',
        group: 'INCOME',
        systemKey: 'FREIGHT_CHARGES',
      }),
    }));
  });
});

describe('AccountingService chart of accounts', () => {
  it('includes custom accounts whose nullable system key is null', async () => {
    const customEquityAccount = {
      id: 'owner-drawing',
      code: '3030',
      name: "Owner's Drawing",
      group: 'EQUITY',
      systemKey: null,
      journalLines: [],
    };
    const findMany = jest.fn().mockResolvedValue([customEquityAccount]);
    const service = new AccountingService({
      chartOfAccount: { findMany },
    } as any);

    const accounts = await service.getChartOfAccounts('business-1');

    expect(accounts).toEqual([
      expect.objectContaining({
        id: 'owner-drawing',
        code: '3030',
        name: "Owner's Drawing",
        group: 'EQUITY',
        netBalance: '0.00',
      }),
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [
            { OR: [{ systemKey: null }, { systemKey: { not: 'INPUT_VAT' } }] },
            { code: { not: '1054' } },
          ],
        }),
      }),
    );
  });
});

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

describe('AccountingService category updates', () => {
  it('renames only income and expense accounts through the category operation', async () => {
    const category = {
      id: 'expense-category-1',
      name: 'Old name',
      group: 'EXPENSE',
    };
    const updatedCategory = { ...category, name: 'New name' };
    const tx = {
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue(category),
        update: jest.fn().mockResolvedValue(updatedCategory),
      },
      business: { findUnique: jest.fn().mockResolvedValue({ tenantId: 'tenant-1' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(
      service.updateCategoryName('business-1', category.id, ' New name ', 'user-1'),
    ).resolves.toEqual(updatedCategory);
    expect(tx.chartOfAccount.update).toHaveBeenCalledWith({
      where: { id: category.id },
      data: { name: 'New name' },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'UPDATE',
          entityId: category.id,
          entityType: 'ExpenseCategory',
        }),
      }),
    );
  });

  it('rejects renaming accounts outside the income and expense groups', async () => {
    const tx = {
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cash-account',
          name: 'Cash',
          group: 'ASSET',
        }),
        update: jest.fn(),
      },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(
      service.updateCategoryName('business-1', 'cash-account', 'New name'),
    ).rejects.toThrow('Income or expense category not found');
    expect(tx.chartOfAccount.update).not.toHaveBeenCalled();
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

describe('AccountingService manual transaction mutation guards', () => {
  const manualExpense = (date = new Date('2026-12-03T00:00:00.000Z')) => ({
    id: 'expense-1',
    entryNumber: 'JRN-MANUAL-000001',
    status: 'POSTED',
    sourceType: 'MANUAL_JOURNAL',
    date,
    reversalOfId: null,
    salesInvoices: [],
    purchaseInvoices: [],
    reversals: [],
    openingBalanceBatch: null,
    lines: [
      {
        accountId: 'expense-account',
        debit: '50.00',
        credit: '0.00',
        account: { group: 'EXPENSE', isCash: false, isBank: false },
      },
      {
        accountId: 'cash-account',
        debit: '0.00',
        credit: '50.00',
        account: { group: 'ASSET', isCash: true, isBank: false },
      },
    ],
  });

  const makeEditableTransaction = (
    options: { date?: Date; allowBackdatedPosting?: boolean } = {},
  ) => {
    const tx = {
      journalEntry: {
        findFirst: jest.fn().mockResolvedValue(manualExpense(options.date)),
        update: jest.fn(),
        delete: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ id: 'expense-1' }),
      },
      journalLine: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      bankStatementLine: { findFirst: jest.fn().mockResolvedValue(null) },
      fiscalPeriod: { findFirst: jest.fn().mockResolvedValue({ isLocked: false }) },
      accountingSettings: {
        findUnique: jest.fn().mockResolvedValue(
          options.allowBackdatedPosting === undefined
            ? null
            : { allowBackdatedPosting: options.allowBackdatedPosting },
        ),
      },
      chartOfAccount: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'expense-account',
            group: 'EXPENSE',
            isCash: false,
            isBank: false,
            children: [],
          },
          {
            id: 'cash-account',
            group: 'ASSET',
            isCash: true,
            isBank: false,
            children: [],
          },
        ]),
      },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);
    return { service, tx };
  };

  it('updates a manual expense and replaces its balanced ledger lines', async () => {
    const { service, tx } = makeEditableTransaction();

    await service.updateExpenseTransaction('business-1', 'expense-1', {
      narration: 'Updated office supplies',
      date: '2026-12-03',
      lines: [
        { accountId: 'expense-account', debit: 75, credit: 0 },
        { accountId: 'cash-account', debit: 0, credit: 75 },
      ],
    });

    expect(tx.journalEntry.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'expense-1' },
        data: expect.objectContaining({ narration: 'Updated office supplies' }),
      }),
    );
    expect(tx.journalLine.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ debit: '75.00', credit: '0.00' }),
        expect.objectContaining({ debit: '0.00', credit: '75.00' }),
      ]),
    });
  });

  it('allows editing a historical expense without changing its date when backdating is disabled', async () => {
    const today = new Date();
    const todayUtc = Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate(),
    );
    const yesterday = new Date(todayUtc - 24 * 60 * 60 * 1000);
    const dateKey = yesterday.toISOString().slice(0, 10);
    const { service, tx } = makeEditableTransaction({
      date: yesterday,
      allowBackdatedPosting: false,
    });

    await service.updateExpenseTransaction('business-1', 'expense-1', {
      narration: 'Updated office supplies',
      date: dateKey,
      lines: [
        { accountId: 'expense-account', debit: 75, credit: 0 },
        { accountId: 'cash-account', debit: 0, credit: 75 },
      ],
    });

    expect(tx.accountingSettings.findUnique).not.toHaveBeenCalled();
    expect(tx.journalEntry.update).toHaveBeenCalled();
  });

  it('still blocks changing an expense date to a backdated date when disabled', async () => {
    const today = new Date();
    const todayUtc = Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate(),
    );
    const todayDate = new Date(todayUtc);
    const yesterday = new Date(todayUtc - 24 * 60 * 60 * 1000);
    const { service, tx } = makeEditableTransaction({
      date: todayDate,
      allowBackdatedPosting: false,
    });

    await expect(
      service.updateExpenseTransaction('business-1', 'expense-1', {
        narration: 'Updated office supplies',
        date: yesterday.toISOString().slice(0, 10),
        lines: [
          { accountId: 'expense-account', debit: 75, credit: 0 },
          { accountId: 'cash-account', debit: 0, credit: 75 },
        ],
      }),
    ).rejects.toThrow('Backdated posting is disabled');
    expect(tx.journalEntry.update).not.toHaveBeenCalled();
  });

  it('deletes a manual expense after validating it is not linked or reconciled', async () => {
    const { service, tx } = makeEditableTransaction();

    await expect(
      service.deleteExpenseTransaction('business-1', 'expense-1'),
    ).resolves.toEqual({ deleted: true });

    expect(tx.journalLine.deleteMany).toHaveBeenCalledWith({
      where: { journalEntryId: 'expense-1' },
    });
    expect(tx.journalEntry.delete).toHaveBeenCalledWith({
      where: { id: 'expense-1' },
    });
  });

  it('does not delete an expense journal created by another accounting workflow', async () => {
    const tx = {
      journalEntry: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'expense-1',
          status: 'POSTED',
          sourceType: 'PURCHASE_INVOICE',
        }),
      },
      journalLine: { deleteMany: jest.fn() },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(
      service.deleteExpenseTransaction('business-1', 'expense-1'),
    ).rejects.toThrow('Only posted manual transactions can be changed here');
    expect(tx.journalLine.deleteMany).not.toHaveBeenCalled();
  });

  it('does not edit an income journal created by another accounting workflow', async () => {
    const tx = {
      journalEntry: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'income-1',
          status: 'POSTED',
          sourceType: 'SALES_INVOICE',
        }),
      },
      journalLine: { deleteMany: jest.fn() },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) => callback(tx),
    } as any);

    await expect(
      service.updateIncomeTransaction('business-1', 'income-1', {
        narration: 'Updated income',
        lines: [],
      } as any),
    ).rejects.toThrow('Only posted manual transactions can be changed here');
    expect(tx.journalLine.deleteMany).not.toHaveBeenCalled();
  });
});

describe('AccountingService category deletion scope', () => {
  it('prevents owner-scoped category deletion from deleting non-category accounts', async () => {
    const tx = {
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'bank-account',
          group: 'ASSET',
          isSystem: false,
        }),
      },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
    } as any);

    await expect(
      service.deleteAccount('business-1', 'bank-account', 'owner-1', true),
    ).rejects.toThrow(
      'Business owners can only delete income or expense categories',
    );
    expect(tx.chartOfAccount.findFirst).toHaveBeenCalledWith({
      where: { id: 'bank-account', businessId: 'business-1' },
    });
  });

  it('deactivates a category with transaction history instead of deleting it', async () => {
    const tx = {
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'expense-category',
          code: '5100',
          name: 'Staff Meals',
          group: 'EXPENSE',
          isSystem: false,
          isActive: true,
        }),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn().mockResolvedValue({}),
        delete: jest.fn(),
      },
      journalLine: { count: jest.fn().mockResolvedValue(2) },
      salesInvoice: { count: jest.fn().mockResolvedValue(0) },
      business: { findUnique: jest.fn().mockResolvedValue({ tenantId: 'tenant-1' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new AccountingService({
      $transaction: (callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
    } as any);

    await expect(
      service.deleteAccount('business-1', 'expense-category', 'owner-1', true),
    ).resolves.toEqual({ deleted: false, deactivated: true });
    expect(tx.chartOfAccount.update).toHaveBeenCalledWith({
      where: { id: 'expense-category' },
      data: { isActive: false },
    });
    expect(tx.chartOfAccount.delete).not.toHaveBeenCalled();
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

  it('posts a balanced opening stock journal debiting Inventory and crediting Owner Capital', async () => {
    const tx = makeTransaction(undefined, [
      { id: 'inv-1020', isCash: false, isBank: false },
      { id: 'cap-3010', isCash: false, isBank: false },
    ]);
    (tx.chartOfAccount as any).findFirst = jest.fn().mockImplementation(async ({ where }: any) => {
      const ors = where?.OR || [];
      if (ors.some((c: any) => c.systemKey === 'INVENTORY' || c.code === '1020')) {
        return { id: 'inv-1020', code: '1020', group: 'ASSET', isActive: true };
      }
      if (ors.some((c: any) => c.systemKey === 'OWNER_CAPITAL' || c.code === '3010')) {
        return { id: 'cap-3010', code: '3010', group: 'EQUITY', isActive: true };
      }
      return null;
    });
    (tx as any).documentNumberSeries = {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'ser-1', ...data })),
      update: jest.fn(),
    };
    (tx as any).$executeRawUnsafe = jest.fn().mockResolvedValue(undefined);
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    await expect(service.postOpeningStockJournal(tx, {
      businessId: 'business-1',
      amount: 5000,
      reference: 'OPENING-IMP',
      idempotencyKey: 'opening-stock:1',
    })).resolves.toEqual(expect.objectContaining({ id: 'journal-1' }));

    expect(tx.journalEntry.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sourceType: 'OPENING_STOCK', idempotencyKey: 'opening-stock:1' }),
    }));
    expect(tx.journalLine.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ accountId: 'inv-1020', debit: '5000.00', credit: '0.00' }),
        expect.objectContaining({ accountId: 'cap-3010', debit: '0.00', credit: '5000.00' }),
      ],
    });

    await expect(service.postOpeningStockJournal(tx, { businessId: 'business-1', amount: 0 })).resolves.toBeNull();
  });
});
