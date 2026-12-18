import { PurchaseAdjustmentsService } from './services/purchase-adjustments.service';

describe('Purchase Return Accounting & Stock Valuation (unitRate)', () => {
  it('posts identical journal amounts and uses unitRate for stock out when landedCost is absent', async () => {
    const stockOutCalls: any[] = [];
    const journalCalls: any[] = [];

    const tx = {
      purchaseReturn: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pr-1',
          businessId: 'biz-1',
          branchId: 'branch-1',
          supplierId: 'sup-1',
          purchaseInvoiceId: 'pinv-1',
          returnNumber: 'PR-001',
          returnDate: new Date('2026-12-18T00:00:00Z'),
          status: 'DRAFT',
          noteType: 'PURCHASE_DEBIT_NOTE',
          physicalReturn: true,
          gstAdjustmentEligible: true,
          returnWarehouseId: null,
          reasonCode: 'DAMAGED',
          taxableAmount: 1000,
          cgstAmount: 90,
          sgstAmount: 90,
          igstAmount: 0,
          roundOff: 0,
          grandTotal: 1180,
          items: [
            {
              id: 'pri-1',
              variantId: 'var-1',
              quantity: 2,
              unitRate: 500,
            },
          ],
          purchaseInvoice: { id: 'pinv-1', invoiceNumber: 'PI-001' },
        }),
        update: jest.fn().mockResolvedValue({ id: 'pr-1', status: 'POSTED' }),
      },
      purchaseInvoice: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };
    const core = {
      branchFilter: jest.fn().mockReturnValue({ branchId: 'branch-1' }),
      getSettings: jest.fn().mockResolvedValue({
        costingMethod: 'WAC',
        blockReturnOnInsufficientStock: true,
      }),
      applyStockOut: jest.fn().mockImplementation(async (_tx: any, args: any) => {
        stockOutCalls.push(args);
        return args.quantity * args.unitCost;
      }),
      createBalancedJournal: jest.fn().mockImplementation(async (_tx: any, payload: any) => {
        journalCalls.push(payload);
        return { id: 'je-1' };
      }),
    };
    const accounting = {
      resolveSystemAccount: jest.fn().mockImplementation(async (_tx: any, _biz: string, key: string) => ({
        id: `acc-${key}`,
      })),
      postInternalJournal: jest.fn().mockImplementation(async (_tx: any, payload: any) => {
        journalCalls.push(payload);
        return { id: 'je-1' };
      }),
    };
    const service = new PurchaseAdjustmentsService(
      prisma as any,
      core as any,
      accounting as any,
    );

    await service.postAdjustment({
      id: 'user-1',
      businessId: 'biz-1',
      branchId: 'branch-1',
      branchIds: ['branch-1'],
      isHeadOffice: false,
      roleKeys: ['BUSINESS_OWNER'],
    } as any, 'pr-1');

    expect(stockOutCalls).toHaveLength(1);
    expect(stockOutCalls[0].unitCost).toBe(500);
    expect(stockOutCalls[0].movementType).toBe('RETURN_OUT_DEBIT_NOTE');

    expect(journalCalls).toHaveLength(1);
    const lines = journalCalls[0].lines;
    const totalDebit = lines.reduce((s: number, l: any) => s + Number(l.debit), 0);
    const totalCredit = lines.reduce((s: number, l: any) => s + Number(l.credit), 0);
    expect(totalDebit).toBe(1180);
    expect(totalCredit).toBe(1180);
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountId: 'acc-AP_CONTROL', debit: 1180, credit: 0 }),
        expect.objectContaining({ accountId: 'acc-INVENTORY', debit: 0, credit: 1000 }),
        expect.objectContaining({ accountId: 'acc-INPUT_CGST', debit: 0, credit: 90 }),
        expect.objectContaining({ accountId: 'acc-INPUT_SGST', debit: 0, credit: 90 }),
      ]),
    );
  });
});
