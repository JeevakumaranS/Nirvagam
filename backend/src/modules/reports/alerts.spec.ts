import { InvoiceType } from '@nirvagam/shared';
import { ReportsService } from './reports.service';

describe('Operational Alerts & Notifications (Customer Due & Supplier Payables)', () => {
  const buildService = (opts: {
    stockBalances?: any[];
    supplierBills?: any[];
    customerInvoices?: any[];
  }) => {
    const prisma: any = {
      stockBalance: {
        findMany: jest.fn().mockResolvedValue(opts.stockBalances || []),
      },
      purchaseInvoice: {
        findMany: jest.fn().mockResolvedValue(opts.supplierBills || []),
      },
      salesInvoice: {
        findMany: jest.fn().mockResolvedValue(opts.customerInvoices || []),
      },
    };
    return { service: new ReportsService(prisma), prisma };
  };

  it('1. Generates CUSTOMER_DUE alerts for overdue & due-soon invoices (including Debit Notes) and ignores paid ones', async () => {
    const now = new Date();
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
    const inThreeDays = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3));

    const { service, prisma } = buildService({
      customerInvoices: [
        {
          id: 'inv-overdue',
          invoiceNumber: 'TAXINVOICE-1001',
          grandTotal: 5000,
          paidAmount: 2000,
          dueDate: yesterday,
          customer: { name: 'Ajith', companyName: 'Ajith Traders' },
        },
        {
          id: 'dn-soon',
          invoiceNumber: 'DN-1001',
          grandTotal: 1180,
          paidAmount: 0,
          dueDate: inThreeDays,
          customer: { name: 'Kalaivendhan', companyName: null },
        },
        {
          id: 'inv-paid',
          invoiceNumber: 'TAXINVOICE-1002',
          grandTotal: 1000,
          paidAmount: 1000,
          dueDate: yesterday,
          customer: { name: 'Paid Customer', companyName: null },
        },
      ],
    });

    const res = await service.getOperationalAlerts('biz-1');

    // Verify Debit Note and Non-GST are included in the Prisma query filter
    const salesQuery = prisma.salesInvoice.findMany.mock.calls[0][0];
    expect(salesQuery.where.invoiceType.in).toEqual(
      expect.arrayContaining([
        InvoiceType.TAX_INVOICE,
        InvoiceType.BILL_OF_SUPPLY,
        InvoiceType.NON_GST,
        InvoiceType.POS_RECEIPT,
        InvoiceType.DEBIT_NOTE,
      ]),
    );

    expect(res.counts.customerDues).toBe(2);
    expect(res.alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'due:inv-overdue',
          category: 'CUSTOMER_DUE',
          severity: 'CRITICAL',
          title: 'Customer Credit Overdue: Ajith Traders',
          href: '/sales/inv-overdue',
        }),
        expect.objectContaining({
          id: 'due:dn-soon',
          category: 'CUSTOMER_DUE',
          severity: 'WARNING',
          title: 'Customer Credit Due Soon: Kalaivendhan',
          href: '/sales/dn-soon',
        }),
      ]),
    );
    expect(res.alerts.some((a) => a.id === 'due:inv-paid')).toBe(false);
  });

  it('2. Generates SUPPLIER_PAYABLE alerts for overdue and due-soon bills and ignores paid bills', async () => {
    const now = new Date();
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 2));
    const inThreeDays = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3));

    const { service } = buildService({
      supplierBills: [
        {
          id: 'bill-overdue',
          invoiceNumber: 'PINV-101',
          balanceAmount: 12500,
          dueDate: yesterday,
          supplier: { name: 'ABC Mills' },
        },
        {
          id: 'bill-soon',
          invoiceNumber: 'PINV-102',
          balanceAmount: 4200,
          dueDate: inThreeDays,
          supplier: { name: 'XYZ Logistics' },
        },
        {
          id: 'bill-paid',
          invoiceNumber: 'PINV-103',
          balanceAmount: 0,
          dueDate: yesterday,
          supplier: { name: 'Settled Supplier' },
        },
      ],
    });

    const res = await service.getOperationalAlerts('biz-1');

    expect(res.counts.supplierPayables).toBe(2);
    expect(res.alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'pay:bill-overdue',
          category: 'SUPPLIER_PAYABLE',
          severity: 'CRITICAL',
          title: 'Supplier Payable Overdue: ABC Mills',
          href: '/purchases',
        }),
        expect.objectContaining({
          id: 'pay:bill-soon',
          category: 'SUPPLIER_PAYABLE',
          severity: 'WARNING',
          title: 'Supplier Payable Due: XYZ Logistics',
          href: '/purchases',
        }),
      ]),
    );
    expect(res.alerts.some((a) => a.id === 'pay:bill-paid')).toBe(false);
  });

  it('3. Does NOT starve Customer Due or Supplier Payable alerts when 60+ Out-of-Stock items exist', async () => {
    const now = new Date();
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
    const stockBalances = Array.from({ length: 60 }, (_, idx) => ({
      id: `sb-${idx}`,
      quantity: 0,
      branch: { name: 'Main' },
      variant: {
        isActive: true,
        sku: `SKU-${idx}`,
        name: 'Standard',
        product: { name: `Item ${idx}`, isActive: true, minStockLevel: 5, unit: { symbol: 'PCS' } },
      },
    }));

    const { service } = buildService({
      stockBalances,
      supplierBills: [
        {
          id: 'bill-1',
          invoiceNumber: 'PINV-1',
          balanceAmount: 1000,
          dueDate: yesterday,
          supplier: { name: 'Supplier 1' },
        },
      ],
      customerInvoices: [
        {
          id: 'inv-1',
          invoiceNumber: 'TAXINVOICE-1',
          grandTotal: 2000,
          paidAmount: 0,
          dueDate: yesterday,
          customer: { name: 'Customer 1' },
        },
      ],
    });

    const res = await service.getOperationalAlerts('biz-1');

    expect(res.counts.outOfStock).toBe(60);
    expect(res.counts.supplierPayables).toBe(1);
    expect(res.counts.customerDues).toBe(1);
    expect(res.alerts.some((a) => a.category === 'CUSTOMER_DUE')).toBe(true);
    expect(res.alerts.some((a) => a.category === 'SUPPLIER_PAYABLE')).toBe(true);
  });
});
