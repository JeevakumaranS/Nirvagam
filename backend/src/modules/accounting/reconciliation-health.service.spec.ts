import { Prisma } from '@prisma/tenant-client';
import { AccountingService } from './accounting.service';

const money = (value: number) => new Prisma.Decimal(value.toFixed(2));

function makeService() {
  const prisma = {
    journalEntry: { findMany: jest.fn() },
    stockBalance: { findMany: jest.fn() },
    accountingSettings: { findUnique: jest.fn() },
  };
  const service = new AccountingService(prisma as any);
  return { prisma, service };
}

describe('AccountingService reconciliation health', () => {
  it('returns all eight checks as matched and excludes legitimate reversals from duplicate results', async () => {
    const { prisma, service } = makeService();
    const to = new Date('2027-05-12T23:59:59.999Z');
    jest.spyOn(service, 'getTrialBalance').mockResolvedValue({ totalDebit: '1000.00', totalCredit: '1000.00', isBalanced: true } as any);
    jest.spyOn(service as any, 'getReconciliationBalanceSheet').mockResolvedValue({ assets: money(1000), liabilitiesAndEquity: money(1000), isBalanced: true });
    const receivables = jest.spyOn(service, 'getReceivables').mockResolvedValue([{ balance: '100.00' }] as any);
    const payables = jest.spyOn(service, 'getPayables').mockResolvedValue([{ balance: '80.00' }] as any);
    jest.spyOn(service, 'getBankReconciliation').mockResolvedValue([{ bankAccountId: 'bank-1', branchId: 'branch-1', statementEnd: to, closingBalance: '100.00', lines: [{ isMatched: true }] }] as any);
    jest.spyOn(service, 'findSystemAccount').mockImplementation(async (_tx, _businessId, key) => ({ id: key } as any));
    jest.spyOn(service, 'getGeneralLedger').mockImplementation(async (_businessId, query) => ({ closingBalance: query.accountId === 'AP_CONTROL' ? '-80.00' : query.accountId === 'INVENTORY' ? '50.00' : '100.00' }) as any);
    prisma.stockBalance.findMany.mockResolvedValue([{ quantity: '5.00', averageCost: '10.00' }]);
    prisma.accountingSettings.findUnique.mockResolvedValue({ inventoryMethod: 'PERPETUAL' });
    prisma.journalEntry.findMany.mockResolvedValue([
      { sourceType: 'SALES_INVOICE', sourceId: 'invoice-1' },
      { sourceType: 'SALES_INVOICE', sourceId: 'invoice-1' },
    ]);

    const result = await service.getReconciliationHealth('business-1', { branchId: 'branch-1', to: to.toISOString() });

    expect(result).toHaveLength(8);
    expect(result.map((item) => item.status)).toEqual(['MATCHED', 'MATCHED', 'MATCHED', 'MATCHED', 'MATCHED', 'MATCHED', 'MATCHED', 'MISMATCH']);
    expect(result[7]).toEqual(expect.objectContaining({ actual: 1, difference: 1 }));
    expect(receivables).toHaveBeenCalledWith('business-1', expect.objectContaining({ branchId: 'branch-1', asOf: to }));
    expect(payables).toHaveBeenCalledWith('business-1', expect.objectContaining({ branchId: 'branch-1', asOf: to }));
    expect(service.getTrialBalance).toHaveBeenCalledWith('business-1', expect.objectContaining({ branchId: 'branch-1', to }));
    expect(prisma.journalEntry.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ branchId: 'branch-1', date: { lte: to } }) }));
    expect(prisma.journalEntry.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ sourceType: { notIn: ['REVERSAL'] } }) }));
  });

  it('distinguishes unbalanced and unavailable checks without coercing missing values to zero', async () => {
    const { prisma, service } = makeService();
    jest.spyOn(service, 'getTrialBalance').mockResolvedValue({ totalDebit: '100.00', totalCredit: '90.00', isBalanced: false } as any);
    jest.spyOn(service as any, 'getReconciliationBalanceSheet').mockResolvedValue({ assets: money(100), liabilitiesAndEquity: money(90), isBalanced: false });
    jest.spyOn(service, 'getReceivables').mockResolvedValue([]);
    jest.spyOn(service, 'getPayables').mockResolvedValue([]);
    jest.spyOn(service, 'getBankReconciliation').mockResolvedValue([]);
    jest.spyOn(service, 'findSystemAccount').mockResolvedValue(null);
    prisma.stockBalance.findMany.mockResolvedValue([]);
    prisma.accountingSettings.findUnique.mockResolvedValue(null);
    prisma.journalEntry.findMany.mockResolvedValue([]);

    const result = await service.getReconciliationHealth('business-1', { branchId: 'ALL', to: '2026-05-12T23:59:59.999Z' });

    expect(result[0]).toEqual(expect.objectContaining({ status: 'MISMATCH', difference: '10.00' }));
    expect(result[1]).toEqual(expect.objectContaining({ status: 'MISMATCH', difference: '10.00' }));
    expect(result[2]).toEqual(expect.objectContaining({ status: 'UNAVAILABLE', expected: null, difference: null }));
    expect(result[5]).toEqual(expect.objectContaining({ status: 'UNAVAILABLE', actual: 0 }));
    expect(result[6]).toEqual(expect.objectContaining({ status: 'UNAVAILABLE', expected: '0.00', actual: '0.00' }));
  });

  it('marks historical inventory valuation unavailable while retaining historical ledger checks and ALL-branch scope', async () => {
    const { prisma, service } = makeService();
    const historicalTo = new Date('2025-05-12T23:59:59.999Z');
    jest.spyOn(service, 'getTrialBalance').mockResolvedValue({ totalDebit: '500.00', totalCredit: '500.00', isBalanced: true } as any);
    jest.spyOn(service as any, 'getReconciliationBalanceSheet').mockResolvedValue({ assets: money(500), liabilitiesAndEquity: money(500), isBalanced: true });
    jest.spyOn(service, 'getReceivables').mockResolvedValue([]);
    jest.spyOn(service, 'getPayables').mockResolvedValue([]);
    jest.spyOn(service, 'getBankReconciliation').mockResolvedValue([]);
    jest.spyOn(service, 'findSystemAccount').mockImplementation(async (_tx, _businessId, key) => key === 'INVENTORY' ? { id: 'inventory' } as any : null);
    jest.spyOn(service, 'getGeneralLedger').mockResolvedValue({ closingBalance: '50.00' } as any);
    prisma.accountingSettings.findUnique.mockResolvedValue({ inventoryMethod: 'PERPETUAL' });
    prisma.journalEntry.findMany.mockResolvedValue([]);

    const result = await service.getReconciliationHealth('business-1', { branchId: 'ALL', to: historicalTo.toISOString() });

    expect(result[0].status).toBe('MATCHED');
    expect(result[4]).toEqual(expect.objectContaining({ status: 'UNAVAILABLE', expected: '50.00', actual: null, difference: null }));
    expect(result[4].detail).toMatch(/Historical stock valuation is unavailable/);
    expect(prisma.stockBalance.findMany).not.toHaveBeenCalled();
    expect(service.getTrialBalance).toHaveBeenCalledWith('business-1', expect.objectContaining({ branchId: undefined, to: historicalTo }));
  });

  it('treats an outstanding statement movement as an explained bank variance, while no statement remains unavailable', async () => {
    const { prisma, service } = makeService();
    const statementDate = new Date('2026-05-12T23:59:59.999Z');
    jest.spyOn(service, 'getTrialBalance').mockResolvedValue({ totalDebit: '100.00', totalCredit: '100.00', isBalanced: true } as any);
    jest.spyOn(service as any, 'getReconciliationBalanceSheet').mockResolvedValue({ assets: money(100), liabilitiesAndEquity: money(100), isBalanced: true });
    jest.spyOn(service, 'getReceivables').mockResolvedValue([]);
    jest.spyOn(service, 'getPayables').mockResolvedValue([]);
    jest.spyOn(service, 'getBankReconciliation').mockResolvedValue([{ bankAccountId: 'bank-1', branchId: 'branch-1', statementEnd: statementDate, closingBalance: '120.00', lines: [{ debit: '0.00', credit: '20.00', isMatched: false }] }] as any);
    jest.spyOn(service, 'findSystemAccount').mockResolvedValue(null);
    jest.spyOn(service, 'getGeneralLedger').mockResolvedValue({ closingBalance: '100.00' } as any);
    prisma.stockBalance.findMany.mockResolvedValue([]);
    prisma.accountingSettings.findUnique.mockResolvedValue(null);
    prisma.journalEntry.findMany.mockResolvedValue([]);

    const result = await service.getReconciliationHealth('business-1', { branchId: 'branch-1', to: statementDate.toISOString() });

    expect(result[5]).toEqual(expect.objectContaining({ status: 'MISMATCH', actual: 1, difference: 1 }));
    expect(result[6]).toEqual(expect.objectContaining({ status: 'MATCHED', expected: '100.00', actual: '120.00', difference: '20.00' }));
    expect(result[6].detail).toMatch(/fully explained by unmatched statement movements/);
  });
});
