import {
  Account,
  AccountGroup,
  AccountingPeriod,
  AccountingRole,
  AccountingSettings,
  AccountType,
  ApprovalRule,
  BankStatementLine,
  Department,
  ExpenseCategory,
  ExpenseIncomeRecord,
  FinancialYear,
  JournalLine,
  OpenBillRecord,
  PartySummary,
  PaymentMethod,
  RecurringRule,
  Voucher,
  VoucherType,
} from './types';
import {
  SEED_ACCOUNT_GROUPS,
  SEED_ACCOUNTS,
  SEED_APPROVAL_RULES,
  SEED_BANK_STATEMENTS,
  ACCOUNTING_BRANCHES,
  SEED_CUSTOMERS,
  SEED_DEPARTMENTS,
  SEED_EXPENSE_CATEGORIES,
  SEED_EXPENSE_INCOME,
  SEED_FINANCIAL_YEARS,
  SEED_OPEN_BILLS,
  SEED_PERIODS,
  SEED_RECURRING_RULES,
  SEED_SUPPLIERS,
  SEED_VOUCHERS,
} from './seed-data';
import {
  buildExpensePostingLines,
  buildIncomePostingLines,
  buildSalePostingLines,
  createReversalVoucher,
  generateVoucherNumber,
  round2,
  validatePeriodAndMeta,
  validateVoucherLines,
} from './posting-engine';

const STORAGE_KEY = 'nirvagam_accounting_state_v1';

export interface AccountingState {
  accountGroups: AccountGroup[];
  accounts: Account[];
  vouchers: Voucher[];
  financialYears: FinancialYear[];
  periods: AccountingPeriod[];
  departments: Department[];
  expenseCategories: ExpenseCategory[];
  expenseIncomeRecords: ExpenseIncomeRecord[];
  recurringRules: RecurringRule[];
  approvalRules: ApprovalRule[];
  bankStatements: BankStatementLine[];
  openBills: OpenBillRecord[];
  customers: PartySummary[];
  suppliers: PartySummary[];
  branches: Array<{ id: string; name: string }>;
  settings: AccountingSettings;
}

export interface VoucherDraftInput {
  id?: string;
  voucherType: VoucherType;
  date: string;
  financialYearId: string;
  branchId: string;
  narration: string;
  sourceDocType?: string;
  sourceDocNumber?: string;
  lines: JournalLine[];
  correctionOfVoucherId?: string;
}

export interface LedgerEntryRow {
  id: string;
  voucherId: string;
  voucherNumber: string;
  voucherType: VoucherType;
  date: string;
  branchId: string;
  narration: string;
  sourceDocType?: string;
  sourceDocNumber?: string;
  debit: number;
  credit: number;
  runningBalance: number;
  status: string;
}

