/* Focused browser contracts for the runtime routing & cost calculator island. Drives the real
   dev server and Chromium; asserts only public DOM behavior. */
import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import type { Browser, BrowserContext, Page } from 'playwright';
import { launchChromium } from '../support/browser-launch.ts';
import { DEFAULT_PROFILE, profileById, type ProviderProfile } from '../../apps/web/src/data/batch-catalog.ts';
import { ESTIMATION_DEFAULTS } from '../../apps/web/src/data/batch-estimation.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
let vite: ViteDevServer | undefined;
let browser: Browser | undefined;
let context: BrowserContext | undefined;
let page: Page | undefined;
let base = '';
let errors: string[] = [];

function activePage(): Page {
  if (!page) throw new Error('runtime routing-cost test: no active page');
  return page;
}

before(async () => {
  vite = await createServer({
    configFile: path.join(ROOT, 'apps/web/vite.config.ts'),
    server: { port: 5196, strictPort: true },
    logLevel: 'warn',
  });
  await vite.listen();
  const local = vite.resolvedUrls?.local?.[0];
  if (!local) throw new Error('vite: no local URL');
  base = local.replace(/\/$/, '');
  browser = await launchChromium();
});

beforeEach(async () => {
  if (!browser) throw new Error('runtime routing-cost test: browser missing');
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', colorScheme: 'light' });
  page = await context.newPage();
  errors = [];
  page.on('pageerror', (error) => { errors.push(error.message); });
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`${base}/runtime/routing/`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.islands === 'ready', null, { timeout: 10_000 });
});

afterEach(async () => {
  await context?.close().catch(() => {});
  context = undefined;
  page = undefined;
  assert.deepEqual(errors, []);
});

after(async () => {
  await browser?.close().catch(() => {});
  await vite?.close();
});

const calculator = () => activePage().locator('[data-island="runtime-calculator"]');
const group = (label: string) => calculator().locator(`[role="group"][aria-label="${label}"]`);
const buttonTexts = (label: string) => group(label).locator('button').allTextContents();
const modeLabel = (profile: ProviderProfile, mode: string): string =>
  mode === 'auto' ? 'Auto' : profile.tiers.find((tier) => tier.id === mode)?.label ?? mode;
const modeLabels = (profile: ProviderProfile): string[] =>
  ['auto', ...profile.tiers.map((tier) => tier.id)].map((mode) => modeLabel(profile, mode));

test('default render hydrates with catalog defaults and no forbidden copy', async () => {
  const page = activePage();
  assert.equal(await page.locator('#batch-calc-provider').inputValue(), DEFAULT_PROFILE.provider);
  assert.equal(await page.locator('#batch-calc-model').inputValue(), ESTIMATION_DEFAULTS.profileId);
  assert.equal(await group('Route mode').locator('button[aria-pressed="true"]').textContent(),
    modeLabel(DEFAULT_PROFILE, ESTIMATION_DEFAULTS.mode));
  assert.equal(await group('Cache model').locator('button[aria-pressed="true"]').textContent(),
    ESTIMATION_DEFAULTS.cacheMode === 'measured' ? 'Measured' : 'Forecast');
  const text = (await calculator().textContent()) ?? '';
  assert.match(text, /expected saving vs live-only at 1,000 runs\/h/i);
  assert.doesNotMatch(text, /Not feasible|undefined|NaN/);
  assert.doesNotMatch((await page.locator('main').textContent()) ?? '', /vercel/i);
  assert.equal(await page.locator('main a[href*="vercel"]').count(), 0);
  assert.equal(await page.locator('#batch-calc-liveCache').isVisible(), false);
  assert.match((await calculator().locator('.batch-calc-trade').textContent()) ?? '', /Live/);
  assert.match((await calculator().locator('.batch-calc-trade').textContent()) ?? '', /Batch only\*/);
  assert.match((await calculator().locator('.batch-calc-trade').textContent()) ?? '', /Live only/);
  assert.match((await calculator().locator('[role="status"]').textContent()) ?? '', /mean completion/);
});

test('provider and model selects filter modes, billing and clock fields from the catalog', async () => {
  const page = activePage();
  await page.selectOption('#batch-calc-provider', 'DeepSeek');
  await page.waitForFunction(() => {
    const node = document.querySelector('#batch-calc-model');
    return node instanceof HTMLSelectElement && node.value === 'deepseek-flash';
  });
  assert.match(await page.locator('#batch-calc-model').textContent() ?? '', /V4\.1 Flash 1214/);
  const deepseekModes = await buttonTexts('Route mode');
  assert.deepEqual(deepseekModes, modeLabels(profileById('deepseek-flash')));
  assert.match(await calculator().innerText(), /Not offered here.*Batch/);
  assert.equal(await page.locator('#batch-calc-offPeakShare').count(), 1);
  assert.equal(await group('OpenRouter payment').count(), 0);

  await page.selectOption('#batch-calc-provider', 'OpenRouter');
  await page.selectOption('#batch-calc-model', 'openrouter-gemini-helium');
  await page.waitForFunction(() => {
    const node = document.querySelector('#batch-calc-model');
    return node instanceof HTMLSelectElement && node.value === 'openrouter-gemini-helium';
  });
  const gatewayModes = await buttonTexts('Route mode');
  assert.deepEqual(gatewayModes, modeLabels(profileById('openrouter-gemini-helium')));
  assert.match(await calculator().innerText(), /Not offered here.*Background 2h/);
  assert.equal(await page.locator('#batch-calc-flexUnavailableRate').count(), 0);
  assert.equal(await page.locator('#batch-calc-expiryRate').count(), 1);
  assert.equal(await page.locator('#batch-calc-expiryBilledShare').count(), 1);
  assert.equal(await page.locator('#batch-calc-offPeakShare').count(), 0);
});

