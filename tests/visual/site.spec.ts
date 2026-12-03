import { expect, test } from '@playwright/test';

/* The six routes whose composition must not drift. Every baseline is a still:
   reduced motion and the light system scheme are part of the contract, so the
   image shows the page's rest frame. */
const PAGES = [
  { name: 'home', path: '/' },
  { name: 'docs', path: '/docs/' },
  { name: 'design-system', path: '/design-system/' },
  { name: 'design-system-components', path: '/design-system/components/' },
  { name: 'design-system-components-blocks', path: '/design-system/components/blocks/' },
  { name: 'design-system-components-button', path: '/design-system/components/button/' },
  { name: 'design-system-reference', path: '/design-system/reference/' },
  { name: 'design-system-reference-values', path: '/design-system/reference/values/' },
  { name: 'architecture', path: '/architecture/' },
  { name: 'architecture-roadmap', path: '/architecture/roadmap/' },
  { name: 'design-system-brands', path: '/design-system/brands/' },
];

for (const { name, path } of PAGES) {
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
