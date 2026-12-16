import { expect, test } from '@playwright/test';

test('login card remains stable when the email field is focused', async ({ page }) => {
  const resizeObserverWarnings: string[] = [];
  page.on('console', (message) => {
    if (/ResizeObserver loop/i.test(message.text())) {
      resizeObserverWarnings.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    if (/ResizeObserver loop/i.test(error.message)) {
      resizeObserverWarnings.push(error.message);
    }
  });

  await page.goto('/login');
  const card = page.locator('.login-card');
  const email = page.getByRole('textbox', { name: 'Email Address' });
  const initialBox = await card.boundingBox();

  expect(initialBox).not.toBeNull();
  await email.focus();
  await page.waitForTimeout(2_000);

  expect(await card.boundingBox()).toEqual(initialBox);
  expect(resizeObserverWarnings).toEqual([]);
});

test('login card keeps its fixed desktop width at supported viewport sizes', async ({ page }) => {
  const viewports = [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1536, height: 864 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ];

  await page.goto('/login');
  const card = page.locator('.login-card');

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect(card).toBeVisible();
    expect(await card.boundingBox()).toEqual(
      expect.objectContaining({ width: 448 }),
    );
  }
});
