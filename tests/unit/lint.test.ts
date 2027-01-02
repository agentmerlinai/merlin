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
const CHART = 'packages/ui/src/components/Chart/Chart.module.css';
/* Kit sheets consume --graphics-* tokens; a calc(N * --graphics-unit)
   literal re-derives a value the theme already owns (chart.geometry). */
const UNIT_LITERAL = /calc\(\d+(?:\.\d+)?\s*\*\s*var\(--graphics-unit\)\)|calc\(var\(--graphics-unit\)\s*\*\s*\d+(?:\.\d+)?\)/;
const unitLiteralsIn = (code: string): string[] => code.split('\n')
  .filter((line) => UNIT_LITERAL.test(line.replace(/--[\w-]+\s*:[^;}]+/g, '')));

const SIZE_BLOCK = `
.root { font: var(--weight-semibold) var(--font-metrics-control) var(--font-body); }
.sm { font: var(--weight-semibold) var(--font-metrics-label) var(--font-body); }
.md { padding: var(--control-pad-md); }
`;

type LintWarning = { rule?: string };

async function lint(code: string, file: string = BUTTON): Promise<LintWarning[]> {
  const result = await stylelint.lint({
    code,
    codeFilename: path.join(ROOT, file),
    configFile: CONFIG,
  });
  return result.results[0]?.warnings ?? [];
}

const only = (warnings: LintWarning[], rule: string): LintWarning[] => warnings.filter((warning) => warning.rule === rule);

test('lint: a size may not read a prose role', async () => {
  const warnings = await lint(`${SIZE_BLOCK}.lg { font: var(--weight-semibold) var(--font-metrics-lede) var(--font-body); }`);
  assert.equal(only(warnings, 'merlin/size-role').length, 1);
});

test('lint: a control may not read a prose role', async () => {
  const warnings = await lint('.root { font: var(--weight-semibold) var(--font-metrics-lede) var(--font-body); }');
  assert.equal(only(warnings, 'merlin/control-role').length, 1);
});

test('lint: z-index reads a layer token', async () => {
  const bad = await lint('.root { position: relative; z-index: 5; }');
  assert.equal(only(bad, 'merlin/layer-token').length, 1);
  const good = await lint('.root { position: relative; z-index: var(--layer-flow); }');
  assert.equal(only(good, 'merlin/layer-token').length, 0);
});

test('lint: an unknown token is rejected', async () => {
  const warnings = await lint('.root { color: var(--not-a-token); }');
  assert.equal(only(warnings, 'merlin/token-known').length, 1);
});

test('lint: a page may not reopen a retired recipe', async () => {
  const warnings = await lint('.end-doors .btn { padding: 1px; }', SITE);
  assert.equal(only(warnings, 'merlin/page-scope').length, 1);
});

test('lint: a page reads a type role', async () => {
  const cases = [
    ['.x { font-size: 14px; }', 'raw size'],
    ['.x { font-size: var(--font-size-body); }', 'size without leading'],
    ['.x { font-family: Georgia; }', 'family'],
    ['.x { font-weight: 700; }', 'weight'],
    ['.x { letter-spacing: 0.1em; }', 'tracking'],
  ];
  for (const [code, label] of cases) {
    const warnings = await lint(code, SITE);
    assert.equal(only(warnings, 'merlin/page-type').length, 1, label);
  }
  const ok = await lint('.x { font: var(--weight-bold) var(--font-metrics-label) var(--font-body); }', SITE);
  assert.equal(only(ok, 'merlin/page-type').length, 0, 'the role tuple passes');
});

test('lint: a page sheet owns no nested-list indentation', async () => {
  const warnings = await lint('.docs-tree ul ul { padding-left: var(--space-3); }', SITE);
  assert.equal(only(warnings, 'merlin/page-scope').length, 1);
});

test('lint: the art unit stays under data-art', async () => {
  const outside = await lint('.x { gap: calc(var(--page-u) * 8); }', SITE);
  assert.equal(only(outside, 'merlin/art-scope').length, 1);
  const inside = await lint('[data-art] .x { gap: calc(var(--page-u) * 8); }', SITE);
  assert.equal(only(inside, 'merlin/art-scope').length, 0);
});

test('lint: page spacing reads a scale token', async () => {
  const raw = await lint('.x { padding: 12px; }', SITE);
  assert.equal(only(raw, 'merlin/page-spacing').length, 1);
  const token = await lint('.x { padding: var(--space-3) 0; }', SITE);
  assert.equal(only(token, 'merlin/page-spacing').length, 0);
});

test('lint: an authored sheet spells no raw length', async () => {
  const raw = await lint('.x { width: 12px; }', SITE);
  assert.equal(only(raw, 'merlin/raw-length').length, 1);
  const definition = await lint(':root { --x: 12px; }', SITE);
  assert.equal(only(definition, 'merlin/raw-length').length, 0, 'a token definition owns its number');
});

