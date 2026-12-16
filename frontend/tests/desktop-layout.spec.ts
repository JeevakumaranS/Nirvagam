import { expect, test } from '@playwright/test';

const DESKTOP_VIEWPORTS = [
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1470x956', width: 1470, height: 956 },
  { name: '1512x982', width: 1512, height: 982 },
  { name: '1536x864', width: 1536, height: 864 },
  { name: '1728x1117', width: 1728, height: 1117 },
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '2560x1440', width: 2560, height: 1440 },
  { name: '3440x1440', width: 3440, height: 1440 },
];

const PAGES_TO_CHECK = ['/login', '/dashboard', '/sales', '/inventory'];

test.describe('Cross-Browser Desktop Layout Parity', () => {
  for (const vp of DESKTOP_VIEWPORTS) {
    test(`layout metrics & screenshot at ${vp.name}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of PAGES_TO_CHECK) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(300);

        const metrics = await page.evaluate(() => {
          const docEl = document.documentElement;
          const body = document.body;
          const htmlStyle = window.getComputedStyle(docEl);
          const bodyStyle = window.getComputedStyle(body);
          const header = document.querySelector('header');
          const contentContainer = document.querySelector('.app-content-container');

          return {
            scrollWidth: docEl.scrollWidth,
            clientWidth: docEl.clientWidth,
            scrollbarGutter: htmlStyle.scrollbarGutter,
            textSizeAdjust: (htmlStyle as any).webkitTextSizeAdjust || (htmlStyle as any).textSizeAdjust,
            boxSizing: bodyStyle.boxSizing,
            fontFamily: bodyStyle.fontFamily,
            headerHeight: header ? Math.round(header.getBoundingClientRect().height) : null,
            contentMaxWidth: contentContainer
              ? window.getComputedStyle(contentContainer).maxWidth
              : null,
            contentWidth: contentContainer
              ? Math.round(contentContainer.getBoundingClientRect().width)
              : null,
          };
        });

        // No horizontal overflow at >= 1280px
        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 2);
        expect(metrics.boxSizing).toBe('border-box');
        expect(metrics.scrollbarGutter).toBe('stable');

        // Header is fixed at --header-h (48px) when authenticated shell renders
        if (metrics.headerHeight !== null) {
          expect(metrics.headerHeight).toBe(48);
        }

        // Large monitor container stays <= 1600px centered
        if (metrics.contentWidth !== null) {
          expect(metrics.contentWidth).toBeLessThanOrEqual(1600);
        }
      }

      const safeRoute = 'login';
      const screenshotPath = testInfo.outputPath(`${testInfo.project.name}-${safeRoute}-${vp.name}.png`);
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await page.screenshot({ path: screenshotPath, fullPage: false });
    });
  }
});
