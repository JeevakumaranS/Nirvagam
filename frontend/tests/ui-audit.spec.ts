import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const WIDTHS = [1440, 1280, 1024, 768, 390] as const;
const TEXT_SIZES = [
  { id: 'small', px: '14px' },
  { id: 'medium', px: '16px' },
  { id: 'large', px: '18px' },
] as const;

const PAGES = [
  { key: 'purchase-grn', path: '/purchases/grn', hasStickySummary: true, hasTable: true },
  { key: 'purchase-order', path: '/purchases/order', hasStickySummary: true, hasTable: true },
  { key: 'purchase-request', path: '/purchases/request', hasStickySummary: false, hasTable: true },
  { key: 'purchase-invoice', path: '/purchases/invoice', hasStickySummary: true, hasTable: true },
] as const;

const SCREENSHOT_DIR = path.resolve(__dirname, '../../tests/screenshots');

interface AuditFailure {
  page: string;
  width: number;
  textSize: string;
  selector: string;
  expected: string;
  actual: string;
}

const allFailures: AuditFailure[] = [];

async function setupMockApi(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('nirvagam_access_token', 'mock-token');
    localStorage.setItem('nirvagam_theme', 'light');
  });

  const mockProfile = {
    id: 'user-1',
    email: 'owner@nirvagam.app',
    firstName: 'Aarav',
    lastName: 'Sharma',
    userRoles: [{ role: { name: 'Owner' } }],
    permissions: ['*'],
    tenant: { id: 't-1', name: 'Nirvagam Retail', slug: 'nirvagam', status: 'ACTIVE' },
    branchAssignments: [
      {
        branch: {
          id: 'b-1',
          name: 'Main Branch',
          stateCode: '33',
          business: { id: 'biz-1', legalName: 'Nirvagam Retail Pvt Ltd', tradeName: 'Nirvagam Retail' },
        },
      },
    ],
  };

  const mockSuppliers = [
    {
      id: 'sup-1',
      name: 'Sri Lakshmi Traders',
      companyName: 'Sri Lakshmi Traders',
      creditPeriodDays: 30,
      stateCode: '33',
      phone: '+91 98765 43210',
    },
    {
      id: 'sup-2',
      name: 'Apex Packaging Co',
      companyName: 'Apex Packaging Co',
      creditPeriodDays: 15,
      stateCode: '29',
      phone: '+91 91234 56789',
    },
  ];

  const mockProducts = [
    {
      id: 'prod-1',
      name: 'Basmati Rice 25kg',
      unit: { id: 'u-kg', symbol: 'KG', name: 'Kilograms' },
      isTaxInclusive: false,
      variants: [
        {
          id: 'var-1',
          name: 'Premium Grade',
          sku: 'RICE-25KG',
          purchasePrice: 1850,
          taxRate: { id: 'tax-5', rate: 5, name: 'GST 5%' },
          isTaxInclusive: false,
        },
      ],
    },
    {
      id: 'prod-2',
      name: 'Sunflower Oil 15L Tin',
      unit: { id: 'u-pcs', symbol: 'PCS', name: 'Pieces' },
      isTaxInclusive: false,
      variants: [
        {
          id: 'var-2',
          name: 'Standard',
          sku: 'OIL-15L',
          purchasePrice: 2100,
          taxRate: { id: 'tax-18', rate: 18, name: 'GST 18%' },
          isTaxInclusive: false,
        },
      ],
    },
  ];

  const mockPo = {
    id: 'po-1',
    orderNumber: 'PO-2026-0042',
    orderDate: '2026-12-07',
    expectedDate: '2026-12-14',
    status: 'ORDER_PLACED',
    supplierId: 'sup-1',
    supplier: mockSuppliers[0],
    subtotal: 3950,
    discountAmount: 0,
    cgstAmount: 235.25,
    sgstAmount: 235.25,
    igstAmount: 0,
    vatAmount: 0,
    additionalChargesTotal: 150,
    roundOff: 0.5,
    grandTotal: 4571,
    balanceAmount: 4571,
    notes: 'Deliver to rear warehouse gate before 5 PM.',
    items: [
      {
        id: 'poi-1',
        variantId: 'var-1',
        itemName: 'Basmati Rice 25kg — Premium Grade',
        quantity: 1,
        unit: 'KG',
        unitRate: 1850,
        taxRate: 5,
        lineTotal: 1850,
      },
      {
        id: 'poi-2',
        variantId: 'var-2',
        itemName: 'Sunflower Oil 15L Tin',
        quantity: 1,
        unit: 'PCS',
        unitRate: 2100,
        taxRate: 18,
        lineTotal: 2100,
      },
    ],
  };

  const mockSo = {
    id: 'so-1',
    invoiceType: 'SALES_ORDER',
    invoiceNumber: 'SO-2026-0118',
    invoiceDate: '2026-12-07',
    dueDate: '2026-12-21',
    status: 'ISSUED',
    customer: { id: 'cust-1', name: 'Meenakshi Super Market', phone: '+91 99887 76655' },
    subtotal: 6050,
    discountAmount: 250,
    cgstAmount: 522,
    sgstAmount: 522,
    igstAmount: 0,
    additionalChargesTotal: 0,
    roundOff: 0,
    grandTotal: 6844,
    balanceAmount: 6844,
    notes: 'Priority dispatch requested.',
    items: [
      {
        id: 'soi-1',
        description: 'Basmati Rice 25kg — Premium Grade',
        quantity: 2,
        unit: 'KG',
        unitPrice: 1950,
        taxRate: 5,
        lineTotal: 3900,
      },
      {
        id: 'soi-2',
        description: 'Sunflower Oil 15L Tin',
        quantity: 1,
        unit: 'PCS',
        unitPrice: 2150,
        taxRate: 18,
        lineTotal: 2150,
      },
    ],
  };

  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/me')) {
      return route.fulfill({ json: mockProfile });
    }
    if (url.includes('/sales/invoices/so-1')) {
      return route.fulfill({ json: mockSo });
    }
    if (url.includes('/sales/invoices')) {
      return route.fulfill({ json: [mockSo] });
    }
    if (url.includes('/purchases/orders/po-1')) {
      return route.fulfill({ json: mockPo });
    }
    if (url.includes('/purchases/orders')) {
      return route.fulfill({ json: [mockPo] });
    }
    if (url.includes('/purchases/suppliers/metrics') || url.includes('/customers') || url.includes('/suppliers')) {
      return route.fulfill({ json: { data: mockSuppliers } });
    }
    if (url.includes('/products/meta/units')) {
      return route.fulfill({
        json: [
          { id: 'u-pcs', symbol: 'PCS', name: 'Pieces', decimalPlaces: 0, isActive: true },
          { id: 'u-kg', symbol: 'KG', name: 'Kilograms', decimalPlaces: 3, isActive: true },
        ],
      });
    }
    if (url.includes('/products/meta/tax-rates')) {
      return route.fulfill({
        json: [
          { id: 'tax-0', rate: 0, name: 'GST 0%', isDefault: false, isActive: true },
          { id: 'tax-5', rate: 5, name: 'GST 5%', isDefault: false, isActive: true },
          { id: 'tax-18', rate: 18, name: 'GST 18%', isDefault: true, isActive: true },
        ],
      });
    }
    if (url.includes('/products')) {
      return route.fulfill({ json: { data: mockProducts } });
    }
    if (url.includes('/purchases/charges')) {
      return route.fulfill({ json: [{ id: 'c1', name: 'Freight' }] });
    }
    if (url.includes('/sales/tax-context')) {
      return route.fulfill({ json: { stateCode: '33', taxRegime: 'GST' } });
    }
    return route.fulfill({ json: [] });
  });
}

