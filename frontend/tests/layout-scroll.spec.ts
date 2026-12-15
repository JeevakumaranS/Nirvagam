import { expect, test } from '@playwright/test';

const SIDEBAR_ROUTES = [
  '/dashboard',
  '/sales',
  '/pos',
  '/purchases',
  '/inventory',
  '/inventory?tab=products',
  '/inventory?tab=levels&limit=100',
  '/partners',
  '/accounting',
  '/books',
  '/expense-income',
  '/reports',
  '/gst',
  '/settings/business',
  '/team/users',
  '/settings/roles',
  '/settings/customization',
];

const VIEWPORTS = [
  { name: 'desktop-1280', width: 1280, height: 720 },
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'mobile-375', width: 375, height: 812 },
];

test.describe('Global Layout Scroll & Page Size URL Sync', () => {
  for (const vp of VIEWPORTS) {
    test(`no extra bottom scroll space or horizontal overflow at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of SIDEBAR_ROUTES) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);

        const metrics = await page.evaluate(() => {
          const doc = document.documentElement;
          const main = document.querySelector('main');
          const children = main ? Array.from(main.querySelectorAll('*')) : [];
          let maxBottom = 0;
          let offender: { selector: string; height: number; bottom: number } | null = null;

          for (const el of children) {
            const style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'fixed') {
              continue;
            }
            const rect = el.getBoundingClientRect();
            const absBottom = rect.bottom + window.scrollY;
            if (rect.height > 0 && absBottom > maxBottom) {
              maxBottom = absBottom;
              offender = {
                selector: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${
                  typeof el.className === 'string' && el.className.trim()
                    ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
                    : ''
                }`,
                height: Math.round(rect.height),
                bottom: Math.round(absBottom),
              };
            }
          }

          const footer = document.querySelector('aside span.font-mono');
          const footerRect = footer ? footer.getBoundingClientRect() : null;

          return {
            scrollHeight: doc.scrollHeight,
            innerHeight: window.innerHeight,
            scrollWidth: doc.scrollWidth,
            innerWidth: window.innerWidth,
            maxBottom: Math.round(maxBottom),
            offender,
            footerBottom: footerRect ? Math.round(footerRect.bottom) : null,
          };
        });

        // No horizontal page scroll
        expect(
          metrics.scrollWidth,
          `${route} (${vp.name}) horizontal overflow`,
        ).toBeLessThanOrEqual(metrics.innerWidth + 1);

        // No extra blank scroll space below last content
        if (metrics.maxBottom <= metrics.innerHeight) {
          expect(
            metrics.scrollHeight,
            `${route} (${vp.name}) short page has extra scroll (${JSON.stringify(metrics.offender)})`,
          ).toBeLessThanOrEqual(metrics.innerHeight + 1);
        } else {
          expect(
            metrics.scrollHeight - metrics.maxBottom,
            `${route} (${vp.name}) trailing blank space (${JSON.stringify(metrics.offender)})`,
          ).toBeLessThanOrEqual(48);
        }

        // Desktop sidebar footer stays pinned within viewport
        if (vp.width >= 1024 && metrics.footerBottom !== null) {
          expect(metrics.footerBottom).toBeLessThanOrEqual(vp.height + 1);
        }
      }
    });
  }

  test('normalizes ?limit= on /inventory?tab=levels and preserves scrollHeight across modal open/close', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/inventory?tab=levels&limit=100', { waitUntil: 'domcontentloaded' });
    const limitSelect = page.locator('select[aria-label="Rows per page"]');
    if ((await limitSelect.count()) > 0) {
      await expect(limitSelect.first()).toHaveValue('100');
    }

    await page.goto('/inventory?tab=levels&limit=99', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);
    expect(page.url()).not.toContain('limit=99');

    const beforeHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    const addBtn = page.getByRole('button', { name: /add product/i });
    if ((await addBtn.count()) > 0) {
      await addBtn.first().click();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const afterHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(afterHeight).toBe(beforeHeight);
    }
  });
});
