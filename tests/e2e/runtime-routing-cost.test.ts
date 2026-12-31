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
  // No cache-model choice exists: shares are measured, never assumed.
  assert.equal(await group('Cache model').count(), 0);
  assert.equal(await calculator().locator('button', { hasText: 'Forecast' }).count(), 0);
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

test('measured cache shares and write share disclose conditional controls; Anthropic expiry billing is unbilled', async () => {
  const page = activePage();
  assert.equal(await page.locator('#batch-calc-liveCache').count(), 1);
  assert.equal(await page.locator('#batch-calc-write-live').count(), 1);
  assert.equal(await page.locator('#batch-calc-expiryRate').count(), 1);
  assert.equal(await page.locator('#batch-calc-expiryBilledShare').count(), 0);
  await calculator().locator('summary', { hasText: 'Tune assumptions' }).click();
  await page.locator('#batch-calc-liveCache').waitFor({ state: 'visible' });
  // No assumed hit rate anywhere in the calculator: no Forecast mode, no prefix-share slider.
  assert.equal(await calculator().locator('button', { hasText: 'Forecast' }).count(), 0);
  assert.equal(await page.locator('#batch-calc-prefixShare').count(), 0);
  assert.equal(await page.locator('#batch-calc-liveCache').isVisible(), true);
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
  assert.ok((await catalog.locator('time[datetime="2026-12-23"]').count()) >= 1);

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
  assert.equal(await batchPanel.locator('time[datetime="PT24H"]').first().isVisible(), true);
  assert.deepEqual(await stableHeadXs(), collapsedXs, 'expanding a second tier must not resize columns');
  assert.equal(await catalog.locator('details details').count(), 0);
});

test('Gemini dates expose the documented change to non-Batch cache writes', async () => {
  await activePage().selectOption('#batch-calc-provider', 'Gemini');
  await group('Route mode').getByRole('button', { name: 'Live', exact: true }).click();
  await calculator().locator('summary', { hasText: 'Tune assumptions' }).click();
  const writeCost = calculator().getByText('API cache write', { exact: true }).locator('+ dd');
  const initial = await writeCost.textContent();
  await group('Cache write pricing date').getByRole('button', { name: '12 Jan 2027' }).click();
  assert.notEqual(await writeCost.textContent(), initial);
});

test('wire-gap lab hydrates with default κ, re-prices on batch wait and profile change, and resets', async () => {
  const page = activePage();
  const lab = page.locator('[data-island="wire-gap-lab"]');
  const kappaLabel = lab.locator('[data-wg-kappa]');
  await kappaLabel.waitFor();
  assert.equal(await kappaLabel.textContent(), '0.20');
  assert.equal(await lab.locator('tr[data-wg-candidate-row][data-chosen="true"]').count(), 1);
  assert.equal(await lab.locator('[data-wg-pool="openai-batch"]').count(), 1);
  const chosenInitial = (await lab.locator('[data-wg-chosen]').textContent()) ?? '';
  assert.ok(chosenInitial.length > 0);
  assert.equal(await lab.locator('#wg-lab-batch-wait').inputValue(), '10800');

  // Real keyboard input on the batch queue slider moves it to minimum (600s).
  await lab.locator('#wg-lab-batch-wait').focus();
  await page.keyboard.press('Home');
  await page.waitForFunction(() => (document.querySelector('#wg-lab-batch-wait') as HTMLInputElement | null)?.value === '600');
  await page.waitForFunction((initial) => document.querySelector('[data-wg-chosen]')?.textContent !== initial, chosenInitial);
  assert.equal(await lab.locator('tr[data-wg-candidate-row][data-chosen="true"]').count(), 1);

  await lab.locator('#wg-lab-profile').selectOption('anthropic-sonnet-5.6');
  await page.waitForFunction(() => document.querySelectorAll('[data-wg-pool="openai-batch"]').length === 0);
  assert.equal(await lab.locator('tr[data-wg-candidate-row][data-chosen="true"]').count(), 1);

  await lab.getByRole('button', { name: 'Reset lab', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-wg-kappa]')?.textContent === '0.20'
    && (document.querySelector('#wg-lab-profile') as HTMLSelectElement | null)?.value === 'openai-gpt-6.3-astra');
  assert.equal(await lab.locator('[data-wg-pool="openai-batch"]').count(), 1);
});

test('wire-gap lab κ and advanced Schmitt margin controls drive real decision updates', async () => {
  const page = activePage();
  const lab = page.locator('[data-island="wire-gap-lab"]');
  await lab.locator('summary', { hasText: 'Advanced: typical pause pace, token counts and switch margin' }).click();
  await lab.locator('#wg-lab-margin').waitFor({ state: 'visible' });

  const kappa = lab.locator('#wg-lab-kappa');
  await kappa.focus();
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.querySelector('[data-wg-kappa]')?.textContent === '0.00');
  assert.equal(await kappa.inputValue(), '0');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[data-wg-kappa]')?.textContent === '0.20');

  await lab.getByRole('button', { name: 'Reclaim live pool', exact: true }).click();
  await page.waitForFunction(() => (document.querySelector('#wg-lab-batch-wait') as HTMLInputElement | null)?.value === '3000');
  assert.equal(await lab.locator('tr[data-wg-candidate-row][data-chosen="true"]').count(), 1);
});

