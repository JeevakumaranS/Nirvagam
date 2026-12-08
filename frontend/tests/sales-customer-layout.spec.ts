import { expect, test } from '@playwright/test';

const customer = {
  id: 'cust-layout-1',
  name: 'Layout Test Customer',
  companyName: 'Layout Test Company',
  gstin: '29ABCDE1234F1Z5',
  billingAddress: '18 Market Road, Commercial District, Bengaluru',
  billingCity: 'Bengaluru',
  billingPincode: '560001',
  billingStateCode: '29',
  shippingStateCode: '29',
  creditPeriodDays: 45,
  outstandingBalance: 12500,
};

const alternateCustomer = {
  id: 'cust-layout-2',
  name: 'Alternate Layout Customer',
  companyName: 'Alternate Company',
  gstin: '33ABCDE1234F1Z5',
  billingAddress:
    'Unit 8, Old Airport Road, Industrial Estate, Near Central Depot, Chennai',
  billingCity: 'Chennai',
  billingPincode: '600001',
  billingStateCode: '33',
  shippingStateCode: '33',
  creditPeriodDays: 15,
  outstandingBalance: 0,
};

const products = [
  {
    id: 'prod-rice',
    name: 'Basmati Rice 25kg',
    hsnCode: '1006',
    unit: { symbol: 'KG', name: 'Kilograms' },
    isTaxInclusive: false,
    variants: [
      {
        id: 'var-rice',
        sku: 'RICE-25KG',
        retailPrice: 1250,
        taxRate: { rate: 5 },
        isTaxInclusive: false,
        totalStock: 30,
      },
    ],
  },
  {
    id: 'prod-oil',
    name: 'Sunflower Oil 15L',
    hsnCode: '1512',
    unit: { symbol: 'PCS', name: 'Pieces' },
    isTaxInclusive: false,
    variants: [
      {
        id: 'var-oil',
        sku: 'OIL-15L',
        retailPrice: 2100,
        taxRate: { rate: 18 },
        isTaxInclusive: false,
        totalStock: 40,
      },
    ],
  },
];

async function setupMocks(
  page: import('@playwright/test').Page,
  invoices: any[] = [],
) {
  await page.addInitScript(() => {
    localStorage.setItem('nirvagam_access_token', 'mock-token');
    localStorage.setItem('nirvagam_theme', 'light');
  });

  await page.route('**/api/v1/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/auth/me')) {
      return route.fulfill({
        json: {
          id: 'user-layout',
          email: 'owner@example.test',
          firstName: 'Test',
          lastName: 'Owner',
          userRoles: [{ role: { name: 'Owner' } }],
          permissions: ['*'],
          tenant: { id: 'tenant-layout', name: 'Test Workspace', status: 'ACTIVE' },
          branchAssignments: [
            {
              branch: {
                id: 'branch-layout',
                name: 'Main Branch',
                stateCode: '33',
                business: { id: 'business-layout', legalName: 'Test Business' },
              },
            },
          ],
        },
      });
    }
    if (pathname.endsWith('/customers')) {
      return route.fulfill({ json: { data: [customer, alternateCustomer] } });
    }
    if (pathname.endsWith('/sales/tax-context')) {
      return route.fulfill({ json: { stateCode: '33', registered: true } });
    }
    if (pathname.endsWith('/products/meta/tax-rates')) {
      return route.fulfill({
        json: [
          { id: 'tax-18', rate: 18, isDefault: true, isActive: true },
          { id: 'tax-5', rate: 5, isDefault: false, isActive: true },
        ],
      });
    }
    if (pathname.includes('/products/meta/')) {
      return route.fulfill({ json: [] });
    }
    if (pathname.includes('/products')) {
      return route.fulfill({ json: { meta: {}, data: products } });
    }
    if (pathname.endsWith('/purchases/additional-charges')) {
      return route.fulfill({
        json: [
          { id: 'charge-freight', name: 'Freight', isActive: true },
          { id: 'charge-packing', name: 'Packing', isActive: true },
          { id: 'charge-delivery', name: 'Delivery Charges', isActive: true },
          { id: 'charge-insurance', name: 'Insurance', isActive: true },
        ],
      });
    }
    if (pathname.endsWith('/sales/invoices')) {
      return route.fulfill({
        json: { meta: {}, data: invoices },
      });
    }
    return route.fulfill({ json: [] });
  });
}

