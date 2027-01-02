import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { CHART_SERIES_MIN_DISTINCTION, computeTheme } from '../../packages/theme/tokens.ts';
import { SEMANTIC_FIELDS, SEMANTIC_ROLES } from '../../packages/theme/semantic-fields.ts';
import { deltaEOk, toOklab } from '../../packages/theme/oklch.ts';
import { tokenClass } from '../../packages/theme/roles.ts';
import {
  CHART_ROLE_LABELS, CHART_ROLE_SERIES, CHART_SERIES, CHART_SERIES_LIMIT, chartPatternId, chartSeriesOf,
  roleLegend, roleOf, roleSeries,
} from '../../packages/ui/src/graphics/chart-series.ts';
import { chartDomain, chartTicks, signedBarExtent, slotSpan, thinBand, valueShare } from '../../packages/ui/src/graphics/chart-scale.ts';
import { GRAPHICS, graphicsVars, patternCssImage, patternSvgGeometry } from '../../packages/theme/graphics.ts';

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
    assert.match(semantic['--chart-pattern-ink'] ?? '', /^#[0-9a-f]{6}$/i, `${mode}: chart pattern ink is missing`);
    assert.notEqual(semantic['--chart-pattern-ink'], semantic['--chart-surface'], `${mode}: pattern ink is not a wash`);
  }
  assert.notEqual(theme.semanticLight['--chart-series-1'], theme.semanticDark['--chart-series-1'],
    'chart series follows the theme mode');
  assert.notEqual(theme.semanticLight['--chart-pattern-ink'], theme.semanticDark['--chart-pattern-ink'],
    'chart pattern ink follows the theme mode');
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

