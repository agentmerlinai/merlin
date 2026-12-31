/* Focused browser contracts for the runtime routing & cost calculator island. Drives the real
   dev server and Chromium; asserts only public DOM behavior. */
import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import type { Browser, BrowserContext, Page } from 'playwright';
import { launchChromium } from '../support/browser-launch.ts';
import { DEFAULT_PROFILE, profileById } from '../../apps/web/src/data/batch-catalog.ts';
import { DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA } from '../../apps/web/src/data/wire-router.ts';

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
const primaryValue = (): Promise<string> => calculator().locator('.batch-calc-primary-value').innerText();
const statText = (label: string): Promise<string | null> => calculator().evaluate((root, wanted) => {
  const dt = [...root.querySelectorAll('dt')].find((node) => node.textContent?.trim() === wanted);
  return dt?.nextElementSibling?.textContent?.trim() ?? null;
}, label);
const turnRoutes = (): Promise<string[]> => calculator().locator('[data-wg-turn-row]').evaluateAll((rows) =>
  rows.map((row) => row.children[2]?.textContent?.trim() ?? ''));
const openWork = async (): Promise<void> => {
  await calculator().locator('summary', { hasText: 'Show the work:' }).click();
  await calculator().locator('[data-wg-turn-row]').first().waitFor({ state: 'visible' });
};

test('default render shows wire-gap totals and conversation select, with no queue-planning fields', async () => {
  const page = activePage();
  assert.equal(await page.locator('#batch-calc-provider').inputValue(), DEFAULT_PROFILE.provider);
  assert.equal(await page.locator('#batch-calc-model').inputValue(), DEFAULT_PROFILE.id);
  const lengths = await page.locator('#batch-calc-conversation option').evaluateAll(nodes =>
    nodes.map(node => Number(node.textContent?.match(/(\d+) turns$/)?.[1])));
  assert.equal(lengths.length, 12);
  assert.equal(Number(await statText('Turns')), lengths.sort((a, b) => a - b)[Math.floor((lengths.length - 1) / 2)]);
  assert.equal(await page.locator('[data-island="wire-gap-lab"]').count(), 0);

  const text = ((await calculator().textContent()) ?? '').replace(/\s+/g, ' ');
  const live = Number((await statText('Live-default total'))?.slice(1));
  const oxford = Number((await statText('Oxford total'))?.slice(1));
  assert.ok(Number((await statText('Strongest fixed total'))?.slice(1)) <= live);
  assert.ok(text.includes(`${oxford > live ? 'Extra cost' : 'Saving'} vs Live-default`));
  assert.match(text, /Oxford vs strongest fixed/);
  assert.match(text, /gap prior and request forecast pool both datasets/);
  assert.match(text, /not a held-out test/);
  assert.match(await primaryValue(), /^\d+\.\d+% · \$/);
  assert.match(text, /Oxford total/);
  assert.match(text, /Live-default total/);
  assert.match(text, /Total queue wait/);
  assert.doesNotMatch(text, /Not feasible|undefined|NaN/);
  for (const forbidden of ['Concurrent slots', 'Workflow runs per hour', 'Machine RAM', 'Route mode', 'OpenRouter payment', 'Tune assumptions']) {
    assert.ok(!text.includes(forbidden), `calculator must not show queue-planner field "${forbidden}"`);
  }
  assert.doesNotMatch((await page.locator('main').textContent()) ?? '', /vercel/i);
});

test('changing the example conversation changes headline totals', async () => {
  const page = activePage();
  // Two conversations can have different bills and both save zero percent.
  const initial = await statText('Oxford total');
  const initialTurns = await statText('Turns');
  await page.selectOption('#batch-calc-conversation', 'example-cc-fi16-2');
  await page.waitForFunction(start => [...document.querySelectorAll('dt')].some(dt =>
    dt.textContent?.trim() === 'Oxford total' && dt.nextElementSibling?.textContent?.trim() !== start), initial);
  assert.notEqual(await statText('Oxford total'), initial);
  assert.notEqual(await statText('Turns'), initialTurns);
});

test('batch wait slider moves from 10m to 3h and changes per-turn routes and totals', async () => {
  const page = activePage();
  await openWork();
  const slider = page.locator('#batch-calc-wait-batch');
  await slider.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 9; i += 1) await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => (document.querySelector('#batch-calc-wait-batch') as HTMLInputElement | null)?.value === '10');
  const quickPrimary = await primaryValue();
  const quickRoutes = (await turnRoutes()).join('|');

  await slider.focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => (document.querySelector('#batch-calc-wait-batch') as HTMLInputElement | null)?.value === '180');
  const slowPrimary = await primaryValue();
  const slowRoutes = (await turnRoutes()).join('|');
  assert.notEqual(slowPrimary, quickPrimary, 'batch wait must change headline totals');
  assert.notEqual(slowRoutes, quickRoutes, 'batch wait must change at least one chosen route');
});

