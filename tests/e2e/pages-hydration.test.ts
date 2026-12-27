/* Island isolation contracts: one dead chunk must never block the sibling
   islands on the same page. Faults are injected at the network layer
   (one aborted script chunk); assertions read only public DOM behaviour:
   the ready flag settles, the failed root is marked inert, and a sibling
   island still answers a real user action. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activePage, errors, evaluate, navigate, navigateWithAbortedChunk,
  registerPagesHarness, waitFor,
} from '../support/pages-harness.ts';

registerPagesHarness();

type IslandState = { state: string | null; inert: boolean } | null;

const islandState = (name: string): Promise<IslandState> => evaluate<IslandState>(`(() => {
  const root = document.querySelector('[data-island="${name}"]');
  return root ? { state: root.dataset.islandState ?? null, inert: root.inert === true } : null;
})()`);

const assertSearchOpens = async (): Promise<void> => {
  await evaluate("(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })); })()");
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog")?.open === true'), 5000, 'search dialog opened');
};

const assertIslandFailed = async (name: string): Promise<void> => {
  assert.deepEqual(await islandState(name), { state: 'failed', inert: true }, `${name}: failed root is inert`);
  assert.ok(
    errors.some((message) => message.includes(`island "${name}" failed to hydrate`)),
    `${name}: failure is logged, got: ${errors.join(' | ')}`,
  );
};

test('islands: a dead spawn chunk does not block the batch calculator', async () => {
  await navigateWithAbortedChunk('/batch/', '**/SpawnIllustration-*.js', 'SpawnIllustration-');
  await assertIslandFailed('batch-spawn-illustration');
  const target = activePage();
  const figure = target.locator('.batch-calc-primary-value');
  const initial = await figure.textContent();
  await target.locator('[data-island="batch-calculator"] button', { hasText: 'Tests' }).first().click();
  await waitFor(async () => (await figure.textContent()) !== initial, 5000, 'calculator figure changes');
  assert.deepEqual(await islandState('batch-calculator'), { state: null, inert: false });
  /* Recovery: remove the fault and the same page hydrates clean. */
  await target.unrouteAll({ behavior: 'wait' }).catch(() => {});
  await navigate('/batch/');
  assert.deepEqual(await islandState('batch-spawn-illustration'), { state: null, inert: false });
  assert.deepEqual(errors, []);
});

test('islands: a dead calculator chunk does not block the page chrome', async () => {
  await navigateWithAbortedChunk('/batch/', '**/calculator-*.js', 'calculator-');
  await assertIslandFailed('batch-calculator');
  await assertSearchOpens();
});

test('islands: a dead home chunk does not block the page chrome', async () => {
  await navigateWithAbortedChunk('/', '**/MarkOrbit-*.js', 'MarkOrbit-');
  await assertIslandFailed('mark-orbit');
  await assertSearchOpens();
});
