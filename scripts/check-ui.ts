/* Fast UI geometry probe for the inner loop. It drives the dev server, reads
   the same painted-box law as the full page suite for one component or route,
   and never builds the artifact or compares pixels. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { createServer as createViteServer } from 'vite';
import { ICON_KIT_KEYS } from '../packages/theme/kits.ts';
import { PREFIX_ICON_PROBE, prefixIconFailures } from '../tests/support/prefix-icon.ts';
import type { PrefixIconSample } from '../tests/support/prefix-icon.ts';
import { ART_SCENE_PROBE, formatArtViolation } from '../tests/support/art.ts';
import type { ArtViolation } from '../tests/support/art.ts';
import { ILLUSTRATION_PROBE, formatIllustrationViolation } from '../tests/support/illustration.ts';
import type { IllustrationViolation } from '../tests/support/illustration.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = JSON.parse(readFileSync(path.join(ROOT, 'apps/web/routes.json'), 'utf8')) as Route[];
const VIEWPORTS = [{ width: 375, height: 812 }, { width: 1440, height: 900 }] as const;
const WAIT = `document.documentElement?.dataset.devStyles === 'ready' && document.fonts?.status === 'loaded'`;

export interface Route { id: string; path: string; ssr?: boolean }

const kebab = (value: string): string => value
  .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
  .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
  .toLowerCase();

export function routeForComponent(name: string): Route | undefined {
  const id = `design-system-components-${kebab(name)}`;
  return MANIFEST.find((route) => route.id === id);
}

export function findRoute(value: string): Route | undefined {
  return MANIFEST.find((route) => route.id === value || route.path === value);
}

async function settle(page: Page): Promise<void> {
  await page.waitForFunction(WAIT, null, { timeout: 10000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

async function probeRoute(page: Page, baseUrl: string, route: Route): Promise<string[]> {
  const failures: string[] = [];
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    const response = await page.goto(baseUrl + route.path, { waitUntil: 'load' });
    if (response?.status() !== 200) {
      failures.push(`${route.path}: HTTP ${String(response?.status())}`);
      continue;
    }
    await settle(page);
    const context = { page: route.id, viewport: `${viewport.width}x${viewport.height}` };
    const illustrations = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    failures.push(...illustrations.map((found) => formatIllustrationViolation(found, context)));
    const artScenes = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
    failures.push(...artScenes.map((found) => formatArtViolation(found, context)));
    for (const kit of ICON_KIT_KEYS) {
      await page.evaluate((value) => { document.documentElement.dataset.iconKit = value; }, kit);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
      const samples = await page.evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE);
      const kitContext = { page: route.id, viewport: `${viewport.width}x${viewport.height} ${kit}` };
      failures.push(...prefixIconFailures(samples, kitContext));
    }
  }
  return failures;
}

export async function checkRoutes(routes: Route[]): Promise<string[]> {
  const vite = await createViteServer({
    configFile: path.join(ROOT, 'apps/web/vite.config.ts'),
    server: { port: 5199, strictPort: true },
    logLevel: 'warn',
  });
  await vite.listen();
  const local = vite.resolvedUrls?.local?.[0];
  if (!local) throw new Error('check-ui: dev server has no local URL');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const failures: string[] = [];
    for (const route of routes) failures.push(...await probeRoute(page, local.replace(/\/$/, ''), route));
    return failures;
  } finally {
    await browser.close();
    await vite.close();
  }
}

function routesFromArgs(args: string[]): Route[] {
  const picked: Route[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== '--component' && args[index] !== '--route') continue;
    const value = args[index + 1];
    if (!value) throw new Error(`check-ui: ${args[index]} expects a value`);
    const route = args[index] === '--component' ? routeForComponent(value) : findRoute(value);
    if (!route) throw new Error(`check-ui: no route for ${value}`);
    picked.push(route);
    index += 1;
  }
  return picked;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const routes = routesFromArgs(process.argv.slice(2));
    if (routes.length === 0) throw new Error('check-ui: pass --component <Name> or --route <path|id>');
    console.log(`check-ui: ${routes.map((route) => route.path).join(', ')} at 375 and 1440`);
    const failures = await checkRoutes(routes);
    if (failures.length > 0) {
      console.error(failures.join('\n'));
      process.exit(1);
    }
    console.log('check-ui: geometry clean');
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
