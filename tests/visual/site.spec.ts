import { expect, test } from '@playwright/test';

/* Hero shots: the factory home and the batch estimator surface, at desktop
   and phone. The home security section gets one below-fold witness because
   the viewport shot cannot see a figure deep in the page. Every other route
   is covered by the runtime law and unit/render suites; the former 208-route
   pixel matrix is retired. */
const HERO_ROUTES = [
  { name: 'home', path: '/' },
  { name: 'batch', path: '/batch/' },
] as const;

for (const { name, path } of HERO_ROUTES) {
  test(`${name} matches its baseline`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });

    const response = await page.goto(path, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);

    /* A swap after the shot would read as a layout diff. Wait for the face the
       page actually uses, not just for the request to finish. */
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');

    await expect(page).toHaveScreenshot(`${name}-${testInfo.project.name}.png`);
  });
}

test('home security section matches its baseline', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  const response = await page.goto('/', { waitUntil: 'networkidle' });
  expect(response?.status()).toBe(200);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  const section = page.locator('#security');
  await section.scrollIntoViewIfNeeded();
  await expect(section).toHaveScreenshot(`home-security-${testInfo.project.name}.png`);
});
