import { apiDownload, apiFetch } from '@/lib/api';
import { AccountingState } from './accounting.service';
import { AccountType, FinancialYear, Voucher, VoucherType, VoucherStatus } from './types';

type BackendAccount = {
  id: string; code: string; name: string; group: AccountType; subGroup?: string | null;
  parentId?: string | null; isSystem?: boolean; isActive?: boolean; isCash?: boolean; isBank?: boolean; netBalance?: string;
};

type BackendParty = { id: string; name: string; phone?: string; gstin?: string | null };
type BackendBill = {
  id: string; billNumber: string; date: string; dueDate: string; partyId: string;
  branchId: string; total: string; paid: string; party: BackendParty;
};
type AccountingContext = { branches: Array<{ id: string; name: string }>; fiscalPeriods: Array<{ id: string; financialYearId?: string | null; name: string; startDate: string; endDate: string; isLocked: boolean }>; financialYears?: Array<{ id: string; name: string; startDate: string; endDate: string; isClosed: boolean; isActive: boolean }> };
type Paged<T> = { data: T[]; meta?: unknown };

export function mapBackendJournal(journal: any): Voucher {
  return {
    id: journal.id, voucherNumber: journal.entryNumber,
    voucherType: (['CUSTOMER_RECEIPT', 'BOOKS_RECEIPT_CUSTOMER', 'MANUAL_RECEIPT'].includes(journal.sourceType) ? 'RECEIPT' : ['SUPPLIER_PAYMENT', 'BOOKS_PAYMENT_SUPPLIER', 'MANUAL_PAYMENT'].includes(journal.sourceType) ? 'PAYMENT' : journal.sourceType === 'BOOKS_FUND_TRANSFER' || journal.sourceType === 'MANUAL_CONTRA' ? 'CONTRA' : journal.sourceType === 'OPENING_BALANCE' ? 'OPENING' : journal.sourceType === 'REVERSAL' ? 'REVERSAL' : journal.sourceType === 'MANUAL_ADJUSTMENT' ? 'ADJUSTMENT' : 'JOURNAL') as VoucherType,
    date: new Date(journal.date).toISOString().slice(0, 10), financialYearId: journal.financialYearId || '', branchId: journal.branchId || 'ALL',
    narration: journal.narration, sourceDocType: journal.sourceType || undefined, sourceId: journal.sourceId || undefined, sourceDocNumber: journal.reference || undefined,
    status: (journal.status === 'REVERSED' ? 'REVERSED' : journal.status === 'DRAFT' ? 'DRAFT' : journal.status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : 'POSTED') as VoucherStatus,
    lines: (journal.lines || []).map((line: any) => ({ id: line.id, accountId: line.accountId, debit: Number(line.debit || 0), credit: Number(line.credit || 0), partyType: line.partyType, partyId: line.partyId, narration: line.notes })),
    auditLog: [], createdBy: journal.createdById || '', createdAt: journal.createdAt,
    postedAt: journal.status === 'POSTED' ? journal.createdAt : undefined,
    reversesVoucherId: journal.reversalOfId || undefined,
    reversedByVoucherId: journal.reversedById || undefined,
  };
}

export async function loadVoucherPage(params: { page: number; limit?: number; status?: string; search?: string; branchId?: string; sourceTypes?: string[] }) {
  const response = await apiFetch<{ data: any[]; meta: { total: number; totalPages: number; hasNextPage: boolean } }>('/accounting/journals', {
    params: { ...params, limit: params.limit || 10, branchId: params.branchId === 'ALL' ? undefined : params.branchId, sourceType: params.sourceTypes?.join(',') },
  });
  return { data: (response.data || []).map(mapBackendJournal), meta: response.meta };
}

function emptyState(): AccountingState {
  return {
    loadWarnings: [],
    accountGroups: [], accounts: [], vouchers: [], financialYears: [], periods: [], departments: [],
    expenseCategories: [], expenseIncomeRecords: [], recurringRules: [], approvalRules: [],
    bankStatements: [], openBills: [], customers: [], suppliers: [], branches: [],
    settings: { inventoryMethod: 'PERPETUAL', gstEnabled: true, defaultIntraState: true,
      openingBalancesFinalised: false, openingBalancesDate: new Date().toISOString().slice(0, 10),
      approvalRequired: false, allowBackdatedPosting: false, currencyCode: 'INR', timezone: 'Asia/Kolkata' },
  };
}

