import { InvoiceType } from '@nirvagam/shared';
import { ReportsService } from './reports.service';

describe('GSTR-3B Data Preparation & Rule 88A Set-Off', () => {
  const buildService = (overrides: {
    salesInvoices?: any[];
    purchaseInvoices?: any[];
    purchaseReturns?: any[];
    expenses?: any[];
  }) => {
    const prisma: any = {
      business: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'biz-1',
          legalName: 'Test Enterprises Pvt Ltd',
          tradeName: 'Test Enterprises',
          stateCode: '33',
        }),
      },
      branch: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'br-1',
            name: 'Main Branch',
            code: 'MAIN',
            gstin: '33ABCDE1234F1Z5',
            stateCode: '33',
          },
        ]),
      },
      salesInvoice: {
        findMany: jest.fn().mockResolvedValue(overrides.salesInvoices || []),
      },
      purchaseInvoice: {
        findMany: jest.fn().mockResolvedValue(overrides.purchaseInvoices || []),
      },
      purchaseReturn: {
        findMany: jest.fn().mockResolvedValue(overrides.purchaseReturns || []),
      },
      expense: {
        findMany: jest.fn().mockResolvedValue(overrides.expenses || []),
      },
    };
    return new ReportsService(prisma);
  };

  it('1. Subtracts negative-stored Credit Notes & Sales Returns and adds Debit Notes in Table 3.1 & Table 3.2', async () => {
    const service = buildService({
      salesInvoices: [
        {
          id: 'inv-1',
          invoiceType: InvoiceType.TAX_INVOICE,
          taxableAmount: 10000,
          cgstAmount: 900,
          sgstAmount: 900,
          igstAmount: 0,
          customer: { gstin: '33AAAAA0000A1Z5', billingStateCode: '33', shippingStateCode: '33' },
          branch: { stateCode: '33' },
        },
        {
          id: 'cn-1',
          invoiceType: InvoiceType.CREDIT_NOTE,
          taxableAmount: -2000,
          cgstAmount: -180,
          sgstAmount: -180,
          igstAmount: 0,
          customer: { gstin: '33AAAAA0000A1Z5', billingStateCode: '33', shippingStateCode: '33' },
          branch: { stateCode: '33' },
        },
        {
          id: 'sr-1',
          invoiceType: InvoiceType.SALES_RETURN,
          taxableAmount: -1000,
          cgstAmount: -90,
          sgstAmount: -90,
          igstAmount: 0,
          customer: { gstin: '33AAAAA0000A1Z5', billingStateCode: '33', shippingStateCode: '33' },
          branch: { stateCode: '33' },
        },
        {
          id: 'dn-1',
          invoiceType: InvoiceType.DEBIT_NOTE,
          taxableAmount: 500,
          cgstAmount: 45,
          sgstAmount: 45,
          igstAmount: 0,
          customer: { gstin: '33AAAAA0000A1Z5', billingStateCode: '33', shippingStateCode: '33' },
          branch: { stateCode: '33' },
        },
        {
          id: 'bos-1',
          invoiceType: InvoiceType.BILL_OF_SUPPLY,
          taxableAmount: 3000,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          customer: { gstin: null, billingStateCode: '33', shippingStateCode: '33' },
          branch: { stateCode: '33' },
        },
        {
          id: 'inter-1',
          invoiceType: InvoiceType.TAX_INVOICE,
          taxableAmount: 10000,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 1800,
          customer: { gstin: null, billingStateCode: '29', shippingStateCode: '29' },
          branch: { stateCode: '33' },
        },
        {
          id: 'inter-cn-1',
          invoiceType: InvoiceType.CREDIT_NOTE,
          taxableAmount: -2000,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: -360,
          customer: { gstin: null, billingStateCode: '29', shippingStateCode: '29' },
          branch: { stateCode: '33' },
        },
      ],
    });

    const res = await service.getGstr3bData('biz-1', { month: '2026-12' });

    // Intra net = 10000 - 2000 - 1000 + 500 = 7500; Inter net = 10000 - 2000 = 8000 => 15500
    expect(res.table31.outwardTaxable).toEqual({
      taxable: 15500,
      cgst: 675,
      sgst: 675,
      igst: 1440,
      cess: 0,
    });
    expect(res.table31.outwardNilExempt.taxable).toBe(3000);
    expect(res.table32).toEqual([{ posCode: '29', taxable: 8000, igst: 1440 }]);
  });

  it('2. Computes Table 4 Eligible ITC, Reversals (Purchase Returns), and Ineligible ITC with warnings', async () => {
    const service = buildService({
      purchaseInvoices: [
        {
          id: 'p-1',
          invoiceNumber: 'PINV-1',
          taxableAmount: 10000,
          cgstAmount: 900,
          sgstAmount: 900,
          igstAmount: 0,
          supplier: { name: 'Reg Supplier', gstin: '33BBBBB1111B1Z5' },
        },
        {
          id: 'p-2',
          invoiceNumber: 'PINV-2',
          taxableAmount: 2000,
          cgstAmount: 180,
          sgstAmount: 180,
          igstAmount: 0,
          supplier: { name: 'Unreg Supplier', gstin: '' },
        },
      ],
      purchaseReturns: [
        {
          id: 'pr-1',
          taxableAmount: -2000,
          cgstAmount: -180,
          sgstAmount: -180,
          igstAmount: 0,
          supplier: { name: 'Reg Supplier', gstin: '33BBBBB1111B1Z5' },
        },
      ],
      expenses: [
        {
          id: 'exp-1',
          category: 'Cloud Hosting',
          amount: 1180,
          taxAmount: 180,
          gstin: '29CCCCC2222C1Z5',
        },
        {
          id: 'exp-2',
          category: 'Local Stationery',
          amount: 590,
          taxAmount: 90,
          gstin: '',
        },
      ],
    });

    const res = await service.getGstr3bData('biz-1', { month: '2026-12' });

    expect(res.table4.eligible.purchases).toEqual({
      taxable: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      count: 1,
    });
    expect(res.table4.eligible.expenses).toEqual({
      taxable: 1000,
      cgst: 0,
      sgst: 0,
      igst: 180,
      count: 1,
    });
    expect(res.table4.reversed).toEqual({
      taxable: 2000,
      cgst: 180,
      sgst: 180,
      igst: 0,
      count: 1,
    });
    expect(res.table4.netItc).toEqual({
      igst: 180,
      cgst: 720,
      sgst: 720,
    });
    expect(res.table4.ineligible).toEqual({
      taxable: 2500,
      cgst: 225,
      sgst: 225,
      igst: 0,
      count: 2,
    });
    expect(res.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(['UNREGISTERED_PURCHASE_ITC', 'UNREGISTERED_EXPENSE_ITC']),
    );
  });

  it('3. Applies Rule 88A waterfall: exhausts Input IGST first, prohibits CGST<->SGST cross-use', async () => {
    // Output: IGST 500, CGST 400, SGST 400
    // Input:  IGST 800, CGST 300, SGST 100
    // Rule 88A:
    // - Output IGST (500) paid by Input IGST (500), rem Input IGST = 300
    // - Output CGST (400) paid by rem Input IGST (300) + Input CGST (100), rem Input CGST = 200, CGST cash = 0
    // - Output SGST (400) paid by rem Input IGST (0) + Input SGST (100), SGST cash = 300
    // - Carry forward ITC = 200 (CGST)
    const service = buildService({
      salesInvoices: [
        {
          id: 'inv-out',
          invoiceType: InvoiceType.TAX_INVOICE,
          taxableAmount: 10000,
          igstAmount: 500,
          cgstAmount: 400,
          sgstAmount: 400,
          customer: { gstin: '33AAAAA0000A1Z5' },
          branch: { stateCode: '33' },
        },
      ],
      purchaseInvoices: [
        {
          id: 'pur-in',
          invoiceNumber: 'P-1',
          taxableAmount: 10000,
          igstAmount: 800,
          cgstAmount: 300,
          sgstAmount: 100,
          supplier: { name: 'Sup', gstin: '33BBBBB1111B1Z5' },
        },
      ],
    });

    const res = await service.getGstr3bData('biz-1', { month: '2026-12' });
    const [igstRow, cgstRow, sgstRow] = res.table61;

    expect(igstRow).toEqual({
      head: 'IGST',
      taxPayable: 500,
      paidThroughIgst: 500,
      paidThroughCgst: 0,
      paidThroughSgst: 0,
      taxPaidInCash: 0,
      closingItcBalance: 0,
    });
    expect(cgstRow).toEqual({
      head: 'CGST',
      taxPayable: 400,
      paidThroughIgst: 300,
      paidThroughCgst: 100,
      paidThroughSgst: 0,
      taxPaidInCash: 0,
      closingItcBalance: 200,
    });
    expect(sgstRow).toEqual({
      head: 'SGST / UTGST',
      taxPayable: 400,
      paidThroughIgst: 0,
      paidThroughCgst: 0,
      paidThroughSgst: 100,
      taxPaidInCash: 300,
      closingItcBalance: 0,
    });
    expect(res.summary.totalCashPayable).toBe(300);
    expect(res.summary.carryForwardItc).toBe(200);
  });

  it('4. Adds excess ITC reversal (4B > 4A) to Table 6.1 tax payable and warns on negative outward liability', async () => {
    const service = buildService({
      salesInvoices: [
        {
          id: 'cn-big',
          invoiceType: InvoiceType.CREDIT_NOTE,
          taxableAmount: -1000,
          cgstAmount: -90,
          sgstAmount: -90,
          igstAmount: 0,
          customer: { gstin: '33AAAAA0000A1Z5' },
          branch: { stateCode: '33' },
        },
      ],
      purchaseInvoices: [],
      purchaseReturns: [
        {
          id: 'pr-only',
          taxableAmount: 1000,
          cgstAmount: 90,
          sgstAmount: 90,
          igstAmount: 0,
          supplier: { name: 'Sup', gstin: '33BBBBB1111B1Z5' },
        },
      ],
    });

    const res = await service.getGstr3bData('biz-1', { month: '2026-12' });

    expect(res.table4.netItc).toEqual({ igst: 0, cgst: 0, sgst: 0 });
    expect(res.summary.totalCashPayable).toBe(180);
    expect(res.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(['EXCESS_ITC_REVERSAL', 'NEGATIVE_OUTWARD_LIABILITY']),
    );
  });
});
