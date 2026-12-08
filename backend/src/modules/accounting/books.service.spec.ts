import { BadRequestException } from '@nestjs/common';
import { BooksService } from './books.service';

describe('BooksService', () => {
  const createHarness = () => {
    const mockTx: any = {
      documentSequence: {
        upsert: jest.fn().mockResolvedValue({ id: 'seq-1', prefix: 'RCT-', nextNumber: 2, padding: 4 }),
      },
      journalEntry: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      customer: {
        findFirst: jest.fn().mockResolvedValue({ id: 'cust-1', name: 'Acme Corp' }),
      },
      supplier: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sup-1', name: 'Global Fabrics' }),
      },
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({ id: 'acc-target', name: 'Office Rent', isCash: false, isBank: false }),
      },
      payment: {
        create: jest.fn().mockResolvedValue({ id: 'pay-1' }),
      },
      paymentAllocation: { create: jest.fn() },
      salesInvoice: { findFirst: jest.fn(), update: jest.fn() },
      purchasePayment: { create: jest.fn().mockResolvedValue({ id: 'pp-1' }) },
      purchasePaymentAllocation: { create: jest.fn() },
      purchaseInvoice: { findFirst: jest.fn(), update: jest.fn() },
      auditLog: { create: jest.fn() },
    };

    const mockPrisma: any = {
      branch: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'br-1',
          businessId: 'biz-1',
          business: { tenantId: 'ten-1' },
        }),
      },
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'acc-cash',
          name: 'Cash in Hand',
          isCash: true,
          isBank: false,
        }),
      },
      journalEntry: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn().mockImplementation(async (cb: any) => cb(mockTx)),
    };

    const mockAccounting: any = {
      resolveSystemAccount: jest.fn().mockResolvedValue({ id: 'acc-ar-ap', name: 'Control Account' }),
      createBalancedJournal: jest.fn().mockImplementation(async (_tx: any, input: any) => ({
        id: 'jrn-1',
        ...input,
      })),
      reverseJournal: jest.fn().mockResolvedValue({ id: 'jrn-rev-1', status: 'POSTED' }),
    };

    return {
      service: new BooksService(mockPrisma, mockAccounting),
      mockPrisma,
      mockTx,
      mockAccounting,
    };
  };

  it('posts balanced Debit Cash / Credit AR entries for Customer Receipt (RCT-0001)', async () => {
    const { service, mockAccounting, mockTx } = createHarness();
    const res: any = await service.createReceipt('biz-1', 'br-1', 'user-1', {
      receiptType: 'CUSTOMER_PAYMENT',
      date: '2026-12-04',
      amount: 1500,
      mode: 'CASH',
      accountId: 'acc-cash',
      customerId: 'cust-1',
    });

    expect(res.entryNumber).toBe('RCT-0001');
    expect(mockTx.documentSequence.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { businessId_branchId_documentType: { businessId: 'biz-1', branchId: 'br-1', documentType: 'BOOKS_RECEIPT' } },
    }));
    const lines = mockAccounting.createBalancedJournal.mock.calls[0][1].lines;
    const totalDebit = lines.reduce((s: number, l: any) => s + Number(l.debit), 0);
    const totalCredit = lines.reduce((s: number, l: any) => s + Number(l.credit), 0);
    expect(totalDebit).toBe(1500);
    expect(totalCredit).toBe(1500);
  });

  it('rejects fund transfer when source and destination accounts are identical', async () => {
    const { service, mockTx } = createHarness();
    mockTx.documentSequence.upsert.mockResolvedValueOnce({
      id: 'seq-2',
      prefix: 'TRF-',
      nextNumber: 2,
      padding: 4,
    });

    await expect(
      service.createPayment('biz-1', 'br-1', 'user-1', {
        paymentType: 'FUND_TRANSFER',
        date: '2026-12-04',
        amount: 500,
        fromAccountId: 'acc-cash',
        targetAccountId: 'acc-cash',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('requires supplier payments to allocate the full amount to open bills', async () => {
    const { service } = createHarness();

    await expect(
      service.createPayment('biz-1', 'br-1', 'user-1', {
        paymentType: 'SUPPLIER_PAYMENT',
        date: '2026-12-04',
        amount: 1000,
        fromAccountId: 'acc-cash',
        supplierId: 'sup-1',
      }),
    ).rejects.toThrow('Select at least one open bill');
  });

  it('preserves a non-cash receipt method and posts it to the selected bank account', async () => {
    const { service, mockPrisma, mockTx } = createHarness();
    mockPrisma.chartOfAccount.findFirst.mockResolvedValueOnce({
      id: 'acc-bank', name: 'HDFC Bank', isCash: false, isBank: true,
    });
    mockTx.customer.findFirst.mockResolvedValueOnce({ id: 'cust-1', name: 'Acme Corp' });
    mockTx.salesInvoice.findFirst.mockResolvedValue(null);

    await service.createReceipt('biz-1', 'br-1', 'user-1', {
      receiptType: 'CUSTOMER_PAYMENT', date: '2026-12-04', amount: 800,
      mode: 'CARD', accountId: 'acc-bank', customerId: 'cust-1',
    });

    expect(mockTx.payment.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ mode: 'CARD', amount: 800 }),
    }));
  });

  it('rejects reversal from a different authenticated branch', async () => {
    const { service, mockPrisma, mockAccounting } = createHarness();
    mockPrisma.journalEntry.findFirst.mockResolvedValueOnce({
      id: 'jrn-1', entryNumber: 'RCT-0001', status: 'POSTED', branchId: 'br-2',
    });

    await expect(service.reverseVoucher('biz-1', 'br-1', 'user-1', 'jrn-1')).rejects.toThrow('another branch');
    expect(mockAccounting.reverseJournal).not.toHaveBeenCalled();
  });

  it('reverses a posted voucher without deleting it', async () => {
    const { service, mockPrisma, mockAccounting } = createHarness();
    mockPrisma.journalEntry.findFirst.mockResolvedValueOnce({
      id: 'jrn-1',
      entryNumber: 'RCT-0001',
      status: 'POSTED',
      branchId: 'br-1',
    });

    await service.reverseVoucher('biz-1', 'br-1', 'user-1', 'jrn-1');
    expect(mockAccounting.reverseJournal).toHaveBeenCalledWith(
      expect.anything(),
      'biz-1',
      'jrn-1',
      'REV-RCT-0001',
      'Reversal of RCT-0001',
      'br-1',
      'user-1',
    );
  });
});