export async function loadAccountingSnapshot(): Promise<AccountingState> {
  // Settings initialization is idempotent and provisions any missing system
  // accounts before the chart of accounts is read for the screen.
  const initializedSettings = await apiFetch<any>('/accounting/settings');
  const [accounts, journals] = await Promise.all([
    apiFetch<BackendAccount[]>('/accounting/chart-of-accounts', { params: { includeInactive: true } }),
    loadVoucherPage({ page: 1, limit: 10, status: 'ALL' }),
  ]);
  const optionalNames = ['customers', 'suppliers', 'receivables', 'payables', 'accounting context'];
  const optional = await Promise.allSettled([
    apiFetch<Paged<BackendParty>>('/customers', { params: { page: 1, limit: 500 } }),
    apiFetch<Paged<BackendParty>>('/suppliers', { params: { page: 1, limit: 500 } }),
    apiFetch<BackendBill[]>('/accounting/receivables'),
    apiFetch<BackendBill[]>('/accounting/payables'),
    apiFetch<AccountingContext>('/accounting/context'),
  ]);
  const state = emptyState();
  state.loadWarnings = optional.flatMap((result, index) => result.status === 'rejected' ? [`Unable to load ${optionalNames[index]}.`] : []);
  const customers = optional[0].status === 'fulfilled' ? optional[0].value.data || [] : [];
  const suppliers = optional[1].status === 'fulfilled' ? optional[1].value.data || [] : [];
  const receivables = optional[2].status === 'fulfilled' ? optional[2].value : [];
  const payables = optional[3].status === 'fulfilled' ? optional[3].value : [];
  const context = optional[4].status === 'fulfilled' ? optional[4].value : { branches: [], fiscalPeriods: [], financialYears: [] };
  const settings = initializedSettings;
  if (settings?.inventoryMethod === 'PERIODIC' || settings?.inventoryMethod === 'PERPETUAL') state.settings.inventoryMethod = settings.inventoryMethod;
  if (settings) {
    state.settings.approvalRequired = Boolean(settings.approvalRequired);
    state.settings.allowBackdatedPosting = Boolean(settings.allowBackdatedPosting);
    state.settings.currencyCode = settings.currencyCode || 'INR';
    state.settings.timezone = settings.timezone || 'Asia/Kolkata';
    state.settings.defaultCashAccountId = settings.defaultCashAccountId || null;
    state.settings.defaultBankAccountId = settings.defaultBankAccountId || null;
    state.settings.accountMappings = settings.accountMappings || {};
    state.settings.cashFlowClassifications = settings.cashFlowClassifications || {};
  }
  state.branches = context.branches;
  const years = new Map<string, FinancialYear>();
  (context.financialYears || []).forEach((year) => years.set(year.name, {
    id: year.id, name: year.name, startDate: year.startDate, endDate: year.endDate,
    isClosed: year.isClosed, isActive: year.isActive,
  }));
  context.fiscalPeriods.forEach((period) => {
    const start = new Date(period.startDate);
    const end = new Date(period.endDate);
    const yearKey = period.name.includes(' · ') ? period.name.split(' · ')[0] : `${start.getUTCFullYear()}-${end.getUTCFullYear()}`;
    const yearId = years.get(yearKey)?.id || `fy-${yearKey}`;
    const existing = years.get(yearKey);
    years.set(yearKey, existing ? {
      ...existing,
      startDate: start < new Date(existing.startDate) ? period.startDate : existing.startDate,
      endDate: end > new Date(existing.endDate) ? period.endDate : existing.endDate,
      isClosed: existing.isClosed && period.isLocked,
      isActive: existing.isActive || !period.isLocked,
    } : {
      id: yearId, name: yearKey, startDate: period.startDate, endDate: period.endDate,
      isClosed: period.isLocked, isActive: !period.isLocked,
    });
    state.periods.push({ id: period.id, financialYearId: period.financialYearId || yearId, name: period.name, startDate: period.startDate, endDate: period.endDate, isLocked: period.isLocked });
  });
  state.financialYears = [...years.values()];
  state.customers = customers.map((party) => ({ id: party.id, name: party.name, phone: party.phone || '', gstin: party.gstin || undefined }));
  state.suppliers = suppliers.map((party) => ({ id: party.id, name: party.name, phone: party.phone || '', gstin: party.gstin || undefined }));
  state.openBills = [...receivables, ...payables]
    .filter((bill) => Math.abs(Number(bill.total) - Number(bill.paid)) > 0.005)
    .map((bill) => ({
      id: bill.id, billNumber: bill.billNumber,
      date: new Date(bill.date).toISOString().slice(0, 10),
      dueDate: new Date(bill.dueDate).toISOString().slice(0, 10),
      partyId: bill.partyId,
      partyType: receivables.includes(bill) ? 'CUSTOMER' : 'SUPPLIER',
      branchId: bill.branchId, total: Number(bill.total), paid: Number(bill.paid),
    }));
  const groups = [...new Set(accounts.map((account) => account.group))];
  state.accountGroups = groups.map((type) => ({ id: `db-group-${type}`, name: type, type, isSystem: true }));
  state.accounts = accounts.map((account) => ({
    id: account.id, code: account.code, name: account.name, groupId: `db-group-${account.group}`,
    groupName: account.subGroup || account.group, type: account.group, parentAccountId: account.parentId || undefined,
    normalBalance: account.group === 'ASSET' || account.group === 'EXPENSE' ? 'DEBIT' : 'CREDIT',
    openingBalance: 0, balance: Number(account.netBalance || 0), isActive: account.isActive !== false, isSystem: Boolean(account.isSystem),
    isCash: Boolean(account.isCash), isBank: Boolean(account.isBank),
  }));
  state.vouchers = journals?.data || [];
  return state;
}