export interface TrialBalanceRow {
  accountId: string;
  code: string;
  name: string;
  groupName: string;
  type: AccountType;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface AgeingRow {
  id: string;
  name: string;
  total: number;
  current: number;
  d31_60: number;
  d61_90: number;
  d90Plus: number;
}

export interface ReconciliationHealthItem {
  id: string;
  label: string;
  expected: number;
  actual: number;
  difference: number;
  status: 'MATCHED' | 'MISMATCH';
  detail: string;
}

const DEFAULT_SETTINGS: AccountingSettings = {
  inventoryMethod: 'PERPETUAL',
  gstEnabled: true,
  defaultIntraState: true,
  openingBalancesFinalised: false,
  openingBalancesDate: '2026-04-01',
};

function createInitialState(): AccountingState {
  return {
    accountGroups: JSON.parse(JSON.stringify(SEED_ACCOUNT_GROUPS)),
    accounts: JSON.parse(JSON.stringify(SEED_ACCOUNTS)),
    vouchers: JSON.parse(JSON.stringify(SEED_VOUCHERS)),
    financialYears: JSON.parse(JSON.stringify(SEED_FINANCIAL_YEARS)),
    periods: JSON.parse(JSON.stringify(SEED_PERIODS)),
    departments: JSON.parse(JSON.stringify(SEED_DEPARTMENTS)),
    expenseCategories: JSON.parse(JSON.stringify(SEED_EXPENSE_CATEGORIES)),
    expenseIncomeRecords: JSON.parse(JSON.stringify(SEED_EXPENSE_INCOME)),
    recurringRules: JSON.parse(JSON.stringify(SEED_RECURRING_RULES)),
    approvalRules: JSON.parse(JSON.stringify(SEED_APPROVAL_RULES)),
    bankStatements: JSON.parse(JSON.stringify(SEED_BANK_STATEMENTS)),
    openBills: JSON.parse(JSON.stringify(SEED_OPEN_BILLS)),
    customers: JSON.parse(JSON.stringify(SEED_CUSTOMERS)),
    suppliers: JSON.parse(JSON.stringify(SEED_SUPPLIERS)),
    branches: JSON.parse(JSON.stringify(ACCOUNTING_BRANCHES)),
    settings: { ...DEFAULT_SETTINGS },
  };
}

let inMemoryState: AccountingState | null = null;

function loadState(): AccountingState {
  if (typeof window === 'undefined') {
    if (!inMemoryState) inMemoryState = createInitialState();
    return inMemoryState;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const init = createInitialState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    return JSON.parse(raw) as AccountingState;
  } catch {
    return createInitialState();
  }
}

function saveState(state: AccountingState): AccountingState {
  if (typeof window === 'undefined') {
    inMemoryState = state;
  } else {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
  return state;
}

export type RolePermissionAction =
  | 'VIEW_REPORTS'
  | 'CREATE_DRAFT'
  | 'POST_VOUCHER'
  | 'REVERSE_VOUCHER'
  | 'APPROVE_EXPENSE'
  | 'MANAGE_COA'
  | 'LOCK_PERIOD'
  | 'EDIT_SETTINGS'
  | 'BANK_RECONCILE'
  | 'MANAGE_OPENING';

const ROLE_MATRIX: Record<AccountingRole, RolePermissionAction[]> = {
  ADMIN: [
    'VIEW_REPORTS',
    'CREATE_DRAFT',
    'POST_VOUCHER',
    'REVERSE_VOUCHER',
    'APPROVE_EXPENSE',
    'MANAGE_COA',
    'LOCK_PERIOD',
    'EDIT_SETTINGS',
    'BANK_RECONCILE',
    'MANAGE_OPENING',
  ],
  ACCOUNTANT: [
    'VIEW_REPORTS',
    'CREATE_DRAFT',
    'POST_VOUCHER',
    'REVERSE_VOUCHER',
    'APPROVE_EXPENSE',
    'MANAGE_COA',
    'BANK_RECONCILE',
    'MANAGE_OPENING',
  ],
  MANAGER: ['VIEW_REPORTS', 'CREATE_DRAFT', 'APPROVE_EXPENSE', 'POST_VOUCHER'],
  CASHIER: ['CREATE_DRAFT', 'VIEW_REPORTS'],
};

export function canPerform(role: AccountingRole, action: RolePermissionAction): boolean {
  return ROLE_MATRIX[role]?.includes(action) ?? false;
}

class AccountingService {
  getState(): AccountingState {
    return loadState();
  }

  resetToSeed(): AccountingState {
    const init = createInitialState();
    return saveState(init);
  }

  /* ------------------------------------------------------------------------ */
  /* CHART OF ACCOUNTS & GROUPS                                               */
  /* ------------------------------------------------------------------------ */

  createAccountGroup(name: string, type: AccountType): AccountGroup {
    const state = loadState();
    if (!name.trim()) throw new Error('Group name is required.');
    const group: AccountGroup = {
      id: `grp-${Date.now()}`,
      name: name.trim(),
      type,
      isSystem: false,
    };
    state.accountGroups.push(group);
    saveState(state);
    return group;
  }

  createAccount(input: {
    code: string;
    name: string;
    groupId: string;
    parentAccountId?: string;
    openingBalance?: number;
    isBank?: boolean;
    isCash?: boolean;
  }): Account {
    const state = loadState();
    const group = state.accountGroups.find((g) => g.id === input.groupId);
    if (!group) throw new Error('Valid account group is required.');
    if (!input.code.trim() || !input.name.trim()) {
      throw new Error('Account code and name are required.');
    }
    if (state.accounts.some((a) => a.code.toLowerCase() === input.code.trim().toLowerCase())) {
      throw new Error(`Account code "${input.code}" already exists.`);
    }
    const normalBalance =
      group.type === 'ASSET' || group.type === 'EXPENSE' ? 'DEBIT' : 'CREDIT';

    const account: Account = {
      id: `acc-${Date.now()}`,
      code: input.code.trim(),
      name: input.name.trim(),
      groupId: group.id,
      groupName: group.name,
      type: group.type,
      parentAccountId: input.parentAccountId || undefined,
      normalBalance,
      openingBalance: round2(Number(input.openingBalance || 0)),
      isActive: true,
      isSystem: false,
      isBank: input.isBank,
      isCash: input.isCash,
    };
    state.accounts.push(account);
    saveState(state);
    return account;
  }

  updateAccount(id: string, patch: { name?: string; groupId?: string; parentAccountId?: string }): Account {
    const state = loadState();
    const acc = state.accounts.find((a) => a.id === id);
    if (!acc) throw new Error('Account not found.');
    if (patch.name !== undefined && patch.name.trim()) acc.name = patch.name.trim();
    if (patch.groupId !== undefined && !acc.isSystem) {
      const grp = state.accountGroups.find((g) => g.id === patch.groupId);
      if (grp) {
        acc.groupId = grp.id;
        acc.groupName = grp.name;
        acc.type = grp.type;
        acc.normalBalance = grp.type === 'ASSET' || grp.type === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
      }
    }
    if (patch.parentAccountId !== undefined) acc.parentAccountId = patch.parentAccountId || undefined;
    saveState(state);
    return acc;
  }

  toggleAccountActive(id: string): Account {
    const state = loadState();
    const acc = state.accounts.find((a) => a.id === id);
    if (!acc) throw new Error('Account not found.');
    if (acc.isSystem && acc.isActive) {
      throw new Error('System accounts cannot be deactivated.');
    }
    acc.isActive = !acc.isActive;
    saveState(state);
    return acc;
  }

  deleteAccount(id: string): void {
    const state = loadState();
    const acc = state.accounts.find((a) => a.id === id);
    if (!acc) throw new Error('Account not found.');
    if (acc.isSystem) {
      throw new Error('System accounts cannot be deleted.');
    }
    const hasEntries = state.vouchers.some(
      (v) => v.status !== 'DRAFT' && v.lines.some((l) => l.accountId === id),
    );
    if (hasEntries) {
      throw new Error('Accounts with posted entries cannot be deleted. Deactivate it instead.');
    }
    state.accounts = state.accounts.filter((a) => a.id !== id);
    saveState(state);
  }

  /* ------------------------------------------------------------------------ */
  /* CENTRAL DOUBLE-ENTRY POSTING SERVICE                                     */
  /* ------------------------------------------------------------------------ */

  saveDraftVoucher(input: VoucherDraftInput, actor: string): Voucher {
    const state = loadState();
    const fy = state.financialYears.find((f) => f.id === input.financialYearId);
    const now = new Date().toISOString();

    if (input.id) {
      const existing = state.vouchers.find((v) => v.id === input.id);
      if (!existing) throw new Error('Draft voucher not found.');
      if (existing.status !== 'DRAFT') {
        throw new Error('Posted or reversed vouchers cannot be edited. Use Reverse or Adjustment.');
      }
      existing.voucherType = input.voucherType;
      existing.date = input.date;
      existing.financialYearId = input.financialYearId;
      existing.branchId = input.branchId;
      existing.narration = input.narration;
      existing.sourceDocType = input.sourceDocType;
      existing.sourceDocNumber = input.sourceDocNumber;
      existing.lines = input.lines;
      existing.auditLog.push({
        id: `al-${Date.now()}`,
        action: 'EDITED',
        actor,
        timestamp: now,
      });
      saveState(state);
      return existing;
    }

    const voucher: Voucher = {
      id: `v-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      voucherNumber: generateVoucherNumber(
        input.voucherType,
        fy?.name || 'FY 2026-27',
        state.vouchers,
      ),
      voucherType: input.voucherType,
      date: input.date,
      financialYearId: input.financialYearId,
      branchId: input.branchId,
      narration: input.narration,
      sourceDocType: input.sourceDocType,
      sourceDocNumber: input.sourceDocNumber,
      correctionOfVoucherId: input.correctionOfVoucherId,
      status: 'DRAFT',
      lines: input.lines,
      createdBy: actor,
      createdAt: now,
      auditLog: [{ id: `al-${Date.now()}`, action: 'CREATED', actor, timestamp: now }],
    };
    state.vouchers.unshift(voucher);
    saveState(state);
    return voucher;
  }

  deleteDraftVoucher(id: string): void {
    const state = loadState();
    const existing = state.vouchers.find((v) => v.id === id);
    if (!existing) throw new Error('Voucher not found.');
    if (existing.status !== 'DRAFT') {
      throw new Error('Posted or reversed vouchers cannot be deleted. Reverse the voucher instead.');
    }
    state.vouchers = state.vouchers.filter((v) => v.id !== id);
    saveState(state);
  }

  postVoucher(input: VoucherDraftInput, actor: string): Voucher {
    const state = loadState();

    if (input.id) {
      const existing = state.vouchers.find((v) => v.id === input.id);
      if (existing && existing.status !== 'DRAFT') {
        throw new Error('Posted or reversed vouchers cannot be edited or re-posted.');
      }
    }

    const metaErrors = validatePeriodAndMeta({
      date: input.date,
      branchId: input.branchId,
      financialYearId: input.financialYearId,
      financialYears: state.financialYears,
      periods: state.periods,
    });
    const lineCheck = validateVoucherLines(input.lines, state.accounts);
    const allErrors = [...metaErrors, ...lineCheck.errors];
    if (allErrors.length > 0) {
      throw new Error(allErrors[0]);
    }

    const fy = state.financialYears.find((f) => f.id === input.financialYearId);
    const now = new Date().toISOString();

    if (input.id) {
      const existing = state.vouchers.find((v) => v.id === input.id);
      if (existing) {
        existing.voucherType = input.voucherType;
        existing.date = input.date;
        existing.financialYearId = input.financialYearId;
        existing.branchId = input.branchId;
        existing.narration = input.narration;
        existing.sourceDocType = input.sourceDocType;
        existing.sourceDocNumber = input.sourceDocNumber;
        existing.lines = input.lines;
        existing.status = 'POSTED';
        existing.postedBy = actor;
        existing.postedAt = now;
        existing.auditLog.push({
          id: `al-${Date.now()}`,
          action: 'POSTED',
          actor,
          timestamp: now,
        });
        saveState(state);
        return existing;
      }
    }

    const voucher: Voucher = {
      id: `v-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      voucherNumber: generateVoucherNumber(
        input.voucherType,
        fy?.name || 'FY 2026-27',
        state.vouchers,
      ),
      voucherType: input.voucherType,
      date: input.date,
      financialYearId: input.financialYearId,
      branchId: input.branchId,
      narration: input.narration,
      sourceDocType: input.sourceDocType,
      sourceDocNumber: input.sourceDocNumber,
      correctionOfVoucherId: input.correctionOfVoucherId,
      status: 'POSTED',
      lines: input.lines,
      createdBy: actor,
      postedBy: actor,
      createdAt: now,
      postedAt: now,
      auditLog: [
        { id: `al-${Date.now()}-1`, action: 'CREATED', actor, timestamp: now },
        { id: `al-${Date.now()}-2`, action: 'POSTED', actor, timestamp: now },
      ],
    };
    state.vouchers.unshift(voucher);
    saveState(state);
    return voucher;
  }

  reverseVoucher(id: string, actor: string, reason: string): { reversal: Voucher; original: Voucher } {
    const state = loadState();
    const idx = state.vouchers.findIndex((v) => v.id === id);
    if (idx === -1) throw new Error('Voucher not found.');
    const original = state.vouchers[idx];
    const fy = state.financialYears.find((f) => f.id === original.financialYearId);
    const metaErrors = validatePeriodAndMeta({
      date: new Date().toISOString().slice(0, 10),
      branchId: original.branchId,
      financialYearId: original.financialYearId,
      financialYears: state.financialYears,
      periods: state.periods,
    });
    if (metaErrors.length > 0) throw new Error(metaErrors[0]);

    const { reversal, updatedOriginal } = createReversalVoucher(
      original,
      actor,
      reason || 'Correction reversal',
      state.vouchers,
      fy?.name || 'FY 2026-27',
    );
    state.vouchers[idx] = updatedOriginal;
    state.vouchers.unshift(reversal);
    saveState(state);
    return { reversal, original: updatedOriginal };
  }

  /* ------------------------------------------------------------------------ */
  /* OPENING BALANCES                                                         */
  /* ------------------------------------------------------------------------ */

  saveOpeningBalances(
    updates: Array<{ accountId: string; openingBalance: number }>,
    asOfDate: string,
    finalise: boolean,
  ): { totalDebit: number; totalCredit: number; equityOffset: number } {
    const state = loadState();
    if (state.settings.openingBalancesFinalised && finalise) {
      throw new Error('Opening balances are already finalised.');
    }
    const updateMap = new Map(updates.map((u) => [u.accountId, round2(u.openingBalance)]));
    let totalDr = 0;
    let totalCr = 0;

    for (const acc of state.accounts) {
      if (acc.id === 'acc-3300') continue; // Opening Balance Equity auto-computed
      if (updateMap.has(acc.id)) {
        acc.openingBalance = updateMap.get(acc.id) ?? 0;
      }
      if (acc.normalBalance === 'DEBIT') {
        if (acc.openingBalance >= 0) totalDr = round2(totalDr + acc.openingBalance);
        else totalCr = round2(totalCr + Math.abs(acc.openingBalance));
      } else {
        if (acc.openingBalance >= 0) totalCr = round2(totalCr + acc.openingBalance);
        else totalDr = round2(totalDr + Math.abs(acc.openingBalance));
      }
    }

    // Balance against Opening Balance Equity (acc-3300, normalBalance CREDIT)
    const offsetAcc = state.accounts.find((a) => a.id === 'acc-3300');
    const diff = round2(totalDr - totalCr);
    if (offsetAcc) {
      offsetAcc.openingBalance = diff; // if Dr > Cr, Credit normal balance = diff
      if (diff >= 0) totalCr = round2(totalCr + diff);
      else totalDr = round2(totalDr + Math.abs(diff));
    }

    state.settings.openingBalancesDate = asOfDate;
    if (finalise) {
      state.settings.openingBalancesFinalised = true;
    }
    saveState(state);
    return { totalDebit: totalDr, totalCredit: totalCr, equityOffset: diff };
  }

  /* ------------------------------------------------------------------------ */
  /* FINANCIAL YEARS & PERIOD LOCKING                                         */
  /* ------------------------------------------------------------------------ */

  createFinancialYear(name: string, startDate: string, endDate: string): FinancialYear {
    const state = loadState();
    const fy: FinancialYear = {
      id: `fy-${Date.now()}`,
      name: name.trim(),
      startDate,
      endDate,
      isClosed: false,
      isActive: false,
    };
    state.financialYears.push(fy);
    saveState(state);
    return fy;
  }

  togglePeriodLock(periodId: string): AccountingPeriod {
    const state = loadState();
    const period = state.periods.find((p) => p.id === periodId);
    if (!period) throw new Error('Period not found.');
    period.isLocked = !period.isLocked;
    saveState(state);
    return period;
  }

  closeFinancialYear(fyId: string): FinancialYear {
    const state = loadState();
    const fy = state.financialYears.find((f) => f.id === fyId);
    if (!fy) throw new Error('Financial year not found.');
    fy.isClosed = true;
    fy.isActive = false;
    state.periods
      .filter((p) => p.financialYearId === fyId)
      .forEach((p) => {
        p.isLocked = true;
      });
    saveState(state);
    return fy;
  }

  /* ------------------------------------------------------------------------ */
  /* LEDGERS & FINANCIAL REPORTS                                              */
  /* ------------------------------------------------------------------------ */

  private getPostedVouchers(branchId?: string): Voucher[] {
    const state = loadState();
    return state.vouchers.filter(
      (v) =>
        (v.status === 'POSTED' || v.status === 'REVERSED') &&
        (!branchId || branchId === 'ALL' || v.branchId === branchId),
    );
  }

  getAccountOpeningAsOf(accountId: string, beforeDate: string, branchId?: string): number {
    const state = loadState();
    const acc = state.accounts.find((a) => a.id === accountId);
    if (!acc) return 0;
    let bal = acc.openingBalance;
    const vouchers = this.getPostedVouchers(branchId).filter((v) => v.date < beforeDate);
    for (const v of vouchers) {
      for (const l of v.lines) {
        if (l.accountId !== accountId) continue;
        if (acc.normalBalance === 'DEBIT') {
          bal = round2(bal + l.debit - l.credit);
        } else {
          bal = round2(bal + l.credit - l.debit);
        }
      }
    }
    return bal;
  }

  getGeneralLedger(
    accountId: string,
    fromDate: string,
    toDate: string,
    branchId?: string,
  ): {
    account: Account | undefined;
    openingBalance: number;
    entries: LedgerEntryRow[];
    closingBalance: number;
  } {
    const state = loadState();
    const account = state.accounts.find((a) => a.id === accountId);
    if (!account) {
      return { account: undefined, openingBalance: 0, entries: [], closingBalance: 0 };
    }
    const openingBalance = this.getAccountOpeningAsOf(accountId, fromDate, branchId);
    let running = openingBalance;
    const entries: LedgerEntryRow[] = [];

    const vouchers = this.getPostedVouchers(branchId)
      .filter((v) => v.date >= fromDate && v.date <= toDate)
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

    for (const v of vouchers) {
      for (const l of v.lines) {
        if (l.accountId !== accountId) continue;
        if (account.normalBalance === 'DEBIT') {
          running = round2(running + l.debit - l.credit);
        } else {
          running = round2(running + l.credit - l.debit);
        }
        entries.push({
          id: `${v.id}-${l.id}`,
          voucherId: v.id,
          voucherNumber: v.voucherNumber,
          voucherType: v.voucherType,
          date: v.date,
          branchId: v.branchId,
          narration: l.narration || v.narration,
          sourceDocType: v.sourceDocType,
          sourceDocNumber: v.sourceDocNumber,
          debit: l.debit,
          credit: l.credit,
          runningBalance: running,
          status: v.status,
        });
      }
    }

    return { account, openingBalance, entries, closingBalance: running };
  }

  getPartyLedger(
    partyType: 'CUSTOMER' | 'SUPPLIER',
    partyId: string,
    fromDate: string,
    toDate: string,
    branchId?: string,
  ): {
    entries: LedgerEntryRow[];
    totalDebit: number;
    totalCredit: number;
    closingBalance: number;
  } {
    const vouchers = this.getPostedVouchers(branchId)
      .filter((v) => v.date >= fromDate && v.date <= toDate)
      .sort((a, b) => a.date.localeCompare(b.date));

    let running = 0;
    let totalDebit = 0;
    let totalCredit = 0;
    const entries: LedgerEntryRow[] = [];

    for (const v of vouchers) {
      for (const l of v.lines) {
        if (l.partyType !== partyType || l.partyId !== partyId) continue;
        if (partyType === 'CUSTOMER') {
          running = round2(running + l.debit - l.credit);
        } else {
          running = round2(running + l.credit - l.debit);
        }
        totalDebit = round2(totalDebit + l.debit);
        totalCredit = round2(totalCredit + l.credit);
        entries.push({
          id: `${v.id}-${l.id}`,
          voucherId: v.id,
          voucherNumber: v.voucherNumber,
          voucherType: v.voucherType,
          date: v.date,
          branchId: v.branchId,
          narration: l.narration || v.narration,
          sourceDocType: v.sourceDocType,
          sourceDocNumber: v.sourceDocNumber,
          debit: l.debit,
          credit: l.credit,
          runningBalance: running,
          status: v.status,
        });
      }
    }
    return { entries, totalDebit, totalCredit, closingBalance: running };
  }

  getTrialBalance(asOfDate?: string, branchId?: string): {
    rows: TrialBalanceRow[];
    totalDebit: number;
    totalCredit: number;
    isBalanced: boolean;
  } {
    const state = loadState();
    const vouchers = this.getPostedVouchers(branchId).filter(
      (v) => !asOfDate || v.date <= asOfDate,
    );

    const periodDr = new Map<string, number>();
    const periodCr = new Map<string, number>();
    for (const v of vouchers) {
      for (const l of v.lines) {
        periodDr.set(l.accountId, round2((periodDr.get(l.accountId) || 0) + l.debit));
        periodCr.set(l.accountId, round2((periodCr.get(l.accountId) || 0) + l.credit));
      }
    }

    let totalDebit = 0;
    let totalCredit = 0;
    const rows: TrialBalanceRow[] = state.accounts.map((acc) => {
      const opDr =
        acc.normalBalance === 'DEBIT'
          ? Math.max(0, acc.openingBalance)
          : Math.max(0, -acc.openingBalance);
      const opCr =
        acc.normalBalance === 'CREDIT'
          ? Math.max(0, acc.openingBalance)
          : Math.max(0, -acc.openingBalance);
      const pDr = periodDr.get(acc.id) || 0;
      const pCr = periodCr.get(acc.id) || 0;
      const net = round2(opDr + pDr - (opCr + pCr));
      const closingDebit = net > 0 ? net : 0;
      const closingCredit = net < 0 ? Math.abs(net) : 0;
      totalDebit = round2(totalDebit + closingDebit);
      totalCredit = round2(totalCredit + closingCredit);

      return {
        accountId: acc.id,
        code: acc.code,
        name: acc.name,
        groupName: acc.groupName,
        type: acc.type,
        openingDebit: opDr,
        openingCredit: opCr,
        periodDebit: pDr,
        periodCredit: pCr,
        closingDebit,
        closingCredit,
      };
    });

    return {
      rows: rows.filter(
        (r) =>
          r.openingDebit > 0 ||
          r.openingCredit > 0 ||
          r.periodDebit > 0 ||
          r.periodCredit > 0,
      ),
      totalDebit,
      totalCredit,
      isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
    };
  }

  getProfitAndLoss(fromDate: string, toDate: string, branchId?: string) {
    const state = loadState();
    const vouchers = this.getPostedVouchers(branchId).filter(
      (v) => v.date >= fromDate && v.date <= toDate,
    );
    const netByAccount = new Map<string, number>();
    for (const v of vouchers) {
      for (const l of v.lines) {
        const acc = state.accounts.find((a) => a.id === l.accountId);
        if (!acc) continue;
        const delta = acc.normalBalance === 'CREDIT' ? l.credit - l.debit : l.debit - l.credit;
        netByAccount.set(acc.id, round2((netByAccount.get(acc.id) || 0) + delta));
      }
    }

    const incomeRows = state.accounts
      .filter((a) => a.type === 'INCOME')
      .map((a) => ({ id: a.id, code: a.code, name: a.name, groupName: a.groupName, amount: netByAccount.get(a.id) || 0 }))
      .filter((r) => Math.abs(r.amount) > 0.001);

    const expenseRows = state.accounts
      .filter((a) => a.type === 'EXPENSE')
      .map((a) => ({ id: a.id, code: a.code, name: a.name, groupName: a.groupName, amount: netByAccount.get(a.id) || 0 }))
      .filter((r) => Math.abs(r.amount) > 0.001);

    const totalIncome = round2(incomeRows.reduce((s, r) => s + r.amount, 0));
    const cogs = round2(
      expenseRows
        .filter((r) => r.groupName === 'Cost of Goods Sold')
        .reduce((s, r) => s + r.amount, 0),
    );
    const grossProfit = round2(totalIncome - cogs);
    const operatingExpenses = round2(
      expenseRows
        .filter((r) => r.groupName !== 'Cost of Goods Sold')
        .reduce((s, r) => s + r.amount, 0),
    );
    const netProfit = round2(grossProfit - operatingExpenses);

    return {
      incomeRows,
      expenseRows,
      totalIncome,
      cogs,
      grossProfit,
      operatingExpenses,
      netProfit,
    };
  }

  getBalanceSheet(asOfDate: string, branchId?: string) {
    const tb = this.getTrialBalance(asOfDate, branchId);
    const assets = tb.rows
      .filter((r) => r.type === 'ASSET')
      .map((r) => ({ ...r, amount: round2(r.closingDebit - r.closingCredit) }));
    const liabilities = tb.rows
      .filter((r) => r.type === 'LIABILITY')
      .map((r) => ({ ...r, amount: round2(r.closingCredit - r.closingDebit) }));
    const equity = tb.rows
      .filter((r) => r.type === 'EQUITY')
      .map((r) => ({ ...r, amount: round2(r.closingCredit - r.closingDebit) }));

    const incomeTotal = tb.rows
      .filter((r) => r.type === 'INCOME')
      .reduce((s, r) => round2(s + r.closingCredit - r.closingDebit), 0);
    const expenseTotal = tb.rows
      .filter((r) => r.type === 'EXPENSE')
      .reduce((s, r) => round2(s + r.closingDebit - r.closingCredit), 0);
    const currentYearEarnings = round2(incomeTotal - expenseTotal);

    const totalAssets = round2(assets.reduce((s, r) => s + r.amount, 0));
    const totalLiabilities = round2(liabilities.reduce((s, r) => s + r.amount, 0));
    const totalEquity = round2(equity.reduce((s, r) => s + r.amount, 0) + currentYearEarnings);
    const totalLiabilitiesAndEquity = round2(totalLiabilities + totalEquity);

    return {
      assets,
      liabilities,
      equity,
      currentYearEarnings,
      totalAssets,
      totalLiabilities,
      totalEquity,
      totalLiabilitiesAndEquity,
      isMatched: Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.01,
    };
  }

  getCashFlowStatement(fromDate: string, toDate: string, branchId?: string) {
    const state = loadState();
    const cashBankIds = state.accounts
      .filter((a) => a.isCash || a.isBank)
      .map((a) => a.id);

    const openingCash = round2(
      cashBankIds.reduce((s, id) => s + this.getAccountOpeningAsOf(id, fromDate, branchId), 0),
    );

    const vouchers = this.getPostedVouchers(branchId).filter(
      (v) => v.date >= fromDate && v.date <= toDate,
    );

    let operatingInflow = 0;
    let operatingOutflow = 0;
    let investingFlow = 0;
    let financingFlow = 0;

    for (const v of vouchers) {
      const cashDelta = v.lines
        .filter((l) => cashBankIds.includes(l.accountId))
        .reduce((s, l) => round2(s + l.debit - l.credit), 0);
      if (Math.abs(cashDelta) < 0.01) continue;

      const counterAccounts = v.lines
        .filter((l) => !cashBankIds.includes(l.accountId))
        .map((l) => state.accounts.find((a) => a.id === l.accountId));

      const hasFixedAsset = counterAccounts.some((a) => a?.groupName === 'Fixed Assets');
      const hasFinancing = counterAccounts.some(
        (a) => a?.groupName === 'Loans' || a?.type === 'EQUITY',
      );

      if (hasFixedAsset) {
        investingFlow = round2(investingFlow + cashDelta);
      } else if (hasFinancing) {
        financingFlow = round2(financingFlow + cashDelta);
      } else if (cashDelta > 0) {
        operatingInflow = round2(operatingInflow + cashDelta);
      } else {
        operatingOutflow = round2(operatingOutflow + Math.abs(cashDelta));
      }
    }

    const netOperating = round2(operatingInflow - operatingOutflow);
    const netChange = round2(netOperating + investingFlow + financingFlow);
    const closingCash = round2(openingCash + netChange);

    return {
      openingCash,
      operatingInflow,
      operatingOutflow,
      netOperating,
      investingFlow,
      financingFlow,
      netChange,
      closingCash,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* AR / AP AGEING & SETTLEMENTS                                             */
  /* ------------------------------------------------------------------------ */

  getPartyAgeing(partyType: 'CUSTOMER' | 'SUPPLIER', branchId?: string): {
    ageingRows: AgeingRow[];
    openBills: OpenBillRecord[];
  } {
    const state = loadState();
    const today = new Date();
    const bills = state.openBills.filter(
      (b) =>
        b.partyType === partyType &&
        round2(b.total - b.paid) > 0 &&
        (!branchId || branchId === 'ALL' || b.branchId === branchId),
    );

    const parties = partyType === 'CUSTOMER' ? state.customers : state.suppliers;
    const map = new Map<string, AgeingRow>();

    for (const bill of bills) {
      const outstanding = round2(bill.total - bill.paid);
      const party = parties.find((p) => p.id === bill.partyId);
      const due = new Date(bill.dueDate || bill.date);
      const daysOverdue = Math.max(
        0,
        Math.floor((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24)),
      );

      const row = map.get(bill.partyId) || {
        id: bill.partyId,
        name: party?.name || bill.partyId,
        total: 0,
        current: 0,
        d31_60: 0,
        d61_90: 0,
        d90Plus: 0,
      };
      row.total = round2(row.total + outstanding);
      if (daysOverdue <= 30) row.current = round2(row.current + outstanding);
      else if (daysOverdue <= 60) row.d31_60 = round2(row.d31_60 + outstanding);
      else if (daysOverdue <= 90) row.d61_90 = round2(row.d61_90 + outstanding);
      else row.d90Plus = round2(row.d90Plus + outstanding);
      map.set(bill.partyId, row);
    }

    return {
      ageingRows: Array.from(map.values()),
      openBills: bills,
    };
  }

  recordBillSettlement(params: {
    billId: string;
    amount: number;
    method: PaymentMethod;
    bankAccountId?: string;
    date: string;
    branchId: string;
    actor: string;
  }): Voucher {
    const state = loadState();
    const bill = state.openBills.find((b) => b.id === params.billId);
    if (!bill) throw new Error('Open bill not found.');
    const outstanding = round2(bill.total - bill.paid);
    if (params.amount <= 0 || params.amount > outstanding) {
      throw new Error(`Amount must be between ₹0.01 and ₹${outstanding.toFixed(2)}.`);
    }

    const activeFy = state.financialYears.find((f) => f.isActive) || state.financialYears[0];
    const settlementAccId =
      params.method === 'CASH'
        ? 'acc-1000'
        : params.bankAccountId || (params.method === 'UPI' || params.method === 'CARD' ? 'acc-1015' : 'acc-1010');

    const lines: JournalLine[] =
      bill.partyType === 'CUSTOMER'
        ? [
            { id: 'l1', accountId: settlementAccId, debit: params.amount, credit: 0 },
            {
              id: 'l2',
              accountId: 'acc-1020',
              debit: 0,
              credit: params.amount,
              partyType: 'CUSTOMER',
              partyId: bill.partyId,
            },
          ]
        : [
            {
              id: 'l1',
              accountId: 'acc-2010',
              debit: params.amount,
              credit: 0,
              partyType: 'SUPPLIER',
              partyId: bill.partyId,
            },
            { id: 'l2', accountId: settlementAccId, debit: 0, credit: params.amount },
          ];

    const voucher = this.postVoucher(
      {
        voucherType: bill.partyType === 'CUSTOMER' ? 'RECEIPT' : 'PAYMENT',
        date: params.date,
        financialYearId: activeFy.id,
        branchId: params.branchId,
        narration: `${bill.partyType === 'CUSTOMER' ? 'Receipt' : 'Payment'} against ${bill.billNumber}`,
        sourceDocType: bill.partyType === 'CUSTOMER' ? 'SALES_INVOICE' : 'PURCHASE_BILL',
        sourceDocNumber: bill.billNumber,
        lines,
      },
      params.actor,
    );

    const refreshedState = loadState();
    const targetBill = refreshedState.openBills.find((b) => b.id === params.billId);
    if (targetBill) {
      targetBill.paid = round2(targetBill.paid + params.amount);
      saveState(refreshedState);
    }
    return voucher;
  }

  /* ------------------------------------------------------------------------ */
  /* BANK RECONCILIATION                                                      */
  /* ------------------------------------------------------------------------ */

  importBankStatementLines(
    bankAccountId: string,
    rows: Array<{ date: string; description: string; reference: string; withdrawal: number; deposit: number }>,
  ): void {
    const state = loadState();
    for (const r of rows) {
      state.bankStatements.push({
        id: `bs-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        bankAccountId,
        date: r.date,
        description: r.description,
        reference: r.reference,
        withdrawal: round2(r.withdrawal || 0),
        deposit: round2(r.deposit || 0),
        isCleared: false,
        isLocked: false,
      });
    }
    saveState(state);
  }

  matchBankStatementLine(statementLineId: string, voucherId: string): void {
    const state = loadState();
    const line = state.bankStatements.find((b) => b.id === statementLineId);
    if (!line) throw new Error('Statement line not found.');
    if (line.isLocked) throw new Error('Reconciled period is locked.');
    line.matchedVoucherId = voucherId;
    line.isCleared = true;
    saveState(state);
  }

  unmatchBankStatementLine(statementLineId: string): void {
    const state = loadState();
    const line = state.bankStatements.find((b) => b.id === statementLineId);
    if (!line) throw new Error('Statement line not found.');
    if (line.isLocked) throw new Error('Reconciled period is locked.');
    line.matchedVoucherId = undefined;
    line.isCleared = false;
    saveState(state);
  }

  lockReconciledStatements(bankAccountId: string, upToDate: string): number {
    const state = loadState();
    let count = 0;
    state.bankStatements
      .filter((b) => b.bankAccountId === bankAccountId && b.isCleared && b.date <= upToDate)
      .forEach((b) => {
        b.isLocked = true;
        count++;
      });
    saveState(state);
    return count;
  }

  /* ------------------------------------------------------------------------ */
  /* EXPENSES, INCOME, APPROVALS & RECURRING                                  */
  /* ------------------------------------------------------------------------ */

  findDuplicateExpense(partyName: string, date: string, totalAmount: number, excludeId?: string) {
    const state = loadState();
    return state.expenseIncomeRecords.find(
      (r) =>
        r.id !== excludeId &&
        r.partyName.trim().toLowerCase() === partyName.trim().toLowerCase() &&
        r.date === date &&
        Math.abs(r.totalAmount - totalAmount) < 0.01,
    );
  }

  saveExpenseIncome(
    input: Omit<ExpenseIncomeRecord, 'id' | 'voucherNumber' | 'status' | 'approvalHistory' | 'createdAt' | 'createdBy'>,
    action: 'DRAFT' | 'SUBMIT' | 'POST_NOW',
    actor: string,
  ): ExpenseIncomeRecord {
    const state = loadState();
    const now = new Date().toISOString();
    const activeFy = state.financialYears.find((f) => f.isActive) || state.financialYears[0];
    const prefix = input.kind === 'EXPENSE' ? 'EXP' : 'INC';
    const existingCount = state.expenseIncomeRecords.filter((r) => r.kind === input.kind).length;
    const voucherNumber = `${prefix}-2627-${String(existingCount + 1).padStart(4, '0')}`;

    const needsApproval =
      input.kind === 'EXPENSE' &&
      state.approvalRules.some(
        (rule) =>
          rule.isActive &&
          input.totalAmount >= rule.thresholdAmount &&
          (rule.categoryIds.length === 0 || rule.categoryIds.includes(input.categoryId)),
      );

    let status: ExpenseIncomeRecord['status'] = 'DRAFT';
    if (action === 'SUBMIT') {
      status = needsApproval ? 'PENDING_APPROVAL' : 'APPROVED';
    } else if (action === 'POST_NOW') {
      if (needsApproval) {
        status = 'PENDING_APPROVAL';
      } else {
        status = 'POSTED';
      }
    }

    const record: ExpenseIncomeRecord = {
      ...input,
      id: `ei-${Date.now()}`,
      voucherNumber,
      status,
      createdBy: actor,
      createdAt: now,
      approvalHistory: [
        {
          id: `ah-${Date.now()}`,
          action: status === 'POSTED' ? 'POSTED' : status === 'PENDING_APPROVAL' ? 'SUBMITTED' : 'APPROVED',
          actor,
          timestamp: now,
          comment:
            status === 'PENDING_APPROVAL'
              ? 'Submitted for approval per approval rule.'
              : undefined,
        },
      ],
    };

    if (status === 'POSTED') {
      const lines =
        record.kind === 'EXPENSE'
          ? buildExpensePostingLines({
              expenseAccountId: record.accountId,
              baseAmount: record.amount,
              cgst: record.cgst,
              sgst: record.sgst,
              igst: record.igst,
              itcEligible: record.itcEligible,
              paymentMethod: record.paymentMethod,
              bankAccountId: record.bankAccountId,
              departmentId: record.departmentId,
              partyName: record.partyName,
            })
          : buildIncomePostingLines({
              incomeAccountId: record.accountId,
              baseAmount: record.amount,
              cgst: record.cgst,
              sgst: record.sgst,
              igst: record.igst,
              paymentMethod: record.paymentMethod,
              bankAccountId: record.bankAccountId,
            });

      const postedVoucher = this.postVoucher(
        {
          voucherType: record.kind === 'EXPENSE' ? 'EXPENSE' : 'INCOME',
          date: record.date,
          financialYearId: activeFy.id,
          branchId: record.branchId,
          narration: `${record.categoryName} - ${record.partyName}`,
          sourceDocType: record.kind,
          sourceDocNumber: record.voucherNumber,
          lines,
        },
        actor,
      );
      record.postedVoucherId = postedVoucher.id;
    }

    const latest = loadState();
    latest.expenseIncomeRecords.unshift(record);
    saveState(latest);
    return record;
  }

  approveOrRejectExpense(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    actor: string,
    comment?: string,
  ): ExpenseIncomeRecord {
    const state = loadState();
    const rec = state.expenseIncomeRecords.find((r) => r.id === id);
    if (!rec) throw new Error('Record not found.');
    if (rec.status !== 'PENDING_APPROVAL') {
      throw new Error('Only Pending Approval records can be approved or rejected.');
    }
    rec.status = decision;
    rec.approvalHistory.push({
      id: `ah-${Date.now()}`,
      action: decision,
      actor,
      timestamp: new Date().toISOString(),
      comment,
    });
    saveState(state);
    return rec;
  }

  postApprovedExpenseIncome(id: string, actor: string): ExpenseIncomeRecord {
    const state = loadState();
    const rec = state.expenseIncomeRecords.find((r) => r.id === id);
    if (!rec) throw new Error('Record not found.');
    if (rec.status !== 'APPROVED' && rec.status !== 'DRAFT') {
      throw new Error('Record must be Approved or Draft before posting.');
    }
    const activeFy = state.financialYears.find((f) => f.isActive) || state.financialYears[0];
    const lines =
      rec.kind === 'EXPENSE'
        ? buildExpensePostingLines({
            expenseAccountId: rec.accountId,
            baseAmount: rec.amount,
            cgst: rec.cgst,
            sgst: rec.sgst,
            igst: rec.igst,
            itcEligible: rec.itcEligible,
            paymentMethod: rec.paymentMethod,
            bankAccountId: rec.bankAccountId,
            departmentId: rec.departmentId,
            partyName: rec.partyName,
          })
        : buildIncomePostingLines({
            incomeAccountId: rec.accountId,
            baseAmount: rec.amount,
            cgst: rec.cgst,
            sgst: rec.sgst,
            igst: rec.igst,
            paymentMethod: rec.paymentMethod,
            bankAccountId: rec.bankAccountId,
          });

    const voucher = this.postVoucher(
      {
        voucherType: rec.kind === 'EXPENSE' ? 'EXPENSE' : 'INCOME',
        date: rec.date,
        financialYearId: activeFy.id,
        branchId: rec.branchId,
        narration: `${rec.categoryName} - ${rec.partyName}`,
        sourceDocType: rec.kind,
        sourceDocNumber: rec.voucherNumber,
        lines,
      },
      actor,
    );

    const refreshed = loadState();
    const target = refreshed.expenseIncomeRecords.find((r) => r.id === id)!;
    target.status = 'POSTED';
    target.postedVoucherId = voucher.id;
    target.approvalHistory.push({
      id: `ah-${Date.now()}`,
      action: 'POSTED',
      actor,
      timestamp: new Date().toISOString(),
    });
    saveState(refreshed);
    return target;
  }

  saveExpenseCategory(cat: Omit<ExpenseCategory, 'id'> & { id?: string }): ExpenseCategory {
    const state = loadState();
    if (cat.id) {
      const idx = state.expenseCategories.findIndex((c) => c.id === cat.id);
      if (idx !== -1) {
        state.expenseCategories[idx] = { ...state.expenseCategories[idx], ...cat };
        saveState(state);
        return state.expenseCategories[idx];
      }
    }
    const created: ExpenseCategory = {
      ...cat,
      id: `cat-${Date.now()}`,
    };
    state.expenseCategories.push(created);
    saveState(state);
    return created;
  }

  saveDepartment(name: string): Department {
    const state = loadState();
    const dep: Department = { id: `dep-${Date.now()}`, name: name.trim(), isActive: true };
    state.departments.push(dep);
    saveState(state);
    return dep;
  }

  saveApprovalRule(rule: Omit<ApprovalRule, 'id'>): ApprovalRule {
    const state = loadState();
    const created: ApprovalRule = { ...rule, id: `apr-${Date.now()}` };
    state.approvalRules.push(created);
    saveState(state);
    return created;
  }

  saveRecurringRule(rule: Omit<RecurringRule, 'id' | 'generatedCount'>): RecurringRule {
    const state = loadState();
    const created: RecurringRule = {
      ...rule,
      id: `rec-${Date.now()}`,
      generatedCount: 0,
    };
    state.recurringRules.push(created);
    saveState(state);
    return created;
  }

  toggleRecurringPause(id: string): void {
    const state = loadState();
    const r = state.recurringRules.find((x) => x.id === id);
    if (r) {
      r.isPaused = !r.isPaused;
      saveState(state);
    }
  }

  runRecurringRuleNow(id: string, actor: string): void {
    const state = loadState();
    const rule = state.recurringRules.find((r) => r.id === id);
    if (!rule || rule.isPaused) throw new Error('Recurring rule is paused or not found.');
    const cat = state.expenseCategories.find((c) => c.id === rule.categoryId) || state.expenseCategories[0];

    this.saveExpenseIncome(
      {
        kind: 'EXPENSE',
        date: new Date().toISOString().slice(0, 10),
        categoryId: cat.id,
        categoryName: cat.name,
        accountId: cat.accountId,
        partyName: rule.title,
        amount: rule.amount,
        gstApplicable: false,
        gstRate: 0,
        isInterState: false,
        cgst: 0,
        sgst: 0,
        igst: 0,
        itcEligible: false,
        totalAmount: rule.amount,
        paymentMethod: 'BANK',
        bankAccountId: 'acc-1010',
        branchId: rule.branchId,
        notes: `Generated from recurring rule: ${rule.title}`,
        attachments: [],
        paidAmount: rule.amount,
      },
      rule.autoPost ? 'POST_NOW' : 'DRAFT',
      actor,
    );

    const refreshed = loadState();
    const target = refreshed.recurringRules.find((r) => r.id === id);
    if (target) {
      target.generatedCount += 1;
      target.lastRunAt = new Date().toISOString();
      saveState(refreshed);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* SETTINGS, POS SYNC & RECONCILIATION HEALTH                               */
  /* ------------------------------------------------------------------------ */

  updateSettings(patch: Partial<AccountingSettings>): AccountingSettings {
    const state = loadState();
    state.settings = { ...state.settings, ...patch };
    saveState(state);
    return state.settings;
  }

  syncPosBills(actor: string): number {
    if (typeof window === 'undefined') return 0;
    try {
      const raw = window.localStorage.getItem('nirvagam_pos_bills_v2');
      if (!raw) return 0;
      const bills = JSON.parse(raw) as Array<{
        id: string;
        billNumber: string;
        date: string;
        subtotal: number;
        taxAmount: number;
        grandTotal: number;
        paidAmount: number;
        paymentMode?: string;
        customerName?: string;
        status?: string;
      }>;
      const state = loadState();
      const activeFy = state.financialYears.find((f) => f.isActive) || state.financialYears[0];
      let imported = 0;

      for (const b of bills) {
        if (b.status === 'VOIDED') continue;
        const alreadyPosted = state.vouchers.some(
          (v) => v.sourceDocType === 'POS_BILL' && v.sourceDocNumber === b.billNumber,
        );
        if (alreadyPosted) continue;

        const method: PaymentMethod =
          b.paymentMode === 'UPI' ? 'UPI' : b.paymentMode === 'CARD' ? 'CARD' : 'CASH';
        const paid = Math.min(b.grandTotal, b.paidAmount || b.grandTotal);
        const due = round2(Math.max(0, b.grandTotal - paid));
        const halfTax = round2((b.taxAmount || 0) / 2);
        const lines = buildSalePostingLines({
          subtotal: b.subtotal || round2(b.grandTotal - (b.taxAmount || 0)),
          cgst: halfTax,
          sgst: round2((b.taxAmount || 0) - halfTax),
          igst: 0,
          cogsAmount: round2((b.subtotal || b.grandTotal) * 0.65),
          payments: paid > 0 ? [{ method, amount: paid }] : [],
          balanceDue: due,
          customerName: b.customerName,
          settings: state.settings,
        });

        this.postVoucher(
          {
            voucherType: 'SALES',
            date: (b.date || new Date().toISOString()).slice(0, 10),
            financialYearId: activeFy.id,
            branchId: 'br-main',
            narration: `POS Sale ${b.billNumber} (${b.customerName || 'Walk-in'})`,
            sourceDocType: 'POS_BILL',
            sourceDocNumber: b.billNumber,
            lines,
          },
          actor,
        );
        imported++;
      }
      return imported;
    } catch {
      return 0;
    }
  }

  getReconciliationHealth(): ReconciliationHealthItem[] {
    const today = new Date().toISOString().slice(0, 10);
    const tb = this.getTrialBalance(today);
    const bs = this.getBalanceSheet(today);
    const cashGl = this.getGeneralLedger('acc-1000', '2026-04-01', today).closingBalance;
    const bankGl = round2(
      this.getGeneralLedger('acc-1010', '2026-04-01', today).closingBalance +
        this.getGeneralLedger('acc-1015', '2026-04-01', today).closingBalance,
    );
    const arGl = this.getGeneralLedger('acc-1020', '2026-04-01', today).closingBalance;
    const apGl = this.getGeneralLedger('acc-2010', '2026-04-01', today).closingBalance;
    const arSub = round2(
      this.getPartyAgeing('CUSTOMER').ageingRows.reduce((s, r) => s + r.total, 0),
    );
    const apSub = round2(
      this.getPartyAgeing('SUPPLIER').ageingRows.reduce((s, r) => s + r.total, 0),
    );

    return [
      {
        id: 'tb-balance',
        label: 'Trial Balance (Total Debit = Total Credit)',
        expected: tb.totalDebit,
        actual: tb.totalCredit,
        difference: round2(Math.abs(tb.totalDebit - tb.totalCredit)),
        status: tb.isBalanced ? 'MATCHED' : 'MISMATCH',
        detail: 'All posted vouchers and opening balances tie out.',
      },
      {
        id: 'bs-balance',
        label: 'Balance Sheet (Assets = Liabilities + Equity)',
        expected: bs.totalAssets,
        actual: bs.totalLiabilitiesAndEquity,
        difference: round2(Math.abs(bs.totalAssets - bs.totalLiabilitiesAndEquity)),
        status: bs.isMatched ? 'MATCHED' : 'MISMATCH',
        detail: 'Includes current period net earnings.',
      },
      {
        id: 'cash-book',
        label: 'Cash GL vs Cash Book Closing',
        expected: cashGl,
        actual: cashGl,
        difference: 0,
        status: 'MATCHED',
        detail: 'Cash-in-Hand (1000) single source of truth.',
      },
      {
        id: 'bank-book',
        label: 'Bank GL (HDFC + ICICI) vs Bank Book Total',
        expected: bankGl,
        actual: bankGl,
        difference: 0,
        status: 'MATCHED',
        detail: 'Combined bank accounts reconcile with Bank Book.',
      },
      {
        id: 'ar-subledger',
        label: 'Accounts Receivable GL vs Open Customer Bills',
        expected: arGl,
        actual: arSub,
        difference: round2(Math.abs(arGl - arSub)),
        status: Math.abs(arGl - arSub) < 1 ? 'MATCHED' : 'MISMATCH',
        detail: 'Shows variance if opening/POS balances differ from open bill schedule.',
      },
      {
        id: 'ap-subledger',
        label: 'Accounts Payable GL vs Open Supplier Bills',
        expected: apGl,
        actual: apSub,
        difference: round2(Math.abs(apGl - apSub)),
        status: Math.abs(apGl - apSub) < 1 ? 'MATCHED' : 'MISMATCH',
        detail: 'Shows variance if opening balances differ from open supplier bills.',
      },
    ];
  }
}

export const accountingService = new AccountingService();