test('chart: labels, ticks, and legend copy read the chart ink tokens', () => {
  const chart = read('packages/ui/src/components/Chart/Chart.module.css');
  assert.doesNotMatch(chart, /var\(--text-(?:primary|secondary)\)/, 'chart copy reads page text tokens');
  assert.match(chart, /var\(--chart-ink\)/);
  assert.match(chart, /var\(--chart-muted\)/);
  const chartTsx = read('packages/ui/src/components/Chart/Chart.tsx');
  assert.match(chartTsx, /var\(--chart-pattern-ink\)/, 'SVG pattern geometry does not read the chart texture token');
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

test('chart: no page source uses the legacy chart-bar classes', () => {
  const pages = path.join(ROOT, 'apps/web/src');
  const files = readdirSync(pages, { recursive: true })
    .map(String)
    .filter((file) => /\.(tsx?|css)$/.test(file))
    .map((file) => path.join(pages, file));
  const offenders = files.filter((file) => readFileSync(file, 'utf8').includes('chart-bar'));
  assert.deepEqual(offenders, [], 'legacy chart-bar paint reappeared in apps/web; use ChartBarMark from @merlin/ui');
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

test('chart-scale: signed ticks are nice-stepped, monotonic, include zero, and stay inside the domain', () => {
  for (const domain of [{ min: 0, max: 20 }, { min: -10, max: 20 }, { min: -9.24, max: 17.92 }, { min: -0.5, max: 0.5 }]) {
    const ticks = chartTicks(domain);
    assert.ok(ticks.includes(0), `domain ${domain.min}..${domain.max}: ticks miss zero`);
    assert.ok((ticks[0] ?? domain.min) >= domain.min - 1e-9, `domain ${domain.min}..${domain.max}: first tick escapes the min`);
    assert.ok((ticks[ticks.length - 1] ?? domain.max) <= domain.max + 1e-9, `domain ${domain.min}..${domain.max}: last tick escapes the max`);
    assert.ok(ticks.length >= 2 && ticks.length <= 9, `domain ${domain.min}..${domain.max}: expected roughly four intervals, got ${ticks.length - 1}`);
    const step = (ticks[1] ?? 0) - (ticks[0] ?? 0);
    assert.ok(step > 0, `domain ${domain.min}..${domain.max}: ticks are not monotonic`);
    const scale = 10 ** Math.floor(Math.log10(step));
    assert.ok([1, 2, 2.5, 5, 10].includes(step / scale), `domain ${domain.min}..${domain.max}: step ${step} is not a nice step`);
    for (let i = 1; i < ticks.length; i++) {
      assert.ok(Math.abs((ticks[i] ?? 0) - ((ticks[i - 1] ?? 0) + step)) < 1e-9, `domain ${domain.min}..${domain.max}: tick spacing is uneven`);
    }
  }
  assert.deepEqual(chartTicks({ min: 0, max: 20 }), [0, 5, 10, 15, 20]);
  assert.deepEqual(chartTicks({ min: -10, max: 20 }), [-10, 0, 10, 20]);
  assert.throws(() => chartTicks({ min: 0, max: 0 }), /chart-scale:/);
  assert.throws(() => chartTicks({ min: 1, max: 5 }), /chart-scale:/);
  assert.throws(() => chartTicks({ min: -5, max: -1 }), /chart-scale:/);
  assert.throws(() => chartTicks({ min: 5, max: 1 }), /chart-scale:/);
  assert.throws(() => chartTicks({ min: Number.NaN, max: 5 }), /chart-scale:/);
  assert.throws(() => chartTicks({ min: 0, max: Number.POSITIVE_INFINITY }), /chart-scale:/);
});

test('chart-scale: chartDomain covers every value around zero on the tick grid', () => {
  assert.deepEqual(chartDomain([17.92, -9.24, -0.91, 7.76]), { min: -10, max: 20 });
  assert.deepEqual(chartDomain([4.733, 6.137, 6.22]), { min: 0, max: 8 });
  assert.throws(() => chartDomain([]), /chart-scale:/);
  assert.throws(() => chartDomain([0, 0]), /chart-scale:/);
  assert.throws(() => chartDomain([1, Number.NaN]), /chart-scale:/);
});

test('chart-scale: valueShare maps a signed domain linearly and rejects out-of-domain values', () => {
  const domain = { min: -10, max: 20 };
  assert.equal(valueShare(-10, domain), 0);
  assert.equal(valueShare(20, domain), 1);
  assert.equal(valueShare(0, domain), 1 / 3);
  assert.equal(valueShare(5, domain), 0.5);
  assert.equal(valueShare(-5, domain), 1 / 6);
  assert.throws(() => valueShare(21, domain), /chart-scale:/, 'values above the domain must fail, not clamp');
  assert.throws(() => valueShare(-11, domain), /chart-scale:/, 'negative values below the domain must fail, not clamp');
  assert.throws(() => valueShare(1, { min: 0, max: 0 }), /chart-scale:/);
  assert.throws(() => valueShare(1, { min: 1, max: 5 }), /chart-scale:/);
  assert.throws(() => valueShare(Number.NaN, domain), /chart-scale:/);
});

test('chart-scale: signed bar extents anchor at zero and keep minimum marks', () => {
  const domain = { min: -10, max: 20 };
  const minShare = GRAPHICS.chart.minMark / GRAPHICS.chart.plotBlock;
  assert.deepEqual(signedBarExtent(0, domain, minShare), { low: 0, high: 0, zero: true }, 'zero is a flat axis tick');
  assert.deepEqual(signedBarExtent(12, domain, minShare), { low: 0, high: 12, zero: false }, 'positive grows up from zero');
  assert.deepEqual(signedBarExtent(-6, domain, minShare), { low: -6, high: 0, zero: false }, 'negative grows down from zero');
  const tinyUp = signedBarExtent(0.01, domain, minShare);
  assert.equal(tinyUp.zero, false);
  assert.equal(tinyUp.low, 0, 'a tiny positive bar still starts on the zero axis');
  assert.ok(tinyUp.high >= minShare * 30 - 1e-9, 'a tiny positive bar expands to the minimum mark');
  const tinyDown = signedBarExtent(-0.01, domain, minShare);
  assert.equal(tinyDown.high, 0, 'a tiny negative bar still starts on the zero axis');
  assert.ok(tinyDown.low <= -minShare * 30 + 1e-9, 'a tiny negative bar expands to the minimum mark');
  const floor = signedBarExtent(-10, domain, minShare);
  assert.deepEqual(floor, { low: -10, high: 0, zero: false }, 'a bar clamps at the domain min');
  assert.throws(() => signedBarExtent(21, domain, minShare), /chart-scale:/);
  assert.throws(() => signedBarExtent(1, domain, 0), /chart-scale:/);
  assert.throws(() => signedBarExtent(1, domain, 1), /chart-scale:/);
  assert.throws(() => signedBarExtent(1, domain, Number.NaN), /chart-scale:/);
  assert.throws(() => signedBarExtent(Number.NaN, domain, minShare), /chart-scale:/);
});

test('chart: role steps map to fixed series roles and a text legend', () => {
  assert.deepEqual(CHART_ROLE_SERIES, { total: 1, decrease: 2, increase: 3, zero: 8 });
  assert.equal(roleOf('total', 10), 'total');
  assert.equal(roleOf('delta', -3), 'decrease');
  assert.equal(roleOf('delta', 1), 'increase');
  assert.equal(roleOf('delta', 0), 'zero');
  assert.throws(() => roleOf('delta', Number.NaN), /chart:/);
  assert.equal(roleSeries('total'), 1);
  assert.equal(roleSeries('decrease'), 2);
  assert.equal(roleSeries('increase'), 3);
  assert.equal(roleSeries('zero'), 8);
  assert.equal(roleSeries('decrease', 'increase'), 3);
  assert.equal(roleSeries('increase', 'increase'), 2);
  const steps = [
    { kind: 'total' as const, value: 10 },
    { kind: 'delta' as const, value: -3 },
    { kind: 'delta' as const, value: 0 },
    { kind: 'delta' as const, value: 1 },
    { kind: 'total' as const, value: 8 },
  ];
  const legend = roleLegend(steps);
  assert.equal(legend.length, 4);
  assert.deepEqual(legend.map((item) => item.label), [
    CHART_ROLE_LABELS.total, CHART_ROLE_LABELS.decrease, CHART_ROLE_LABELS.increase, CHART_ROLE_LABELS.zero,
  ]);
  assert.deepEqual(legend.map((item) => item.series), [1, 2, 3, 8]);
  assert.deepEqual(legend.map((item) => item.mark), ['bar', 'bar', 'bar', 'bar']);
  assert.deepEqual(roleLegend(steps, 'increase').map((item) => item.series), [1, 3, 2, 8]);
});

test('chart: a directly labelled bridge omits its legend and names roles in its accessible name', () => {
  const page = read('apps/web/src/pages/runtime-routing/pr-review.tsx');
  const bridge = page.slice(page.indexOf('function BridgePanel'));
  assert.doesNotMatch(bridge, /series=\{roleLegend/, 'bridge feeds a series legend paint already makes redundant');
  assert.match(page, /CHART_ROLE_LABELS\[roleOf\(step\.kind, step\.value\)\]/, 'bridge accessible name must enumerate role words');
});

test('chart: the categorical palette is dedicated and pairwise separated', () => {
  const theme = computeTheme();
  const roleInks = ['primary', 'accent', 'tertiary', 'error', 'warning', 'success']
    .flatMap((role) => [`--color-${role}-fg`, `--color-${role}`]);
  for (const [mode, semantic] of [['light', theme.semanticLight], ['dark', theme.semanticDark]] as const) {
    const series = CHART_SERIES.map((item) => semantic[item.token] ?? '');
    for (const value of series) assert.match(value, /^#[0-9a-f]{6}$/i, `${mode}: chart series is a colour`);
    for (let i = 0; i < series.length; i += 1) {
      for (let j = i + 1; j < series.length; j += 1) {
        const distance = deltaEOk(series[i] ?? '', series[j] ?? '') ?? 0;
        assert.ok(distance >= CHART_SERIES_MIN_DISTINCTION,
          `${mode}: series ${String(i + 1)} and ${String(j + 1)} are ${distance.toFixed(3)} apart`);
      }
      for (const foreign of [...roleInks, '--text-primary', '--text-secondary']) {
        assert.notEqual(series[i], semantic[foreign], `${mode}: series ${String(i + 1)} aliases ${foreign}`);
      }
    }
    for (const role of SEMANTIC_ROLES) {
      const [lo, hi] = SEMANTIC_FIELDS[role].window;
      for (const value of series.slice(0, 7)) {
        const lab = toOklab(value);
        assert.ok(lab !== null, `${mode}: unreadable series colour`);
        const hue = ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
        assert.ok(hue < lo || hue > hi, `${mode}: series hue ${hue.toFixed(1)} sits in the ${role} window`);
      }
    }
  }
  for (const series of CHART_SERIES) {
    assert.notEqual(theme.semanticLight[series.token], theme.semanticDark[series.token],
      `${series.token}: series does not follow the mode surface`);
  }
  const tokens = read('packages/theme/tokens.ts');
  const chartFn = tokens.slice(tokens.indexOf('function chartTokens'), tokens.indexOf('export function computeTheme'));
  assert.ok(chartFn.length > 0, 'chartTokens not found');
  assert.doesNotMatch(chartFn, /--color-/, 'chartTokens reads a UI role ink');
  const pinned = computeTheme({ semantic: { light: { '--chart-series-1': '#123456' }, dark: { '--chart-series-1': '#abcdef' } } });
  assert.equal(pinned.semanticLight['--chart-series-1'], '#123456', 'explicit light pin lost');
  assert.equal(pinned.semanticDark['--chart-series-1'], '#abcdef', 'explicit dark pin lost');
  assert.equal(pinned.semanticLight['--chart-series-2'], theme.semanticLight['--chart-series-2'], 'unpinned series must still solve');
  assert.match(pinned.semanticLight['--chart-connector'] ?? '', /^#[0-9a-f]{6}$/i, 'chart connector is missing');
});

test('chart: legend swatch form follows the mark family', () => {
  const chart = read('packages/ui/src/components/Chart/Chart.tsx');
  assert.match(chart, /mark\?: ChartLegendMark/, 'legend item cannot choose a mark form');
  assert.match(chart, /mark === 'bar' \? null : <MarkerShapes/, 'bar legend swatch must drop the point glyph');
  const costCut = read('apps/web/src/pages/home/islands/cost-cut/CostCut.tsx');
  assert.match(costCut, /mark: 'bar'/, 'cost-cut bar series must request bar legend swatches');
});

test('chart-scale: column slots tile the plot evenly and fail fast', () => {
  const share = GRAPHICS.chart.brickShare;
  for (let i = 0; i < 4; i++) {
    const span = slotSpan(i, 4, share);
    assert.ok(Math.abs(span.centre - ((i + 0.5) / 4) * 100) < 1e-9, `slot ${i}: centre off slot centre`);
    assert.ok(Math.abs(span.width - (share / 4) * 100) < 1e-9, `slot ${i}: width off share`);
    assert.ok(span.left >= 0 && span.left + span.width <= 100, `slot ${i}: span escapes the plot`);
  }
  assert.throws(() => slotSpan(0, 0, share), /chart-scale:/);
  assert.throws(() => slotSpan(0, -1, share), /chart-scale:/);
  assert.throws(() => slotSpan(0, 1.5, share), /chart-scale:/);
  assert.throws(() => slotSpan(0, 4, 0), /chart-scale:/);
  assert.throws(() => slotSpan(0, 4, 1), /chart-scale:/);
  assert.throws(() => slotSpan(0, 4, Number.NaN), /chart-scale:/);
  assert.throws(() => slotSpan(-1, 4, share), /chart-scale:/);
  assert.throws(() => slotSpan(4, 4, share), /chart-scale:/);
});

test('chart-scale: thinBand is conservative at the painted-height boundary and monotonic', () => {
  assert.equal(thinBand(0.001, GRAPHICS.chart.plotBlock), true, 'a sliver share must be thin');
  assert.equal(thinBand(1, GRAPHICS.chart.plotBlock), false, 'a full-height band is never thin');
  let previous = true;
  for (let share = 0; share <= 1; share += 0.01) {
    const thin = thinBand(share, GRAPHICS.chart.plotBlock);
    assert.ok(!thin || previous, `thinBand must be monotonic in share (failed at ${share})`);
    previous = thin;
  }
});

/* Path coordinates from every M/L/H/V segment, so the pitch contract is
   checked on geometry rather than on one string spelling. */
const pathPoints = (paths: readonly string[]): Array<{ x: number; y: number }> => {
  const points: Array<{ x: number; y: number }> = [];
  for (const d of paths) {
    const tokens = d.match(/[MLHV]|-?\d*\.?\d+/g) ?? [];
    let command = '';
    let x = 0;
    let y = 0;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i] ?? '';
      if (/[MLHV]/.test(token)) { command = token; continue; }
      if (command === 'M' || command === 'L') {
        x = Number(token);
        y = Number(tokens[++i]);
      } else if (command === 'H') {
        x = Number(token);
      } else if (command === 'V') {
        y = Number(token);
      } else {
        continue;
      }
      points.push({ x, y });
    }
  }
  return points;
};

test('chart: pattern geometry is the single source for SVG marks and CSS fills', () => {
  const theme = graphicsVars();
  const cssImages: string[] = [];
  for (const series of CHART_SERIES) {
    const geometry = patternSvgGeometry(series.pattern);
    assert.ok(Array.isArray(geometry.paths) && Array.isArray(geometry.circles), `${series.pattern}: geometry shape`);
    assert.ok(geometry.paths.length > 0 || geometry.circles.length > 0, `${series.pattern}: empty geometry`);
    const css = theme[`--graphics-pattern-${series.pattern}`];
    assert.ok(css && css.length > 0, `${series.pattern}: no CSS pattern token`);
    assert.match(css, /gradient\(/, `${series.pattern}: CSS pattern is not a gradient fill`);
    assert.match(css, /var\(--chart-pattern-ink\)/, `${series.pattern}: CSS pattern does not read the pattern ink token`);
    assert.equal(css, patternCssImage(series.pattern), `${series.pattern}: CSS token disagrees with patternCssImage`);
    cssImages.push(css);
  }
  assert.equal(new Set(cssImages).size, 8, 'pattern CSS fills must be distinct per series');
  assert.equal(new Set(CHART_SERIES.map((s) => patternCssImage(s.pattern))).size, 8, 'patternCssImage repeats a fill');
  assert.throws(() => patternSvgGeometry('unknown-pattern'), /unknown|pattern/i);
  const horizontalYs = [...new Set(pathPoints(patternSvgGeometry('horizontal').paths).map((p) => p.y))].sort((a, b) => a - b);
  assert.deepEqual(horizontalYs, [2, 6], 'horizontal lines must sit at y=2 and y=6 in the tile');
  const verticalXs = [...new Set(pathPoints(patternSvgGeometry('vertical').paths).map((p) => p.x))].sort((a, b) => a - b);
  assert.deepEqual(verticalXs, [2, 6], 'vertical lines must sit at x=2 and x=6 in the tile');
  const dots = patternSvgGeometry('dots');
  assert.deepEqual(dots.paths, [], 'dots paint circles, not paths');
  assert.deepEqual(dots.circles.map((c) => [c.cx, c.cy, c.r]), [[2, 2, 1], [6, 6, 1]], 'dots must centre at (2,2) and (6,6) with radius 1');
  for (const name of CHART_SERIES.map((s) => s.pattern)) {
    const image = patternCssImage(name);
    assert.ok(image.length > 0 && image.includes('gradient(') && image.includes('var(--chart-pattern-ink)'), `${name}: CSS image contract`);
  }
});

test('chart: graphics chart tokens keep the plot, label band, and bricks in contract', () => {
  const chart = GRAPHICS.chart;
  assert.ok(chart.plotBlock / 4 > chart.tickBlock, 'four-interval tick pitch must exceed the tick box');
  assert.ok(chart.labelBand > chart.tickBlock, 'label band must hold a tick-height label');
  assert.ok(chart.brickShare >= 0.75 && chart.brickShare < 1, 'brick share must leave connector gaps while filling slots');
  assert.ok(chart.minMark > 0 && chart.minMark < chart.plotBlock, 'minimum mark must fit the plot block');
  assert.ok(chart.plotMinInline > 0, 'plot minimum inline size must be positive');
  const theme = graphicsVars();
  for (const token of [
    '--graphics-chart-plot-block', '--graphics-chart-label-band', '--graphics-chart-min-mark',
    '--graphics-chart-plot-min-inline', '--graphics-chart-gutter', '--graphics-chart-track-block',
    '--graphics-chart-tick-block', '--graphics-pattern-pitch', '--graphics-pattern-tile',
    '--graphics-pattern-ink',
  ]) {
    assert.ok(theme[token], `${token} is not emitted`);
  }
  assert.equal(theme['--graphics-pattern-ink'], 'var(--chart-pattern-ink)', 'pattern ink alias does not forward the chart texture token');
});

test('chart-scale: minimum marks need the thin radius', () => {
  const minShare = GRAPHICS.chart.minMark / GRAPHICS.chart.plotBlock;
  assert.equal(thinBand(minShare, GRAPHICS.chart.plotBlock), true, 'minimum marks need the thin radius');
  assert.equal(thinBand(1, GRAPHICS.chart.plotBlock), false, 'full-height marks keep the standard radius');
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