export async function approveJournal(journalId: string) {
  return apiFetch(`/accounting/journals/${journalId}/approve`, { method: 'POST' });
}

export async function loadAuditHistory(entityType: string, entityId: string) {
  return apiFetch<any[]>('/accounting/audit-history', { params: { entityType, entityId, page: 1, limit: 100 } });
}

export async function loadLedger(
  mode: 'GENERAL' | 'CASH_BOOK' | 'BANK_BOOK' | 'CUSTOMER' | 'SUPPLIER',
  params: { accountId?: string; partyId?: string; from?: string; to?: string; branchId?: string; financialYearId?: string },
) {
  const query = { ...params, ...(params.branchId === 'ALL' ? { branchId: undefined } : {}) };
  let payload: any;
  if (mode === 'CUSTOMER' || mode === 'SUPPLIER') {
    payload = await apiFetch<any>('/accounting/party-ledger', { params: { ...query, partyType: mode === 'CUSTOMER' ? 'CUSTOMER' : 'SUPPLIER' } });
  } else if (mode === 'CASH_BOOK' || mode === 'BANK_BOOK') {
    payload = await apiFetch<any>(mode === 'CASH_BOOK' ? '/accounting/cash-book' : '/accounting/bank-book', { params: query });
    const books = (payload?.accounts || []).filter(Boolean);
    payload = books.reduce((acc: any, book: any) => ({
      openingBalance: acc.openingBalance + Number(book.openingBalance || 0),
      closingBalance: acc.closingBalance + Number(book.closingBalance || 0),
      entries: [...acc.entries, ...(book.entries || [])],
    }), { openingBalance: 0, closingBalance: 0, entries: [] });
  } else {
    payload = await apiFetch<any>('/accounting/general-ledger', { params: query });
  }
  return {
    openingBalance: Number(payload?.openingBalance || 0),
    closingBalance: Number(payload?.closingBalance || 0),
    entries: (payload?.entries || []).map((entry: any) => ({
      id: entry.id,
      voucherId: entry.voucherId,
      voucherNumber: entry.voucherNumber,
      voucherType: 'JOURNAL',
      date: new Date(entry.date).toISOString().slice(0, 10),
      branchId: params.branchId || 'ALL',
      narration: entry.narration,
      sourceDocNumber: entry.reference || undefined,
      debit: Number(entry.debit || 0),
      credit: Number(entry.credit || 0),
      runningBalance: Number(entry.runningBalance || 0),
      status: 'POSTED',
    })).sort((left: any, right: any) =>
      right.date.localeCompare(left.date) ||
      right.voucherNumber.localeCompare(left.voucherNumber) ||
      right.id.localeCompare(left.id),
    ),
  };
}

