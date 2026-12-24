/* Starts the dev server with the probe route and returns the browser's
   observation. The probe is client-only: it is never part of a normal build. */

import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { createServer } from 'vite';

const ROOT = join(import.meta.dirname, '..');

/* The probe page defines these globals at runtime. Local shapes keep the build
   typed without importing app code into a build script. */
type ProbeViolation = { id: string; impact: string | null; nodes: number };
export type ProbeReport = { components: Record<string, unknown> };

type AxeContext = { include: Element[]; exclude: Element[] };
type AxeRawViolation = { id: string; impact: string | null; nodes: unknown[] };
type AxeApi = {
  run(context: AxeContext, options?: { resultTypes?: string[] }): Promise<{ violations: AxeRawViolation[] }>;
};

declare global {
  interface Window {
    axe: AxeApi;
    __MERLIN_PROBE__?: ProbeReport;
  }
}

async function axe(page: Page, root: string): Promise<ProbeViolation[]> {
  const source = readFileSync(join(root, 'node_modules/axe-core/axe.min.js'), 'utf8');
  await page.addScriptTag({ content: source });
  return page.evaluate(async () => {
    const context: AxeContext = {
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

type ProbeResult = {
  report: ProbeReport | undefined;
  pageErrors: string[];
  violations: ProbeViolation[];
};

export async function runProbe({ root = ROOT, port = 5199 }: { root?: string; port?: number } = {}): Promise<ProbeResult> {
  process.env['MERLIN_PROBE'] = '1';
  const server = await createServer({
    configFile: join(root, 'apps/web/vite.config.ts'),
    server: { port, strictPort: true },
    logLevel: 'warn',
  });
  await server.listen();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (error: Error) => pageErrors.push(error.message));
    const local = server.resolvedUrls?.local?.[0];
    if (!local) throw new Error('probe: the dev server reported no local URL');
    const base = local.replace(/\/$/, '');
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
    /* Do not leak the probe flag into sibling test files in the same process;
       with it set, every later route list gains the probe route. */
    delete process.env['MERLIN_PROBE'];
  }
}
