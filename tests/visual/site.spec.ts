import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { VISUAL_ROUTES } from '../support/visual-routes.ts';

/* Every route in the manifest has a baseline at each project. Every baseline is
   a still: reduced motion and the light system scheme are part of the contract,
   so the image shows the page's rest frame. The 320 project is for the routes
   whose composition owns a fixed panel, where a short fold is the tightest
   geometry; document pages are already witnessed at the phone width and by the
   runtime law at every guarded size. */
for (const { name, path } of VISUAL_ROUTES) {
  test(`${name} matches its baseline`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });

    const response = await page.goto(path, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);

    /* A swap after the shot would read as a layout diff. Wait for the face the
       page actually uses, not just for the request to finish. */
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');

    if (testInfo.project.name === 'small') {
      const fixed = await page.locator('.section:not(.section--flow)').count();
      test.skip(fixed === 0, 'no fixed panel at 320');
    }

    await expect(page).toHaveScreenshot(`${name}-${testInfo.project.name}.png`);
  });
}

/* A section below the fold needs its own witness: the page-wide still only
   sees the first viewport, so a composition deep in the page would otherwise
   never face a pixel baseline. */
const SECTION_SHOTS = [
  { name: 'section-home-live-story', path: '/', selector: '#live', projects: ['desktop', 'tablet', 'phone'] },
  { name: 'section-process-precommit-review-routing', path: '/process/precommit-review/', selector: '#routing', projects: ['desktop'] },
];
for (const shot of SECTION_SHOTS) {
  test(`${shot.name} is unchanged`, async ({ page }, testInfo) => {
    test.skip(!shot.projects.includes(testInfo.project.name), 'section witness covers its declared viewports');
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    const response = await page.goto(shot.path, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    const section = page.locator(shot.selector);
    await section.scrollIntoViewIfNeeded();
    await expect(section).toHaveScreenshot(`${shot.name}-${testInfo.project.name}.png`);
  });
}

/* A detail set is an interactive composition: its panel only exists as a
   witness when a tile opens it. The state is derived from the rendered detail
   set, and the test prefers a non-default role tile so the panel-to-node
   identity is visible in the baseline. */
const DIST = path.resolve(import.meta.dirname, '../../dist/client');
const INSPECTOR_ROUTES = VISUAL_ROUTES.filter(({ path: routePath }) => {
  const file = path.join(DIST, routePath === '/' ? 'index.html' : `${routePath.slice(1)}index.html`);
  return fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('data-detail-set');
});

for (const { name, path: routePath } of INSPECTOR_ROUTES) {
  test(`${name} open inspector is unchanged`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });

    const response = await page.goto(routePath, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => document.querySelector('[data-diagram-figure][data-detail="ready"]') !== null);

    const classifier = page.locator('[data-diagram-role="classifier"]:visible a');
    const tile = await classifier.count() > 0
      ? classifier.first()
      : page.locator('[data-diagram-node] a:visible').first();
    await tile.click();
    await expect(page.locator('[data-detail-panel]:visible').first())
      .toHaveScreenshot(`inspector-${name}-${testInfo.project.name}.png`);
  });
}