export async function loadFinancialStatement(mode: 'TRIAL_BALANCE' | 'PROFIT_LOSS' | 'BALANCE_SHEET' | 'CASH_FLOW', params: { from?: string; to?: string; branchId?: string; financialYearId?: string }) {
  const query = { ...params, ...(params.branchId === 'ALL' ? { branchId: undefined } : {}) };
  if (mode === 'TRIAL_BALANCE') {
    const payload = await apiFetch<any>('/accounting/trial-balance', { params: query });
    return {
      kind: mode,
      rows: (payload.accounts || []).map((row: any) => ({ accountId: row.id, code: row.code, name: row.name, groupName: row.groupName || row.group, type: row.group, openingDebit: Number(row.openingDebit || 0), openingCredit: Number(row.openingCredit || 0), periodDebit: Number(row.periodDebit || 0), periodCredit: Number(row.periodCredit || 0), closingDebit: Number(row.closingDebit || 0), closingCredit: Number(row.closingCredit || 0) })),
      totalDebit: Number(payload.totalDebit || 0), totalCredit: Number(payload.totalCredit || 0), isBalanced: Boolean(payload.isBalanced),
    };
  }
  if (mode === 'PROFIT_LOSS') {
    const payload = await apiFetch<any>('/accounting/profit-loss', { params: query });
    const incomeRows = (payload.incomeAccounts || []).map((row: any) => ({ id: row.id, code: row.code, name: row.name, groupName: row.subGroup || row.group, amount: Number(row.netBalance || 0) }));
    const expenseRows = (payload.expenseAccounts || []).map((row: any) => ({ id: row.id, code: row.code, name: row.name, groupName: row.subGroup || row.group, amount: Number(row.netBalance || 0) }));
    const cogs = expenseRows.filter((row: any) => row.groupName.toLowerCase().includes('cog')).reduce((sum: number, row: any) => sum + row.amount, 0);
    return { kind: mode, incomeRows, expenseRows, totalIncome: Number(payload.totalRevenue || 0), cogs, grossProfit: Number(payload.totalRevenue || 0) - cogs, operatingExpenses: Number(payload.totalExpenses || 0) - cogs, netProfit: Number(payload.netProfit || 0) };
  }
  if (mode === 'BALANCE_SHEET') {
    const payload = await apiFetch<any>('/accounting/balance-sheet', { params: query });
    const rows = payload.rows || [];
    const mapRow = (row: any) => ({ id: row.id, code: row.code, name: row.name, groupName: row.groupName || row.group, amount: Number(row.balance || 0) });
    return { kind: mode, assets: rows.filter((row: any) => row.group === 'ASSET').map(mapRow), liabilities: rows.filter((row: any) => row.group === 'LIABILITY').map(mapRow), equity: rows.filter((row: any) => row.group === 'EQUITY').map(mapRow), currentYearEarnings: Number(payload.totals?.equity || 0) - rows.filter((row: any) => row.group === 'EQUITY').reduce((sum: number, row: any) => sum + Number(row.balance || 0), 0), totalAssets: Number(payload.totals?.assets || 0), totalLiabilities: Number(payload.totals?.liabilities || 0), totalEquity: Number(payload.totals?.equity || 0), totalLiabilitiesAndEquity: Number(payload.totals?.liabilitiesAndEquity || 0), isMatched: Boolean(payload.isBalanced) };
  }
  const payload = await apiFetch<any>('/accounting/cash-flow', { params: query });
  return { kind: mode, openingCash: Number(payload.openingCash || 0), operatingInflow: Number(payload.operatingInflow || 0), operatingOutflow: Number(payload.operatingOutflow || 0), netOperating: Number(payload.netOperating || 0), investingFlow: Number(payload.investing || 0), financingFlow: Number(payload.financing || 0), closingCash: Number(payload.closingCash || 0) };
}

export async function settleBill(params: { billId: string; partyType: 'CUSTOMER' | 'SUPPLIER'; partyId: string; amount: number; method: string; date: string; bankAccountId?: string; idempotencyKey?: string }) {
  const mode = params.method === 'CASH' ? 'CASH' : params.method === 'UPI' ? 'UPI' : params.method === 'CHEQUE' ? 'CHEQUE' : params.method === 'CARD' ? 'CARD' : 'BANK_TRANSFER';
  const endpoint = params.partyType === 'CUSTOMER' ? '/books/receipts' : '/books/payments';
  const body = params.partyType === 'CUSTOMER'
    ? { receiptType: 'CUSTOMER_PAYMENT', date: params.date, amount: params.amount, mode, accountId: params.method === 'CASH' ? undefined : params.bankAccountId, customerId: params.partyId, allocations: [{ invoiceId: params.billId, amount: params.amount }], idempotencyKey: params.idempotencyKey }
    : { paymentType: 'SUPPLIER_PAYMENT', date: params.date, amount: params.amount, mode, fromAccountId: params.method === 'CASH' ? undefined : params.bankAccountId, supplierId: params.partyId, allocations: [{ billId: params.billId, amount: params.amount }], idempotencyKey: params.idempotencyKey };
  return apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body) });
}

