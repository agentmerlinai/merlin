/* The default theme owes the relationship floor: the pairs the kit composes as
   one meaning axis must stay perceptually apart. Contrast proves a reader can
   see one tone; separation proves a reader can tell two tones apart. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHART_SERIES_MIN_DISTINCTION, computeTheme, MIN_DISTINCTION, SEPARATION_PAIRS, separationReport } from '../../packages/theme/tokens.ts';
import { deltaEOk, oklchToHex } from '../../packages/theme/oklch.ts';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');

test('separation: the composed role pairs stay perceptually apart', () => {
  const theme = computeTheme();
  assert.deepEqual(theme.separation.unmeasured, [], 'a declared pair must resolve to a colour');
  assert.deepEqual(theme.separation.shortfalls, [], 'every pair clears the distinction floor');
  const report = separationReport(theme);
  assert.equal(report.readings.length, SEPARATION_PAIRS.length * 2, 'one reading per pair per mode');
  assert.deepEqual([...new Set(report.readings.map((entry) => entry.theme))].sort(), ['dark', 'light'],
    'both modes are read');
  const floors = new Map(SEPARATION_PAIRS.map((pair) => [`${pair.a}|${pair.b}`, pair.min]));
  for (const reading of report.readings) {
    assert.ok(reading.deltaE >= 0 && reading.deltaL >= 0, 'a distance is never negative');
    assert.equal(reading.min, floors.get(`${reading.a}|${reading.b}`), 'reading lost its declared floor');
  }
  assert.equal(report.ok, report.shortfalls.length === 0 && report.unmeasured.length === 0);
});

test('separation: every chart series pair holds the chart floor in both modes', () => {
  const chartPairs = SEPARATION_PAIRS.filter((pair) => pair.a.startsWith('--chart-series-'));
  assert.equal(chartPairs.length, 28, 'the eight chart slots owe every pairwise separation');
  for (const pair of chartPairs) assert.equal(pair.min, CHART_SERIES_MIN_DISTINCTION);
  const theme = computeTheme();
  const report = separationReport(theme);
  for (const mode of ['light', 'dark']) {
    const readings = report.readings.filter((entry) => entry.theme === mode && entry.a.startsWith('--chart-series-'));
    assert.equal(readings.length, chartPairs.length, `${mode}: chart pairs are not all swept`);
  }
});

test('separation: a quiet fill clears its surfaces and never repeats the other highlight', () => {
  const theme = computeTheme();
  for (const [mode, semantic] of [['light', theme.semanticLight], ['dark', theme.semanticDark]] as const) {
    const primaryContainer = semantic['--color-primary-container'];
    const accentContainer = semantic['--color-accent-container'];
    const quietPrimary = semantic['--color-primary-quiet'];
    const quietAccent = semantic['--color-accent-quiet'];
    if (primaryContainer === undefined || accentContainer === undefined
      || quietPrimary === undefined || quietAccent === undefined) {
      assert.fail(`${mode}: the role fills are not declared`);
    }
    for (const [name, quiet] of [['primary', quietPrimary], ['accent', quietAccent]] as const) {
      const distance = deltaEOk(quiet, semantic['--surface-1']);
      assert.ok(distance !== null && distance >= MIN_DISTINCTION,
        `${mode}: quiet ${name} is ${String(distance)} from the band`);
    }
    assert.ok((deltaEOk(quietPrimary, accentContainer) ?? 0) >= MIN_DISTINCTION,
      `${mode}: the quiet primary repeats the loud accent`);
    assert.ok((deltaEOk(quietAccent, primaryContainer) ?? 0) >= MIN_DISTINCTION,
      `${mode}: the quiet accent repeats the loud primary`);
  }
});

test('weight: a band is a container and a quiet fill clears it', () => {
  /* The rendered contract is the Playwright witness; this gate keeps the two
     source seams it depends on honest when no browser runs. */
  const shape = readFileSync(join(ROOT, 'packages/ui/src/components/Shape/Shape.module.css'), 'utf8');
  assert.match(shape, /\.container\s*{[^}]*fill:\s*var\(--surface-1\)/, 'a band fills with the page step');
  assert.match(shape, /\.container\s*{[^}]*stroke:\s*var\(--border-default\)/, 'a band wears the neutral outline');
  const diagram = readFileSync(join(ROOT, 'packages/ui/src/internal/scene.module.css'), 'utf8');
  const diagramSheet = readFileSync(join(ROOT, 'packages/ui/src/components/Diagram/Diagram.module.css'), 'utf8');
  assert.match(diagram, /\.quiet\s*{[^}]*--panel-fill:\s*var\(--quiet-fill/, 'a quiet tile owns its fill');
  assert.match(diagram, /\.quiet\s*{[^}]*--panel-border:\s*var\(--border-muted\)/, 'a quiet solid edge is decorative');
  const surface = /\.shapeNode\s+\.shapeSurface\s*{([^}]*)}/.exec(diagram)?.[1] ?? '';
  assert.match(surface, /fill:\s*var\(--panel-fill/, 'a shape node owns the panel fill');
  assert.match(surface, /stroke:\s*var\(--panel-border/, 'a shape node owns the panel edge');
  assert.match(surface, /filter:\s*var\(--elevation-3-cast/, 'a shape node wears the panel cast');
  assert.match(diagram, /\[data-diagram-presentation='abstract'\] \.shapeNode \.shapeSurface\s*\{[^}]*filter:\s*none/, 'an abstract shape node drops the panel cast');
  assert.match(diagramSheet, /\.layer\s*{[^}]*overflow:\s*visible/, 'the SVG does not crop the cast');
  const theme = computeTheme();
  for (const [mode, semantic] of [['light', theme.semanticLight], ['dark', theme.semanticDark]] as const) {
    for (const role of ['primary', 'accent']) {
      const quiet = semantic[`--color-${role}-quiet`];
      const band = semantic['--surface-1'];
      assert.ok(quiet !== undefined && band !== undefined, `${mode}: ${role} composition is declared`);
      assert.ok((deltaEOk(quiet, band) ?? 0) >= MIN_DISTINCTION,
        `${mode}: quiet ${role} is the band`);
    }
  }
});

test('separation: a pinned oklch() value is read in the same space as a hex', () => {
  const hex = oklchToHex(0.5, 0.05, 200);
  const distance = deltaEOk(hex, 'oklch(0.5 0.05 200)');
  assert.ok(distance !== null && distance < 0.005, `oklch(0.5 0.05 200) and ${hex} are one tone (got ${String(distance)})`);
  assert.equal(deltaEOk(hex, 'not-a-colour'), null, 'an unreadable value is never a zero distance');
});

/* The pair list and the diagram sheet are two homes for one promise: the roles
   the kit composes as a tone pair. Adding a pair without painting it, or
   painting a role the contract does not measure, must fail here. */
test('separation: every declared fill is painted by a semantic role class', () => {
  const css = readFileSync(join(ROOT, 'packages/ui/src/components/Diagram/Diagram.module.css'), 'utf8')
    + readFileSync(join(ROOT, 'packages/ui/src/internal/diagram-roles.module.css'), 'utf8');
  const fills = SEPARATION_PAIRS.map((pair) => pair.a).filter((token) => token.endsWith('-container'));
  assert.ok(fills.length > 0, 'the contract declares a fill pair');
  for (const token of fills) {
    assert.ok(css.includes(`var(${token})`), `${token} is declared but no role class paints it`);
  }
});
