/* The .d.ts files are hand-written mirrors of their JS modules. Nothing guards
   them against drift, so a renamed or deleted export can break type-checked
   consumers while every runtime test stays green. These gates fail when a
   .d.ts promises a value export that does not exist at runtime. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

/* Value exports only: type-only declarations have no runtime counterpart and
   are ignored. Only the forward direction is checked — the JS may export more
   than the .d.ts documents, and that is not drift. */
function declaredValues(dts) {
  const names = new Set();
  const bindings = /(?:^|\W)export\s+(?:declare\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/g;
  for (const [, name] of dts.matchAll(bindings)) names.add(name);
  const lists = /(?:^|\W)export\s*\{([^}]*)\}/g;
  for (const [, list] of dts.matchAll(lists)) {
    for (const entry of list.split(',')) {
      const name = entry.trim().split(/\s+as\s+/).pop();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
    }
  }
  return [...names];
}

const PAIRS = [
  'packages/theme/tokens',
  'packages/theme/kits',
  'packages/theme/brand',
  'packages/theme/pack',
  'packages/theme/axes',
  'packages/theme/axis-spec',
  'packages/theme/defaults',
  'packages/theme/dtcg',
  'packages/theme/elevation',
  'packages/theme/fonts',
  'packages/theme/rules',
  'packages/theme/roles',
  'packages/theme/scale',
  'packages/theme/states',
  'packages/theme/packs/index',
  'apps/web/src/theme-boot',
];

test('types: every .d.ts value export exists at runtime', async () => {
  const missing = [];
  for (const pair of PAIRS) {
    const mod = await import(new URL(`../../${pair}.js`, import.meta.url));
    for (const name of declaredValues(read(`${pair}.d.ts`))) {
      if (!(name in mod)) missing.push(`${pair}.d.ts → ${name}`);
    }
  }
  assert.deepEqual(missing, [], 'declarations drift from runtime modules');
});

test('types: mirror pairs are extracted non-trivially', () => {
  for (const pair of PAIRS) {
    assert.ok(declaredValues(read(`${pair}.d.ts`)).length > 0, `${pair}.d.ts yielded no value exports`);
  }
});
