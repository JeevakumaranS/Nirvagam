import { BadRequestException } from '@nestjs/common';
import { AccountingService } from './accounting.service';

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
