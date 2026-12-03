/* Starts the dev server with the probe route and returns the browser's
   observation. The probe is client-only: it is never part of a normal build. */

import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT = join(import.meta.dirname, '..');

async function axe(page, root) {
  const source = readFileSync(join(root, 'node_modules/axe-core/axe.min.js'), 'utf8');
  await page.addScriptTag({ content: source });
  return page.evaluate(async () => {
    const context = {
      include: [...document.querySelectorAll('[data-probe-component]')],
      exclude: [...document.querySelectorAll('[data-probe-part]')],
    };
    const result = await window.axe.run(context, { resultTypes: ['violations'] });
    return result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.length,
    }));
  });
}

export async function runProbe({ root = ROOT, port = 5199 } = {}) {
  process.env.MERLIN_PROBE = '1';
  const server = await createServer({
    configFile: join(root, 'apps/web/vite.config.ts'),
    server: { port, strictPort: true },
    logLevel: 'warn',
  });
  await server.listen();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const base = server.resolvedUrls.local[0].replace(/\/$/, '');
    await page.goto(`${base}/design-system/probe/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('html[data-probe-done]', { timeout: 60000 });
    const report = await page.evaluate(() => window.__MERLIN_PROBE__);
    const violations = await axe(page, root);
    return { report, pageErrors, violations };
  } finally {
    await browser.close();
    await server.close();
    /* The route HTML is generated for the dev session only. */
    rmSync(join(root, 'apps/web/design-system/probe'), { recursive: true, force: true });
  }
}
