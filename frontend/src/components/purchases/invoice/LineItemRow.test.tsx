import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { LineItemRow, INVOICE_ITEM_GRID_STYLE } from './LineItemRow';

const baseVariants = [
  {
    id: 'var-1',
    name: 'Basmati Rice',
    sublabel: 'RICE-1 · KG · Stock: 25 KG',
    label: 'Basmati Rice — Standard (RICE-1)',
    sku: 'RICE-1',
    purchasePrice: 150,
    taxRate: 5,
    isTaxInclusive: false,
    unit: 'KG',
  },
];

const units = [{ id: 'u1', symbol: 'KG', name: 'Kilograms' }, { id: 'u2', symbol: 'PCS', name: 'Pieces' }];
const taxRates = [{ id: 't1', rate: 5, name: 'GST 5%' }, { id: 't2', rate: 18, name: 'GST 18%' }];

describe('Purchase Invoice LineItemRow', () => {
  it('displays real last purchase rate, date, supplier, Use button, and percentage diff indicator', () => {
    const onChange = jest.fn();
    render(
      <LineItemRow
        index={0}
        line={{
          variantId: 'var-1',
          itemName: 'Basmati Rice — Standard (RICE-1)',
          unit: 'KG',
          quantity: '2',
          unitRate: '165',
          taxRate: '5',
        }}
        variants={baseVariants}
        units={units}
        taxRates={taxRates}
        defaultTaxRate="5"
        lastPurchase={{
          status: 'loaded',
          found: true,
          fromSelectedSupplier: true,
          rate: 160,
          date: '2026-12-02T00:00:00.000Z',
          supplierName: 'Ananda Traders',
          quantity: 10,
          unit: 'KG',
          gstRate: 5,
          billNumber: 'PINV-101',
        }}
        onChange={onChange}
        onRemove={jest.fn()}
      />,
    );

    expect(screen.getAllByText(/Last: ₹160\.00 \/ KG/)[0]).toBeTruthy();
    expect(screen.getAllByText(/Ananda Traders/)[0]).toBeTruthy();
    expect(screen.getAllByText(/▲ 3\.1% vs last/)[0]).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /Use ₹160\.00/ })[0]);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ unitRate: '160' }));
  });

  it('shows "No previous purchase" for never-purchased products and shares fixed grid template', () => {
    expect(INVOICE_ITEM_GRID_STYLE.gridTemplateColumns).toBe(
      'minmax(220px,1fr) 90px 110px 130px 100px 130px 40px',
    );
    render(
      <LineItemRow
        index={0}
        line={{
          variantId: 'var-1',
          itemName: 'Basmati Rice — Standard (RICE-1)',
          unit: 'KG',
          quantity: '1',
          unitRate: '150',
          taxRate: '5',
        }}
        variants={baseVariants}
        units={units}
        taxRates={taxRates}
        defaultTaxRate="5"
        lastPurchase={{ status: 'loaded', found: false }}
        onChange={jest.fn()}
        onRemove={jest.fn()}
      />,
    );

    expect(screen.getAllByText('No previous purchase').length).toBeGreaterThan(0);
  });
});