test('OpenRouter payment choices show only relevant amount fields and fee terms', async () => {
  const page = activePage();
  await page.selectOption('#batch-calc-provider', 'OpenRouter');
  await page.selectOption('#batch-calc-model', 'openrouter-gemini-helium');
  await calculator().locator('summary', { hasText: 'Tune assumptions' }).click();
  await group('OpenRouter payment').locator('button', { hasText: 'BYOK' }).click();
  await page.locator('#batch-calc-monthlyByokUsd').waitFor();
  const byokText = await calculator().innerText();
  assert.ok(byokText.includes('Monthly list-price spend (USD)'));
  assert.ok(byokText.includes('$25,000'));
  assert.equal(await page.locator('#batch-calc-creditPurchaseUsd').count(), 0);
  await group('OpenRouter payment').locator('button', { hasText: 'Card' }).click();
  await page.locator('#batch-calc-creditPurchaseUsd').waitFor();
  assert.ok((await calculator().innerText()).includes('$0.80'));
  assert.ok(((await calculator().textContent()) ?? '').includes('API fees'));
});

test('cache model and write share disclose conditional controls; Anthropic expiry billing is unbilled', async () => {
  const page = activePage();
  assert.equal(await page.locator('#batch-calc-liveCache').count(), 1);
  assert.equal(await page.locator('#batch-calc-prefixShare').count(), 0);
  assert.equal(await page.locator('#batch-calc-write-live').count(), 1);
  assert.equal(await page.locator('#batch-calc-expiryRate').count(), 1);
  assert.equal(await page.locator('#batch-calc-expiryBilledShare').count(), 0);
  await calculator().locator('summary', { hasText: 'Tune assumptions' }).click();
  await page.locator('#batch-calc-liveCache').waitFor({ state: 'visible' });
  await group('Cache model').locator('button', { hasText: 'Forecast' }).click();
  await page.locator('#batch-calc-prefixShare').waitFor();
  assert.equal(await page.locator('#batch-calc-liveCache').count(), 0);
  await group('Cache write share').locator('button', { hasText: 'Explicit share' }).click();
  await page.locator('#batch-calc-writeShare').waitFor();
  await group('Cache write share').locator('button', { hasText: 'Use measured seed' }).click();
  assert.equal(await page.locator('#batch-calc-writeShare').count(), 0);
  assert.equal(await page.locator('#batch-calc-activeSlots').isVisible(), true);
});

test('infeasible overload shows the live-only baseline, claims no saving, and reset restores defaults', async () => {
  const page = activePage();
  const initialSaving = await page.locator('.batch-calc-primary-value').textContent();
  assert.match(initialSaving ?? '', /^\$[\d,]+\.\d{2}\/h · \d+\.\d%$/);
  await calculator().locator('summary', { hasText: 'Tune assumptions' }).click();
  const slots = page.locator('#batch-calc-activeSlots');
  await slots.waitFor({ state: 'visible' });
  await slots.focus();
  await page.keyboard.press('Home');
  await page.waitForFunction(() => {
    const status = document.querySelector('[data-island="runtime-calculator"] [role="status"]');
    return status?.textContent?.includes('Not feasible') === true;
  });
  const text = await calculator().innerText();
  assert.ok(text.includes('No saving claimed'));
  assert.match(text, /Live only would cost \$[\d,]+\.\d{2}\/h/);
  assert.equal(await page.locator('.batch-calc-primary-value').textContent(), '—');
  assert.ok(!text.includes('Expected cost breakdown'));
  assert.ok(!text.includes('API ordinary input'));
  assert.match((await calculator().locator('details', { hasText: 'Show the work:' }).locator('.batch-calc-synopsis').textContent()) ?? '', /Not feasible/);
  assert.equal(await calculator().locator('.batch-calc-trade').count(), 1);
  assert.match((await calculator().locator('.batch-calc-trade').textContent()) ?? '', /Live only/);
  assert.doesNotMatch((await calculator().locator('.batch-calc-trade').textContent()) ?? '', /\/h ·|Auto/);
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await page.waitForFunction(() => {
    const status = document.querySelector('[data-island="runtime-calculator"] [role="status"]');
    return status?.textContent?.includes('Feasible') === true;
  });
  assert.equal(await page.locator('.batch-calc-primary-value').textContent(), initialSaving);
});

