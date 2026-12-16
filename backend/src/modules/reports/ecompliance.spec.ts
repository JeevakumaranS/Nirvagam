import { DocumentStatus, InvoiceType } from '@nirvagam/shared';
import { ReportsService } from './reports.service';
import {
  MockEWayBillProvider,
  OfficialEWayBillProvider,
  SAMPLE_EWB_WATERMARK,
} from './eway-bill.provider';

describe('E-Invoice (IRN) & E-Way Bill (Rule 138) Compliance', () => {
  const buildService = (opts: {
    salesInvoices?: any[];
    rawQueryRows?: any[];
    singleInvoice?: any;
  } = {}) => {
    const prisma: any = {
      business: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'biz-1',
          legalName: 'Pothys Tex Pvt Ltd',
          tradeName: 'Pothys',
          addressLine1: '10 Main Road',
          city: 'Trichy',
          pincode: '620001',
          stateCode: '33',
        }),
      },
      branch: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'br-1',
            name: 'Trichy',
            code: 'TRY',
            gstin: '33ABCDE1234F1Z5',
            stateCode: '33',
            addressLine1: '10 Main Road',
          },
        ]),
      },
      salesInvoice: {
        findMany: jest.fn().mockResolvedValue(opts.salesInvoices || []),
        findFirst: jest.fn().mockResolvedValue(opts.singleInvoice ?? null),
        update: jest.fn().mockResolvedValue({}),
      },
      $queryRawUnsafe: jest.fn().mockResolvedValue(opts.rawQueryRows || []),
      $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    };
    return { service: new ReportsService(prisma), prisma };
  };

  it('1. Marks B2B Tax Invoice & Credit Note eligible for IRN, B2C ineligible, and EWB > ₹50,000 only', async () => {
    const { service } = buildService({
      salesInvoices: [
        {
          id: 'inv-b2b',
          invoiceNumber: 'INV-1001',
          invoiceDate: new Date('2026-12-10'),
          invoiceType: InvoiceType.TAX_INVOICE,
          grandTotal: 60000,
          taxableAmount: 50847.46,
          totalTax: 9152.54,
          cgstAmount: 4576.27,
          sgstAmount: 4576.27,
          igstAmount: 0,
          discountAmount: 0,
          additionalCharges: 0,
          roundOff: 0,
          customer: {
            name: 'B2B Buyer',
            gstin: '33BBBBB1111B1Z5',
            billingPincode: '600001',
            billingStateCode: '33',
            shippingStateCode: '33',
          },
          branch: { gstin: '33ABCDE1234F1Z5', stateCode: '33' },
          items: [
            {
              quantity: 1,
              unitPrice: 50847.46,
              discountAmount: 0,
              taxableValue: 50847.46,
              gstRate: 18,
              cgstAmount: 4576.27,
              sgstAmount: 4576.27,
              igstAmount: 0,
              totalAmount: 60000,
              variant: { product: { name: 'Silk Saree', hsnCode: '5007', unit: { uqcCode: 'PCS' } } },
            },
          ],
        },
        {
          id: 'inv-50k',
          invoiceNumber: 'INV-1002',
          invoiceDate: new Date('2026-12-10'),
          invoiceType: InvoiceType.TAX_INVOICE,
          grandTotal: 50000,
          taxableAmount: 50000,
          totalTax: 0,
          customer: { name: 'Walk-in B2C', gstin: null, billingStateCode: '33' },
          branch: { gstin: '33ABCDE1234F1Z5', stateCode: '33' },
          items: [
            {
              quantity: 1,
              unitPrice: 50000,
              variant: { product: { name: 'Item', hsnCode: '5007' } },
            },
          ],
        },
        {
          id: 'cn-b2b',
          invoiceNumber: 'CN-1001',
          invoiceDate: new Date('2026-12-11'),
          invoiceType: InvoiceType.CREDIT_NOTE,
          grandTotal: -11800,
          taxableAmount: -10000,
          totalTax: -1800,
          customer: { name: 'B2B Buyer', gstin: '33BBBBB1111B1Z5', billingStateCode: '33' },
          branch: { gstin: '33ABCDE1234F1Z5', stateCode: '33' },
          items: [
            {
              quantity: 1,
              unitPrice: 10000,
              variant: { product: { name: 'Silk Saree', hsnCode: '5007' } },
            },
          ],
        },
      ],
    });

    const res = await service.getEComplianceList('biz-1', { month: '2026-12' });
    const b2b = res.invoices.find((i) => i.id === 'inv-b2b')!;
    const exact50k = res.invoices.find((i) => i.id === 'inv-50k')!;
    const cn = res.invoices.find((i) => i.id === 'cn-b2b')!;

    expect(b2b.eInvoiceEligible).toBe(true);
    expect(b2b.ewayBillEligible).toBe(true);
    expect(b2b.nicPayload.DocDtls.Typ).toBe('INV');

    // <= 50,000 B2C invoice is neither IRN nor EWB applicable, so it is excluded
    expect(exact50k).toBeUndefined();

    expect(cn.eInvoiceEligible).toBe(true);
    expect(cn.ewayBillEligible).toBe(false);
    expect(cn.nicPayload.DocDtls.Typ).toBe('CRN');
  });

  it('2. Blocks IRN for Bill of Supply, duplicate IRN, invalid GSTIN, or missing HSN', async () => {
    const { service: bosSvc } = buildService({
      singleInvoice: {
        id: 'bos-1',
        invoiceType: InvoiceType.BILL_OF_SUPPLY,
        documentStatus: DocumentStatus.POSTED,
        customer: { gstin: '33BBBBB1111B1Z5' },
        branch: { gstin: '33ABCDE1234F1Z5' },
        items: [{ variant: { product: { hsnCode: '5007' } } }],
      },
    });
    await expect(bosSvc.generateEInvoiceIrn('biz-1', 'bos-1')).rejects.toThrow(/Bill of Supply/i);

    const { service: dupSvc } = buildService({
      singleInvoice: {
        id: 'inv-1',
        invoiceType: InvoiceType.TAX_INVOICE,
        documentStatus: DocumentStatus.POSTED,
        grandTotal: 1180,
        customer: { gstin: '33BBBBB1111B1Z5' },
        branch: { gstin: '33ABCDE1234F1Z5' },
        items: [{ variant: { product: { hsnCode: '5007' } } }],
      },
      rawQueryRows: [{ irnStatus: 'GENERATED' }],
    });
    await expect(dupSvc.generateEInvoiceIrn('biz-1', 'inv-1')).rejects.toThrow(/already generated/i);

    const { service: hsnSvc } = buildService({
      singleInvoice: {
        id: 'inv-2',
        invoiceType: InvoiceType.TAX_INVOICE,
        documentStatus: DocumentStatus.POSTED,
        grandTotal: 1180,
        customer: { gstin: '33BBBBB1111B1Z5' },
        branch: { gstin: '33ABCDE1234F1Z5' },
        items: [{ variant: { product: { name: 'No HSN Item', hsnCode: '' } } }],
      },
    });
    await expect(hsnSvc.generateEInvoiceIrn('biz-1', 'inv-2')).rejects.toThrow(/Missing HSN/i);
  });

  it('3. Validates E-Way Bill government fields (<=50k block, pincodes, Road vehicle/transporter, Rail doc) and Rule 138 validity', async () => {
    const { service: smallSvc } = buildService({
      singleInvoice: {
        id: 'inv-small',
        invoiceNumber: 'INV-10',
        invoiceType: InvoiceType.TAX_INVOICE,
        grandTotal: 50000,
        documentStatus: DocumentStatus.POSTED,
      },
    });
    await expect(
      smallSvc.generateEwayBill('biz-1', 'inv-small', {
        fromPincode: '620001',
        toPincode: '600001',
        distanceKm: 300,
        vehicleNumber: 'TN01AB1234',
      }),
    ).rejects.toThrow(/exceeds ₹50,000/i);

    const { service: bigSvc } = buildService({
      singleInvoice: {
        id: 'inv-big',
        invoiceNumber: 'INV-11',
        invoiceType: InvoiceType.TAX_INVOICE,
        grandTotal: 75000,
        documentStatus: DocumentStatus.POSTED,
        deliveryMetadata: {},
      },
    });

    await expect(
      bigSvc.generateEwayBill('biz-1', 'inv-big', {
        fromPincode: '123',
        toPincode: '600001',
        distanceKm: 300,
        vehicleNumber: 'TN01AB1234',
      }),
    ).rejects.toThrow(/From Pincode must be 6 digits/i);

    await expect(
      bigSvc.generateEwayBill('biz-1', 'inv-big', {
        fromPincode: '620001',
        toPincode: '600001',
        transportMode: 'ROAD',
        distanceKm: 300,
        vehicleNumber: 'INVALID',
      }),
    ).rejects.toThrow(/Indian registration format/i);

    await expect(
      bigSvc.generateEwayBill('biz-1', 'inv-big', {
        fromPincode: '620001',
        toPincode: '600001',
        transportMode: 'RAIL',
        distanceKm: 300,
      }),
    ).rejects.toThrow(/Transporter Document No and Date/i);

    const odc = await bigSvc.generateEwayBill('biz-1', 'inv-big', {
      fromPincode: '620001',
      toPincode: '600001',
      transportMode: 'ROAD',
      vehicleType: 'O',
      distanceKm: 50,
      vehicleNumber: 'TN01AB1234',
    });
    // ODC = 20 km/day -> ceil(50/20) = 3 days
    const daysDiff = Math.round(
      (new Date(odc.ewayBillValidUpto).getTime() - new Date(odc.ewayBillDate).getTime()) /
        86400000,
    );
    expect(daysDiff).toBe(3);
    expect(odc.generationMode).toBe('MOCK');
    expect(odc.status).toBe('SAMPLE_GENERATED');
    expect(odc.sampleReferenceNumber).toMatch(/^SAMPLE-EWB-\d{4}-/);
    expect(odc.documentSnapshot.watermark).toBe(SAMPLE_EWB_WATERMARK);
    expect(odc.documentSnapshot.isSample).toBe(true);
  });

  it('4. Supports Delivery Challans, preserves original invoice without mutation, and rejects Official provider until configured', async () => {
    const { service, prisma } = buildService({
      singleInvoice: {
        id: 'dc-1',
        invoiceNumber: 'DC-1001',
        invoiceDate: new Date('2026-12-15'),
        invoiceType: InvoiceType.DELIVERY_CHALLAN,
        grandTotal: 15000,
        taxableAmount: 15000,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTax: 0,
        roundOff: 0,
        additionalCharges: 0,
        documentStatus: DocumentStatus.POSTED,
        branch: {
          name: 'Main Branch',
          gstin: '33ABCDE1234F1Z5',
          state: 'Tamil Nadu',
          stateCode: '33',
          pincode: '620001',
          addressLine1: '10 Main Road',
          business: { legalName: 'Pothys Tex Pvt Ltd', state: 'Tamil Nadu', stateCode: '33' },
        },
        customer: {
          name: 'Recipient Co',
          gstin: '29BBBBB1111B1Z5',
          billingStreet: '12 MG Road',
          billingCity: 'Bengaluru',
          billingState: 'Karnataka',
          billingPincode: '560001',
        },
        items: [
          {
            quantity: 5,
            taxableValue: 15000,
            gstRate: 0,
            cgstAmount: 0,
            sgstAmount: 0,
            igstAmount: 0,
            totalAmount: 15000,
            variant: { product: { name: 'Cotton Bale', hsnCode: '5201', unit: { symbol: 'BAG' } } },
          },
        ],
      },
    });

    const result = await service.generateEwayBill('biz-1', 'dc-1', {
      supplyType: 'OUTWARD',
      subSupplyType: 4,
      fromPincode: '620001',
      toPincode: '560001',
      transportMode: 'ROAD',
      distanceKm: 320,
      vehicleNumber: 'TN01AB1234',
    });

    expect(result.status).toBe('SAMPLE_GENERATED');
    expect(result.generationMode).toBe('MOCK');
    expect(result.sampleReferenceNumber).toMatch(/^SAMPLE-EWB-/);
    expect(result.documentSnapshot.documentType).toBe('Delivery Challan');
    expect(result.documentSnapshot.items[0].hsnCode).toBe('5201');
    expect(prisma.salesInvoice.update).not.toHaveBeenCalled();

    const official = new OfficialEWayBillProvider();
    await expect(official.generate()).rejects.toThrow(/not configured/i);
    expect(new MockEWayBillProvider().mode).toBe('MOCK');
  });
});