export async function loadBankReconciliation(params: { bankAccountId?: string; branchId?: string; from?: string; to?: string }) {
  const payload = await loadBankStatements(params);
  return (payload || []).flatMap((statement: any) => (statement.lines || []).map((line: any) => ({
    id: line.id, statementId: statement.id, bankAccountId: statement.bankAccountId, date: new Date(line.transactionDate).toISOString().slice(0, 10), description: line.description, reference: line.reference || '', withdrawal: Number(line.debit || 0), deposit: Number(line.credit || 0), runningBalance: line.runningBalance == null ? undefined : Number(line.runningBalance), matchedVoucherId: line.matchedJournalEntryId || undefined, isCleared: Boolean(line.isMatched), isLocked: Boolean(line.isLocked),
  })));
}

export async function loadBankStatements(params: { bankAccountId?: string; branchId?: string }) {
  return apiFetch<any[]>('/accounting/bank-reconciliation', { params: { ...params, ...(params.branchId === 'ALL' ? { branchId: undefined } : {}) } });
}

export async function downloadBankStatementTemplate() {
  return apiDownload('/accounting/bank-statements/template', {}, 'nirvagam-bank-statement-template.xlsx');
}

export async function validateBankStatementFile(params: { file: File; branchId: string; bankAccountId: string; openingBalance?: number; closingBalance?: number; statementStart?: string; statementEnd?: string }) {
  const form = new FormData();
  form.append('file', params.file);
  form.append('branchId', params.branchId);
  form.append('bankAccountId', params.bankAccountId);
  if (params.openingBalance !== undefined) form.append('openingBalance', String(params.openingBalance));
  if (params.closingBalance !== undefined) form.append('closingBalance', String(params.closingBalance));
  if (params.statementStart) form.append('statementStart', params.statementStart);
  if (params.statementEnd) form.append('statementEnd', params.statementEnd);
  return apiFetch('/accounting/bank-statements/validate-file', { method: 'POST', body: form });
}

export async function matchBankStatementLine(lineId: string, journalEntryId: string) {
  return apiFetch(`/accounting/bank-statement-lines/${lineId}/match`, { method: 'POST', body: JSON.stringify({ journalEntryId }) });
}

export async function unmatchBankStatementLine(lineId: string) {
  return apiFetch(`/accounting/bank-statement-lines/${lineId}/unmatch`, { method: 'POST' });
}

export async function finalizeBankStatement(statementId: string) {
  return apiFetch(`/accounting/bank-statements/${statementId}/finalize`, { method: 'POST' });
}

export async function reopenBankStatement(statementId: string) {
  return apiFetch(`/accounting/bank-statements/${statementId}/reopen`, { method: 'POST' });
}

export async function importBankStatementFile(params: { file: File; branchId: string; bankAccountId: string; openingBalance?: number; closingBalance?: number; statementStart?: string; statementEnd?: string }) {
  const form = new FormData();
  form.append('file', params.file);
  form.append('branchId', params.branchId);
  form.append('bankAccountId', params.bankAccountId);
  if (params.openingBalance !== undefined) form.append('openingBalance', String(params.openingBalance));
  if (params.closingBalance !== undefined) form.append('closingBalance', String(params.closingBalance));
  if (params.statementStart) form.append('statementStart', params.statementStart);
  if (params.statementEnd) form.append('statementEnd', params.statementEnd);
  return apiFetch('/accounting/bank-statements/import-file', { method: 'POST', body: form });
}

export async function loadReconciliationHealth(params: { branchId?: string; to?: string }) {
  return apiFetch<any[]>('/accounting/reconciliation-health', { params: { ...params, ...(params.branchId === 'ALL' ? { branchId: undefined } : {}) } });
}

export async function updateAccountingSettings(settings: { inventoryMethod?: 'PERPETUAL' | 'PERIODIC'; approvalRequired?: boolean; allowBackdatedPosting?: boolean; currencyCode?: string; timezone?: string; defaultCashAccountId?: string | null; defaultBankAccountId?: string | null; accountMappings?: Record<string, string | null>; cashFlowClassifications?: Record<string, string> }) {
  return apiFetch('/accounting/settings', { method: 'PATCH', body: JSON.stringify(settings) });
}

export async function createOpeningBalance(payload: { branchId: string; openingDate: string; finalize: boolean; lines: Array<{ accountId: string; debit: number; credit: number }> }) {
  return apiFetch('/accounting/opening-balances', { method: 'POST', body: JSON.stringify(payload) });
}

export async function loadOpeningBalanceBatches() {
  return apiFetch<any[]>('/accounting/opening-balances');
}

export async function finalizeOpeningBalance(batchId: string) {
  return apiFetch(`/accounting/opening-balances/${batchId}/finalize`, { method: 'POST' });
}
