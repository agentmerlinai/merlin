/* Island isolation contracts: one dead chunk must never block the page
   chrome (search, docs nav) on the same page. Faults are injected at the network layer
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

test('islands: a dead spawn chunk does not block the page chrome', async () => {
  await navigateWithAbortedChunk('/runtime/spawning/', '**/SpawnIllustration-*.js', 'SpawnIllustration-');
  await assertIslandFailed('runtime-spawn-illustration');
  await assertSearchOpens();
  /* Recovery: remove the fault and the same page hydrates clean. */
  const target = activePage();
  await target.unrouteAll({ behavior: 'wait' }).catch(() => {});
  await navigate('/runtime/spawning/');
  assert.deepEqual(await islandState('runtime-spawn-illustration'), { state: null, inert: false });
  assert.deepEqual(errors, []);
});

test('islands: a dead calculator chunk does not block the page chrome', async () => {
  await navigateWithAbortedChunk('/runtime/cost-model/', '**/calculator-*.js', 'calculator-');
  await assertIslandFailed('runtime-calculator');
  await assertSearchOpens();
});

test('islands: a dead home chunk does not block the page chrome', async () => {
  await navigateWithAbortedChunk('/', '**/MarkOrbit-*.js', 'MarkOrbit-');
  await assertIslandFailed('mark-orbit');
  await assertSearchOpens();
});
