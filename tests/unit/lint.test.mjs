/* Canaries for the lint gate. A rule that silently stops matching is worse
   than no rule, so every policy is proved with a bad snippet and the real
   Button sheet is proved clean. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import stylelint from 'stylelint';

const ROOT = path.resolve(import.meta.dirname, '../..');
const CONFIG = path.join(ROOT, '.stylelintrc.mjs');
const BUTTON = 'packages/ui/src/components/Button/Button.module.css';
const SITE = 'apps/web/src/styles/site.css';

const SIZE_BLOCK = `
.root { font: var(--weight-semibold) var(--font-metrics-control) var(--font-body); }
.sm { font: var(--weight-semibold) var(--font-metrics-label) var(--font-body); }
.md { padding: var(--control-pad-md); }
`;

async function lint(code, file = BUTTON) {
  const result = await stylelint.lint({
    code,
    codeFilename: path.join(ROOT, file),
    configFile: CONFIG,
  });
  return result.results[0].warnings;
}

const only = (warnings, rule) => warnings.filter((warning) => warning.rule === rule);

test('lint: a size may not read a prose role', async () => {
  const warnings = await lint(`${SIZE_BLOCK}.lg { font: var(--weight-semibold) var(--font-metrics-lede) var(--font-body); }`);
  assert.equal(only(warnings, 'merlin/size-role').length, 1);
});

test('lint: a control may not read a prose role', async () => {
  const warnings = await lint('.root { font: var(--weight-semibold) var(--font-metrics-lede) var(--font-body); }');
  assert.equal(only(warnings, 'merlin/control-role').length, 1);
});

test('lint: an unknown token is rejected', async () => {
  const warnings = await lint('.root { color: var(--not-a-token); }');
  assert.equal(only(warnings, 'merlin/token-known').length, 1);
});

test('lint: a page may not reopen a retired recipe', async () => {
  const warnings = await lint('.end-doors .btn { padding: 1px; }', SITE);
  assert.equal(only(warnings, 'merlin/page-scope').length, 1);
});

test('lint: a page styles no disclosure control', async () => {
  const warnings = await lint('.row summary { color: red; }', SITE);
  assert.equal(only(warnings, 'merlin/page-scope').length, 1);
});

test('lint: a bare font-size is rejected', async () => {
  const warnings = await lint('.root { font-size: var(--font-size-body); }');
  assert.equal(only(warnings, 'merlin/type-carries-leading').length, 1);
});

test('lint: a variant may not own a box metric', async () => {
  const warnings = await lint(`${SIZE_BLOCK}.lg { min-height: 40px; }`);
  assert.equal(only(warnings, 'merlin/variant-no-type-metric').length, 1);
});

test('lint: a kit sheet may not read a space rung', async () => {
  const warnings = await lint('.root { padding: var(--space-2); }');
  assert.equal(only(warnings, 'merlin/rhythm-token').length, 1);
});

test('lint: the real Button sheet passes every rule', async () => {
  const code = readFileSync(path.join(ROOT, BUTTON), 'utf8');
  const warnings = await lint(code);
  assert.deepEqual(warnings.filter((warning) => warning.rule.startsWith('merlin/')), []);
});