test('turn ledger separates estimates, simulated bills and penalties, and shows partial cache reads', async () => {
  await openWork();
  const ledger = calculator().getByRole('table', { name: 'Per-turn Oxford decisions and cost' });
  const headings = await ledger.getByRole('columnheader').allTextContents();
  const last = ledger.getByRole('row').last();
  const cells = await last.locator('th, td').allTextContents();
  assert.equal(cells[headings.indexOf('Cumulative bill')], await statText('Oxford total'));
  assert.ok(cells[headings.indexOf('Elapsed time')]);
  const partial = ledger.getByRole('row').filter({ hasText: 'Partial read + write' }).first();
  await partial.getByRole('button').click();
  const selected = await partial.locator('th, td').allTextContents();
  assert.equal(selected[headings.indexOf('Estimated now')], await statText('Estimated turn cost'));
  assert.equal(selected[headings.indexOf('Billed')], await statText('Billed turn cost'));
  assert.match(await statText('Switch penalty (not billed)') ?? '', /^\$\d+\.\d{4}$/);
  assert.ok(await statText('Margin overrode lowest score') !== null);
  assert.match(await calculator().innerText(), /[1-9][\d,]* read, [1-9][\d,]* written/);
  assert.match(await calculator().innerText(), /suffix write renews the covered prefix/);
});

test('kappa slider changes inspector decision facts', async () => {
  const page = activePage();
  await openWork();
  await calculator().getByRole('button', { name: 'Inspect turn 2', exact: true }).click();
  assert.equal(await statText('Effective κ (switch penalty)'), WIRE_POOL_SWITCH_KAPPA.toFixed(2));
  const slider = page.locator('#batch-calc-kappa');
  await slider.focus();
  await page.keyboard.press('Home');
  await page.waitForFunction(() => [...document.querySelectorAll('dt')]
    .some((dt) => dt.textContent?.trim() === 'Effective κ (switch penalty)' && dt.nextElementSibling?.textContent?.trim() === '0.00'));
  await slider.focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => [...document.querySelectorAll('dt')]
    .some((dt) => dt.textContent?.trim() === 'Effective κ (switch penalty)' && dt.nextElementSibling?.textContent?.trim() === '1.00'));
  assert.equal(await statText('Effective κ (switch penalty)'), '1.00');
});

test('conversation switch aligns provider and model to the slice, and the calculator offers only routable profiles', async () => {
  const page = activePage();
  const openai = profileById('openai-gpt-6.3-astra');
  const providerOptions = await page.locator('#batch-calc-provider option').evaluateAll((options) =>
    options.map((option) => option.textContent?.trim() ?? ''));
  assert.ok(!providerOptions.includes('DeepSeek'), 'no DeepSeek provider option: its direct profile is Live-only and wire-gap cannot route it');

  await page.selectOption('#batch-calc-conversation', 'example-codex-fi16-1');
  await page.waitForFunction((expected) =>
    (document.querySelector('#batch-calc-model') as HTMLInputElement | null)?.value === expected, openai.id);
  assert.equal(await page.locator('#batch-calc-provider').inputValue(), openai.provider);
  assert.equal(await page.locator('#batch-calc-model').inputValue(), openai.id);

  await page.selectOption('#batch-calc-conversation', 'example-cc-fi16-1');
  await page.waitForFunction((expected) =>
    (document.querySelector('#batch-calc-model') as HTMLInputElement | null)?.value === expected, DEFAULT_PROFILE.id);
  assert.equal(await page.locator('#batch-calc-provider').inputValue(), DEFAULT_PROFILE.provider);
  assert.equal(await page.locator('#batch-calc-model').inputValue(), DEFAULT_PROFILE.id);

  /* Filtering is by routability, not provider: under OpenRouter the Live-only
     GLM profile is absent while the batch-routable DeepSeek profile remains. */
  await page.selectOption('#batch-calc-provider', profileById('openrouter-deepseek-v4.1-flash-1214').provider);
  const modelValues = await page.locator('#batch-calc-model option').evaluateAll((options) =>
    options.map((option) => (option as HTMLOptionElement).value));
  assert.ok(!modelValues.includes('openrouter-glm-5.4'), 'Live-only OpenRouter GLM must not be offered');
  assert.ok(modelValues.includes('openrouter-deepseek-v4.1-flash-1214'), 'batch-routable OpenRouter DeepSeek must stay offered');
});

