import { Prisma } from '@prisma/tenant-client';
import { AccountingService } from './accounting.service';

describe('AccountingService COA / GL / Trial Balance / Health Check consistency', () => {
  const businessId = 'biz-1';
  const branchA = { id: 'branch-a', isHeadOffice: true, createdAt: new Date('2026-01-01') };
  const branchB = { id: 'branch-b', isHeadOffice: false, createdAt: new Date('2026-02-01') };

  const coaRows = [
    {
      id: 'ar-a',
      businessId,
      branchId: 'branch-a',
      code: '1030',
      name: 'Accounts Receivable',
      group: 'ASSET',
      subGroup: 'Current Assets',
      systemKey: 'AR_CONTROL',
      isCash: false,
      isBank: false,
      isActive: true,
      isSystem: true,
      isExpenseCategory: false,
      parentId: null,
      description: null,
      branch: branchA,
    },
    {
      id: 'ar-b',
      businessId,
      branchId: 'branch-b',
      code: '1030',
      name: 'Accounts Receivable',
      group: 'ASSET',
      subGroup: 'Current Assets',
      systemKey: 'AR_CONTROL',
      isCash: false,
      isBank: false,
      isActive: true,
      isSystem: true,
      isExpenseCategory: false,
      parentId: null,
      description: null,
      branch: branchB,
    },
    {
      id: 'rev-a',
      businessId,
      branchId: 'branch-a',
      code: '4010',
      name: 'Sales Revenue',
      group: 'INCOME',
      subGroup: 'Revenue',
      systemKey: 'SALES_REVENUE',
      isCash: false,
      isBank: false,
      isActive: true,
      isSystem: true,
      isExpenseCategory: false,
      parentId: null,
      description: null,
      branch: branchA,
    },
    {
      id: 'rev-b',
      businessId,
      branchId: 'branch-b',
      code: '4010',
      name: 'Sales Revenue',
      group: 'INCOME',
      subGroup: 'Revenue',
      systemKey: 'SALES_REVENUE',
      isCash: false,
      isBank: false,
      isActive: true,
      isSystem: true,
      isExpenseCategory: false,
      parentId: null,
      description: null,
      branch: branchB,
    },
  ];

  const journalEntries = [
    {
      id: 'je-a',
      businessId,
      branchId: 'branch-a',
      entryNumber: 'JRN-A-1',
      date: new Date('2026-06-01T10:00:00.000Z'),
      createdAt: new Date('2026-06-01T10:00:00.000Z'),
      status: 'POSTED',
      sourceType: 'SALES_INVOICE',
      sourceId: 'inv-a',
      reference: 'INV-A1',
      narration: 'Sale A',
    },
    {
      id: 'je-b',
      businessId,
      branchId: 'branch-b',
      entryNumber: 'JRN-B-1',
      date: new Date('2026-06-02T10:00:00.000Z'),
      createdAt: new Date('2026-06-02T10:00:00.000Z'),
      status: 'POSTED',
      sourceType: 'SALES_INVOICE',
      sourceId: 'inv-b',
      reference: 'INV-B1',
      narration: 'Sale B',
    },
  ];

  const journalLines = [
    { id: 'jl-1', journalEntryId: 'je-a', accountId: 'ar-a', debit: new Prisma.Decimal('100.00'), credit: new Prisma.Decimal('0.00'), journalEntry: journalEntries[0] },
    { id: 'jl-2', journalEntryId: 'je-a', accountId: 'rev-a', debit: new Prisma.Decimal('0.00'), credit: new Prisma.Decimal('100.00'), journalEntry: journalEntries[0] },
    { id: 'jl-3', journalEntryId: 'je-b', accountId: 'ar-b', debit: new Prisma.Decimal('250.00'), credit: new Prisma.Decimal('0.00'), journalEntry: journalEntries[1] },
    { id: 'jl-4', journalEntryId: 'je-b', accountId: 'rev-b', debit: new Prisma.Decimal('0.00'), credit: new Prisma.Decimal('250.00'), journalEntry: journalEntries[1] },
  ];

  function filterLinesByWhere(where: any) {
    const accountIds = where?.accountId?.in || (where?.accountId ? [where.accountId] : null);
    const jeWhere = where?.journalEntry || {};
    return journalLines.filter((l) => {
      if (accountIds && !accountIds.includes(l.accountId)) return false;
      if (jeWhere.branchId && l.journalEntry.branchId !== jeWhere.branchId) return false;
      if (jeWhere.date?.lt && !(l.journalEntry.date < jeWhere.date.lt)) return false;
      if (jeWhere.date?.gte && !(l.journalEntry.date >= jeWhere.date.gte)) return false;
      if (jeWhere.date?.lte && !(l.journalEntry.date <= jeWhere.date.lte)) return false;
      return true;
    });
  }

  function makeService() {
    const prisma: any = {
      financialYear: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'fy-1',
          name: 'FY 2026-27',
          startDate: new Date('2026-04-01T00:00:00.000Z'),
          endDate: new Date('2027-03-31T23:59:59.999Z'),
        }),
      },
      chartOfAccount: {
        findFirst: jest.fn(async ({ where }: any) => {
          return coaRows.find((c) => (!where.id || c.id === where.id)) || null;
        }),
        findMany: jest.fn(async ({ where, include }: any) => {
          let rows = coaRows.filter((c) => c.businessId === where.businessId);
          if (where?.OR) {
            rows = rows.filter((c) =>
              where.OR.some((cond: any) =>
                (cond.systemKey && c.systemKey === cond.systemKey) ||
                (cond.code && c.code === cond.code),
              ),
            );
          }
          if (include?.journalLines) {
            return rows.map((r) => ({
              ...r,
              journalLines: filterLinesByWhere({
                accountId: r.id,
                journalEntry: include.journalLines.where?.journalEntry,
              }),
            }));
          }
          return rows;
        }),
      },
      journalLine: {
        findMany: jest.fn(async ({ where }: any) => filterLinesByWhere(where)),
      },
    };
    return { prisma, service: new AccountingService(prisma) };
  }

  it('matches COA, General Ledger, and Trial Balance across All Branches and per branch', async () => {
    const { service } = makeService();
    const to = '2026-06-30';

    for (const branchId of [undefined, 'branch-a', 'branch-b']) {
      const coa = await service.getChartOfAccounts(businessId, { branchId, to });
      const arCoa = coa.find((a) => a.code === '1030')!;
      const gl = await service.getGeneralLedger(businessId, {
        accountId: arCoa.id,
        branchId,
        from: '2026-04-01',
        to,
      });
      const tb = await service.getTrialBalance(businessId, {
        branchId,
        from: '2026-04-01',
        to,
      });
      const arTb = tb.accounts.find((a) => a.code === '1030')!;

      expect(arCoa.netBalance).toBe(gl.closingBalance);
      expect(arTb.closingDebit).toBe(arCoa.netBalance);
      expect(tb.isBalanced).toBe(true);
    }
  });

  it('remaps cross-branch accountId lines to the journal branch sibling in normalizeBranchAccountLines', async () => {
    const { service } = makeService();
    const tx: any = {
      chartOfAccount: {
        findMany: jest.fn(async ({ where }: any) => {
          if (where.id?.in) return coaRows.filter((c) => where.id.in.includes(c.id));
          if (where.branchId) return coaRows.filter((c) => c.branchId === where.branchId);
          return coaRows;
        }),
      },
    };

    const normalized = await (service as any).normalizeBranchAccountLines(
      tx,
      businessId,
      'branch-b',
      [
        { accountId: 'ar-a', debit: 100, credit: 0 },
        { accountId: 'rev-a', debit: 0, credit: 100 },
      ],
    );

    expect(normalized).toEqual([
      { accountId: 'ar-b', debit: 100, credit: 0 },
      { accountId: 'rev-b', debit: 0, credit: 100 },
    ]);
  });
});
