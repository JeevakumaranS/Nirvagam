import { Account, AccountingPeriod, AccountingSettings, FinancialYear, JournalLine, PaymentMethod, Voucher, VoucherType } from './types';
export declare function round2(n: number): number;
export interface PostingValidationResult {
    valid: boolean;
    totalDebit: number;
    totalCredit: number;
    difference: number;
    errors: string[];
}
export declare function validateVoucherLines(lines: JournalLine[], accounts: Account[]): PostingValidationResult;
export declare function validatePeriodAndMeta(params: {
    date: string;
    branchId: string;
    financialYearId: string;
    financialYears: FinancialYear[];
    periods: AccountingPeriod[];
}): string[];
export declare function generateVoucherNumber(type: VoucherType, fyName: string, existingVouchers: Voucher[]): string;
export declare function createReversalVoucher(original: Voucher, actor: string, reason: string, existingVouchers: Voucher[], fyName: string): {
    reversal: Voucher;
    updatedOriginal: Voucher;
};
export declare function buildSalePostingLines(params: {
    subtotal: number;
    cgst: number;
    sgst: number;
    igst: number;
    cogsAmount: number;
    payments: Array<{
        method: PaymentMethod;
        amount: number;
        bankAccountId?: string;
    }>;
    balanceDue: number;
    customerId?: string;
    customerName?: string;
    settings: AccountingSettings;
}): JournalLine[];
export declare function buildSalesReturnPostingLines(params: {
    subtotal: number;
    cgst: number;
    sgst: number;
    igst: number;
    cogsAmount: number;
    refundMethod: PaymentMethod;
    bankAccountId?: string;
    customerId?: string;
    customerName?: string;
    settings: AccountingSettings;
}): JournalLine[];
export declare function buildPurchasePostingLines(params: {
    baseCost: number;
    cgst: number;
    sgst: number;
    igst: number;
    itcEligible: boolean;
    reverseCharge?: boolean;
    supplierId: string;
    supplierName: string;
    settings: AccountingSettings;
}): JournalLine[];
export declare function buildExpensePostingLines(params: {
    expenseAccountId: string;
    baseAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    itcEligible: boolean;
    paymentMethod: PaymentMethod;
    bankAccountId?: string;
    departmentId?: string;
    partyName?: string;
}): JournalLine[];
export declare function buildIncomePostingLines(params: {
    incomeAccountId: string;
    baseAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    paymentMethod: PaymentMethod;
    bankAccountId?: string;
    partyName?: string;
}): JournalLine[];
