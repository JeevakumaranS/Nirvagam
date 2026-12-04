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
});