test('savings headline is visible on open, above the conversation controls, with expert details closed', async () => {
  const page = activePage();
  const summary = calculator().locator('.batch-calc-outputs');
  await summary.scrollIntoViewIfNeeded();
  assert.ok(await summary.isVisible(), 'savings summary must be visible on load');
  assert.match(await primaryValue(), /^\d+\.\d+% · \$/);
  assert.equal(await page.locator('#batch-calc-section-tune').evaluate((node) => (node as HTMLDetailsElement).open), false);
  const summaryPrecedesConversation = await calculator().evaluate((root) => {
    const summaryNode = root.querySelector('.batch-calc-outputs');
    const conversation = root.querySelector('#batch-calc-conversation');
    if (!summaryNode || !conversation) return false;
    return (summaryNode.compareDocumentPosition(conversation) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  assert.ok(summaryPrecedesConversation, 'savings summary must sit above the conversation select in the island');
});

test('reset restores defaults after conversation, profile, kappa and wait changes', async () => {
  const page = activePage();
  const initialPrimary = await primaryValue();
  const initialConversation = await page.locator('#batch-calc-conversation').inputValue();
  const wait = page.locator('#batch-calc-wait-batch');
  const initialWait = await wait.inputValue();
  await wait.press(initialWait === '1' ? 'End' : 'Home');
  assert.notEqual(await wait.inputValue(), initialWait);
  await page.selectOption('#batch-calc-conversation', 'example-codex-fi16-1');
  await page.waitForFunction(() => (document.querySelector('#batch-calc-model') as HTMLInputElement | null)?.value === 'openai-gpt-6.3-astra');
  const kappa = page.locator('#batch-calc-kappa');
  await kappa.focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => (document.querySelector('#batch-calc-kappa') as HTMLInputElement | null)?.value === '1');
  await page.getByRole('button', { name: 'Reset to defaults', exact: true }).click();
  await page.waitForFunction(start => (document.querySelector('#batch-calc-conversation') as HTMLSelectElement).value === start, initialConversation);
  assert.equal(await primaryValue(), initialPrimary);
  assert.equal(await wait.inputValue(), initialWait);
  assert.equal(await page.locator('#batch-calc-provider').inputValue(), DEFAULT_PROFILE.provider);
  assert.equal(await page.locator('#batch-calc-model').inputValue(), DEFAULT_PROFILE.id);
  assert.equal(Number(await page.locator('#batch-calc-kappa').inputValue()), WIRE_POOL_SWITCH_KAPPA);
  assert.equal(Number(await page.locator('#batch-calc-margin').inputValue()), DEFAULT_WIRE_MIN_MARGIN);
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

test('limiting suffix renewal reprices the strongest fixed OpenAI alternative', async () => {
  const page = activePage();
  await page.selectOption('#batch-calc-conversation', 'example-codex-fi16-3');
  const original = await statText('Strongest fixed total');
  await calculator().locator('summary', { hasText: 'Advanced assumptions: pricing date' }).click();
  const renewal = calculator().getByRole('group', { name: '12-hour suffix writes' });
  await renewal.getByRole('button', { name: 'Limit to prior expiry' }).click();
  assert.notEqual(await statText('Strongest fixed total'), original);
  await renewal.getByRole('button', { name: 'Renew prefix' }).click();
  assert.equal(await statText('Strongest fixed total'), original);
});

test('page copy names only current Oxford behaviour, with no superseded variant labels', async () => {
  const text = ((await activePage().locator('main').textContent()) ?? '').replace(/\s+/g, ' ');
  for (const forbidden of [
    'B0 historical', 'B1 accounting', 'B2 prediction', 'B3 planning', 'B5 versus B4',
    'Brier legacy', 'The revised model', 'geometric tail', 'mean-field', 'Schmitt', 'pi15',
    'wire-gap-best', 'strictBlocks', 'fullLongRefresh',
  ]) {
    assert.ok(!text.includes(forbidden), `page must not mention superseded label "${forbidden}"`);
  }
  assert.match(text, /Brier score/);
  // Table captions render as aria-labels, outside textContent.
  const html = await activePage().locator('main').innerHTML();
  assert.match(html, /Oxford Warm versus default Oxford/);
  assert.ok(!html.includes('B5 versus B4'));
  assert.match(text, /progress:false/);
});

test('Gemini pricing date changes the wire-gap decision pricing', async () => {
  const page = activePage();
  await page.selectOption('#batch-calc-provider', 'Gemini');
  await page.waitForFunction(() => {
    const node = document.querySelector('#batch-calc-model');
    return node instanceof HTMLSelectElement && node.value.startsWith('gemini-');
  });
  const initial = await primaryValue();
  await calculator().locator('summary', { hasText: 'Advanced assumptions: pricing date' }).click();
  await calculator().locator('[role="group"][aria-label="Pricing date"]').getByRole('button', { name: '12 Jan 2027' }).click();
  await page.waitForFunction((start) => document.querySelector('.batch-calc-primary-value')?.textContent !== start, initial);
  assert.notEqual(await primaryValue(), initial);
});