for (const width of [1440, 1280, 1024]) {
  test(`item inputs align within each row at ${width}px`, async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/sales/new', { waitUntil: 'networkidle' });

    const productSearch = page.getByPlaceholder('Search products by name, SKU, or HSN...');
    await productSearch.fill('Basmati Rice');
    await page.getByRole('button', { name: /Basmati Rice 25kg/ }).click();
    await productSearch.fill('Sunflower Oil');
    await page.getByRole('button', { name: /Sunflower Oil 15L/ }).click();

    const rows = await page.evaluate(() => {
      const visible = (input: HTMLInputElement) => {
        const rect = input.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };
      return Array.from(
        document.querySelectorAll<HTMLInputElement>(
          'input[aria-label^="Quantity for "]',
        ),
      )
        .filter(visible)
        .map((quantityInput) => {
          const itemName = quantityInput.getAttribute('aria-label')?.replace(
            'Quantity for ',
            '',
          );
          const row = quantityInput.closest('.sales-items-grid');
          const outerRow = row?.parentElement;
          const rateInput = row?.querySelector<HTMLInputElement>(
            `input[aria-label="Rate for ${itemName}"]`,
          );
          const discountInput = row?.querySelector<HTMLInputElement>(
            `input[aria-label="Discount percentage for ${itemName}"]`,
          );
          const quantityWrapper = quantityInput.parentElement;
          const unitLabel = quantityWrapper?.querySelector('span');
          const card = row?.closest('.sales-items-container');
          if (
            !row ||
            !outerRow ||
            !rateInput ||
            !discountInput ||
            !quantityWrapper ||
            !unitLabel ||
            !card
          ) {
            return null;
          }

          const rect = (element: HTMLElement) => {
            const bounds = element.getBoundingClientRect();
            return { top: bounds.top, bottom: bounds.bottom, height: bounds.height };
          };
          const rowBounds = outerRow.getBoundingClientRect();
          const unitFits = ['KG', 'BOX', 'DOZEN'].map((unit) => {
            const originalUnit = unitLabel.textContent;
            unitLabel.textContent = unit;
            const unitBounds = unitLabel.getBoundingClientRect();
            const inputBounds = quantityInput.getBoundingClientRect();
            const wrapperBounds = quantityWrapper.getBoundingClientRect();
            const wrapperStyle = getComputedStyle(quantityWrapper);
            const fits =
              unitLabel.scrollWidth <= unitLabel.clientWidth &&
              unitBounds.right <=
                wrapperBounds.right - Number.parseFloat(wrapperStyle.paddingRight) + 1 &&
              unitBounds.left - inputBounds.right >=
                Number.parseFloat(wrapperStyle.columnGap) - 1;
            unitLabel.textContent = originalUnit;
            return fits;
          });
          const cardBounds = card.getBoundingClientRect();
          const cardStyle = getComputedStyle(card);
          const qtyHeaderCell = card.querySelector('.sales-items-grid')?.children[1];
          const headerTextRange = document.createRange();
          if (qtyHeaderCell) headerTextRange.selectNodeContents(qtyHeaderCell);
          const headerTextRight = headerTextRange.getBoundingClientRect().right;
          const quantityInputBounds = quantityInput.getBoundingClientRect();
          return {
            quantity: rect(quantityInput),
            rate: rect(rateInput),
            discount: rect(discountInput),
            rowCenter: rowBounds.top + rowBounds.height / 2,
            quantityColumnWidth: row.children[1].getBoundingClientRect().width,
            quantityHeaderAligned:
              Math.abs(
                headerTextRight -
                  (quantityInputBounds.right -
                    Number.parseFloat(getComputedStyle(quantityInput).paddingRight)),
              ) <= 1,
            unitFits,
            cardHasNoHorizontalOverflow:
              card.scrollWidth <= card.clientWidth &&
              quantityWrapper.getBoundingClientRect().right <=
                cardBounds.right -
                  Number.parseFloat(cardStyle.borderRightWidth) -
                  Number.parseFloat(cardStyle.paddingRight) +
                  1,
          };
        });
    });

    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).not.toBeNull();
      if (!row) continue;
      expect(Math.abs(row.quantity.top - row.rate.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(row.quantity.bottom - row.rate.bottom)).toBeLessThanOrEqual(1);
      expect(Math.abs(row.quantity.top - row.discount.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(row.quantity.bottom - row.discount.bottom)).toBeLessThanOrEqual(1);
      expect(row.quantity.height).toBeCloseTo(44, 1);
      expect(row.rate.height).toBeCloseTo(44, 1);
      expect(row.discount.height).toBeCloseTo(44, 1);
      expect(row.quantityColumnWidth).toBeCloseTo(128, 1);
      expect(row.quantityHeaderAligned).toBe(true);
      expect(row.unitFits).toEqual([true, true, true]);
      expect(row.cardHasNoHorizontalOverflow).toBe(true);
      for (const input of [row.quantity, row.rate, row.discount]) {
        const inputCenter = input.top + input.height / 2;
        expect(Math.abs(inputCenter - row.rowCenter)).toBeLessThanOrEqual(2);
      }
    }
  });
}

