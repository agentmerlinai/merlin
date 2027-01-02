/* Browser contracts for the operator routing policy workbench. The real Vite
   server and Chromium exercise only public DOM behavior; no mocks are used. */
import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import type { Browser, BrowserContext, Page } from 'playwright';
import { launchChromium } from '../support/browser-launch.ts';
import { PROVIDER_PROFILES, profileById } from '../../apps/web/src/data/batch-catalog.ts';
import {
  POLICY_PRESETS, runPolicyScenario, type PolicyScenarioInputs,
} from '../../apps/web/src/pages/runtime-routing/policy-model.ts';
import {
  FACTORY_LEVERS, TUNED_LEVERS, WHAT_IF_LEVERS, policyRun,
  type BaselineKey, type LeverState,
} from '../../apps/web/src/data/pr-review-levers.ts';
import {
  ALL_FIVE_MIN_TTL_STATE, ALL_ONE_HOUR_TTL_STATE, TUNED_TTL_STATE, ttlRun,
  type TtlChoice, type TtlRoleState,
} from '../../apps/web/src/data/ttl-roles.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
let vite: ViteDevServer | undefined;
let browser: Browser | undefined;
let context: BrowserContext | undefined;
let page: Page | undefined;
let base = '';
let errors: string[] = [];

function activePage(): Page {
  if (!page) throw new Error('runtime routing policy test: no active page');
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
  if (!browser) throw new Error('runtime routing policy test: browser missing');
  context = await browser.newContext({
    viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', colorScheme: 'light',
  });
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
const optionValues = (label: string): Promise<string[]> => activePage()
  .getByLabel(label, { exact: true }).locator('option').evaluateAll((options) =>
    options.map((option) => (option as HTMLOptionElement).value));
const presetButton = (label: string) => activePage()
  .getByRole('group', { name: 'Policy scenario presets', exact: true })
  .getByRole('button', { name: label, exact: true });
const dateButton = (label: string) => activePage()
  .getByRole('group', { name: 'Pricing date', exact: true })
  .getByRole('button', { name: label, exact: true });

const statText = (label: string): Promise<string | null> => calculator().evaluate((root, wanted) => {
  const term = Array.from(root.querySelectorAll('dt')).find((node) => node.textContent?.trim() === wanted);
  return term?.nextElementSibling?.textContent?.trim() ?? null;
}, label);

async function waitForStatValue(label: string, expected: string): Promise<void> {
  await activePage().waitForFunction(({ wanted, value }) => {
    const root = document.querySelector('[data-island="runtime-calculator"]');
    if (!root) return false;
    const term = Array.from(root.querySelectorAll('dt')).find((node) => node.textContent?.trim() === wanted);
    return term?.nextElementSibling?.textContent?.trim() === value;
  }, { wanted: label, value: expected });
}

/* Matches calculator-output.tsx `usd` so small bills keep four decimals. */
const formattedBill = (inputs: PolicyScenarioInputs): string => {
  const value = runPolicyScenario(inputs).policyBill.tokenBillUsd;
  return `$${value.toFixed(Math.abs(value) < 1 ? 4 : 2)}`;
};

function dateBills(inputs: PolicyScenarioInputs): { before: string; after: string } {
  const before = formattedBill({ ...inputs, pricingDate: '2026-12-23' });
  const after = formattedBill({ ...inputs, pricingDate: '2027-01-12' });
  assert.notEqual(before, after, 'cold Gemini writes must have distinct dated bills');
  return { before, after };
}

function differentPreset(initial: (typeof POLICY_PRESETS)[number]) {
  const preset = POLICY_PRESETS.find((candidate) =>
    formattedBill(candidate.inputs) !== formattedBill(initial.inputs));
  assert.ok(preset, 'two presets must have distinct formatted policy bills');
  return preset;
}

async function openSandbox(): Promise<void> {
  await activePage().getByText('Open policy sandbox', { exact: true }).click();
}

async function assertCatalogChoices(profileId: string): Promise<void> {
  const page = activePage();
  const profile = profileById(profileId);
  await page.getByLabel('Model profile', { exact: true }).selectOption(profileId);
  assert.deepEqual(await optionValues('API tier'), profile.tiers.map((tier) => tier.id));
  const selected = await page.getByLabel('API tier', { exact: true }).inputValue();
  const tier = profile.tiers.find((candidate) => candidate.id === selected);
  assert.ok(tier, 'profile change must select an offered tier');
  const writes = await optionValues('Cache write lifetime');
  assert.deepEqual(writes, tier.cache.writes.map((write) => write.id));
  const selectedWrite = await page.getByLabel('Cache write lifetime', { exact: true }).inputValue();
  assert.ok(writes.includes(selectedWrite), 'profile change must select an offered cache write');
}

function directGeminiFlex() {
  const profile = PROVIDER_PROFILES.find((candidate) => candidate.provider === 'Gemini' &&
    candidate.tiers.some((tier) => tier.id === 'flex' && tier.freezeWhileWaiting && tier.cache.futureWrite));
  const tier = profile?.tiers.find((candidate) => candidate.id === 'flex');
  const write = tier?.cache.writes[0];
  assert.ok(profile);
  assert.ok(tier);
  assert.ok(write);
  assert.ok(tier.cache.futureWrite);
  return { profile, tier, write };
}

async function maxQueueMinutes(ttlSeconds: number): Promise<number> {
  const queue = activePage().getByLabel('Queue wait override (minutes)', { exact: true });
  assert.equal(await queue.getAttribute('type'), 'range');
  const max = Number(await queue.getAttribute('max'));
  assert.ok(Number.isFinite(max) && max * 60 > ttlSeconds, 'queue slider must force a cold cache');
  await queue.press('End');
  assert.equal(await queue.inputValue(), String(max));
  return max;
}

test('summary exposes every policy scenario stat', async () => {
  await openSandbox();
  const summary = activePage().getByRole('region', { name: 'Policy scenario summary', exact: true });
  assert.ok(await summary.isVisible());
  for (const label of ['Policy bill', 'Baseline bill', 'Saving vs baseline', 'Provider wait', 'Cache status']) {
    assert.equal(await summary.locator('dt', { hasText: label }).count(), 1, label);
    assert.ok(await statText(label), `${label} has a value`);
  }
});

test('profile changes offer only catalog tiers and valid cache write defaults', async () => {
  await openSandbox();
  const page = activePage();
  await assertCatalogChoices('deepseek-flash');
  assert.deepEqual(await optionValues('API tier'), ['live']);
  const haiku = profileById('anthropic-haiku-5.5');
  await assertCatalogChoices(haiku.id);
  assert.deepEqual(await optionValues('API tier'), ['live', 'batch']);
  assert.equal(await page.getByLabel('API tier', { exact: true }).inputValue(), 'live');
  const live = haiku.tiers.find((tier) => tier.id === 'live');
  assert.ok(live);
  assert.deepEqual(await optionValues('Cache write lifetime'), live.cache.writes.map((write) => write.id));
  assert.ok(!(await optionValues('API tier')).includes('ultrafast'));
});

test('preset buttons expose their labels and change the policy bill', async () => {
  await openSandbox();
  const page = activePage();
  const group = page.getByRole('group', { name: 'Policy scenario presets', exact: true });
  assert.ok(await group.isVisible());
  const initial = POLICY_PRESETS[0];
  assert.ok(initial);
  const labels = (await group.getByRole('button').allTextContents()).map((text) => text.trim());
  assert.deepEqual(labels, POLICY_PRESETS.map((preset) => preset.label));
  assert.equal(await presetButton(initial.label).getAttribute('aria-pressed'), 'true');
  const next = differentPreset(initial);
  await presetButton(next.label).click();
  assert.equal(await presetButton(next.label).getAttribute('aria-pressed'), 'true');
  await waitForStatValue('Policy bill', formattedBill(next.inputs));
  assert.notEqual(await statText('Policy bill'), formattedBill(initial.inputs));
});

test('reset restores the initial preset and valid select values', async () => {
  await openSandbox();
  const page = activePage();
  const initial = POLICY_PRESETS[0];
  assert.ok(initial);
  const changed = differentPreset(initial);
  await page.getByLabel('Model profile', { exact: true }).selectOption('deepseek-flash');
  await presetButton(changed.label).click();
  await waitForStatValue('Policy bill', formattedBill(changed.inputs));
  await page.getByRole('button', { name: 'Reset policy scenario', exact: true }).click();
  await waitForStatValue('Policy bill', formattedBill(initial.inputs));
  assert.equal(await page.getByLabel('Model profile', { exact: true }).inputValue(), initial.inputs.profileId);
  assert.equal(await page.getByLabel('API tier', { exact: true }).inputValue(), initial.inputs.tier);
  assert.equal(await page.getByLabel('Cache write lifetime', { exact: true }).inputValue(), initial.inputs.cacheWriteId);
  assert.equal(await presetButton(initial.label).getAttribute('aria-pressed'), 'true');
});

async function pickDateAndAssert(label: string, expected: string): Promise<void> {
  await dateButton(label).click();
  assert.equal(await dateButton(label).getAttribute('aria-pressed'), 'true');
  await waitForStatValue('Policy bill', expected);
}

test('pricing date reprices a cold direct Gemini cache write', async () => {
  await openSandbox();
  const page = activePage();
  const { profile, tier, write } = directGeminiFlex();
  const initial = POLICY_PRESETS[0];
  assert.ok(initial);
  await page.getByText('Advanced assumptions: pricing date and attempts', { exact: true }).click();
  assert.ok(await page.getByRole('group', { name: 'Pricing date', exact: true }).isVisible());
  await page.getByLabel('Model profile', { exact: true }).selectOption(profile.id);
  await page.getByLabel('API tier', { exact: true }).selectOption(tier.id);
  await page.getByLabel('Cache write lifetime', { exact: true }).selectOption(write.id);
  assert.equal(await page.getByLabel('API tier', { exact: true }).inputValue(), tier.id);
  const max = await maxQueueMinutes(write.ttlSeconds);
  const bills = dateBills({ ...initial.inputs, profileId: profile.id, tier: tier.id, cacheWriteId: write.id, queueWaitSeconds: max * 60 });
  await pickDateAndAssert('23 Dec 2026', bills.before);
  await pickDateAndAssert('12 Jan 2027', bills.after);
});

test('comparison table has its declared accessible name and columns', async () => {
  await openSandbox();
  const table = activePage().getByRole('table', { name: 'Declared target cost comparison', exact: true });
  assert.ok(await table.isVisible());
  const headings = (await table.getByRole('columnheader').allTextContents()).map((text) => text.trim());
  assert.deepEqual(headings, [
    'Target', 'Tier and write', 'Token bill', 'Total incl. fees/snapshot', 'Provider wait', 'Cache status',
  ]);
});

test('page copy and contents exclude the retired automatic routing model', async () => {
  const page = activePage();
  const h1 = page.locator('h1');
  assert.equal((await h1.textContent())?.trim(), 'Routing policy on one Claude Code PR review.');
  assert.ok((await h1.textContent())?.includes('Routing policy'));
  const text = ((await page.locator('body').textContent()) ?? '').toLowerCase();
  for (const phrase of ['oxford', 'router’s guess', 'wire-gap', 'automatic routing policy', 'not an invoice']) {
    assert.ok(!text.includes(phrase.toLowerCase()), `page must not contain "${phrase}"`);
  }
  for (const id of ['cost-results', 'gap-model', 'same-agent', 'sensitivity', 'cache-warming', 'fleet']) {
    assert.equal(await page.locator(`a[href$="#${id}"]`).count(), 0, `retired #${id} link`);
  }
  for (const id of ['claude-code-fit', 'model-fit', 'cache-ttl', 'api-class', 'provider-fit', 'policy-contract', 'queue-budget', 'calculator']) {
    assert.ok(await page.locator(`a[href$="#${id}"]`).count() > 0, `missing #${id} link`);
  }
});

const walkthroughStat = (label: string): Promise<string | null> =>
  activePage().locator('[data-island="runtime-pr-review"]').evaluate((root, wanted) => {
    const term = Array.from(root.querySelectorAll('dt')).find((node) => node.textContent?.trim() === wanted);
    return term?.nextElementSibling?.textContent?.trim() ?? null;
  }, label);

const pairBill = (value: number): string => `$${value.toFixed(2)} ($${value.toFixed(4)})`;
const leverButton = (label: string) => activePage()
  .getByRole('group', { name: 'Policy levers', exact: true })
  .getByRole('button', { name: new RegExp(`^${label}\\b`) });
const walkPreset = (label: string) => activePage()
  .getByRole('group', { name: 'Policy presets', exact: true })
  .getByRole('button', { name: label, exact: true });
const billingButton = (label: string) => activePage()
  .getByRole('group', { name: 'Default billing mode', exact: true })
  .getByRole('button', { name: label, exact: true });

const assertBill = async (baseline: BaselineKey, levers: LeverState): Promise<void> => {
  assert.equal(await walkthroughStat('Policy bill now'), pairBill(policyRun(baseline, levers).total));
};

const ttlPanel = () => activePage().locator('[data-island="runtime-ttl-roles"]');
const TTL_ROLE_LABELS: Record<keyof TtlRoleState, string> = {
  main: 'Main loop', explore: 'Explore', general: 'General-purpose', batch: 'Review waves',
};
const TTL_ROLES: readonly (keyof TtlRoleState)[] = ['main', 'explore', 'general', 'batch'];
const ttlChoice = (label: string, choice: TtlChoice) => activePage()
  .getByRole('group', { name: `${label} cache TTL`, exact: true })
  .getByRole('button', { name: choice, exact: true });
const ttlStat = (label: string): Promise<string | null> => ttlPanel().evaluate((root, wanted) => {
  const term = Array.from(root.querySelectorAll('dt')).find((node) => node.textContent?.trim() === wanted);
  return term?.nextElementSibling?.textContent?.trim() ?? null;
}, label);
const ttlRow = (label: string) => ttlPanel().locator('tbody tr').filter({ hasText: label });

async function setTtlState(state: TtlRoleState): Promise<void> {
  for (const role of TTL_ROLES) {
    const button = ttlChoice(TTL_ROLE_LABELS[role], state[role]);
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
  }
}

test('policy levers compose with each other and presets reproduce the tuned policy', async () => {
  await assertBill('subscription', FACTORY_LEVERS);
  for (const label of ['Model fit', 'Cache TTL', 'Batch review', 'Provider what-if']) {
    assert.equal(await leverButton(label).getAttribute('aria-pressed'), 'false', `${label} starts off`);
  }

  await leverButton('Model fit').click();
  assert.equal(await leverButton('Model fit').getAttribute('aria-pressed'), 'true');
  await assertBill('subscription', { ...FACTORY_LEVERS, models: true });

  await leverButton('Batch review').click();
  await leverButton('Cache TTL').click();
  await assertBill('subscription', TUNED_LEVERS);
  assert.ok((await walkthroughStat('Policy bill now'))?.includes('$7.76'));

  await leverButton('Provider what-if').click();
  await assertBill('subscription', WHAT_IF_LEVERS);
  await leverButton('Provider what-if').click();
  await assertBill('subscription', TUNED_LEVERS);

  await billingButton('API key').click();
  assert.equal(await billingButton('API key').getAttribute('aria-pressed'), 'true');
  await assertBill('apiKey', TUNED_LEVERS);
  await walkPreset('Factory defaults').click();
  await assertBill('apiKey', FACTORY_LEVERS);
  await leverButton('Cache TTL').click();
  await assertBill('apiKey', { ...FACTORY_LEVERS, ttl: true });

  await billingButton('Subscription').click();
  await walkPreset('Factory defaults').click();
  await assertBill('subscription', FACTORY_LEVERS);
  assert.equal(await activePage().getByRole('table', { name: 'Cost bridge ledger', exact: true }).count(), 0);
  assert.equal(await activePage().locator('.pr-walk-ledger').count(), 0);
  const bridge = activePage().getByRole('img', { name: /cost bridge/ });
  const categories = bridge.locator('[data-chart-category]');
  const values = bridge.locator('[data-chart-value-label]');
  // Step 0 is the Factory defaults total; step 1 is Model fit, step 2 Cache TTL.
  assert.equal(await categories.nth(1).getAttribute('data-active'), null);
  assert.equal(await values.nth(1).textContent(), 'off');
  assert.match((await bridge.getAttribute('aria-label')) ?? '', /Off Model fit/);

  await leverButton('Cache TTL').click();
  assert.equal(await values.nth(2).textContent(), '$0.00');
  assert.equal(await categories.nth(2).getAttribute('data-active'), '');
  assert.equal(await values.nth(2).getAttribute('data-active'), '');
  assert.doesNotMatch((await bridge.getAttribute('aria-label')) ?? '', /Off Cache TTL/);

  await activePage().setViewportSize({ width: 390, height: 844 });
  assert.ok(await activePage().evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
});

/* A knob flip may repaint values, never reflow their boxes: compare the box of
   every label, value, row, figure, stat and control across lever states. */
/* Runs as a string: esbuild wraps named arrow helpers in __name, which does not
   exist in the page context. */
const GEOMETRY_SNAPSHOT = `(() => {
  const root = document.querySelector('[data-island="runtime-pr-review"]');
  if (!root) return {};
  const groups = {
    figures: 'figure',
    barRows: '[data-chart-orientation="horizontal"] > li',
    barNames: '[data-chart-orientation="horizontal"] [data-chart-category]',
    barValues: '[data-chart-orientation="horizontal"] [data-type-part="value"]',
    bridgeCategories: 'figure:last-of-type [data-chart-category]',
    laneRows: '.pr-walk-lane-table tbody tr',
    stats: '.pr-walk-stat',
    controls: '.pr-walk button',
  };
  const origin = root.getBoundingClientRect();
  const out = {};
  for (const key of Object.keys(groups)) {
    out[key] = Array.from(root.querySelectorAll(groups[key])).map((el) => {
      const box = el.getBoundingClientRect();
      return [box.x - origin.x, box.y - origin.y, box.width, box.height].map((value) => Math.round(value * 10) / 10);
    });
  }
  return out;
})()`;

const geometrySnapshot = (): Promise<Record<string, number[][]>> =>
  activePage().evaluate(GEOMETRY_SNAPSHOT) as Promise<Record<string, number[][]>>;

test('flipping levers keeps every chart, row, and control box frozen', async () => {
  await activePage().setViewportSize({ width: 1280, height: 900 });
  const baseline = await geometrySnapshot();
  const states = [
    { baseline: 'subscription' as const, levers: { ...FACTORY_LEVERS, models: true } },
    { baseline: 'subscription' as const, levers: WHAT_IF_LEVERS },
    { baseline: 'apiKey' as const, levers: TUNED_LEVERS },
    { baseline: 'apiKey' as const, levers: FACTORY_LEVERS },
  ];
  for (const state of states) {
    await billingButton(state.baseline === 'apiKey' ? 'API key' : 'Subscription').click();
    await walkPreset('Factory defaults').click();
    for (const [index, id] of (['models', 'ttl', 'api-class', 'providers'] as const).entries()) {
      if (state.levers[id]) await leverButton(['Model fit', 'Cache TTL', 'Batch review', 'Provider what-if'][index] ?? '').click();
    }
    await assertBill(state.baseline, state.levers);
    const now = await geometrySnapshot();
    for (const key of Object.keys(baseline)) {
      assert.deepEqual(now[key], baseline[key], `${key} froze for ${state.baseline}/${JSON.stringify(state.levers)}`);
    }
  }
});

test('homepage cost-cut figure hydrates cleanly and links to the Claude Code fit chapter', async () => {
  const page = activePage();
  await page.goto(`${base}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.islands === 'ready', null, { timeout: 10_000 });
  const figure = page.locator('[data-island="cost-cut"]');
  await figure.locator('.cost-cut__note').waitFor();
  const text = (await figure.textContent()) ?? '';
  for (const term of ['-56.7%', 'Token cost vs. defaults', '$17.92', '$7.76', '$10.16', 'Savings', '59.2%', 'See the full policy and cost breakdown']) {
    assert.ok(text.includes(term), `hydrated home figure shows ${term}`);
  }
  const lines = figure.locator('.cost-cut__track');
  assert.equal(await lines.count(), 2, 'two bar lines render: baseline, then tuned policy with the discount bar');
  assert.equal(await lines.nth(0).locator('[data-chart-mark]').count(), 1, 'line 1 holds the full default bar');
  assert.equal(await lines.nth(1).locator('[data-chart-mark]').count(), 2, 'line 2 holds the tuned bar and the discount bar');
  const marks = figure.locator('.cost-cut__track [data-chart-mark]');
  assert.equal(await marks.count(), 3, 'three marks render: baseline, tuned policy, and discount');
  const baselineBox = await marks.nth(0).boundingBox();
  const policyBox = await marks.nth(1).boundingBox();
  const discountBox = await marks.nth(2).boundingBox();
  assert.ok(baselineBox !== null && policyBox !== null && discountBox !== null
    && discountBox.width > 0 && policyBox.width < baselineBox.width
    && Math.abs(policyBox.x - baselineBox.x) <= 1
    && Math.abs(discountBox.x + discountBox.width - (baselineBox.x + baselineBox.width)) <= 1
    && discountBox.x > policyBox.x + policyBox.width,
  'line 2 policy and discount bars share line 1 edges with a clear gap between them');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'phone width has no horizontal overflow');

  await figure.getByRole('link', { name: /See the full policy and cost breakdown/ }).click();
  await page.waitForFunction(() => location.hash === '#claude-code-fit' && document.documentElement.dataset.islands === 'ready', null, { timeout: 10_000 });
  const chapter = page.locator('#claude-code-fit');
  assert.ok(await chapter.isVisible(), 'target chapter is rendered');
  const chapterText = (await chapter.textContent()) ?? '';
  for (const term of ['Claude Code policy fit', '$17.9156', '$19.0341', '$7.7601', '-56.7%', '-59.2%']) {
    assert.ok(chapterText.includes(term), `fit chapter shows ${term}`);
  }
  const brokenHashes = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>('#claude-code-fit a[href^="#"]')]
      .map(a => a.getAttribute('href') ?? '')
      .filter(h => h.length > 1 && !document.getElementById(decodeURIComponent(h.slice(1)))));
  assert.deepEqual(brokenHashes, []);
  assert.ok(await chapter.locator('a[href^="https://"]').count() >= 15, 'chapter carries primary external citations');
});

test('cache TTL panel toggles role writes and updates the live bill and notes', async () => {
  await ttlPanel().waitFor();
  for (const role of TTL_ROLES) {
    assert.equal(await ttlChoice(TTL_ROLE_LABELS[role], TUNED_TTL_STATE[role]).getAttribute('aria-pressed'), 'true');
  }
  assert.equal(await ttlStat('Policy bill now'), pairBill(ttlRun(TUNED_TTL_STATE).total));
  assert.equal(await ttlStat('Tuned bill'), pairBill(ttlRun(TUNED_TTL_STATE).total));
  assert.equal(await ttlPanel().locator('.pr-walk-note').first().textContent(),
    'Main loop: 0 of 11 human pauses outlast the 1h write.');

  await ttlChoice('Main loop', '5m').click();
  const mainFive = { ...TUNED_TTL_STATE, main: '5m' as const };
  assert.equal(await ttlStat('Policy bill now'), pairBill(ttlRun(mainFive).total));
  assert.equal(await ttlPanel().locator('.pr-walk-note').first().textContent(),
    'Main loop: 3 of 11 human pauses outlast the 5m write.');
  assert.ok((await ttlRow('Main loop').textContent())?.includes('+$1.1185'));

  await ttlChoice('Review waves', '5m').click();
  const reviewFive = { ...mainFive, batch: '5m' as const };
  assert.equal(await ttlStat('Policy bill now'), pairBill(ttlRun(reviewFive).total));
  assert.ok((await ttlRow('Review waves').textContent())?.includes('-$0.1200'));

  await setTtlState(ALL_ONE_HOUR_TTL_STATE);
  assert.equal(await ttlStat('Policy bill now'), pairBill(ttlRun(ALL_ONE_HOUR_TTL_STATE).total));
  assert.ok((await ttlRow('Explore').textContent())?.includes('+$0.0471'));
  assert.ok((await ttlRow('General-purpose').textContent())?.includes('+$0.7488'));
  assert.ok((await ttlStat('Change vs tuned'))?.includes('+$0.80'));

  await setTtlState(ALL_FIVE_MIN_TTL_STATE);
  assert.equal(await ttlStat('Policy bill now'), pairBill(ttlRun(ALL_FIVE_MIN_TTL_STATE).total));
  assert.ok((await ttlRow('Main loop').textContent())?.includes('+$1.1185'));

  await activePage().setViewportSize({ width: 390, height: 844 });
  assert.ok(await activePage().evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
});

/* Runs as a string for the same reason as GEOMETRY_SNAPSHOT. */
const TTL_GEOMETRY_SNAPSHOT = `(() => {
  const root = document.querySelector('[data-island="runtime-ttl-roles"]');
  if (!root) return {};
  const groups = {
    stats: '.pr-walk-stat',
    rows: 'tbody tr',
    cells: 'tbody th, tbody td',
    controls: '.ttl-roles button',
  };
  const origin = root.getBoundingClientRect();
  const out = {};
  for (const key of Object.keys(groups)) {
    out[key] = Array.from(root.querySelectorAll(groups[key])).map((el) => {
      const box = el.getBoundingClientRect();
      return [box.x - origin.x, box.y - origin.y, box.width, box.height].map((value) => Math.round(value * 10) / 10);
    });
  }
  return out;
})()`;

const ttlGeometrySnapshot = (): Promise<Record<string, number[][]>> =>
  activePage().evaluate(TTL_GEOMETRY_SNAPSHOT) as Promise<Record<string, number[][]>>;

test('flipping cache TTL role writes keeps every row, cell, stat, and control box frozen', async () => {
  await activePage().setViewportSize({ width: 1280, height: 900 });
  await ttlPanel().waitFor();
  assert.equal(await ttlStat('Policy bill now'), pairBill(ttlRun(TUNED_TTL_STATE).total));
  const baseline = await ttlGeometrySnapshot();
  const states: TtlRoleState[] = [
    TUNED_TTL_STATE,
    { ...TUNED_TTL_STATE, main: '5m' },
    { ...TUNED_TTL_STATE, explore: '1h' },
    { ...TUNED_TTL_STATE, general: '1h' },
    { ...TUNED_TTL_STATE, batch: '5m' },
    ALL_FIVE_MIN_TTL_STATE,
    ALL_ONE_HOUR_TTL_STATE,
    TUNED_TTL_STATE,
  ];
  for (const state of states) {
    await setTtlState(state);
    assert.equal(await ttlStat('Policy bill now'), pairBill(ttlRun(state).total));
    const now = await ttlGeometrySnapshot();
    for (const key of Object.keys(baseline)) {
      assert.deepEqual(now[key], baseline[key], `${key} froze for ${JSON.stringify(state)}`);
    }
  }
});
