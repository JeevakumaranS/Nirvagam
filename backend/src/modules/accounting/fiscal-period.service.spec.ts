import { BadRequestException } from '@nestjs/common';
import { AccountingService } from './accounting.service';

describe('AccountingService financial year and period management', () => {
  const makeTx = () => ({
    fiscalPeriod: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: `period-${data.name}`, ...data })),
      update: jest.fn(),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    business: { findUnique: jest.fn().mockResolvedValue({ tenantId: 'tenant-1' }) },
  });

  it('creates one monthly period per month for an Indian financial year', async () => {
    const tx = makeTx();
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    const result = await service.createFiscalPeriod('business-1', { name: 'FY 2026-27', startDate: '2026-04-01', endDate: '2027-03-31' }, 'user-1');

    expect(result).toHaveLength(12);
    expect(tx.fiscalPeriod.create).toHaveBeenCalledTimes(12);
    expect(tx.fiscalPeriod.create).toHaveBeenNthCalledWith(1, expect.objectContaining({ data: expect.objectContaining({ name: 'FY 2026-27 · Apr 2026' }) }));
    expect(tx.fiscalPeriod.create).toHaveBeenNthCalledWith(12, expect.objectContaining({ data: expect.objectContaining({ name: 'FY 2026-27 · Mar 2027' }) }));
  });

  it('rejects invalid ranges and overlapping financial years before creating periods', async () => {
    const tx = makeTx();
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);
    await expect(service.createFiscalPeriod('business-1', { name: 'FY invalid', startDate: '2027-04-01', endDate: '2027-03-31' })).rejects.toBeInstanceOf(BadRequestException);

    tx.fiscalPeriod.findFirst.mockResolvedValue({ name: 'FY 2026-27 · Apr 2026' });
    await expect(service.createFiscalPeriod('business-1', { name: 'FY overlap', startDate: '2026-04-01', endDate: '2027-03-31' })).rejects.toThrow('overlaps');
    expect(tx.fiscalPeriod.create).not.toHaveBeenCalled();
  });

  it('requires a reason and prevents duplicate lock state changes', async () => {
    const tx = makeTx();
    tx.fiscalPeriod.findFirst.mockResolvedValue({ id: 'period-1', isLocked: false });
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);
    await expect(service.setFiscalPeriodLock('business-1', 'period-1', true)).rejects.toThrow('reason is required');

    tx.fiscalPeriod.findFirst.mockResolvedValue({ id: 'period-1', isLocked: true });
    await expect(service.setFiscalPeriodLock('business-1', 'period-1', true, 'user-1', 'Already locked')).rejects.toThrow('already locked');
  });

  it('creates and links a Financial Year before generating its monthly periods', async () => {
    const tx = makeTx() as any;
    tx.financialYear = {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'fy-1', ...data })),
    };
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    await service.createFiscalPeriod('business-1', { name: 'FY 2027-28', startDate: '2027-04-01', endDate: '2028-03-31' }, 'user-1');

    expect(tx.financialYear.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ name: 'FY 2027-28' }) }));
    expect(tx.fiscalPeriod.create).toHaveBeenNthCalledWith(1, expect.objectContaining({ data: expect.objectContaining({ financialYearId: 'fy-1' }) }));
  });

  it('requires the authorized Financial Year reopen path once a year is closed', async () => {
    const tx = makeTx() as any;
    tx.fiscalPeriod.findFirst.mockResolvedValue({ id: 'period-1', isLocked: true, financialYearId: 'fy-1' });
    tx.financialYear = { findFirst: jest.fn().mockResolvedValue({ id: 'fy-1', isClosed: true }) };
    const service = new AccountingService({ $transaction: (callback: any) => callback(tx) } as any);

    await expect(service.setFiscalPeriodLock('business-1', 'period-1', false, 'user-1', 'Correction')).rejects.toThrow('authorized financial year reopen');
  });

  it('deletes an unused financial year and its periods', async () => {
    const tx = makeTx() as any;
    tx.financialYear = {
      findFirst: jest.fn().mockResolvedValue({ id: 'fy-1', name: 'FY 2027-28', startDate: new Date('2027-04-01'), endDate: new Date('2028-03-31') }),
      delete: jest.fn().mockResolvedValue({ id: 'fy-1', name: 'FY 2027-28' }),
    };
    tx.journalEntry = { count: jest.fn().mockResolvedValue(0) };
    tx.openingBalanceBatch = { count: jest.fn().mockResolvedValue(0) };
    tx.fiscalPeriod.deleteMany = jest.fn().mockResolvedValue({ count: 12 });
    const service = new AccountingService({ financialYear: tx.financialYear, $transaction: (callback: any) => callback(tx) } as any);

    await expect(service.deleteFinancialYear('business-1', 'fy-1', 'user-1')).resolves.toEqual({ deleted: true, id: 'fy-1', name: 'FY 2027-28' });
    expect(tx.fiscalPeriod.deleteMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ businessId: 'business-1' }) }));
    expect(tx.financialYear.delete).toHaveBeenCalledWith({ where: { id: 'fy-1' } });
  });

  it('refuses to delete a financial year that contains accounting activity', async () => {
    const tx = makeTx() as any;
    tx.financialYear = { findFirst: jest.fn().mockResolvedValue({ id: 'fy-1', name: 'FY 2027-28', startDate: new Date('2027-04-01'), endDate: new Date('2028-03-31') }) };
    tx.journalEntry = { count: jest.fn().mockResolvedValue(1) };
    tx.openingBalanceBatch = { count: jest.fn().mockResolvedValue(0) };
    tx.fiscalPeriod.deleteMany = jest.fn();
    const service = new AccountingService({ financialYear: tx.financialYear, $transaction: (callback: any) => callback(tx) } as any);

    await expect(service.deleteFinancialYear('business-1', 'fy-1')).rejects.toThrow('cannot be deleted');
    expect(tx.fiscalPeriod.deleteMany).not.toHaveBeenCalled();
  });
});
