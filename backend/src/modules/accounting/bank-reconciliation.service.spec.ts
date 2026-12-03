import * as XLSX from 'xlsx';
import { AccountingService } from './accounting.service';

function workbookFile(rows: unknown[][], name = 'statement.xlsx') {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Bank Statement');
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return { originalname: name, size: buffer.length, buffer };
}

function makeService(prisma: any = {}) {
  return new AccountingService(prisma as any);
}

const headers = ['Transaction Date', 'Reference Number', 'Description', 'Debit (Withdrawal)', 'Credit (Deposit)', 'Running Balance'];

describe('Bank Reconciliation', () => {
  it('derives the statement date range and balances from running balances', () => {
    const service = makeService();
    const parsed = (service as any).parseBankStatementWorkbook(workbookFile([
      headers,
      ['2026-04-01', 'DEP-1', 'Customer deposit', '', 1000, 101000],
      ['2026-04-02', 'WDL-1', 'Bank charge', 100, '', 100900],
    ]));

    expect(parsed.errors).toEqual([]);
    expect(parsed.statementStart).toBe('2026-04-01');
    expect(parsed.statementEnd).toBe('2026-04-02');
    expect(parsed.openingBalance).toBe(100000);
    expect(parsed.closingBalance).toBe(100900);
  });

  it('reports duplicate transactions and invalid running balances by Excel row', () => {
    const service = makeService();
    const parsed = (service as any).parseBankStatementWorkbook(workbookFile([
      headers,
      ['2026-04-01', 'TX-1', 'Deposit', '', 500, 500],
      ['2026-04-01', 'TX-1', 'Deposit', '', 500, 1000],
      ['2026-04-02', 'TX-2', 'Invalid movement', 100, 50, 950],
    ]));

    expect(parsed.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ row: 3, message: expect.stringContaining('Duplicate transaction') }),
      expect.objectContaining({ row: 4, message: expect.stringContaining('exactly one positive') }),
    ]));
  });

  it('calculates reconciliation from statement-period movement and excludes opening-balance journals', async () => {
    const prisma = {
      journalLine: {
        findMany: jest.fn().mockResolvedValue([
          { debit: '1000.00', credit: '0.00' },
          { debit: '0.00', credit: '500.00' },
        ]),
      },
    };
    const service = makeService(prisma);
    const result = await (service as any).getBankStatementReconciliation(prisma, {
      branchId: 'branch-1',
      bankAccountId: 'bank-1',
      statementStart: new Date('2026-04-01T00:00:00.000Z'),
      statementEnd: new Date('2026-04-30T00:00:00.000Z'),
      lines: [
        { debit: '1000.00', credit: '0.00', isMatched: true },
        { debit: '0.00', credit: '500.00', isMatched: true },
      ],
    }, 'business-1');

    expect(result).toEqual(expect.objectContaining({
      statementMovement: '-500.00',
      bookMovement: '500.00',
      difference: '-1000.00',
      matchedCount: 2,
      unmatchedCount: 0,
      canFinalize: false,
    }));
    expect(prisma.journalLine.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        journalEntry: expect.objectContaining({
          branchId: 'branch-1',
          OR: [{ sourceType: null }, { sourceType: { not: 'OPENING_BALANCE' } }],
        }),
      }),
    }));
  });

  it('rejects a duplicate import before creating any records', async () => {
    const tx = {
      branch: { findFirst: jest.fn().mockResolvedValue({ id: 'branch-1' }) },
      chartOfAccount: { findFirst: jest.fn().mockResolvedValue({ id: 'bank-1' }) },
      bankStatement: { findFirst: jest.fn().mockResolvedValue({ id: 'existing-statement' }) },
    };
    const prisma = { $transaction: (callback: (transaction: any) => unknown) => callback(tx) };
    const service = makeService(prisma);
    const statement = {
      branchId: 'branch-1',
      bankAccountId: 'bank-1',
      statementStart: '2026-04-01',
      statementEnd: '2026-04-02',
      openingBalance: 100,
      closingBalance: 150,
      importHash: 'sha256:duplicate',
      lines: [{ transactionDate: '2026-04-01', description: 'Deposit', debit: 0, credit: 50, runningBalance: 150 }],
    };

    await expect(service.importBankStatement('business-1', statement as any)).rejects.toThrow('already been imported');
  });

  it('does not finalize when unmatched lines remain or period movements differ', async () => {
    const tx = {
      bankStatement: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'statement-1', branchId: 'branch-1', bankAccountId: 'bank-1',
          statementStart: new Date('2026-04-01'), statementEnd: new Date('2026-04-30'),
          lines: [{ debit: '0', credit: '100', isMatched: false }],
        }),
      },
      journalLine: { findMany: jest.fn().mockResolvedValue([{ debit: '0', credit: '0' }]) },
    };
    const service = makeService({ $transaction: (callback: (transaction: any) => unknown) => callback(tx) });

    await expect(service.setBankStatementStatus('business-1', 'statement-1', 'FINALIZED')).rejects.toThrow('remain unmatched');
  });

  it('requires matching journals to be posted and on the same branch', async () => {
    const tx = {
      bankStatementLine: {
        findFirst: jest.fn().mockResolvedValue({ id: 'line-1', isLocked: false, isMatched: false, statement: { businessId: 'business-1', branchId: 'branch-1', bankAccountId: 'bank-1' } }),
      },
      journalEntry: { findFirst: jest.fn().mockResolvedValue({ id: 'journal-1', status: 'POSTED', branchId: 'branch-2', lines: [{ accountId: 'bank-1', debit: 100, credit: 0 }] }) },
    };
    const service = makeService({ $transaction: (callback: (transaction: any) => unknown) => callback(tx) });

    await expect(service.matchBankStatementLine('business-1', 'line-1', 'journal-1')).rejects.toThrow('branch do not match');
  });
});
