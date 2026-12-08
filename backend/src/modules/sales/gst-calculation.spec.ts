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
});
