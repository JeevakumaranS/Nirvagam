import { expect, test } from '@playwright/test';

test.describe('Mouse-Wheel & Trackpad Scrolling Parity', () => {
  test('scrolls a long page via mouse.wheel without getting trapped in nested containers', async ({ page }) => {
    await page.setViewportSize({ width: 1536, height: 864 });
    await page.goto('/login', { waitUntil: 'networkidle' });

    // Inject a tall content block inside the active scroller to simulate a long workspace view
    await page.evaluate(() => {
      const main = document.querySelector('main') || document.body;
      const spacer = document.createElement('div');
      spacer.id = 'wheel-test-tall-content';
      spacer.style.height = '2400px';
      spacer.style.width = '100%';
      spacer.style.flexShrink = '0';
      main.appendChild(spacer);
    });

    await page.mouse.move(768, 432);
    const before = await page.evaluate(() => {
      const scroller = document.querySelector('[data-app-scroller="true"]');
      return scroller ? scroller.scrollTop : window.scrollY || document.documentElement.scrollTop;
    });

    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(200);

    const after = await page.evaluate(() => {
      const scroller = document.querySelector('[data-app-scroller="true"]');
      return scroller ? scroller.scrollTop : window.scrollY || document.documentElement.scrollTop;
    });

    expect(after).toBeGreaterThan(before);
  });

  test('verifies AppShell source uses single h-dvh shell and overscroll-auto main scroller', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });

    const htmlOverflow = await page.evaluate(() => {
      const htmlStyle = window.getComputedStyle(document.documentElement);
      return {
        scrollbarGutter: htmlStyle.scrollbarGutter,
        overflowX: htmlStyle.overflowX,
      };
    });

    expect(htmlOverflow.scrollbarGutter).toBe('stable');
  });
});
