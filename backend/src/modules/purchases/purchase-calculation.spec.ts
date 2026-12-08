import { calculatePurchaseDocument } from '@nirvagam/shared';
import { resolvePurchaseTaxStateCodes } from './services/purchase-tax-state';

describe('purchase calculation engine', () => {
  it('resolves buyer state from the business profile and supplier state from GSTIN', () => {
    expect(
      resolvePurchaseTaxStateCodes({
        businessStateCode: '33',
        branchStateCode: '29',
        supplierStateCode: '33',
        supplierGstin: '29ABCDE1234F1Z5',
      }),
    ).toEqual({ businessStateCode: '33', supplierStateCode: '29' });
  });

  it('calculates invoice discount and intra-state CGST/SGST in order', () => {
    const result = calculatePurchaseDocument(
      [
        {
          id: 'line-1',
          quantity: '2',
          rate: '500',
          taxRate: '18',
        },
      ],
      {
        businessStateCode: '33',
        supplierStateCode: '33',
        pricesIncludeTax: false,
        invoiceDiscountType: 'AMOUNT',
        invoiceDiscountValue: '50',
        charges: [],
      }
    );

    expect(result.taxableAmount).toBe('950');
    expect(result.discountAmount).toBe('50');
    expect(result.cgstAmount).toBe('85.5');
    expect(result.sgstAmount).toBe('85.5');
    expect(result.totalTax).toBe('171');
    expect(result.grandTotal).toBe('1121');
  });

  it('calculates inclusive tax and interstate IGST', () => {
    const result = calculatePurchaseDocument(
      [{ id: 'line-1', quantity: '1', rate: '1180', taxRate: '18' }],
      {
        businessStateCode: '33',
        supplierStateCode: '29',
        pricesIncludeTax: true,
      }
    );

    expect(result.isInterState).toBe(true);
    expect(result.taxableAmount).toBe('1000');
    expect(result.igstAmount).toBe('180');
    expect(result.grandTotal).toBe('1180');
  });

  it('allocates additional charges by VALUE, QUANTITY, and WEIGHT to item landedCost', () => {
    // 2 items: Item A (qty 2, rate 100 -> 200, weight 10), Item B (qty 8, rate 100 -> 800, weight 90)
    // Additional charge = 100
    const byValue = calculatePurchaseDocument(
      [
        { id: 'a', quantity: '2', rate: '100', weight: '10', taxRate: '0' },
        { id: 'b', quantity: '8', rate: '100', weight: '90', taxRate: '0' },
      ],
      {
        businessStateCode: '33',
        supplierStateCode: '33',
        charges: [{ name: 'Transport', amount: '100', isTaxable: false, allocationMethod: 'VALUE' }],
      }
    );
    expect(byValue.items[0].allocatedCharges).toBe('20');
    expect(byValue.items[1].allocatedCharges).toBe('80');
    expect(byValue.additionalCharges).toBe('100');
    expect(byValue.items[0].landedCost).toBe('110'); // (200 + 20) / 2
    expect(byValue.items[1].landedCost).toBe('110'); // (800 + 80) / 8

    const byWeight = calculatePurchaseDocument(
      [
        { id: 'a', quantity: '2', rate: '100', weight: '10', taxRate: '0' },
        { id: 'b', quantity: '8', rate: '100', weight: '90', taxRate: '0' },
      ],
      {
        businessStateCode: '33',
        supplierStateCode: '33',
        charges: [{ name: 'Transport', amount: '100', isTaxable: false, allocationMethod: 'WEIGHT' }],
      }
    );
    expect(byWeight.items[0].allocatedCharges).toBe('10');
    expect(byWeight.items[1].allocatedCharges).toBe('90');
    expect(byWeight.items[0].landedCost).toBe('105'); // (200 + 10) / 2
    expect(byWeight.items[1].landedCost).toBe('111.25'); // (800 + 90) / 8

    const byQty = calculatePurchaseDocument(
      [
        { id: 'a', quantity: '2', rate: '100', taxRate: '0' },
        { id: 'b', quantity: '8', rate: '100', taxRate: '0' },
      ],
      {
        businessStateCode: '33',
        supplierStateCode: '33',
        charges: [{ name: 'Transport', amount: '100', isTaxable: false, allocationMethod: 'QUANTITY' }],
      }
    );
    expect(byQty.items[0].allocatedCharges).toBe('20');
    expect(byQty.items[1].allocatedCharges).toBe('80');
  });

});
