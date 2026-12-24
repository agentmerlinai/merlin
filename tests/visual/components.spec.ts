import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

/* Component crops are the visual inner loop: the route manifest names every
   component page, and the specimen box is its own small surface. A crop keeps
   a Header change out of the page-wide diff and stays fast to review. */
type Route = { id: string; path: string; kind?: string; params?: { component?: string } };

const manifest = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, '../../apps/web/routes.json'), 'utf8'),
) as Route[];

const COMPONENTS = manifest
  .filter((route) => route.kind === 'catalog-component' && route.params?.component)
  .map((route) => ({ id: route.params?.component ?? route.id, path: route.path }));

for (const { id, path: routePath } of COMPONENTS) {
  test(`${id} component is unchanged`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    const response = await page.goto(routePath, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    const specimen = page.locator(`[data-specimen="${id}"]`);
    await expect(specimen).toBeVisible();
    await expect(specimen).toHaveScreenshot(`component-${id}-${testInfo.project.name}.png`);
  });
}
