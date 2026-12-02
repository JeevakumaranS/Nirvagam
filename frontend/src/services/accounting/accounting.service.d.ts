import { Account, AccountGroup, AccountingPeriod, AccountingRole, AccountingSettings, AccountType, ApprovalRule, BankStatementLine, Department, ExpenseCategory, ExpenseIncomeRecord, FinancialYear, JournalLine, OpenBillRecord, PartySummary, PaymentMethod, RecurringRule, Voucher, VoucherType } from './types';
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
    branches: Array<{
        id: string;
        name: string;
    }>;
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
export type RolePermissionAction = 'VIEW_REPORTS' | 'CREATE_DRAFT' | 'POST_VOUCHER' | 'REVERSE_VOUCHER' | 'APPROVE_EXPENSE' | 'MANAGE_COA' | 'LOCK_PERIOD' | 'EDIT_SETTINGS' | 'BANK_RECONCILE' | 'MANAGE_OPENING';
export declare function canPerform(role: AccountingRole, action: RolePermissionAction): boolean;
declare class AccountingService {
    replaceState(state: AccountingState): AccountingState;
    getState(): AccountingState;
    createAccountGroup(name: string, type: AccountType): AccountGroup;
    createAccount(input: {
        code: string;
        name: string;
        groupId: string;
        parentAccountId?: string;
        openingBalance?: number;
        isBank?: boolean;
        isCash?: boolean;
    }): Account;
    updateAccount(id: string, patch: {
        name?: string;
        groupId?: string;
        parentAccountId?: string;
    }): Account;
    toggleAccountActive(id: string): Account;
    deleteAccount(id: string): void;
    saveDraftVoucher(input: VoucherDraftInput, actor: string): Voucher;
    deleteDraftVoucher(id: string): void;
    postVoucher(input: VoucherDraftInput, actor: string): Voucher;
    reverseVoucher(id: string, actor: string, reason: string): {
        reversal: Voucher;
        original: Voucher;
    };
    saveOpeningBalances(updates: Array<{
        accountId: string;
        openingBalance: number;
    }>, asOfDate: string, finalise: boolean): {
        totalDebit: number;
        totalCredit: number;
        equityOffset: number;
    };
    createFinancialYear(name: string, startDate: string, endDate: string): FinancialYear;
    togglePeriodLock(periodId: string): AccountingPeriod;
    closeFinancialYear(fyId: string): FinancialYear;
    private getPostedVouchers;
    getAccountOpeningAsOf(accountId: string, beforeDate: string, branchId?: string): number;
    getGeneralLedger(accountId: string, fromDate: string, toDate: string, branchId?: string): {
        account: Account | undefined;
        openingBalance: number;
        entries: LedgerEntryRow[];
        closingBalance: number;
    };
    getPartyLedger(partyType: 'CUSTOMER' | 'SUPPLIER', partyId: string, fromDate: string, toDate: string, branchId?: string): {
        entries: LedgerEntryRow[];
        totalDebit: number;
        totalCredit: number;
        closingBalance: number;
    };
    getTrialBalance(asOfDate?: string, branchId?: string): {
        rows: TrialBalanceRow[];
        totalDebit: number;
        totalCredit: number;
        isBalanced: boolean;
    };
    getProfitAndLoss(fromDate: string, toDate: string, branchId?: string): {
        incomeRows: {
            id: string;
            code: string;
            name: string;
            groupName: string;
            amount: number;
        }[];
        expenseRows: {
            id: string;
            code: string;
            name: string;
            groupName: string;
            amount: number;
        }[];
        totalIncome: number;
        cogs: number;
        grossProfit: number;
        operatingExpenses: number;
        netProfit: number;
    };
    getBalanceSheet(asOfDate: string, branchId?: string): {
        assets: {
            amount: number;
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
        }[];
        liabilities: {
            amount: number;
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
        }[];
        equity: {
            amount: number;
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
        }[];
        currentYearEarnings: number;
        totalAssets: number;
        totalLiabilities: number;
        totalEquity: number;
        totalLiabilitiesAndEquity: number;
        isMatched: boolean;
    };
    getCashFlowStatement(fromDate: string, toDate: string, branchId?: string): {
        openingCash: number;
        operatingInflow: number;
        operatingOutflow: number;
        netOperating: number;
        investingFlow: number;
        financingFlow: number;
        netChange: number;
        closingCash: number;
    };
    getPartyAgeing(partyType: 'CUSTOMER' | 'SUPPLIER', branchId?: string): {
        ageingRows: AgeingRow[];
        openBills: OpenBillRecord[];
    };
    recordBillSettlement(params: {
        billId: string;
        amount: number;
        method: PaymentMethod;
        bankAccountId?: string;
        date: string;
        branchId: string;
        actor: string;
    }): Voucher;
    importBankStatementLines(bankAccountId: string, rows: Array<{
        date: string;
        description: string;
        reference: string;
        withdrawal: number;
        deposit: number;
    }>): void;
    matchBankStatementLine(statementLineId: string, voucherId: string): void;
    unmatchBankStatementLine(statementLineId: string): void;
    lockReconciledStatements(bankAccountId: string, upToDate: string): number;
    findDuplicateExpense(partyName: string, date: string, totalAmount: number, excludeId?: string): ExpenseIncomeRecord | undefined;
    saveExpenseIncome(input: Omit<ExpenseIncomeRecord, 'id' | 'voucherNumber' | 'status' | 'approvalHistory' | 'createdAt' | 'createdBy'>, action: 'DRAFT' | 'SUBMIT' | 'POST_NOW', actor: string): ExpenseIncomeRecord;
    approveOrRejectExpense(id: string, decision: 'APPROVED' | 'REJECTED', actor: string, comment?: string): ExpenseIncomeRecord;
    postApprovedExpenseIncome(id: string, actor: string): ExpenseIncomeRecord;
    saveExpenseCategory(cat: Omit<ExpenseCategory, 'id'> & {
        id?: string;
    }): ExpenseCategory;
    saveDepartment(name: string): Department;
    saveApprovalRule(rule: Omit<ApprovalRule, 'id'>): ApprovalRule;
    saveRecurringRule(rule: Omit<RecurringRule, 'id' | 'generatedCount'>): RecurringRule;
    toggleRecurringPause(id: string): void;
    runRecurringRuleNow(id: string, actor: string): void;
    updateSettings(patch: Partial<AccountingSettings>): AccountingSettings;
    syncPosBills(actor: string): number;
    getReconciliationHealth(): ReconciliationHealthItem[];
}
export declare const accountingService: AccountingService;
export {};