test('headline saving reconciles with the bars at a non-default load', async () => {
  const page = activePage();
  const slider = page.locator('#batch-calc-jobsPerHour');
  await slider.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.batch-calc-primary-label')?.textContent?.includes('at 100 runs/h') === true);
  const usd = (s: string) => Number(s.replace(/[^\d.]/g, ''));
  const rows = await calculator().locator('.batch-calc-trade-row').allTextContents();
  const byName = (name: string) => rows.map((r) => ({ name: r.trim(), value: usd(r) })).find((r) => r.name.startsWith(name));
  const live = byName('Live only');
  const auto = byName('Auto');
  assert.ok(live && auto, rows.join(' | '));
  const primary = (await page.locator('.batch-calc-primary-value').textContent()) ?? '';
  const savedMatch = primary.match(/^\$([\d,]+\.\d{2})\/h · ([\d.]+)%$/);
  assert.ok(savedMatch, primary);
  assert.ok(Math.abs(usd(savedMatch[1]) - (live.value - auto.value)) <= 0.02, `${primary} vs bars ${JSON.stringify(rows)}`);
  assert.ok(Math.abs(Number(savedMatch[2]) - (1 - auto.value / live.value) * 100) <= 0.2, primary);
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await page.waitForFunction(() => document.querySelector('.batch-calc-primary-label')?.textContent?.includes('at 1,000 runs/h') === true);
});

test('catalog table names endpoints, dated bands, cache writes, bounds and sources', async () => {
  const catalog = calculator().locator('section', {
    has: activePage().getByRole('heading', { name: 'Catalog: rates, endpoints, cache & sources', exact: true }),
  });
  const headXs = async () => Promise.all(
    (await catalog.locator('thead th').all()).map(async (th) => Math.round((await th.boundingBox())?.x ?? -1)),
  );
  /* Under parallel suites the table can still settle after the ready flag:
     capture only once two reads agree, so the comparison measures the
     expansion, not the first layout. */
  const stableHeadXs = async (): Promise<number[]> => {
    let previous = await headXs();
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await activePage().waitForTimeout(120);
      const next = await headXs();
      if (next.join(',') === previous.join(',')) return next;
      previous = next;
    }
    return previous;
  };
  const collapsedXs = await stableHeadXs();
  await activePage().setViewportSize({ width: 390, height: 844 });
  const tierRow = (label: string) => catalog
    .getByRole('rowheader', { name: label, exact: true }).locator('..');
  assert.equal(await tierRow('Live').isVisible(), true);
  assert.equal(await tierRow('Batch').isVisible(), true);
  assert.ok(((await catalog.textContent()) ?? '').includes('2026-12-23'));

  await catalog.locator('summary', { hasText: 'Live · rates, cache & bounds' }).click();
  const livePanel = catalog.locator('#catalog-tier-live');
  const liveEndpoint = tierRow('Live').getByRole('cell').first();
  assert.equal(await liveEndpoint.isVisible(), true);
  assert.ok(((await liveEndpoint.textContent()) ?? '').includes('https://api.anthropic.com/v1/messages'));
  assert.equal(await livePanel.getByText('Any input length', { exact: true }).isVisible(), true);
  assert.equal(await livePanel.getByText(/5-minute write \(default\)/).isVisible(), true);
  assert.equal(await livePanel.getByText('No hard expiry', { exact: true }).isVisible(), true);
  assert.equal(await livePanel.locator('a[href$="/prompt-caching.md"]').isVisible(), true);
  await activePage().setViewportSize({ width: 1280, height: 900 });
  assert.deepEqual(await stableHeadXs(), collapsedXs, 'expanding a tier must not resize columns');

  await catalog.locator('summary', { hasText: 'Batch · rates, cache & bounds' }).click();
  const batchPanel = catalog.locator('#catalog-tier-batch');
  const batchEndpoint = tierRow('Batch').getByRole('cell').first();
  assert.equal(await livePanel.isVisible(), true);
  assert.equal(await batchPanel.isVisible(), true);
  assert.equal(await batchEndpoint.isVisible(), true);
  assert.ok(((await batchEndpoint.textContent()) ?? '').includes('https://api.anthropic.com/v1/messages/batches'));
  assert.equal(await batchPanel.getByText('24.0 h', { exact: true }).isVisible(), true);
  assert.deepEqual(await stableHeadXs(), collapsedXs, 'expanding a second tier must not resize columns');
  assert.equal(await catalog.locator('details details').count(), 0);
});

test('Gemini dates expose the documented change to non-Batch cache writes', async () => {
  await activePage().selectOption('#batch-calc-provider', 'Gemini');
  await group('Route mode').getByRole('button', { name: 'Live', exact: true }).click();
  await calculator().locator('summary', { hasText: 'Tune assumptions' }).click();
  const writeCost = calculator().getByText('API cache write', { exact: true }).locator('+ dd');
  const initial = await writeCost.textContent();
  await group('Cache write pricing date').getByRole('button', { name: '2027-01-12' }).click();
  assert.notEqual(await writeCost.textContent(), initial);
});
