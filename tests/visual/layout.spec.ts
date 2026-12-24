import { expect, test } from '@playwright/test';

/* The 1024 rung is the frame's stack boundary. A page-wide still at the one
   width the geometry law treats as a seam catches a breakpoint that moved
   without a test changing. */

const ROUTES = [
  ['home', '/'],
  ['surface', '/surface/'],
  ['surface-architecture', '/surface/architecture/'],
] as const;

for (const [name, path] of ROUTES) {
  test(`${name} holds the 1024 frame`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    const response = await page.goto(path, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot(`layout-${name}-laptop.png`);
  });
}
