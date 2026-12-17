import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PartnersService } from './partners.service';
import { AccountingService } from '../accounting/accounting.service';
import { BooksService } from '../accounting/books.service';

describe('Partner Opening Balances — Double-Entry & Settlement', () => {
  const BUSINESS_ID = 'biz-1';
  const BRANCH_ID = 'branch-1';
  const FY_ID = 'fy-1';

  function createStatefulAccountingHarness() {
    const accounts: any[] = [
      { id: 'acc-cash', businessId: BUSINESS_ID, branchId: BRANCH_ID, code: '1010', name: 'Cash on Hand', group: 'ASSET', subGroup: 'Cash', isCash: true, isBank: false, systemKey: 'CASH_DEFAULT', isSystem: true, isActive: true },
      { id: 'acc-ar', businessId: BUSINESS_ID, branchId: BRANCH_ID, code: '1030', name: 'Accounts Receivable', group: 'ASSET', subGroup: 'AR', isCash: false, isBank: false, systemKey: 'AR_CONTROL', isSystem: true, isActive: true },
      { id: 'acc-ap', businessId: BUSINESS_ID, branchId: BRANCH_ID, code: '2010', name: 'Accounts Payable', group: 'LIABILITY', subGroup: 'AP', isCash: false, isBank: false, systemKey: 'AP_CONTROL', isSystem: true, isActive: true },
      { id: 'acc-obe', businessId: BUSINESS_ID, branchId: BRANCH_ID, code: '3010', name: "Owner's Capital", group: 'EQUITY', subGroup: "Owner's Capital", isCash: false, isBank: false, systemKey: 'OWNER_CAPITAL', isSystem: true, isActive: true },
    ];
    const customers: any[] = [];
    const suppliers: any[] = [];
    const journalEntries: any[] = [];
    const journalLines: any[] = [];
    const payments: any[] = [];
    const purchasePayments: any[] = [];
    const auditLogs: any[] = [];
    const sequences = new Map<string, number>();

    const financialYear = {
      id: FY_ID,
      businessId: BUSINESS_ID,
      name: 'FY 2026-27',
      startDate: new Date('2026-04-01T00:00:00.000Z'),
      endDate: new Date('2027-03-31T23:59:59.999Z'),
      isCurrent: true,
      isClosed: false,
      lockedUntil: null,
    };

    const matchWhere = (row: any, where: any): boolean => {
      if (!where) return true;
      for (const [k, v] of Object.entries(where)) {
        if (v === undefined) continue;
        if (k === 'OR' && Array.isArray(v)) {
          if (!v.some((clause) => matchWhere(row, clause))) return false;
          continue;
        }
        if (k === 'lines' && (v as any).some) {
          const rowLines = journalLines.filter((l) => l.journalEntryId === row.id);
          if (!rowLines.some((l) => matchWhere(l, (v as any).some))) return false;
          continue;
        }
        if (k === 'journalEntry') {
          const je = journalEntries.find((j) => j.id === row.journalEntryId);
          if (!je || !matchWhere(je, v)) return false;
          continue;
        }
        if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
          const cond: any = v;
          if ('in' in cond && !cond.in.includes(row[k])) return false;
          if ('notIn' in cond && cond.notIn.includes(row[k])) return false;
          if ('not' in cond) {
            if (cond.not === null && row[k] === null) return false;
            if (cond.not !== null && row[k] === cond.not) return false;
          }
          if ('contains' in cond && !String(row[k] || '').toLowerCase().includes(String(cond.contains).toLowerCase())) return false;
          if ('startsWith' in cond && !String(row[k] || '').startsWith(String(cond.startsWith))) return false;
          if ('gt' in cond && !(Number(row[k] || 0) > Number(cond.gt))) return false;
          if ('lte' in cond && !(new Date(row[k]).getTime() <= new Date(cond.lte).getTime())) return false;
          if ('lt' in cond && !(new Date(row[k]).getTime() < new Date(cond.lt).getTime())) return false;
          if ('gte' in cond && !(new Date(row[k]).getTime() >= new Date(cond.gte).getTime())) return false;
          continue;
        }
        if (row[k] !== v) return false;
      }
      return true;
    };

    const hydrateJournal = (je: any) => ({
      ...je,
      lines: journalLines
        .filter((l) => l.journalEntryId === je.id)
        .map((l) => ({
          ...l,
          account: accounts.find((a) => a.id === l.accountId),
        })),
    });

    const prisma: any = {
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
      $executeRawUnsafe: jest.fn(async () => 0),
      fiscalPeriod: {
        findFirst: jest.fn(async () => ({ id: 'fp-1', name: 'Apr 2026', isLocked: false, financialYearId: FY_ID })),
      },
      business: {
        findUnique: jest.fn(async () => ({ id: BUSINESS_ID, tenantId: 'tenant-1' })),
      },
      branch: {
        findFirst: jest.fn(async ({ where }: any) =>
          where?.id && where.id !== BRANCH_ID
            ? null
            : { id: BRANCH_ID, businessId: BUSINESS_ID, name: 'Main Branch', isActive: true, isHeadOffice: true, business: { tenantId: 'tenant-1' } },
        ),
      },
      financialYear: {
        findFirst: jest.fn(async () => financialYear),
        findUnique: jest.fn(async () => financialYear),
      },
      accountingSettings: {
        findUnique: jest.fn(async () => ({
          businessId: BUSINESS_ID,
          allowBackdated: true,
          allowBackdatedEntries: true,
          defaultCashAccountId: 'acc-cash',
          defaultBankAccountId: 'acc-cash',
          accountMappings: null,
        })),
      },
      documentNumberSeries: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: any) => ({ id: 'dns-1', ...data })),
        update: jest.fn(async ({ data }: any) => ({ id: 'dns-1', ...data })),
      },
      documentSequence: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: any) => ({ id: 'seq-1', nextNumber: 2, ...data })),
        update: jest.fn(async ({ where }: any) => {
          const key = JSON.stringify(where);
          const next = (sequences.get(key) || 1) + 1;
          sequences.set(key, next);
          return { id: where.id || 'seq-1', nextNumber: next, currentNumber: next };
        }),
        upsert: jest.fn(async ({ where }: any) => {
          const key = JSON.stringify(where);
          const next = (sequences.get(key) || 0) + 1;
          sequences.set(key, next);
          return { id: 'seq-1', nextNumber: next, currentNumber: next };
        }),
      },
      chartOfAccount: {
        findFirst: jest.fn(async ({ where }: any) => accounts.find((a) => matchWhere(a, where)) || null),
        findMany: jest.fn(async ({ where, include }: any) =>
          accounts
            .filter((a) => matchWhere(a, where))
            .map((a) => ({
              ...a,
              ...(include?.journalLines
                ? {
                    journalLines: journalLines
                      .filter((l) => l.accountId === a.id && matchWhere(l, include.journalLines.where))
                      .map((l) => ({
                        ...l,
                        journalEntry: journalEntries.find((j) => j.id === l.journalEntryId),
                      })),
                  }
                : {}),
            })),
        ),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `acc-${accounts.length + 1}`, ...data };
          accounts.push(created);
          return created;
        }),
      },
      customer: {
        findFirst: jest.fn(async ({ where }: any) => customers.find((c) => matchWhere(c, where)) || null),
        findMany: jest.fn(async ({ where }: any) =>
          customers.filter((c) => matchWhere(c, where)).map((c) => ({
            ...c,
            salesInvoices: [],
            payments: payments.filter((p) => p.customerId === c.id).map((p) => ({ ...p, allocations: [] })),
          })),
        ),
        count: jest.fn(async ({ where }: any) => customers.filter((c) => matchWhere(c, where)).length),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `cust-${customers.length + 1}`, isActive: true, createdAt: new Date(), ...data };
          customers.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = customers.findIndex((c) => c.id === where.id);
          customers[idx] = { ...customers[idx], ...data };
          return customers[idx];
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const c of customers) {
            if (matchWhere(c, where)) {
              Object.assign(c, data);
              count += 1;
            }
          }
          return { count };
        }),
      },
      supplier: {
        findFirst: jest.fn(async ({ where }: any) => suppliers.find((s) => matchWhere(s, where)) || null),
        findMany: jest.fn(async ({ where }: any) =>
          suppliers.filter((s) => matchWhere(s, where)).map((s) => ({
            ...s,
            purchaseInvoices: [],
            purchasePayments: purchasePayments
              .filter((p) => p.supplierId === s.id)
              .map((p) => ({ ...p, allocations: [] })),
          })),
        ),
        count: jest.fn(async ({ where }: any) => suppliers.filter((s) => matchWhere(s, where)).length),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `sup-${suppliers.length + 1}`, isActive: true, createdAt: new Date(), ...data };
          suppliers.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = suppliers.findIndex((s) => s.id === where.id);
          suppliers[idx] = { ...suppliers[idx], ...data };
          return suppliers[idx];
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const s of suppliers) {
            if (matchWhere(s, where)) {
              Object.assign(s, data);
              count += 1;
            }
          }
          return { count };
        }),
      },
      journalEntry: {
        findFirst: jest.fn(async ({ where }: any) => {
          const found = journalEntries.find((j) => matchWhere(j, where));
          return found ? hydrateJournal(found) : null;
        }),
        findMany: jest.fn(async ({ where }: any) =>
          journalEntries.filter((j) => matchWhere(j, where)).map(hydrateJournal),
        ),
        create: jest.fn(async ({ data }: any) => {
          const id = `je-${journalEntries.length + 1}`;
          const { lines, ...rest } = data;
          const je = { id, createdAt: new Date(), ...rest };
          journalEntries.push(je);
          for (const l of lines?.create || []) {
            journalLines.push({ id: `jl-${journalLines.length + 1}`, journalEntryId: id, ...l });
          }
          return hydrateJournal(je);
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = journalEntries.findIndex((j) => j.id === where.id);
          const { lines, ...rest } = data;
          journalEntries[idx] = { ...journalEntries[idx], ...rest };
          for (const l of lines?.create || []) {
            journalLines.push({ id: `jl-${journalLines.length + 1}`, journalEntryId: where.id, ...l });
          }
          return hydrateJournal(journalEntries[idx]);
        }),
        delete: jest.fn(async ({ where }: any) => {
          const idx = journalEntries.findIndex((j) => j.id === where.id);
          if (idx >= 0) journalEntries.splice(idx, 1);
        }),
      },
      journalLine: {
        findMany: jest.fn(async ({ where }: any) =>
          journalLines
            .filter((l) => matchWhere(l, where))
            .map((l) => ({
              ...l,
              journalEntry: journalEntries.find((j) => j.id === l.journalEntryId),
              account: accounts.find((a) => a.id === l.accountId),
            })),
        ),
        createMany: jest.fn(async ({ data }: any) => {
          for (const l of data || []) {
            journalLines.push({ id: `jl-${journalLines.length + 1}`, ...l });
          }
          return { count: (data || []).length };
        }),
        groupBy: jest.fn(async ({ by, where }: any) => {
          const filtered = journalLines.filter((l) => matchWhere(l, where));
          const map = new Map<string, any>();
          for (const l of filtered) {
            const key = (by || []).map((k: string) => l[k]).join(':');
            const cur = map.get(key) || {
              ...(by || []).reduce((acc: any, k: string) => ({ ...acc, [k]: l[k] }), {}),
              _sum: { debit: 0, credit: 0 },
            };
            cur._sum.debit += Number(l.debit || 0);
            cur._sum.credit += Number(l.credit || 0);
            map.set(key, cur);
          }
          return Array.from(map.values());
        }),
        deleteMany: jest.fn(async ({ where }: any) => {
          for (let i = journalLines.length - 1; i >= 0; i -= 1) {
            if (matchWhere(journalLines[i], where)) journalLines.splice(i, 1);
          }
        }),
      },
      salesInvoice: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      purchaseInvoice: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      payment: {
        findMany: jest.fn(async ({ where }: any) =>
          payments.filter((p) => matchWhere(p, where)).map((p) => ({ ...p, allocations: [] })),
        ),
        count: jest.fn(async ({ where }: any) => payments.filter((p) => matchWhere(p, where)).length),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `pay-${payments.length + 1}`, ...data };
          payments.push(created);
          return created;
        }),
      },
      purchasePayment: {
        findMany: jest.fn(async ({ where }: any) =>
          purchasePayments.filter((p) => matchWhere(p, where)).map((p) => ({ ...p, allocations: [] })),
        ),
        count: jest.fn(async ({ where }: any) => purchasePayments.filter((p) => matchWhere(p, where)).length),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `ppay-${purchasePayments.length + 1}`, status: 'POSTED', isDeleted: false, ...data };
          purchasePayments.push(created);
          return created;
        }),
      },
      auditLog: {
        create: jest.fn(async ({ data }: any) => {
          auditLogs.push(data);
          return data;
        }),
      },
    };

    const accounting = new AccountingService(prisma);
    const books = new BooksService(prisma, accounting);
    const partners = new PartnersService(prisma, accounting);

    return {
      prisma,
      accounting,
      books,
      partners,
      journalEntries,
      journalLines,
      auditLogs,
    };
  }

  const accountantUser: any = {
    id: 'user-acc',
    businessId: BUSINESS_ID,
    branchId: BRANCH_ID,
    allowedBranchIds: [BRANCH_ID],
    isHeadOffice: true,
    roles: ['ACCOUNTANT'],
    permissions: ['accounting:entry_create', 'books:payables_pay', 'books:receipts_receive'],
  };

  it('verifies checks 1–7: supplier/customer opening balances, Trial Balance, P&L isolation, payments/receipts, edit idempotency, and guards', async () => {
    const { accounting, books, partners, journalEntries, auditLogs } = createStatefulAccountingHarness();

    // 1. Add supplier opening balance of 10,000
    const sup = await partners.createSupplier(
      BUSINESS_ID,
      {
        name: 'Metro Traders',
        companyName: 'Metro Traders Pvt Ltd',
        phone: '9876543210',
        state: 'Tamil Nadu',
        stateCode: '33',
        openingBalance: 10000,
        openingBalanceType: 'DUE',
        openingBalanceDate: '2026-04-01',
      },
      accountantUser,
    );

    const supLedger1 = await accounting.getPartyLedger(BUSINESS_ID, {
      partyType: 'SUPPLIER',
      partyId: sup.id,
      from: '2026-04-01',
      to: '2027-03-31',
    });
    expect(supLedger1.entries).toHaveLength(1);
    expect(supLedger1.entries[0].narration).toBe('Opening Balance');
    expect(Number(supLedger1.entries[0].credit)).toBe(10000);
    expect(Number(supLedger1.closingBalance)).toBe(10000);

    const payables1 = await accounting.getPayables(BUSINESS_ID, { asOf: '2026-05-01' });
    expect(payables1).toHaveLength(1);
    expect(Number(payables1[0].balance)).toBe(10000);

    const tb1 = await accounting.getTrialBalance(BUSINESS_ID, { from: '2026-04-01', to: '2027-03-31' });
    expect(Number(tb1.totalDebit)).toBe(Number(tb1.totalCredit));
    expect(Number(tb1.totalDebit)).toBe(10000);

    // 2. Add customer opening balance of 5,000
    const cust = await partners.createCustomer(
      BUSINESS_ID,
      {
        name: 'Kaveri Retail',
        phone: '9876500001',
        openingBalance: 5000,
        openingBalanceType: 'DUE',
        openingBalanceDate: '2026-04-01',
      },
      accountantUser,
    );

    const custLedger1 = await accounting.getPartyLedger(BUSINESS_ID, {
      partyType: 'CUSTOMER',
      partyId: cust.id,
      from: '2026-04-01',
      to: '2027-03-31',
    });
    expect(custLedger1.entries).toHaveLength(1);
    expect(custLedger1.entries[0].narration).toBe('Opening Balance');
    expect(Number(custLedger1.entries[0].debit)).toBe(5000);
    expect(Number(custLedger1.closingBalance)).toBe(5000);

    const receivables1 = await accounting.getReceivables(BUSINESS_ID, { asOf: '2026-05-01' });
    expect(receivables1).toHaveLength(1);
    expect(Number(receivables1[0].balance)).toBe(5000);

    const tb2 = await accounting.getTrialBalance(BUSINESS_ID, { from: '2026-04-01', to: '2027-03-31' });
    expect(Number(tb2.totalDebit)).toBe(Number(tb2.totalCredit));
    expect(Number(tb2.totalDebit)).toBe(10000);

    // 3. P&L must be completely untouched (0 income, 0 expense)
    const pnl = await accounting.getProfitLoss(BUSINESS_ID, { from: '2026-04-01', to: '2027-03-31' });
    expect(Number(pnl.totalRevenue)).toBe(0);
    expect(Number(pnl.totalExpenses)).toBe(0);
    expect(Number(pnl.netProfit)).toBe(0);

    // 4. Pay 4,000 to the supplier -> outstanding becomes 6,000, Dr AP / Cr Cash
    await books.createPayment(
      BUSINESS_ID,
      BRANCH_ID,
      accountantUser.id,
      {
        paymentType: 'SUPPLIER_PAYMENT',
        supplierId: sup.id,
        fromAccountId: 'acc-cash',
        amount: 4000,
        date: '2026-12-17',
        allocations: [],
      },
    );
    const payables2 = await accounting.getPayables(BUSINESS_ID, { asOf: '2026-12-18' });
    expect(Number(payables2[0].balance)).toBe(6000);
    const payJournal = journalEntries.find((j) => j.sourceType === 'BOOKS_PAYMENT_SUPPLIER');
    expect(payJournal).toBeDefined();

    // 5. Receive 5,000 from the customer -> outstanding becomes 0
    await books.createReceipt(
      BUSINESS_ID,
      BRANCH_ID,
      accountantUser.id,
      {
        receiptType: 'CUSTOMER_PAYMENT',
        customerId: cust.id,
        accountId: 'acc-cash',
        amount: 5000,
        date: '2026-12-17',
        allocations: [],
      },
    );
    const receivables2 = await accounting.getReceivables(BUSINESS_ID, { asOf: '2026-12-18' });
    expect(receivables2).toHaveLength(0);

    // 6. Edit supplier opening balance from 10,000 to 12,000 -> only ONE opening_balance entry exists
    await partners.updateSupplier(
      BUSINESS_ID,
      sup.id,
      { openingBalance: 12000, openingBalanceType: 'DUE', openingBalanceDate: '2026-04-01' },
      accountantUser,
    );
    const obJournalsForSup = journalEntries.filter(
      (j) => j.sourceType === 'opening_balance' && j.sourceId === sup.id,
    );
    expect(obJournalsForSup).toHaveLength(1);
    const payables3 = await accounting.getPayables(BUSINESS_ID, { asOf: '2026-12-18' });
    expect(Number(payables3[0].balance)).toBe(8000); // 12,000 - 4,000 paid

    // 7. Audit logs, permission guard, and delete guard
    expect(auditLogs.some((a) => a.action === 'OPENING_BALANCE_CREATED')).toBe(true);
    expect(auditLogs.some((a) => a.action === 'OPENING_BALANCE_UPDATED')).toBe(true);

    await expect(
      partners.deleteSupplier(BUSINESS_ID, sup.id, accountantUser),
    ).rejects.toThrow(BadRequestException);

    const cashierUser: any = {
      id: 'user-cashier',
      businessId: BUSINESS_ID,
      branchId: BRANCH_ID,
      allowedBranchIds: [BRANCH_ID],
      isHeadOffice: false,
      roles: ['CASHIER'],
      permissions: ['pos:sell'],
    };
    await expect(
      partners.createCustomer(
        BUSINESS_ID,
        { name: 'Unauthorized OB', phone: '9000099999', openingBalance: 500 },
        cashierUser,
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
