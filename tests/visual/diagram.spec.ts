import { expect, test } from '@playwright/test';
import { VISUAL_ROUTES } from '../support/visual-routes.ts';

/* Every rendered diagram enters the set by existing: a tile whose width or
   proportion changes lands as a diff a human approves, never as a silent
   render. The crop is the drawing itself at DPR 2, where a tile edge is
   visible and a page-wide shot at DPR 1 cannot judge it. */
for (const { name, path } of VISUAL_ROUTES) {
  test(`${name} diagrams are unchanged`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });

    const response = await page.goto(path, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');

    const drawings = page.locator('[data-diagram-figure]:visible');
    const count = await drawings.count();
    test.skip(count === 0, 'no diagram on this route');

    for (let index = 0; index < count; index += 1) {
      const drawing = drawings.nth(index);
      const id = (await drawing.getAttribute('data-diagram-figure')) ?? String(index);
      await expect(drawing).toHaveScreenshot(`diagram-${name}-${id}-${testInfo.project.name}.png`);
    }
  });
}
