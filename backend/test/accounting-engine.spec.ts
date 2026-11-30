import { accountingService } from '../../frontend/src/services/accounting/accounting.service';
import {
  buildPurchasePostingLines,
  buildSalePostingLines,
} from '../../frontend/src/services/accounting/posting-engine';

describe('Double-Entry Accounting Engine & Service', () => {
  beforeEach(() => {
    accountingService.resetToSeed();
  });

  it('1. Rejects unbalanced voucher entry and reports exact difference', () => {
    expect(() =>
      accountingService.postVoucher(
        {
          voucherType: 'JOURNAL',
          date: '2026-11-15',
          financialYearId: 'fy-2026',
          branchId: 'br-main',
          narration: 'Unbalanced test',
          lines: [
            { id: 'l1', accountId: 'acc-1000', debit: 1000, credit: 0 },
            { id: 'l2', accountId: 'acc-4000', debit: 0, credit: 850 },
          ],
        },
        'Tester',
      ),
    ).toThrow(/Difference: ₹150\.00/);
  });

  it('2. Blocks editing or deleting a posted voucher', () => {
    const posted = accountingService.postVoucher(
      {
        voucherType: 'JOURNAL',
        date: '2026-11-15',
        financialYearId: 'fy-2026',
        branchId: 'br-main',
        narration: 'Valid entry',
        lines: [
          { id: 'l1', accountId: 'acc-1000', debit: 500, credit: 0 },
          { id: 'l2', accountId: 'acc-4100', debit: 0, credit: 500 },
        ],
      },
      'Tester',
    );

    expect(() => accountingService.deleteDraftVoucher(posted.id)).toThrow(
      /Posted or reversed vouchers cannot be deleted/,
    );
    expect(() =>
      accountingService.saveDraftVoucher(
        {
          id: posted.id,
          voucherType: 'JOURNAL',
          date: '2026-11-15',
          financialYearId: 'fy-2026',
          branchId: 'br-main',
          narration: 'Tampered',
          lines: posted.lines,
        },
        'Tester',
      ),
    ).toThrow(/cannot be edited/);
  });

  it('3. Reverses a posted voucher with opposite Dr/Cr and links audit trail', () => {
    const posted = accountingService.postVoucher(
      {
        voucherType: 'EXPENSE',
        date: '2026-11-15',
        financialYearId: 'fy-2026',
        branchId: 'br-main',
        narration: 'Office supplies',
        lines: [
          { id: 'l1', accountId: 'acc-5020', debit: 1200, credit: 0 },
          { id: 'l2', accountId: 'acc-1000', debit: 0, credit: 1200 },
        ],
      },
      'Tester',
    );

    const { reversal, original } = accountingService.reverseVoucher(
      posted.id,
      'Auditor',
      'Wrong amount',
    );

    expect(original.status).toBe('REVERSED');
    expect(original.reversedByVoucherId).toBe(reversal.id);
    expect(reversal.reversesVoucherId).toBe(original.id);
    expect(reversal.lines[0].credit).toBe(1200);
    expect(reversal.lines[1].debit).toBe(1200);
  });

  it('4. Posts GST sale with Output CGST/SGST and Perpetual COGS/Inventory', () => {
    const state = accountingService.getState();
    const lines = buildSalePostingLines({
      subtotal: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      cogsAmount: 6500,
      payments: [{ method: 'CASH', amount: 11800 }],
      balanceDue: 0,
      settings: state.settings,
    });

    const voucher = accountingService.postVoucher(
      {
        voucherType: 'SALES',
        date: '2026-11-15',
        financialYearId: 'fy-2026',
        branchId: 'br-main',
        narration: 'GST Cash Sale',
        lines,
      },
      'Tester',
    );

    const cashDr = voucher.lines.find((l) => l.accountId === 'acc-1000')?.debit;
    const salesCr = voucher.lines.find((l) => l.accountId === 'acc-4000')?.credit;
    const cgstCr = voucher.lines.find((l) => l.accountId === 'acc-2020')?.credit;
    const cogsDr = voucher.lines.find((l) => l.accountId === 'acc-5000')?.debit;

    expect(cashDr).toBe(11800);
    expect(salesCr).toBe(10000);
    expect(cgstCr).toBe(900);
    expect(cogsDr).toBe(6500);
  });

  it('5. Posts ITC-eligible purchase to Input CGST/SGST accounts', () => {
    const state = accountingService.getState();
    const lines = buildPurchasePostingLines({
      baseCost: 20000,
      cgst: 1800,
      sgst: 1800,
      igst: 0,
      itcEligible: true,
      reverseCharge: false,
      supplierId: 'sup-1',
      supplierName: 'Metro Distributors',
      settings: state.settings,
    });

    const voucher = accountingService.postVoucher(
      {
        voucherType: 'PURCHASE',
        date: '2026-11-15',
        financialYearId: 'fy-2026',
        branchId: 'br-main',
        narration: 'ITC Eligible Purchase',
        lines,
      },
      'Tester',
    );

    expect(voucher.lines.find((l) => l.accountId === 'acc-1040')?.debit).toBe(1800);
    expect(voucher.lines.find((l) => l.accountId === 'acc-1041')?.debit).toBe(1800);
    expect(voucher.lines.find((l) => l.accountId === 'acc-2010')?.credit).toBe(23600);
  });

  it('6. Adds blocked-credit GST to Inventory/Purchase cost when ITC is ineligible', () => {
    const state = accountingService.getState();
    const lines = buildPurchasePostingLines({
      baseCost: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      itcEligible: false,
      reverseCharge: false,
      supplierId: 'sup-1',
      supplierName: 'Metro Distributors',
      settings: state.settings,
    });

    expect(lines.find((l) => l.accountId === 'acc-1040')).toBeUndefined();
    expect(lines.find((l) => l.accountId === 'acc-1030')?.debit).toBe(11800);
    expect(lines.find((l) => l.accountId === 'acc-2010')?.credit).toBe(11800);
  });

  it('7. Posts split POS payment (Cash + UPI + Balance Due to Receivable)', () => {
    const state = accountingService.getState();
    const lines = buildSalePostingLines({
      subtotal: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      cogsAmount: 0,
      payments: [
        { method: 'CASH', amount: 4000 },
        { method: 'UPI', amount: 5000 },
      ],
      balanceDue: 2800,
      customerId: 'cust-1',
      customerName: 'Arjun Traders',
      settings: { ...state.settings, inventoryMethod: 'PERIODIC' },
    });

    const voucher = accountingService.postVoucher(
      {
        voucherType: 'SALES',
        date: '2026-11-15',
        financialYearId: 'fy-2026',
        branchId: 'br-main',
        narration: 'Split POS Bill',
        lines,
      },
      'Cashier',
    );

    expect(voucher.lines.find((l) => l.accountId === 'acc-1000')?.debit).toBe(4000);
    expect(voucher.lines.find((l) => l.accountId === 'acc-1015')?.debit).toBe(5000);
    expect(voucher.lines.find((l) => l.accountId === 'acc-1020')?.debit).toBe(2800);
  });

  it('8. Blocks posting into a locked accounting period', () => {
    // Seeded Apr 2026 period (2026-04-01 to 2026-04-30) is locked
    expect(() =>
      accountingService.postVoucher(
        {
          voucherType: 'JOURNAL',
          date: '2026-04-15',
          financialYearId: 'fy-2026',
          branchId: 'br-main',
          narration: 'Backdated locked period entry',
          lines: [
            { id: 'l1', accountId: 'acc-1000', debit: 100, credit: 0 },
            { id: 'l2', accountId: 'acc-4100', debit: 0, credit: 100 },
          ],
        },
        'Tester',
      ),
    ).toThrow(/locked/);
  });

  it('9. Auto-balances opening balances against Opening Balance Equity in Trial Balance', () => {
    const res = accountingService.saveOpeningBalances(
      [
        { accountId: 'acc-1000', openingBalance: 75000 },
        { accountId: 'acc-1010', openingBalance: 125000 },
      ],
      '2026-04-01',
      false,
    );

    expect(res.totalDebit).toBe(res.totalCredit);
    const tb = accountingService.getTrialBalance('2026-11-30');
    expect(tb.isBalanced).toBe(true);
  });
});
