import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatTimeModel, formatTimeText } from '../../packages/ui/src/components/Time/format.ts';
import type { TimeInput, TimeProps } from '../../packages/ui/src/components/Time/types.ts';

/* Node's built-in test runner has no bundler to compile *.module.css imports.
   Resolve each CSS module class name to itself so markup assertions read real
   semantic names (inline, readout, number, unit) on plain node --import tsx. */
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.module.css')) {
      return {
        format: 'module',
        source: 'export default new Proxy({}, { get: (_target, key) => String(key) });',
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const { Time } = await import('../../packages/ui/src/components/Time/Time.tsx');

const render = (props: TimeProps) => renderToStaticMarkup(createElement(Time, props));

function textOf(markup: string): string {
  return markup
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, '\u00A0')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"');
}

const CASES: Array<{ input: TimeInput; unitDisplay?: 'symbol' | 'none' }> = [
  { input: { kind: 'duration', seconds: 0 } },
  { input: { kind: 'duration', seconds: 0.25 } },
  { input: { kind: 'duration', seconds: 95 } },
  { input: { kind: 'duration', seconds: 300 } },
  { input: { kind: 'duration', seconds: 3725 } },
  { input: { kind: 'duration', seconds: 300, unit: 's', digits: 1 } },
  { input: { kind: 'duration', seconds: 300, unit: 'min', digits: 0 }, unitDisplay: 'none' },
  { input: { kind: 'delta', seconds: -90 } },
  { input: { kind: 'delta', seconds: 0 } },
  { input: { kind: 'delta', seconds: 45 } },
  { input: { kind: 'delta', seconds: -120, unit: 'min', digits: 1 }, unitDisplay: 'none' },
  { input: { kind: 'instant', iso: '2026-12-23' } },
  { input: { kind: 'instant', iso: '2026-12-23T14:05:00Z' } },
  { input: { kind: 'instant', iso: '2026-12-23T14:05:00+02:00' } },
];

test('Time: visible textContent equals formatTimeText byte-for-byte', () => {
  for (const { input, unitDisplay } of CASES) {
    const props: TimeProps = { ...input, ...(unitDisplay !== undefined ? { unitDisplay } : {}) };
    const markup = render(props);
    assert.equal(textOf(markup), formatTimeText(input, unitDisplay), JSON.stringify(input));
    assert.ok(!markup.includes('\u202F'), `U+202F forbidden in ${markup}`);
    assert.ok(!markup.includes('aria-label'), 'visible content is the accessible name');
  }
});

test('Time: duration and instant use <time datetime>, signed delta uses <span> without datetime', () => {
  const duration = render({ kind: 'duration', seconds: 300 });
  /* React SSR serializes the prop as dateTime; HTML attribute matching is case-insensitive. */
  assert.match(duration, /^<time[^>]*datetime="P[^"]*"/i);
  assert.equal(textOf(duration), '5\u00A0min');

  const delta = render({ kind: 'delta', seconds: -60 });
  assert.match(delta, /^<span[^>]*>/);
  assert.ok(!delta.includes('datetime='), 'delta must not carry datetime');
  assert.ok(textOf(delta).startsWith('\u2212'), 'delta minus is U+2212');

  const plus = render({ kind: 'delta', seconds: 60 });
  assert.ok(textOf(plus).startsWith('+'));

  const instant = render({ kind: 'instant', iso: '2026-12-23T14:05:00Z' });
  assert.match(instant, /^<time[^>]*datetime="2026-12-23T14:05:00Z"/i);
});

test('Time: root carries data-component, variant data-type-part and merged className; inner spans carry none', () => {
  const inline = render({ kind: 'duration', seconds: 95, className: 'custom' });
  assert.match(inline, /data-component="Time"/);
  assert.match(inline, /data-type-part="value"/);
  assert.match(inline, /custom/);

  const readout = render({ kind: 'duration', seconds: 95, variant: 'readout' });
  assert.match(readout, /data-type-part="readout"/);

  const deltaSpans = (render({ kind: 'delta', seconds: -95 }).match(/<span[^>]*>/g) ?? []).slice(1);
  assert.ok(deltaSpans.length >= 2);
  for (const tag of deltaSpans) assert.ok(!tag.includes('data-type-part'), tag);
  const innerTimeSpans = render({ kind: 'duration', seconds: 95 }).match(/<span[^>]*>/g) ?? [];
  for (const tag of innerTimeSpans) assert.ok(!tag.includes('data-type-part'), tag);

  const none = render({ kind: 'duration', seconds: 120, unit: 's', unitDisplay: 'none' });
  assert.ok(!none.includes('\u00A0'), 'unitDisplay none drops the unit NBSP gap');
  assert.equal(textOf(none), formatTimeText({ kind: 'duration', seconds: 120, unit: 's' }, 'none'));
  assert.equal(textOf(none), '120');
});

test('Time: formatter model tag and text agree with rendered markup', () => {
  for (const { input, unitDisplay } of CASES) {
    const model = formatTimeModel(input, unitDisplay);
    const markup = render({ ...input, ...(unitDisplay !== undefined ? { unitDisplay } : {}) });
    assert.ok(markup.startsWith(model.tag === 'time' ? '<time' : '<span'));
    if (model.datetime !== undefined) {
      assert.ok(markup.toLowerCase().includes(`datetime="${model.datetime.toLowerCase()}"`), `${markup} missing datetime`);
    }
  }
});

test('Time: invalid props throw explicit errors', () => {
  assert.throws(() => render({ kind: 'duration' }), /seconds is required/);
  assert.throws(() => render({ kind: 'delta' }), /seconds is required/);
  assert.throws(() => render({ kind: 'instant' }), /iso is required/);
  assert.throws(() => render({ kind: 'instant', iso: '2026-12-23', unit: 's' }), /unit and digits/);
  assert.throws(() => render({ kind: 'instant', iso: '2026-12-23', digits: 1 }), /unit and digits/);
});