for (const width of [1440, 767, 390]) {
  test(`customer selection preserves following card positions at ${width}px`, async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/sales/new', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Customer' })).toBeVisible();

    const customerCard = page
      .locator('main section')
      .filter({ has: page.getByRole('heading', { name: 'Customer' }) });
    const customerStrip = customerCard.locator('[data-customer-info-strip]');
    await expect(customerStrip).toBeVisible();
    await expect(customerStrip.getByText('Select a customer to see their details')).toBeVisible();
    await customerStrip.evaluate((element) =>
      element.setAttribute('data-node-observed', 'true'),
    );

    const measureCustomerFields = () =>
      customerCard.evaluate((card) => {
        const customer = card.querySelector('[aria-label="Select Customer"]');
        const placeOfSupply = card.querySelector('[aria-label="Place of Supply"]');
        const main = card.closest('main');
        const position = (element: Element | null) => {
          if (!element || !main) return null;
          return {
            x: element.getBoundingClientRect().left,
            y:
              element.getBoundingClientRect().top -
              main.getBoundingClientRect().top +
              main.scrollTop,
          };
        };
        return {
          sameRow:
            Boolean(customer?.closest('.grid')) &&
            customer?.closest('.grid') === placeOfSupply?.closest('.grid'),
          customer: position(customer),
          placeOfSupply: position(placeOfSupply),
          stripHeight:
            card.querySelector('[data-customer-info-strip]')?.getBoundingClientRect()
              .height || 0,
        };
      });

    const fieldsBefore = await measureCustomerFields();
    expect(fieldsBefore.sameRow).toBe(true);
    if (!fieldsBefore.customer || !fieldsBefore.placeOfSupply) {
      throw new Error('Customer and Place of Supply controls must be present.');
    }
    if (width < 768) {
      expect(
        Math.abs(fieldsBefore.placeOfSupply.x - fieldsBefore.customer.x),
      ).toBeLessThanOrEqual(1);
      expect(fieldsBefore.placeOfSupply.y).toBeGreaterThan(fieldsBefore.customer.y);
    } else {
      expect(fieldsBefore.placeOfSupply.x).toBeGreaterThan(fieldsBefore.customer.x);
      expect(
        Math.abs(fieldsBefore.placeOfSupply.y - fieldsBefore.customer.y),
      ).toBeLessThanOrEqual(1);
    }

    const measureCards = () =>
      page.locator('main section').evaluateAll((sections) =>
        sections.map((section) => {
          const main = section.closest('main');
          return {
            title: section.querySelector('h2')?.textContent?.trim() || '',
            y:
              section.getBoundingClientRect().top -
              (main?.getBoundingClientRect().top || 0) +
              (main?.scrollTop || 0),
          };
        }),
      );

    const before = await measureCards();
    const customerIndex = before.findIndex((card) => card.title === 'Customer');
    expect(customerIndex).toBeGreaterThanOrEqual(0);
    const followingCardsBefore = before.slice(customerIndex + 1);
    const heightBefore = await page.locator('main').evaluate((main) => main.scrollHeight);

    await page.getByRole('button', { name: 'Select Customer' }).click();
    await page.getByRole('option', { name: /Layout Test Customer/ }).click();
    await expect(page.getByRole('button', { name: 'Select Customer' })).toContainText(
      'Layout Test Customer',
    );
    await expect(page.getByRole('button', { name: 'Place of Supply' })).toBeVisible();
    await expect(customerStrip).toHaveAttribute('data-node-observed', 'true');
    await expect(customerStrip.getByText('Select a customer to see their details')).toBeHidden();
    const fieldsAfter = await measureCustomerFields();
    expect(fieldsAfter.sameRow).toBe(true);
    expect(fieldsAfter.customer).toEqual(fieldsBefore.customer);
    expect(fieldsAfter.placeOfSupply).toEqual(fieldsBefore.placeOfSupply);
    expect(Math.abs(fieldsAfter.stripHeight - fieldsBefore.stripHeight)).toBeLessThanOrEqual(1);

    const after = await measureCards();
    const afterCustomerIndex = after.findIndex((card) => card.title === 'Customer');
    const followingCardsAfter = after.slice(afterCustomerIndex + 1);
    expect(followingCardsAfter.map((card) => card.title)).toEqual(
      followingCardsBefore.map((card) => card.title),
    );
    followingCardsAfter.forEach((card, index) => {
      expect(
        Math.abs(card.y - followingCardsBefore[index].y),
        `${card.title} card moved from y=${followingCardsBefore[index].y} to y=${card.y}`,
      ).toBeLessThanOrEqual(1);
    });

    const heightAfter = await page.locator('main').evaluate((main) => main.scrollHeight);
    expect(Math.abs(heightAfter - heightBefore)).toBeLessThanOrEqual(1);

    await page.getByRole('button', { name: 'Select Customer' }).click();
    await page.getByRole('option', { name: /Alternate Layout Customer/ }).click();
    await expect(page.getByRole('button', { name: 'Select Customer' })).toContainText(
      'Alternate Layout Customer',
    );

    const afterChange = await measureCards();
    const afterChangeCustomerIndex = afterChange.findIndex(
      (card) => card.title === 'Customer',
    );
    const followingCardsAfterChange = afterChange.slice(afterChangeCustomerIndex + 1);
    followingCardsAfterChange.forEach((card, index) => {
      expect(
        Math.abs(card.y - followingCardsBefore[index].y),
        `${card.title} card moved after changing customer`,
      ).toBeLessThanOrEqual(1);
    });
    const heightAfterChange = await page
      .locator('main')
      .evaluate((main) => main.scrollHeight);
    expect(Math.abs(heightAfterChange - heightBefore)).toBeLessThanOrEqual(1);
  });
}