test('wire-gap lab cold-start preset zeroes effective κ and margin and reset restores shipped defaults', async () => {
  const page = activePage();
  const lab = page.locator('[data-island="wire-gap-lab"]');
  await lab.locator('[data-wg-kappa]').waitFor();
  await lab.getByRole('button', { name: 'Cold start (turn 1, no cache)', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-wg-kappa]')?.textContent === '0.00');
  assert.match((await lab.locator('[data-wg-verdict]').textContent()) ?? '', /\(0\.000 ×/, 'effective Schmitt margin is 0 on cold start');
  assert.equal(await lab.locator('tr[data-wg-candidate-row][data-chosen="true"]').count(), 1);

  await lab.getByRole('button', { name: 'Reset lab', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-wg-kappa]')?.textContent === '0.20');
});

test('temporal readouts and V4 chart axes carry machine datetimes, real legend text, and non-overlapping ticks', async () => {
  const page = activePage();
  const lab = page.locator('[data-island="wire-gap-lab"]');
  await lab.locator('[data-wg-pool]').first().waitFor();

  const poolTimes = lab.locator('[data-wg-pool] dd time');
  assert.ok((await poolTimes.count()) >= 3, 'pool cards render duration readouts as <time>');
  const poolMeta = await poolTimes.evaluateAll((nodes) => nodes.map((node) => ({
    datetime: node.getAttribute('datetime') ?? '',
    text: node.textContent ?? '',
  })));
  for (const item of poolMeta) {
    assert.match(item.datetime, /^PT/, `duration datetime is ISO: ${item.datetime}`);
    assert.ok(!item.text.includes('NaN') && item.text.length > 0, `clean time text: ${item.text}`);
  }

  const horizonFigure = lab.locator('figure[data-component="Chart"]', { has: page.locator('.wg-lab-horizon-track') });
  assert.equal(await horizonFigure.count(), 1);
  const legendLabels = await horizonFigure.locator('ul li').allTextContents();
  assert.equal(legendLabels.length, 3);
  for (const label of legendLabels) assert.ok(label.trim().length > 0, 'legend label is real text');
  assert.ok((await horizonFigure.locator('ul [data-chart-pattern]').count()) >= 3, 'legend swatches use pattern overlays');
  const trackCount = await horizonFigure.locator('.wg-lab-horizon-track').count();
  assert.ok(trackCount >= 1, 'pool horizon tracks render');
  const bars = await horizonFigure.locator('.wg-lab-horizon-track .chart-bar[data-chart-mark]').evaluateAll((nodes) =>
    nodes.map((node) => ({ cls: node.className, width: node.getBoundingClientRect().width })));
  assert.ok(bars.length >= 1, 'rendered horizon marks exist');
  for (const bar of bars) {
    assert.match(bar.cls, /chart-bar--[123]/);
    assert.ok(bar.width > 0, `rendered horizon segment has positive width (${bar.width})`);
  }
  /* Every track's segments must fit inside its own shared-domain track box. */
  const overflow = await horizonFigure.locator('.wg-lab-horizon-track').evaluateAll((tracks) =>
    tracks.filter((track) => {
      const right = track.getBoundingClientRect().right;
      return [...track.querySelectorAll('.chart-bar')].some((bar) => bar.getBoundingClientRect().right > right + 1);
    }).length);
  assert.equal(overflow, 0, 'horizon segments never overflow their shared-domain track');
  assert.ok((await horizonFigure.locator('.wg-lab-horizon-track > time, .wg-lab-horizon-row time').count()) > 0, 'row readouts render <time>');

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const report = await page.evaluate(() => {
      const axes = [...document.querySelectorAll('.wg-lab-tick-axis')];
      return {
        axisCount: axes.length,
        overlaps: axes.map((axis) => {
          const boxes = [...axis.querySelectorAll('.wg-lab-tick')].map((el) => el.getBoundingClientRect());
          return boxes.some((box, index) => index > 0 && (boxes[index - 1]?.right ?? 0) > box.left + 0.5);
        }),
        tickTexts: [...document.querySelectorAll('.wg-lab-tick')].map((el) => el.textContent ?? ''),
      };
    });
    assert.ok(report.axisCount >= 2, `tick axes render at ${width}px`);
    assert.deepEqual(report.overlaps, report.overlaps.map(() => false), `tick labels never overlap at ${width}px`);
    for (const text of report.tickTexts) assert.ok(!text.includes('NaN') && text.trim().length > 0, `clean tick text at ${width}px: ${text}`);
  }
});
