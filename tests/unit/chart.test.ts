import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { computeTheme } from '../../packages/theme/tokens.ts';
import { tokenClass } from '../../packages/theme/roles.ts';
import { CHART_SERIES, CHART_SERIES_LIMIT, chartPatternId, chartSeriesOf } from '../../packages/ui/src/graphics/chart-series.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

test('chart: the series registry is closed and every series has a non-color channel', () => {
  assert.equal(CHART_SERIES.length, CHART_SERIES_LIMIT);
  assert.equal(CHART_SERIES_LIMIT, 8);
  assert.deepEqual(CHART_SERIES.map((series) => series.index), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(new Set(CHART_SERIES.map((series) => series.token)).size, CHART_SERIES.length, 'series tokens repeat');
  assert.equal(new Set(CHART_SERIES.map((series) => series.pattern)).size, CHART_SERIES.length, 'series patterns repeat');
  assert.equal(new Set(CHART_SERIES.map((series) => series.marker)).size, CHART_SERIES.length, 'series markers repeat');
  assert.ok(new Set(CHART_SERIES.map((series) => series.line)).size >= 3, 'series line styles need a visible channel set');
  for (const series of CHART_SERIES) {
    assert.ok(series.pattern.length > 0, `${series.token}: missing pattern`);
    assert.ok(series.marker.length > 0, `${series.token}: missing marker`);
    assert.ok(series.channel.length > 0, `${series.token}: missing channel`);
    assert.equal(tokenClass(series.token), 'chart', `${series.token}: not classified as chart`);
    assert.equal(chartSeriesOf(series.index), series);
  }
  assert.throws(() => chartSeriesOf(0), /outside/);
  assert.throws(() => chartSeriesOf(9), /outside/);
  assert.equal(chartPatternId('fixture', 3), 'fixture-series-3');
});

/* The 3:1 chart-series floor is owned by contrast.test.ts via CONTRAST_PAIRS;
   this gate owns the chart-specific mode values. */
test('chart: the default theme holds chart mode values', () => {
  const theme = computeTheme();
  for (const [mode, semantic] of [['light', theme.semanticLight], ['dark', theme.semanticDark]] as const) {
    for (const series of CHART_SERIES) {
      const value = semantic[series.token];
      assert.match(value ?? '', /^#[0-9a-f]{6}$/i, `${mode}: ${series.token} is missing`);
    }
    assert.equal(semantic['--chart-separator'], semantic['--surface-2'], `${mode}: separator is the chart surface`);
    assert.equal(semantic['--chart-surface'], semantic['--surface-2'], `${mode}: chart surface is the plate`);
  }
  assert.notEqual(theme.semanticLight['--chart-series-1'], theme.semanticDark['--chart-series-1'],
    'chart series follows the theme mode');
});

test('chart: sheets read chart and graphics tokens, never raw colors', () => {
  const chart = read('packages/ui/src/components/Chart/Chart.module.css');
  const chartTsx = read('packages/ui/src/components/Chart/Chart.tsx');
  assert.doesNotMatch(chart, /#[0-9a-f]{3,8}\b/i, 'Chart sheet has a raw colour');
  assert.match(chartTsx, /CHART_SERIES/, 'Chart does not read the closed series registry');
  assert.match(chartTsx, new RegExp(`var\\(\\$\\{config\\.token\\}\\)`), 'series mark does not paint its registry token');
  const shape = read('packages/ui/src/components/Shape/Shape.module.css');
  const connector = read('packages/ui/src/internal/line.module.css');
  assert.doesNotMatch(shape, /stroke-dasharray:\s*4 4/, 'Shape keeps a literal dash');
  assert.doesNotMatch(connector, /stroke-dasharray:\s*4 4/, 'shared line sheet keeps a literal dash');
  assert.match(shape, /var\(--graphics-dash-short\)/);
  assert.match(connector, /var\(--graphics-dash-short\)/);
  assert.match(shape, /var\(--graphics-stroke-hair\)/);
  assert.match(connector, /var\(--graphics-stroke-hair\)/);
});


const filledSeriesBlocks = (source: string): string[] =>
  [...source.matchAll(/<ChartSeries\b[\s\S]*?<\/ChartSeries>/g)]
    .map((match) => match[0])
    .filter((block) => /fill=["']currentColor["']/.test(block))
    .filter((block) => !block.includes('data-chart-pattern') && !block.includes('<ChartMarker'));

test('chart: page chart marks use the marker primitive or a pattern overlay', () => {
  assert.equal(filledSeriesBlocks('<ChartSeries series={2}><rect fill="currentColor" /></ChartSeries>').length, 1,
    'guard misses a raw filled chart mark');
  assert.equal(filledSeriesBlocks('<ChartSeries series={2}><rect fill="currentColor" /><rect data-chart-pattern="" /></ChartSeries>').length, 0,
    'guard rejects a patterned mark');
  assert.equal(filledSeriesBlocks('<ChartSeries series={2}><ChartMarker series={2} x={1} y={1} /></ChartSeries>').length, 0,
    'guard rejects the marker primitive');
  const pages = path.join(ROOT, 'apps/web/src');
  const files = readdirSync(pages, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith('.tsx'))
    .map((file) => path.join(pages, file));
  const offenders = files.filter((file) => filledSeriesBlocks(readFileSync(file, 'utf8')).length > 0);
  assert.deepEqual(offenders, [], 'page chart marks paint a filled shape without a pattern or ChartMarker');
});

test('chart: the series legend is real text and pattern swatches are decorative', () => {
  const chart = read('packages/ui/src/components/Chart/Chart.tsx');
  assert.match(chart, /ChartPatternDefs/, 'chart has no pattern definitions');
  assert.match(chart, /ChartSeries/, 'chart marks are not wrapped in the series registry');
  assert.match(chart, /<ul className=\{styles\['legend'\]\}>/, 'chart legend is not real list text');
  assert.doesNotMatch(chart, /legend[^\n]*aria-hidden/, 'chart legend hides its text');
  assert.match(chart, /aria-hidden="true"[^>]*focusable="false"[\s\S]*PatternDefs|PatternDefs[\s\S]*aria-hidden="true"/,
    'chart swatch decorative mark contract changed');
});

test('graphics: diagrams, charts, and legends share one geometry and role source', () => {
  const graphics = read('packages/theme/graphics.ts');
  const diagramTheme = read('packages/theme/diagram.ts');
  const roles = read('packages/ui/src/graphics/roles.ts');
  const contract = read('packages/ui/diagram-contract.ts');
  assert.match(graphics, /export const GRAPHICS/);
  assert.match(graphics, /export function graphicsVars/);
  assert.match(diagramTheme, /import \{ GRAPHICS \} from '\.\/graphics\.ts'/, 'diagram geometry does not derive from graphics');
  assert.match(diagramTheme, /unit: GRAPHICS\.unit/, 'diagram unit is not the shared graphics unit');
  assert.match(roles, /export type GraphicsChannel/);
  assert.match(contract, /GraphicsRoleConfig/, 'diagram role does not implement the shared graphics contract');
});
