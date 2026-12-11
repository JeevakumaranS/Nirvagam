import { calculateGstInvoice } from '@nirvagam/shared';

describe('sales GST calculation', () => {
  const item = (unitPrice: number) => [
    { id: 'variant-1', name: 'Item', quantity: 1, unitPrice, gstRate: 18 },
  ];

  it('calculates exclusive and inclusive prices to the same taxable value and total', () => {
    const exclusive = calculateGstInvoice('33', '33', item(1000));
    const inclusive = calculateGstInvoice('33', '33', item(1180), 0, { pricesIncludeTax: true });

    expect(exclusive).toMatchObject({
      totalTaxable: 1000,
      totalCgst: 90,
      totalSgst: 90,
      netTotal: 1180,
    });
    expect(inclusive).toMatchObject({
      totalTaxable: 1000,
      totalCgst: 90,
      totalSgst: 90,
      netTotal: 1180,
    });
  });

  it('uses IGST for interstate supply and does not charge GST for an unregistered seller', () => {
    const interstate = calculateGstInvoice('33', '29', item(1000));
    const unregistered = calculateGstInvoice('33', '29', item(1000), 0, {
      sellerRegisteredForGst: false,
    });

    expect(interstate).toMatchObject({ totalCgst: 0, totalSgst: 0, totalIgst: 180 });
    expect(unregistered).toMatchObject({
      totalCgst: 0,
      totalSgst: 0,
      totalIgst: 0,
      totalTax: 0,
      netTotal: 1000,
    });
  });

  it('allocates invoice discounts before calculating tax and includes other charges', () => {
    const result = calculateGstInvoice('33', '33', item(1000), 100, { otherCharges: 25 });

    expect(result).toMatchObject({
      totalTaxable: 900,
      totalCgst: 81,
      totalSgst: 81,
      netTotal: 1087,
    });
  });

  it('includes GST on taxable charges in taxable amount and total tax', () => {
    const result = calculateGstInvoice('33', '33', item(1000), 0, {
      otherCharges: 150,
      taxableCharges: [{ amount: 100, gstRate: 18 }],
    });

    expect(result).toMatchObject({
      totalTaxable: 1100,
      totalCgst: 99,
      totalSgst: 99,
      totalTax: 198,
      netTotal: 1348,
    });
  });

  it('uses IGST for taxable interstate charges and leaves them untaxed in no-GST mode', () => {
    const interstate = calculateGstInvoice('33', '29', item(1000), 0, {
      otherCharges: 100,
      taxableCharges: [{ amount: 100, gstRate: 18 }],
    });
    const noGst = calculateGstInvoice('33', '29', item(1000), 0, {
      otherCharges: 100,
      taxableCharges: [{ amount: 100, gstRate: 18 }],
      taxMode: 'NONE',
    });
    const unregistered = calculateGstInvoice('33', '29', item(1000), 0, {
      otherCharges: 100,
      taxableCharges: [{ amount: 100, gstRate: 18 }],
      sellerRegisteredForGst: false,
    });

    expect(interstate).toMatchObject({
      totalTaxable: 1100,
      totalIgst: 198,
      netTotal: 1298,
    });
    expect(noGst).toMatchObject({
      totalTaxable: 1000,
      totalTax: 0,
      netTotal: 1100,
    });
    expect(unregistered).toMatchObject({
      totalTaxable: 1000,
      totalTax: 0,
      netTotal: 1100,
    });
  });

  it('computes 10 x 100 with 10% discount and 18% GST as taxable 900, tax 162, total 1062', () => {
    const result = calculateGstInvoice('33', '33', [
      { id: 'v1', name: 'Widget', quantity: 10, unitPrice: 100, discountAmount: 100, gstRate: 18 },
    ]);

    expect(result).toMatchObject({
      isInterState: false,
      totalTaxable: 900,
      totalCgst: 81,
      totalSgst: 81,
      totalTax: 162,
      netTotal: 1062,
    });
  });

  it('forces 0% tax and 0.00 tax amounts for Bill of Supply (taxMode: NONE)', () => {
    const result = calculateGstInvoice(
      '33',
      '29',
      [{ id: 'v1', name: 'Exempt Rice', quantity: 10, unitPrice: 100, discountAmount: 100, gstRate: 18 }],
      0,
      { taxMode: 'NONE' },
    );

    expect(result).toMatchObject({
      totalTaxable: 900,
      totalCgst: 0,
      totalSgst: 0,
      totalIgst: 0,
      totalTax: 0,
      netTotal: 900,
    });
  });

  it('Acceptance Test 1: 1,199 (18% incl.) + delivery 100 (5% excl.) => Taxable 1,116.10, CGST 93.95, SGST 93.95, Total Tax 187.90, Grand Total 1,304.00', () => {
    const result = calculateGstInvoice(
      '33',
      '33',
      [{ id: 'v1', name: 'Item A', quantity: 1, unitPrice: 1199, gstRate: 18, isTaxInclusive: true }],
      0,
      {
        otherCharges: 100,
        taxableCharges: [{ name: 'Delivery', amount: 100, gstRate: 5 }],
      },
    );

    expect(result).toMatchObject({
      totalTaxable: 1116.1,
      totalCgst: 93.95,
      totalSgst: 93.95,
      totalTax: 187.9,
      roundOffAmount: 0,
      netTotal: 1304,
    });
  });

  it('Acceptance Test 2: multi-rate 1,199 (18% incl.), 560 (12% incl.), 1,280 (28% incl.), delivery 100 (5% excl.)', () => {
    const result = calculateGstInvoice(
      '33',
      '33',
      [
        { id: 'v1', name: 'Item 18%', quantity: 1, unitPrice: 1199, gstRate: 18, isTaxInclusive: true },
        { id: 'v2', name: 'Item 12%', quantity: 1, unitPrice: 560, gstRate: 12, isTaxInclusive: true },
        { id: 'v3', name: 'Item 28%', quantity: 1, unitPrice: 1280, gstRate: 28, isTaxInclusive: true },
      ],
      0,
      {
        otherCharges: 100,
        taxableCharges: [{ name: 'Delivery', amount: 100, gstRate: 5 }],
      },
    );

    expect(result).toMatchObject({
      totalTaxable: 2616.1,
      totalCgst: 263.95,
      totalSgst: 263.95,
      totalTax: 527.9,
      roundOffAmount: 0,
      netTotal: 3144,
    });
    expect(result.slabSummary).toEqual([
      expect.objectContaining({ gstRate: 5, taxableValue: 100, cgstAmount: 2.5, sgstAmount: 2.5 }),
      expect.objectContaining({ gstRate: 12, taxableValue: 500, cgstAmount: 30, sgstAmount: 30 }),
      expect.objectContaining({ gstRate: 18, taxableValue: 1016.1, cgstAmount: 91.45, sgstAmount: 91.45 }),
      expect.objectContaining({ gstRate: 28, taxableValue: 1000, cgstAmount: 140, sgstAmount: 140 }),
    ]);
  });

  it('supports cess (% and fixed per unit) and composite supply charges', () => {
    const result = calculateGstInvoice(
      '33',
      '33',
      [{ id: 'v1', name: 'Luxury Item', quantity: 2, unitPrice: 1000, gstRate: 28, cessRate: 12, cessFixedPerUnit: 50 }],
      0,
      {
        otherCharges: 100,
        taxableCharges: [{ name: 'Packing', sacCode: '998549', amount: 100, gstRate: 5, isCompositeSupply: true }],
      },
    );

    // Item: taxable 2000, CGST 280, SGST 280, Cess = 2000*12% + 2*50 = 340
    // Packing (composite -> follows 28%): taxable 100, CGST 14, SGST 14
    expect(result).toMatchObject({
      totalTaxable: 2100,
      totalCgst: 294,
      totalSgst: 294,
      totalCess: 340,
      totalTax: 588,
      netTotal: 3028,
    });
  });

  it('Acceptance Test (TAXINVOICE-1010): 1199 (18% incl.) with 20.32 bill discount + Delivery 1000 (5% excl.)', () => {
    const result = calculateGstInvoice(
      '33',
      '33',
      [
        {
          id: 'v1',
          name: 'Hamper',
          quantity: 1,
          unitPrice: 1199,
          gstRate: 18,
          isTaxInclusive: true,
        },
      ],
      20.32,
      {
        otherCharges: 1000,
        taxableCharges: [{ name: 'Delivery Charges', amount: 1000, gstRate: 5 }],
      },
    );

    expect(result).toMatchObject({
      totalTaxable: 1995.78,
      totalCgst: 114.62,
      totalSgst: 114.62,
      totalTax: 229.24,
      roundOffAmount: -0.02,
      netTotal: 2225,
    });
  });

  it('satisfies baseRate * qty - disc = taxable for tax-inclusive, tax-exclusive, line discount, and bill discount', () => {
    const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

    // 1. Tax-inclusive item with bill discount (1199 @ 18% incl., 20.32 bill discount)
    const inclBill = calculateGstInvoice(
      '33',
      '33',
      [{ id: 'v1', name: 'Inclusive Item', quantity: 1, unitPrice: 1199, gstRate: 18, isTaxInclusive: true }],
      20.32,
    );
    const inclLine = inclBill.items[0];
    const inclBaseRate = round2(round2((1 * 1199) / 1.18) / 1);
    const inclDisc = round2(round2(inclBaseRate * 1) - inclLine.taxableValue);
    expect(round2(inclBaseRate * 1 - inclDisc)).toBe(inclLine.taxableValue);
    expect(inclLine.taxableValue).toBe(995.78);

    // 2. Tax-exclusive item with line discount (500 x 3 = 1500, line discount 150 -> taxable 1350)
    const exclLineRes = calculateGstInvoice(
      '33',
      '33',
      [{ id: 'v2', name: 'Exclusive Item', quantity: 3, unitPrice: 500, discountAmount: 150, gstRate: 12, isTaxInclusive: false }],
      0,
    );
    const exclLine = exclLineRes.items[0];
    expect(round2(500 * 3 - 150)).toBe(exclLine.taxableValue);
    expect(exclLine.taxableValue).toBe(1350);

    // 3. Mixed inclusive + exclusive items with bill-level discount allocation
    const mixed = calculateGstInvoice(
      '33',
      '29',
      [
        { id: 'v1', name: 'Incl 18%', quantity: 2, unitPrice: 590, gstRate: 18, isTaxInclusive: true },
        { id: 'v2', name: 'Excl 5%', quantity: 4, unitPrice: 250, gstRate: 5, isTaxInclusive: false },
      ],
      100,
    );
    expect(mixed.isInterState).toBe(true);
    expect(mixed.totalTaxable).toBe(1900);
    expect(round2(mixed.totalTaxable + mixed.totalTax + mixed.roundOffAmount)).toBe(mixed.netTotal);
  });
});