test.describe('Orders & Purchase Invoice UI Layout Audit', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test.afterAll(() => {
    if (allFailures.length > 0) {
      console.log('\n=== UI AUDIT FAILURES TABLE ===');
      console.table(allFailures);
    } else {
      console.log('\n=== ALL UI AUDIT CHECKS PASSED (0 FAILURES) ===');
    }
  });

  for (const textSize of TEXT_SIZES) {
    for (const width of WIDTHS) {
      for (const pg of PAGES) {
        test(`${pg.key} @ ${width}px (${textSize.id} ${textSize.px})`, async ({ page }) => {
          const consoleErrors: string[] = [];
          page.on('console', (msg) => {
            if (msg.type() === 'error') {
              consoleErrors.push(msg.text());
            }
          });
          page.on('pageerror', (err) => {
            consoleErrors.push(err.message);
          });

          await setupMockApi(page);
          await page.setViewportSize({ width, height: 900 });
          await page.addInitScript((sz) => {
            localStorage.setItem('nirvagam_text_size', sz);
            localStorage.setItem('nirvagam_text_size_user-1', sz);
          }, textSize.id);

          await page.goto(pg.path, { waitUntil: 'networkidle' });
          await page.waitForSelector('main');
          await page.waitForTimeout(300);

          // Take full-page screenshot for medium text size at {page}-{width}.png
          if (textSize.id === 'medium') {
            await page.screenshot({
              path: path.join(SCREENSHOT_DIR, `${pg.key}-${width}.png`),
              fullPage: true,
            });
          }

          const recordFailure = (selector: string, expected: string, actual: string) => {
            allFailures.push({
              page: pg.key,
              width,
              textSize: textSize.id,
              selector,
              expected,
              actual,
            });
          };

          if (consoleErrors.length > 0) {
            recordFailure('console', '0 console errors', consoleErrors.join(' | '));
          }

          // Run DOM layout checks inside browser context
          const report = await page.evaluate(
            ({ width: vw, hasTable }) => {
              const issues: Array<{ selector: string; expected: string; actual: string }> = [];

              // 1. Horizontal overflow
              const docScroll = document.documentElement.scrollWidth;
              if (docScroll > window.innerWidth + 1) {
                issues.push({
                  selector: 'document.documentElement',
                  expected: `scrollWidth <= ${window.innerWidth}`,
                  actual: `scrollWidth = ${docScroll}`,
                });
              }

              const main = document.querySelector('main');
              if (!main) {
                issues.push({ selector: 'main', expected: 'present', actual: 'missing' });
                return issues;
              }

              // 2. Minimum font size >= 13px (allow small margin 12.8px for subpixel)
              const textEls = main.querySelectorAll('h1,h2,h3,p,span,label,a,button,td,th,input,select,textarea');
              textEls.forEach((el) => {
                const style = window.getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden') return;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) return;
                const text = (el.textContent || '').trim();
                if (!text && !['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
                const fs = parseFloat(style.fontSize);
                if (fs > 0 && fs < 12.8) {
                  issues.push({
                    selector: `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ').slice(0, 2).join('.') : ''}`,
                    expected: 'fontSize >= 13px',
                    actual: `${fs.toFixed(1)}px ("${text.slice(0, 24)}")`,
                  });
                }
              });

              // 3. Click targets >= 40px inside main
              const clickables = main.querySelectorAll('button, a[href]');
              clickables.forEach((el) => {
                const style = window.getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden') return;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) return;
                // Skip inline text links inside table cells/paragraphs
                if (el.tagName === 'A' && !el.className.includes('inline-flex')) return;
                if (rect.height < 39.5 || rect.width < 39.5) {
                  issues.push({
                    selector: `${el.tagName.toLowerCase()}[aria-label="${el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 20)}"]`,
                    expected: 'width >= 40px && height >= 40px',
                    actual: `${Math.round(rect.width)}x${Math.round(rect.height)}px`,
                  });
                }
              });

              // 4. Table header vs cell alignment + numeric tabular-nums (desktop)
              if (hasTable && vw >= 768) {
                const tables = main.querySelectorAll('table');
                tables.forEach((table, tIdx) => {
                  const ths = Array.from(table.querySelectorAll('thead th'));
                  const firstRowTds = Array.from(table.querySelectorAll('tbody tr:first-child td'));
                  if (ths.length && firstRowTds.length === ths.length) {
                    ths.forEach((th, cIdx) => {
                      const td = firstRowTds[cIdx];
                      const thRect = th.getBoundingClientRect();
                      const tdRect = td.getBoundingClientRect();
                      if (Math.abs(thRect.left - tdRect.left) > 2 || Math.abs(thRect.right - tdRect.right) > 2) {
                        issues.push({
                          selector: `table[${tIdx}] col[${cIdx}] (${(th.textContent || '').trim()})`,
                          expected: `left=${Math.round(thRect.left)}, right=${Math.round(thRect.right)} (±2px)`,
                          actual: `left=${Math.round(tdRect.left)}, right=${Math.round(tdRect.right)}`,
                        });
                      }
                      const headerText = (th.textContent || '').toLowerCase();
                      if (/qty|rate|amount|total|items/.test(headerText)) {
                        const tdStyle = window.getComputedStyle(td);
                        const numChild = td.querySelector('span, div') || td;
                        const numStyle = window.getComputedStyle(numChild);
                        if (tdStyle.textAlign !== 'right' && numStyle.textAlign !== 'right') {
                          issues.push({
                            selector: `table[${tIdx}] numeric col (${headerText})`,
                            expected: 'text-align: right',
                            actual: tdStyle.textAlign,
                          });
                        }
                        if (
                          !tdStyle.fontVariantNumeric.includes('tabular-nums') &&
                          !numStyle.fontVariantNumeric.includes('tabular-nums')
                        ) {
                          issues.push({
                            selector: `table[${tIdx}] numeric col (${headerText})`,
                            expected: 'tabular-nums',
                            actual: numStyle.fontVariantNumeric,
                          });
                        }
                      }
                    });
                  }
                });
              }

              // 5. No child extending beyond parent card right edge
              const cards = main.querySelectorAll('section, aside');
              cards.forEach((card, cIdx) => {
                const cRect = card.getBoundingClientRect();
                if (cRect.width === 0) return;
                const children = card.querySelectorAll('input, button, select, table');
                children.forEach((child) => {
                  const style = window.getComputedStyle(child);
                  if (style.display === 'none' || style.visibility === 'hidden') return;
                  // Skip elements inside an intentional horizontal scroll container (overflow-x: auto/scroll)
                  let ancestor: HTMLElement | null = child.parentElement;
                  let insideScrollContainer = false;
                  while (ancestor && ancestor !== card) {
                    const ancStyle = window.getComputedStyle(ancestor);
                    if (ancStyle.overflowX === 'auto' || ancStyle.overflowX === 'scroll') {
                      insideScrollContainer = true;
                      break;
                    }
                    ancestor = ancestor.parentElement;
                  }
                  if (insideScrollContainer) return;
                  const r = child.getBoundingClientRect();
                  if (r.width === 0) return;
                  if (r.right > cRect.right + 2) {
                    issues.push({
                      selector: `card[${cIdx}] > ${child.tagName.toLowerCase()}`,
                      expected: `right <= ${Math.round(cRect.right)}`,
                      actual: `right = ${Math.round(r.right)}`,
                    });
                  }
                });
              });

              // 6. Clipped text check (scrollWidth > clientWidth with overflow:hidden and no title)
              const maybeClipped = main.querySelectorAll('h1,h2,h3,p,span,button,td,th');
              maybeClipped.forEach((el) => {
                const style = window.getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden') return;
                if (style.overflowX === 'hidden' && !el.getAttribute('title')) {
                  if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
                    issues.push({
                      selector: `${el.tagName.toLowerCase()} ("${(el.textContent || '').trim().slice(0, 20)}")`,
                      expected: `scrollWidth <= clientWidth (${el.clientWidth})`,
                      actual: `scrollWidth = ${el.scrollWidth}`,
                    });
                  }
                }
              });

              // 7. Mobile 390px: no desktop table visible
              if (vw === 390 && hasTable) {
                const visibleTables = Array.from(main.querySelectorAll('table')).filter(
                  (t) => window.getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().width > 0,
                );
                if (visibleTables.length > 0) {
                  issues.push({
                    selector: 'table @ 390px',
                    expected: 'hidden on mobile (card view)',
                    actual: `${visibleTables.length} visible table(s)`,
                  });
                }
              }

              return issues;
            },
            { width, hasTable: pg.hasTable },
          );

          for (const issue of report) {
            recordFailure(issue.selector, issue.expected, issue.actual);
          }

          let stickyFailures = 0;
          // 8. Sticky summary card check on desktop (>= 1024px)
          if (pg.hasStickySummary && width >= 1024) {
            const stickyResult = await page.evaluate(async () => {
              const main = document.querySelector('main');
              const aside = document.querySelector('main aside');
              if (!main || !aside) return { ok: false, top: null };
              const mainRect = main.getBoundingClientRect();
              const mainPaddingTop = parseFloat(window.getComputedStyle(main).paddingTop || '0');
              const mainContentTop = mainRect.top + mainPaddingTop;
              const initialOffset = aside.getBoundingClientRect().top - mainContentTop;
              const parentRect = aside.parentElement?.parentElement?.getBoundingClientRect();
              const maxUsefulScroll = parentRect
                ? Math.max(0, parentRect.height - aside.getBoundingClientRect().height - 32)
                : 800;
              const targetScroll = Math.min(800, maxUsefulScroll);
              main.scrollTop = targetScroll;
              await new Promise((r) => setTimeout(r, 150));
              const scrolled = main.scrollTop;
              const currentTop = aside.getBoundingClientRect().top - mainContentTop;
              if (scrolled > initialOffset + 10) {
                return { ok: currentTop >= 0 && currentTop <= 32, top: currentTop };
              }
              return { ok: true, top: currentTop };
            });
            if (!stickyResult.ok) {
              stickyFailures++;
              recordFailure(
                'aside (SummaryCard)',
                'sticky top within 0-32px of scroll container top after scroll',
                `top offset = ${stickyResult.top}`,
              );
            }
          }

          // 9. Summary card consecutive row vertical center spacing === 40px
          if (pg.hasStickySummary && width >= 1024 && textSize.id === 'medium') {
            const centerDiffs = await page.evaluate(() => {
              const rows = Array.from(document.querySelectorAll('[data-summary-row]'));
              const centers = rows.map((el) => {
                const r = el.getBoundingClientRect();
                return r.top + r.height / 2;
              });
              const diffs: number[] = [];
              for (let i = 1; i < centers.length; i++) {
                diffs.push(Number((centers[i] - centers[i - 1]).toFixed(2)));
              }
              return diffs;
            });
            for (const diff of centerDiffs) {
              if (Math.abs(diff - 40) > 1) {
                recordFailure(
                  '[data-summary-row]',
                  'consecutive row center distance = 40px',
                  `${diff}px`,
                );
              }
            }
          }

          expect(
            report.length + consoleErrors.length + stickyFailures,
            `Found ${report.length} layout issues, ${stickyFailures} sticky issues, and ${consoleErrors.length} console errors on ${pg.key} @ ${width}px (${textSize.id})`,
          ).toBe(0);
        });
      }
    }
  }
});
