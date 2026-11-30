"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.round2 = round2;
exports.validateVoucherLines = validateVoucherLines;
exports.validatePeriodAndMeta = validatePeriodAndMeta;
exports.generateVoucherNumber = generateVoucherNumber;
exports.createReversalVoucher = createReversalVoucher;
exports.buildSalePostingLines = buildSalePostingLines;
exports.buildSalesReturnPostingLines = buildSalesReturnPostingLines;
exports.buildPurchasePostingLines = buildPurchasePostingLines;
exports.buildExpensePostingLines = buildExpensePostingLines;
exports.buildIncomePostingLines = buildIncomePostingLines;
function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
}
function validateVoucherLines(lines, accounts) {
    const errors = [];
    if (!lines || lines.length < 2) {
        errors.push('A voucher must have at least two journal lines.');
    }
    let totalDebit = 0;
    let totalCredit = 0;
    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    lines.forEach((line, idx) => {
        const rowNo = idx + 1;
        const acc = accountMap.get(line.accountId);
        if (!acc) {
            errors.push(`Line ${rowNo}: Valid account is required.`);
        }
        else if (!acc.isActive) {
            errors.push(`Line ${rowNo}: Account "${acc.code} - ${acc.name}" is inactive and cannot be used.`);
        }
        const dr = Number(line.debit || 0);
        const cr = Number(line.credit || 0);
        if (dr < 0 || cr < 0) {
            errors.push(`Line ${rowNo}: Debit and credit amounts must be positive.`);
        }
        if (dr > 0 && cr > 0) {
            errors.push(`Line ${rowNo}: A line cannot have both a debit and a credit.`);
        }
        if (dr === 0 && cr === 0) {
            errors.push(`Line ${rowNo}: Enter either a debit or a credit amount.`);
        }
        totalDebit = round2(totalDebit + dr);
        totalCredit = round2(totalCredit + cr);
    });
    const difference = round2(Math.abs(totalDebit - totalCredit));
    if (difference >= 0.01) {
        errors.push(`Entry is unbalanced: Total Debit (₹${totalDebit.toFixed(2)}) ≠ Total Credit (₹${totalCredit.toFixed(2)}). Difference: ₹${difference.toFixed(2)}.`);
    }
    return {
        valid: errors.length === 0,
        totalDebit,
        totalCredit,
        difference,
        errors,
    };
}
function validatePeriodAndMeta(params) {
    const errors = [];
    if (!params.date)
        errors.push('Accounting date is mandatory.');
    if (!params.branchId)
        errors.push('Branch is mandatory.');
    if (!params.financialYearId)
        errors.push('Financial year is mandatory.');
    const fy = params.financialYears.find((f) => f.id === params.financialYearId);
    if (fy?.isClosed) {
        errors.push(`Financial Year "${fy.name}" is closed and locked.`);
    }
    if (params.date) {
        const lockedPeriod = params.periods.find((p) => p.isLocked && params.date >= p.startDate && params.date <= p.endDate);
        if (lockedPeriod) {
            errors.push(`Accounting period "${lockedPeriod.name}" is locked. Reopen the period to post on ${params.date}.`);
        }
    }
    return errors;
}
const VOUCHER_PREFIX = {
    JOURNAL: 'JRN',
    PAYMENT: 'PAY',
    RECEIPT: 'RCP',
    CONTRA: 'CNT',
    EXPENSE: 'EXP',
    INCOME: 'INC',
    SALES: 'SAL',
    SALES_RETURN: 'SRN',
    PURCHASE: 'PUR',
    PURCHASE_RETURN: 'PRN',
    OPENING: 'OPN',
    REVERSAL: 'REV',
    ADJUSTMENT: 'ADJ',
};
function generateVoucherNumber(type, fyName, existingVouchers) {
    const fyCode = fyName.replace(/[^0-9]/g, '').slice(0, 4) || '2627';
    const prefix = `${VOUCHER_PREFIX[type]}-${fyCode}-`;
    const count = existingVouchers.filter((v) => v.voucherNumber.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}
function createReversalVoucher(original, actor, reason, existingVouchers, fyName) {
    if (original.status !== 'POSTED') {
        throw new Error('Only POSTED vouchers can be reversed.');
    }
    if (original.reversedByVoucherId) {
        throw new Error('This voucher has already been reversed.');
    }
    const now = new Date().toISOString();
    const revId = `v-rev-${Date.now()}`;
    const reversal = {
        id: revId,
        voucherNumber: generateVoucherNumber('REVERSAL', fyName, existingVouchers),
        voucherType: 'REVERSAL',
        date: now.slice(0, 10),
        financialYearId: original.financialYearId,
        branchId: original.branchId,
        narration: `Reversal of ${original.voucherNumber}: ${reason}`,
        sourceDocType: original.sourceDocType,
        sourceDocNumber: original.sourceDocNumber,
        status: 'POSTED',
        reversesVoucherId: original.id,
        createdBy: actor,
        postedBy: actor,
        createdAt: now,
        postedAt: now,
        lines: original.lines.map((l, idx) => ({
            ...l,
            id: `rl-${Date.now()}-${idx}`,
            debit: l.credit,
            credit: l.debit,
        })),
        auditLog: [
            { id: `al-${Date.now()}-1`, action: 'CREATED', actor, timestamp: now, details: reason },
            { id: `al-${Date.now()}-2`, action: 'POSTED', actor, timestamp: now },
        ],
    };
    const updatedOriginal = {
        ...original,
        status: 'REVERSED',
        reversedByVoucherId: revId,
        reversedBy: actor,
        reversedAt: now,
        auditLog: [
            ...original.auditLog,
            { id: `al-${Date.now()}-3`, action: 'REVERSED', actor, timestamp: now, details: reason },
        ],
    };
    return { reversal, updatedOriginal };
}
function settlementAccount(method, bankAccountId) {
    if (method === 'CASH')
        return 'acc-1000';
    if (method === 'CREDIT')
        return 'acc-2200';
    return bankAccountId || (method === 'UPI' || method === 'CARD' ? 'acc-1015' : 'acc-1010');
}
function buildSalePostingLines(params) {
    const lines = [];
    let i = 1;
    for (const p of params.payments) {
        if (p.amount <= 0)
            continue;
        lines.push({
            id: `sl-${i++}`,
            accountId: settlementAccount(p.method, p.bankAccountId),
            debit: round2(p.amount),
            credit: 0,
            narration: `${p.method} receipt`,
        });
    }
    if (params.balanceDue > 0) {
        lines.push({
            id: `sl-${i++}`,
            accountId: 'acc-1020',
            debit: round2(params.balanceDue),
            credit: 0,
            partyType: 'CUSTOMER',
            partyId: params.customerId,
            partyName: params.customerName,
            narration: 'Credit / partial balance due',
        });
    }
    lines.push({
        id: `sl-${i++}`,
        accountId: 'acc-4000',
        debit: 0,
        credit: round2(params.subtotal),
        narration: 'Retail Sales Revenue',
    });
    if (params.cgst > 0)
        lines.push({ id: `sl-${i++}`, accountId: 'acc-2020', debit: 0, credit: round2(params.cgst) });
    if (params.sgst > 0)
        lines.push({ id: `sl-${i++}`, accountId: 'acc-2021', debit: 0, credit: round2(params.sgst) });
    if (params.igst > 0)
        lines.push({ id: `sl-${i++}`, accountId: 'acc-2022', debit: 0, credit: round2(params.igst) });
    if (params.settings.inventoryMethod === 'PERPETUAL' && params.cogsAmount > 0) {
        lines.push({ id: `sl-${i++}`, accountId: 'acc-5000', debit: round2(params.cogsAmount), credit: 0, narration: 'COGS' });
        lines.push({ id: `sl-${i++}`, accountId: 'acc-1030', debit: 0, credit: round2(params.cogsAmount), narration: 'Inventory Out' });
    }
    return lines;
}
function buildSalesReturnPostingLines(params) {
    const totalRefund = round2(params.subtotal + params.cgst + params.sgst + params.igst);
    const lines = [
        { id: 'sr-1', accountId: 'acc-4010', debit: round2(params.subtotal), credit: 0, narration: 'Sales Return' },
    ];
    let i = 2;
    if (params.cgst > 0)
        lines.push({ id: `sr-${i++}`, accountId: 'acc-2020', debit: round2(params.cgst), credit: 0 });
    if (params.sgst > 0)
        lines.push({ id: `sr-${i++}`, accountId: 'acc-2021', debit: round2(params.sgst), credit: 0 });
    if (params.igst > 0)
        lines.push({ id: `sr-${i++}`, accountId: 'acc-2022', debit: round2(params.igst), credit: 0 });
    lines.push({
        id: `sr-${i++}`,
        accountId: params.refundMethod === 'CREDIT' ? 'acc-1020' : settlementAccount(params.refundMethod, params.bankAccountId),
        debit: 0,
        credit: totalRefund,
        partyType: params.refundMethod === 'CREDIT' ? 'CUSTOMER' : undefined,
        partyId: params.refundMethod === 'CREDIT' ? params.customerId : undefined,
        partyName: params.refundMethod === 'CREDIT' ? params.customerName : undefined,
    });
    if (params.settings.inventoryMethod === 'PERPETUAL' && params.cogsAmount > 0) {
        lines.push({ id: `sr-${i++}`, accountId: 'acc-1030', debit: round2(params.cogsAmount), credit: 0, narration: 'Inventory Restocked' });
        lines.push({ id: `sr-${i++}`, accountId: 'acc-5000', debit: 0, credit: round2(params.cogsAmount), narration: 'COGS Reversed' });
    }
    return lines;
}
function buildPurchasePostingLines(params) {
    const debitAccount = params.settings.inventoryMethod === 'PERPETUAL' ? 'acc-1030' : 'acc-5010';
    const totalTax = round2(params.cgst + params.sgst + params.igst);
    const lines = [];
    let i = 1;
    if (params.itcEligible) {
        lines.push({
            id: `pl-${i++}`,
            accountId: debitAccount,
            debit: round2(params.baseCost),
            credit: 0,
            partyType: 'SUPPLIER',
            partyId: params.supplierId,
            partyName: params.supplierName,
        });
        if (params.cgst > 0)
            lines.push({ id: `pl-${i++}`, accountId: 'acc-1040', debit: round2(params.cgst), credit: 0 });
        if (params.sgst > 0)
            lines.push({ id: `pl-${i++}`, accountId: 'acc-1041', debit: round2(params.sgst), credit: 0 });
        if (params.igst > 0)
            lines.push({ id: `pl-${i++}`, accountId: 'acc-1042', debit: round2(params.igst), credit: 0 });
    }
    else {
        lines.push({
            id: `pl-${i++}`,
            accountId: debitAccount,
            debit: round2(params.baseCost + totalTax),
            credit: 0,
            partyType: 'SUPPLIER',
            partyId: params.supplierId,
            partyName: params.supplierName,
            narration: 'Blocked ITC included in cost',
        });
    }
    if (params.reverseCharge && totalTax > 0) {
        lines.push({
            id: `pl-${i++}`,
            accountId: 'acc-2010',
            debit: 0,
            credit: round2(params.baseCost),
            partyType: 'SUPPLIER',
            partyId: params.supplierId,
            partyName: params.supplierName,
        });
        if (params.cgst > 0)
            lines.push({ id: `pl-${i++}`, accountId: 'acc-2020', debit: 0, credit: round2(params.cgst), narration: 'RCM Output CGST' });
        if (params.sgst > 0)
            lines.push({ id: `pl-${i++}`, accountId: 'acc-2021', debit: 0, credit: round2(params.sgst), narration: 'RCM Output SGST' });
        if (params.igst > 0)
            lines.push({ id: `pl-${i++}`, accountId: 'acc-2022', debit: 0, credit: round2(params.igst), narration: 'RCM Output IGST' });
    }
    else {
        lines.push({
            id: `pl-${i++}`,
            accountId: 'acc-2010',
            debit: 0,
            credit: round2(params.baseCost + totalTax),
            partyType: 'SUPPLIER',
            partyId: params.supplierId,
            partyName: params.supplierName,
        });
    }
    return lines;
}
function buildExpensePostingLines(params) {
    const totalTax = round2(params.cgst + params.sgst + params.igst);
    const total = round2(params.baseAmount + totalTax);
    const lines = [];
    let i = 1;
    lines.push({
        id: `el-${i++}`,
        accountId: params.expenseAccountId,
        debit: params.itcEligible ? round2(params.baseAmount) : total,
        credit: 0,
        departmentId: params.departmentId,
        partyName: params.partyName,
    });
    if (params.itcEligible && totalTax > 0) {
        if (params.cgst > 0)
            lines.push({ id: `el-${i++}`, accountId: 'acc-1040', debit: round2(params.cgst), credit: 0 });
        if (params.sgst > 0)
            lines.push({ id: `el-${i++}`, accountId: 'acc-1041', debit: round2(params.sgst), credit: 0 });
        if (params.igst > 0)
            lines.push({ id: `el-${i++}`, accountId: 'acc-1042', debit: round2(params.igst), credit: 0 });
    }
    lines.push({
        id: `el-${i++}`,
        accountId: settlementAccount(params.paymentMethod, params.bankAccountId),
        debit: 0,
        credit: total,
        partyName: params.partyName,
    });
    return lines;
}
function buildIncomePostingLines(params) {
    const total = round2(params.baseAmount + params.cgst + params.sgst + params.igst);
    const lines = [
        {
            id: 'il-1',
            accountId: params.paymentMethod === 'CREDIT' ? 'acc-1020' : settlementAccount(params.paymentMethod, params.bankAccountId),
            debit: total,
            credit: 0,
            partyName: params.partyName,
        },
        {
            id: 'il-2',
            accountId: params.incomeAccountId,
            debit: 0,
            credit: round2(params.baseAmount),
            partyName: params.partyName,
        },
    ];
    let i = 3;
    if (params.cgst > 0)
        lines.push({ id: `il-${i++}`, accountId: 'acc-2020', debit: 0, credit: round2(params.cgst) });
    if (params.sgst > 0)
        lines.push({ id: `il-${i++}`, accountId: 'acc-2021', debit: 0, credit: round2(params.sgst) });
    if (params.igst > 0)
        lines.push({ id: `il-${i++}`, accountId: 'acc-2022', debit: 0, credit: round2(params.igst) });
    return lines;
}
//# sourceMappingURL=posting-engine.js.map