test('lint: a page declares no chrome token', async () => {
  const warnings = await lint(':root { --nav-h: 80px; }', SITE);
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

test('lint: a painted surface is an element, not a pseudo box', async () => {
  const painted = await lint('.x::before { content: ""; position: absolute; inset: 0; width: 100px; height: 20px; background: var(--surface-2); border-radius: var(--radius-full); border: 1px solid var(--border-muted); }', SITE);
  assert.equal(only(painted, 'merlin/surface-role').length, 1, 'a bordered pseudo box is a surface');
  const borderOnly = await lint('.x::before { content: ""; position: absolute; inset: var(--space-1_5); border: var(--border-width) solid var(--border-default); border-radius: var(--radius-sm); }', SITE);
  assert.equal(only(borderOnly, 'merlin/surface-role').length, 1, 'a border-only pseudo wall is a surface');
  const art = await lint('[data-art] .x::before { content: ""; position: absolute; inset: var(--space-1_5); border: var(--border-width) solid var(--border-default); border-radius: var(--radius-sm); }', SITE);
  assert.equal(only(art, 'merlin/surface-role').length, 0, 'art geometry may draw its own walls');
  const decorative = await lint('.x::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--color-accent); }', SITE);
  assert.equal(only(decorative, 'merlin/surface-role').length, 0, 'a static mark is a decoration');
  const glow = await lint('.x::before { content: ""; position: absolute; inset: 0; height: 40px; background: var(--surface-2); }', SITE);
  assert.equal(only(glow, 'merlin/surface-role').length, 0, 'a positioned glow owns no radius');
  const element = await lint('.x { background: var(--surface-2); border-radius: var(--radius-full); }', SITE);
  assert.equal(only(element, 'merlin/surface-role').length, 0, 'an element surface passes');
});

test('lint: a page sheet composes surfaces and paints no shadow or role class', async () => {
  const shadow = await lint('.x { box-shadow: var(--elevation-3); }', SITE);
  assert.equal(only(shadow, 'merlin/surface-stack').length, 1, 'a static page box owns no shadow');
  const overlay = await lint('.x { position: fixed; box-shadow: var(--elevation-3); }', SITE);
  assert.equal(only(overlay, 'merlin/surface-stack').length, 0, 'a transient overlay lifts with a cast');
  const role = await lint('.x.surface-panel { color: var(--text-primary); }', SITE);
  assert.equal(only(role, 'merlin/surface-stack').length, 1, 'a page cannot copy a surface role class');
});

test('lint: a kit sheet spells no graphics-unit literal', async () => {
  for (const code of [
    '.root { padding: calc(4 * var(--graphics-unit)); }',
    '.root { padding: calc(var(--graphics-unit) * 4); }',
    '.root { inline-size: calc(100% + 24 * var(--graphics-unit)); }',
    '.root { inset-inline-start: calc(-12 * var(--graphics-unit)); }',
  ]) {
    assert.equal(only(await lint(code), 'merlin/graphics-literal').length, 1, code);
  }
  assert.equal(only(await lint('.root { gap: var(--graphics-gap); }'), 'merlin/graphics-literal').length, 0, 'a token read passes');
  assert.equal(only(await lint('.root { inline-size: calc(var(--diagram-w) * var(--graphics-unit)); }'), 'merlin/graphics-literal').length, 0, 'a measured size passes');
  assert.equal(only(await lint('.x { gap: calc(var(--page-u) * 8); }', SITE), 'merlin/graphics-literal').length, 0, 'page sheets stay out of scope');
});

test('lint: the real Button sheet passes every rule', async () => {
  const code = readFileSync(path.join(ROOT, BUTTON), 'utf8');
  const warnings = await lint(code);
  assert.deepEqual(warnings.filter((warning) => warning.rule?.startsWith('merlin/')), []);
});

/* The composition gate is the ratchet. A new page sheet cannot open a track,
   redefine the container, borrow the page gutter as a grid gap, pin a measure
   in `ch`, or spell a breakpoint. The legacy sheets stay green until their
   geometry moves into an L2 frame. */
const NEW_PAGE = 'apps/web/src/pages/surface-overview/page.css';
const LAYOUT = 'packages/ui/src/styles/layouts.css';
const PROSE = 'packages/ui/src/components/Prose/Prose.module.css';

test('lint: a new page sheet opens no track and no container', async () => {
  const track = await lint('.x { grid-template-columns: repeat(2, 1fr); }', NEW_PAGE);
  assert.equal(only(track, 'merlin/composition-law').length, 1);
  const wrap = await lint('.wrap { width: auto; }', NEW_PAGE);
  assert.equal(only(wrap, 'merlin/composition-law').length, 1);
  const gap = await lint('.x { display: grid; gap: var(--layout-gutter); }', NEW_PAGE);
  assert.equal(only(gap, 'merlin/composition-law').length, 1);
});

test('lint: a new page sheet pins no character measure and no window breakpoint', async () => {
  const measure = await lint('.x { max-width: 68ch; }', NEW_PAGE);
  assert.equal(only(measure, 'merlin/composition-law').length, 1);
  const at = await lint('@media (max-width: 720px) { .x { color: var(--text-primary); } }', NEW_PAGE);
  assert.equal(only(at, 'merlin/composition-law').length, 1);
  /* A widget poses itself from its own measure; the window ladder stays in the
     generated layout utility. */
  const container = await lint('@container widget (min-width: 440px) { .x { color: var(--text-primary); } }', NEW_PAGE);
  assert.equal(only(container, 'merlin/composition-law').length, 0, 'a widget container query is allowed');
});

test('lint: a kit sheet cannot derive a track from the page width', async () => {
  const derived = await lint('.root { grid-template-columns: calc(var(--layout-max) / 7) minmax(0, 1fr); }');
  assert.equal(only(derived, 'merlin/composition-law').length, 1);
  const measure = await lint('.root { max-width: 68ch; }');
  assert.equal(only(measure, 'merlin/composition-law').length, 1);
});

test('lint: the composition law applies to every page sheet', async () => {
  const legacy = await lint('.x { grid-template-columns: repeat(2, minmax(0, 1fr)); }', SITE);
  assert.equal(only(legacy, 'merlin/composition-law').length, 1);
  const docs = await lint('@media (max-width: 720px) { .x { display: none; } }', 'apps/web/src/styles/docs.css');
  assert.equal(only(docs, 'merlin/composition-law').length, 1);
  const fraction = await lint('.x { max-width: calc(var(--layout-max) * 0.5); }', SITE);
  assert.equal(only(fraction, 'merlin/composition-law').length, 1);
  const span = await lint('.x { grid-column: span 7; }', SITE);
  assert.equal(only(span, 'merlin/composition-law').length, 1);
});

/* The L2 layout sheet is authored geometry. Before this gate it matched neither
   the kit glob nor the page glob, so every rule skipped it. */
test('lint: the L2 layout sheet is in scope', async () => {
  const raw = await lint('.x { padding: 12px; }', LAYOUT);
  assert.equal(only(raw, 'merlin/page-spacing').length, 1);
  const unknown = await lint('.x { color: var(--not-a-token); }', LAYOUT);
  assert.equal(only(unknown, 'merlin/token-known').length, 1);
  const measure = await lint('.x { max-width: 68ch; }', LAYOUT);
  assert.equal(only(measure, 'merlin/composition-law').length, 1);
  const track = await lint('.x { grid-template-columns: repeat(2, minmax(0, 1fr)); }', LAYOUT);
  assert.equal(only(track, 'merlin/composition-law').length, 0, 'the layout owns the page tracks');
});

test('lint: a layout declares its spacing model', async () => {
  const collapseGap = await lint('.layout-stack { gap: var(--space-stack-lg); }', LAYOUT);
  assert.equal(only(collapseGap, 'merlin/spacing-model').length, 1);
  const collapseFlex = await lint('.layout-stack { display: flex; }', LAYOUT);
  assert.equal(only(collapseFlex, 'merlin/spacing-model').length, 1);
  const gapBlock = await lint('.page-frame { display: flow-root; }', LAYOUT);
  assert.equal(only(gapBlock, 'merlin/spacing-model').length, 1);
  const proseGap = await lint('.root { gap: var(--prose-gap); }', PROSE);
  assert.equal(only(proseGap, 'merlin/spacing-model').length, 1);
});

test('lint: a layout paints no perimeter', async () => {
  const frame = await lint('.x { border: var(--border-width) solid var(--border-muted); }', LAYOUT);
  assert.equal(only(frame, 'merlin/perimeter').length, 1, 'a layout may not paint the frame');
  const divider = await lint('.x { border-top: var(--border-width) solid var(--border-muted); }', LAYOUT);
  assert.equal(only(divider, 'merlin/perimeter').length, 0, 'a single-side divider separates bands');
});

test('lint: the Chart sheet spells no graphics-unit literal', async () => {
  assert.deepEqual(unitLiteralsIn('.x { block-size: calc(192 * var(--graphics-unit)); }'),
    ['.x { block-size: calc(192 * var(--graphics-unit)); }'], 'canary: the ban catches a literal');
  assert.deepEqual(unitLiteralsIn('.x { block-size: var(--chart-plot-block-size); }'), [], 'canary: a token read passes');
  assert.deepEqual(unitLiteralsIn(':root { --chart-plot-block-size: calc(192 * var(--graphics-unit)); }'), [], 'canary: a custom-property definition owns its number');
  const code = readFileSync(path.join(ROOT, CHART), 'utf8');
  assert.deepEqual(unitLiteralsIn(code), [], `${CHART} re-derives graphics-unit lengths; read the --graphics-* / --chart-* token the theme owns`);
});

test('lint: the real L2 layout sheet passes every rule', async () => {
  const code = readFileSync(path.join(ROOT, LAYOUT), 'utf8');
  const warnings = await lint(code, LAYOUT);
  assert.deepEqual(warnings.filter((warning) => warning.rule?.startsWith('merlin/')), []);
});
