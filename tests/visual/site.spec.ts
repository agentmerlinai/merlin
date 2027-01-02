import { expect, test } from '@playwright/test';

/* Hero shots: the runtime home and the runtime map, at desktop
   and phone. A below-fold section earns an element witness only when it is
   page-local composition with deterministic content whose coherence the
   runtime law cannot judge (the home security figure; the routing
   walkthrough trace and its lane ledger). Every other route is covered by
   the runtime law and unit/render suites; the former 208-route pixel
   matrix is retired. */
const HERO_ROUTES = [
  { name: 'home', path: '/' },
  { name: 'runtime', path: '/runtime/' },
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

test('walkthrough trace matches its baseline', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  const response = await page.goto('/runtime/routing/', { waitUntil: 'networkidle' });
  expect(response?.status()).toBe(200);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  const section = page.locator('#pr-review-trace');
  await section.scrollIntoViewIfNeeded();
  /* The section is taller than the phone viewport under the sticky nav, and
     a capture past the viewport tile drops the footer note's paint. Grow
     the height (never the width) so the whole section paints in one tile. */
  const box = await section.boundingBox();
  const viewport = page.viewportSize();
  if (box && viewport && box.height + 88 > viewport.height) {
    await page.setViewportSize({ width: viewport.width, height: Math.ceil(box.height + 88) });
    await section.scrollIntoViewIfNeeded();
  }
  await expect(section).toHaveScreenshot(`walkthrough-trace-${testInfo.project.name}.png`);
});