test('sales summary conditionally expands inline GST and charge details', async ({ page }) => {
  await setupMocks(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/sales/new', { waitUntil: 'networkidle' });

  const summary = page
    .locator('aside')
    .filter({ has: page.getByRole('heading', { name: 'Summary' }) });
  await expect(summary).toBeVisible();

  const topRows = summary.locator('[data-summary-rows] [data-summary-row]');
  const rowHeights = () =>
    topRows.evaluateAll((rows) =>
      rows.map((row) => row.getBoundingClientRect().height),
    );
  const isDirectBreakdown = (section: 'gst' | 'charges') =>
    summary.evaluate((card, sectionName) => {
      const wrapper = card.querySelector(
        `[data-summary-section="${sectionName}"]`,
      );
      const row = wrapper?.querySelector('[data-summary-row]');
      const breakdown = wrapper?.querySelector(
        `#sales-summary-${sectionName}-breakdown`,
      );
      return Boolean(
        wrapper &&
          row &&
          breakdown &&
          breakdown.parentElement === wrapper &&
          row.nextElementSibling === breakdown,
      );
    }, section);

  await expect(topRows).toHaveCount(5);
  expect(await rowHeights()).toEqual([40, 40, 40, 40, 40]);
  await expect(summary.locator('[data-summary-section="gst"]')).toHaveCount(0);
  await expect(summary.locator('[data-summary-section="charges"]')).toHaveCount(0);
  await expect(summary.locator('[data-summary-row="gst"]')).not.toHaveAttribute(
    'aria-expanded',
    /./,
  );
  await expect(summary.locator('[data-summary-row="charges"]')).not.toHaveAttribute(
    'aria-expanded',
    /./,
  );
  await expect(summary.getByText('No extra charges added')).toHaveCount(0);
  await expect(summary.getByRole('button', { name: 'Add charge' })).toHaveCount(0);
  await expect(summary).toHaveAttribute('data-scrollable', 'false');
  await expect(summary).toHaveCSS('overflow-y', 'hidden');

  const productSearch = page.getByPlaceholder(
    'Search products by name, SKU, or HSN...',
  );
  await productSearch.fill('Sunflower Oil');
  await page.getByRole('button', { name: /Sunflower Oil 15L/ }).click();

  const gstRow = summary.locator('[data-summary-row="gst"]');
  await expect(summary.locator('[data-summary-section="gst"]')).toHaveCount(1);
  await expect(gstRow).toHaveAttribute('aria-expanded', 'false');
  await expect(summary.locator('[data-summary-section="charges"]')).toHaveCount(0);
  expect(await isDirectBreakdown('gst')).toBe(true);
  expect(await rowHeights()).toEqual([40, 40, 40, 40, 40]);

  await gstRow.click();
  await expect(summary.locator('#sales-summary-gst-breakdown')).toBeVisible();
  await expect(summary.getByText('Taxable amount')).toBeVisible();
  await expect(summary.getByText('CGST (9%)')).toBeVisible();
  await expect(summary.getByText('SGST (9%)')).toBeVisible();
  expect(
    await summary
      .locator('#sales-summary-gst-breakdown > div')
      .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height)),
  ).toEqual([32, 32, 32]);

  const chargesCard = page
    .locator('main section')
    .filter({
      has: page.getByRole('heading', {
        name: 'Add discount or extra charges (optional)',
      }),
    });
  await chargesCard.locator('button[aria-expanded]').click();
  await chargesCard.getByRole('button', { name: 'Add charge' }).click();
  const chargeAmount = chargesCard.locator('input[placeholder="0.00"]').last();
  await chargeAmount.fill('125');

  const chargesRow = summary.locator('[data-summary-row="charges"]');
  await expect(summary.locator('[data-summary-section="charges"]')).toHaveCount(1);
  await expect(chargesRow).toHaveAttribute('aria-expanded', 'false');
  await expect(summary.locator('[data-summary-section="gst"]')).toHaveCount(1);
  expect(await isDirectBreakdown('charges')).toBe(true);
  expect(await rowHeights()).toEqual([40, 40, 40, 40, 40]);

  await chargesRow.click();
  await expect(summary.locator('#sales-summary-charges-breakdown')).toBeVisible();
  await expect(
    summary.locator('#sales-summary-charges-breakdown').getByText('Freight'),
  ).toBeVisible();
  await expect(
    summary.locator('#sales-summary-charges-breakdown').getByText('₹125.00'),
  ).toBeVisible();
  await expect(summary.getByRole('button', { name: 'Add charge' })).toHaveCount(0);
  expect(await isDirectBreakdown('gst')).toBe(true);
  expect(await isDirectBreakdown('charges')).toBe(true);
  expect(await rowHeights()).toEqual([40, 40, 40, 40, 40]);

  await page.setViewportSize({ width: 1440, height: 500 });
  await expect(summary).toHaveAttribute('data-scrollable', 'true');
  await expect(summary).toHaveCSS('overflow-y', 'auto');
  expect(
    await summary.evaluate((card) => ({
      height: card.getBoundingClientRect().height,
      maxHeight: Number.parseFloat(getComputedStyle(card).maxHeight),
      scrolls: card.scrollHeight > card.clientHeight,
    })),
  ).toEqual({ height: 468, maxHeight: 468, scrolls: true });

  await page.setViewportSize({ width: 1440, height: 900 });
  await chargesCard.getByRole('button', { name: 'Remove charge' }).click();
  await expect(summary.locator('[data-summary-section="charges"]')).toHaveCount(0);
  await expect(summary.locator('[data-summary-row="charges"]')).not.toHaveAttribute(
    'aria-expanded',
    /./,
  );

  await chargesCard.getByRole('button', { name: 'Add charge' }).click();
  await chargesCard.locator('input[placeholder="0.00"]').last().fill('125');
  await expect(summary.locator('[data-summary-section="charges"]')).toHaveCount(1);
  await expect(summary.locator('[data-summary-row="charges"]')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

for (const width of [1440, 1280, 1024, 768, 390]) {
  test(`discount charge rows remain aligned and fit at ${width}px`, async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/sales/new', { waitUntil: 'networkidle' });

    const chargeCard = page
      .locator('main section')
      .filter({
        has: page.getByRole('heading', {
          name: 'Add discount or extra charges (optional)',
        }),
      });
    await chargeCard.locator('button[aria-expanded]').click();
    await expect(
      chargeCard.getByText(
        'Bill-level discount, freight, packing, or internal notes',
      ),
    ).toBeVisible();
    await expect(chargeCard.getByRole('button', { name: 'Add charge' })).toBeVisible();
    await chargeCard.getByRole('button', { name: 'Add charge' }).click();

    await chargeCard.getByRole('button', { name: 'Charge type 1' }).click();
    await page.getByRole('option', { name: 'Insurance' }).click();
    await chargeCard.getByLabel('Charge amount 1').fill('100');

    const summary = page
      .locator('aside')
      .filter({ has: page.getByRole('heading', { name: 'Summary' }) });
    await expect(summary.locator('[data-summary-row="charges"]')).toContainText('₹100.00');
    await expect(summary.locator('[data-summary-row="gst"]')).toContainText('₹0.00');
    await expect(summary.locator('[data-summary-section="gst"]')).toHaveCount(0);
    await summary.locator('[data-summary-row="charges"]').click();
    await expect(
      summary.locator('#sales-summary-charges-breakdown').getByText('Insurance'),
    ).toBeVisible();
    await expect(summary.getByText('Taxable amount')).toHaveCount(0);

    await chargeCard.getByRole('button', { name: 'Add charge' }).click();
    await chargeCard.getByLabel('Charge amount 2').fill('25');
    await chargeCard.getByLabel('Charge amount 2').press('Enter');
    await expect(chargeCard.getByLabel('Charge type 3')).toBeVisible();

    const geometry = await chargeCard.evaluate((card) => {
      const ids = ['charge-type-0'];
      const controls = ids.map((id) => {
        const element = card.querySelector<HTMLElement>(`#${id}`);
        if (!element) return null;
        const bounds = element.getBoundingClientRect();
        return { top: bounds.top, bottom: bounds.bottom, height: bounds.height };
      });
      const amountWrapper = card.querySelector<HTMLElement>(
        '[data-charge-amount-wrapper="0"]',
      );
      if (amountWrapper) {
        const bounds = amountWrapper.getBoundingClientRect();
        controls.splice(2, 0, {
          top: bounds.top,
          bottom: bounds.bottom,
          height: bounds.height,
        });
      }
      const deleteButton = card.querySelector<HTMLElement>(
        'button[aria-label="Remove charge 1"]',
      );
      const deleteBounds = deleteButton?.getBoundingClientRect();
      const cardBounds = card.getBoundingClientRect();
      return {
        controls,
        deleteControl: deleteBounds
          ? {
              top: deleteBounds.top,
              bottom: deleteBounds.bottom,
              height: deleteBounds.height,
            }
          : null,
        cardFits: card.scrollWidth <= card.clientWidth,
        documentFits:
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
        cardRight: cardBounds.right,
      };
    });

    expect(geometry.controls).toHaveLength(2);
    expect(geometry.controls.every(Boolean)).toBe(true);
    for (const control of geometry.controls) {
      if (!control) continue;
      expect(control.height).toBeCloseTo(44, 1);
    }
    expect(geometry.deleteControl?.height).toBeCloseTo(40, 1);
    if (width >= 768) {
      const tops = geometry.controls.map((control) => control?.top || 0);
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
      const fieldCenter =
        geometry.controls[0]!.top + geometry.controls[0]!.height / 2;
      const deleteCenter =
        geometry.deleteControl!.top + geometry.deleteControl!.height / 2;
      expect(Math.abs(fieldCenter - deleteCenter)).toBeLessThanOrEqual(2);
    } else {
      for (let index = 1; index < geometry.controls.length; index += 1) {
        const previous = geometry.controls[index - 1];
        const current = geometry.controls[index];
        if (!previous || !current) continue;
        expect(current.top).toBeGreaterThanOrEqual(previous.bottom);
      }
    }
    expect(geometry.cardFits).toBe(true);
    expect(geometry.documentFits).toBe(true);

    await chargeCard.getByRole('button', { name: 'Remove charge 3' }).click();
    await chargeCard.getByRole('button', { name: 'Remove charge 2' }).click();
    await chargeCard.getByRole('button', { name: 'Remove charge 1' }).click();
    await expect(chargeCard.getByRole('button', { name: 'Add charge' })).toBeVisible();
    await expect(summary.locator('[data-summary-section="charges"]')).toHaveCount(0);
  });
}

test('discount percentage and amount validation appears after blur', async ({ page }) => {
  await setupMocks(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/sales/new', { waitUntil: 'networkidle' });

  const productSearch = page.getByPlaceholder(
    'Search products by name, SKU, or HSN...',
  );
  await productSearch.fill('Basmati Rice');
  await page.getByRole('button', { name: /Basmati Rice 25kg/ }).click();

  const chargeCard = page
    .locator('main section')
    .filter({
      has: page.getByRole('heading', {
        name: 'Add discount or extra charges (optional)',
      }),
    });
  await chargeCard.locator('button[aria-expanded]').click();
  const discount = chargeCard.getByLabel('Discount value');
  const discountGeometry = await chargeCard
    .locator('[data-overall-discount-controls]')
    .evaluate((controls) => {
      const input = controls.querySelector('input')!.getBoundingClientRect();
      const toggle = controls
        .querySelector('[data-discount-unit-toggle]')!
        .getBoundingClientRect();
      const selectedButton = controls.querySelector<HTMLButtonElement>(
        '[data-discount-unit-toggle] button[aria-pressed="true"]',
      )!;
      const colorProbe = document.createElement('span');
      colorProbe.style.backgroundColor = 'var(--color-accent)';
      selectedButton.parentElement!.append(colorProbe);
      const selectedColor = getComputedStyle(selectedButton).backgroundColor;
      const accentColor = getComputedStyle(colorProbe).backgroundColor;
      colorProbe.remove();
      return {
        inputHeight: input.height,
        toggleHeight: toggle.height,
        topDifference: Math.abs(input.top - toggle.top),
        gap: toggle.left - input.right,
        selectedColor,
        accentColor,
      };
    });
  expect(discountGeometry.inputHeight).toBe(44);
  expect(discountGeometry.toggleHeight).toBe(44);
  expect(discountGeometry.topDifference).toBeLessThanOrEqual(1);
  expect(discountGeometry.gap).toBe(8);
  expect(discountGeometry.selectedColor).toBe(discountGeometry.accentColor);

  await discount.fill('101');
  await discount.blur();
  await expect(
    chargeCard.getByText('Discount percentage must be between 0 and 100.'),
  ).toBeVisible();

  await discount.fill('10');
  await chargeCard.getByRole('button', { name: '₹', exact: true }).click();
  await discount.fill('1251');
  await discount.blur();
  await expect(
    chargeCard.getByText(
      'Discount must be zero or more and cannot exceed the subtotal before tax.',
    ),
  ).toBeVisible();
});

test('opening and closing discount charges does not move cards above it', async ({
  page,
}) => {
  await setupMocks(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/sales/new', { waitUntil: 'networkidle' });

  const chargeCard = page
    .locator('main section')
    .filter({
      has: page.getByRole('heading', {
        name: 'Add discount or extra charges (optional)',
      }),
    });
  const precedingCardPositions = () =>
    chargeCard.evaluate((target) => {
      const sections = Array.from(document.querySelectorAll('main section'));
      const targetIndex = sections.indexOf(target);
      return {
        targetIndex,
        positions: sections
          .slice(0, targetIndex)
          .map(
            (section) =>
              section.getBoundingClientRect().top + window.scrollY,
          ),
      };
    });

  const before = await precedingCardPositions();
  const toggle = chargeCard.locator('button[aria-expanded]');
  await toggle.evaluate((button) => (button as HTMLButtonElement).click());
  const opened = await precedingCardPositions();
  await toggle.evaluate((button) => (button as HTMLButtonElement).click());
  const closed = await precedingCardPositions();

  expect(opened.targetIndex).toBe(before.targetIndex);
  expect(closed.targetIndex).toBe(before.targetIndex);
  expect(opened.positions).toHaveLength(before.positions.length);
  expect(closed.positions).toHaveLength(before.positions.length);
  for (let index = 0; index < before.positions.length; index += 1) {
    expect(
      Math.abs(opened.positions[index] - before.positions[index]),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(closed.positions[index] - before.positions[index]),
    ).toBeLessThanOrEqual(1);
  }
});

test('converted proformas hide the invoice reference and cancel action', async ({
  page,
}) => {
  await setupMocks(page, [
    {
      id: 'proforma-converted',
      invoiceNumber: 'PI-0001',
      invoiceType: 'PROFORMA',
      documentStatus: 'POSTED',
      paymentStatus: 'PAID',
      invoiceDate: '2026-12-01',
      taxableAmount: 100,
      totalTax: 18,
      grandTotal: 118,
      paidAmount: 118,
      customer: { name: 'Converted Customer' },
      items: [],
      adjustments: [
        {
          invoiceType: 'TAX_INVOICE',
          invoiceNumber: 'TI-0042',
          documentStatus: 'POSTED',
        },
      ],
    },
  ]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/sales', { waitUntil: 'networkidle' });

  const proformaRow = page
    .getByRole('row')
    .filter({ hasText: 'PI-0001' });
  const documentStatusCell = proformaRow.getByRole('cell').nth(6);
  await expect(documentStatusCell).toHaveText('Converted');
  await expect(proformaRow).not.toContainText('TI-0042');
  await expect(proformaRow.getByTitle('Cancel Document')).toHaveCount(0);
  await expect(
    proformaRow.getByTitle('Convert Proforma to Tax Invoice / Bill of Supply'),
  ).toHaveCount(0);
});
