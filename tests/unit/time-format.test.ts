import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  formatTimeModel,
  formatTimeText,
  resolveGroupTimeFormat,
} from '../../packages/ui/src/components/Time/format.ts';
import type { TimeInput } from '../../packages/ui/src/components/Time/types.ts';

const NBSP = '\u00A0';
const MINUS = '\u2212';
const ISO_DURATION_RE = /^PT(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d{1,3})?S)?$/;

function duration(seconds: number, extra: Partial<{ unit: 'ms' | 's' | 'min' | 'h'; digits: number }> = {}): TimeInput {
  return { kind: 'duration', seconds, ...extra };
}

type TimeModelSegments = Array<[string, string]>;

function assertCleanTypography(text: string): void {
  assert.ok(!text.includes('\u202F'), `U+202F forbidden in ${JSON.stringify(text)}`);
  assert.ok(!/(^|\s)m(\s|$)/.test(text), `bare 'm' unit forbidden in ${JSON.stringify(text)}`);
  assert.ok(!/\d-\d/.test(text), `ASCII minus between digits forbidden in ${text}`);
}

test('auto-unit boundaries select exact units, decimals, and segments', () => {
  const cases: Array<[number, string, TimeModelSegments, string]> = [
    [0, `0${NBSP}s`, [['0', 's']], '0 seconds'],
    [0.5, `500${NBSP}ms`, [['500', 'ms']], '500 milliseconds'],
    [0.0008, `0.8${NBSP}ms`, [['0.8', 'ms']], '0.8 milliseconds'],
    [0.001, `1${NBSP}ms`, [['1', 'ms']], '1 millisecond'],
    [1, `1${NBSP}s`, [['1', 's']], '1 second'],
    [59.5, `59.5${NBSP}s`, [['59.5', 's']], '59.5 seconds'],
    [60, `1${NBSP}min`, [['1', 'min']], '1 minute'],
    [95, `1${NBSP}min 35${NBSP}s`, [['1', 'min'], ['35', 's']], '1 minute 35 seconds'],
    [3599, `59${NBSP}min 59${NBSP}s`, [['59', 'min'], ['59', 's']], '59 minutes 59 seconds'],
    [3600, `1${NBSP}h`, [['1', 'h']], '1 hour'],
    [3725, `1${NBSP}h 2${NBSP}min`, [['1', 'h'], ['2', 'min']], '1 hour 2 minutes'],
    [43200, `12${NBSP}h`, [['12', 'h']], '12 hours'],
    [86400, `24${NBSP}h`, [['24', 'h']], '24 hours'],
  ];
  for (const [seconds, text, expectedPairs, aria] of cases) {
    const model = formatTimeModel(duration(seconds));
    assert.equal(model.text, text, `text for ${seconds}s`);
    assert.equal(model.aria, aria, `aria for ${seconds}s`);
    assert.deepEqual(
      model.segments.map((s) => [s.number, s.unit]),
      expectedPairs,
    );
    assert.equal(model.tag, 'time');
    assert.equal(model.sign, '');
    assert.match(model.datetime ?? '', ISO_DURATION_RE);
    assert.ok(!('dateText' in model), 'duration omits dateText');
    assertCleanTypography(model.text);
  }
});

test('rounding carry on remainders never emits 60 s or 60 min', () => {
  const nearHour = formatTimeModel(duration(3599.6));
  assert.equal(nearHour.text, `1${NBSP}h`);
  const carryMinute = formatTimeModel(duration(7170)); // 1 h 59.5 min -> rounds to 2 h
  assert.equal(carryMinute.text, `2${NBSP}h`);
  for (const model of [nearHour, carryMinute]) {
    for (const seg of model.segments) assert.notEqual(seg.number, '60');
  }
});

test('duration datetime is valid ISO duration with <=3 fractional digits and no negatives', () => {
  const samples = [0, -0, 0.0004, 0.0005, 0.5, 1.25, 60.5, 1800, 3600, 3720, 3720.123456, 86400];
  const bySeconds = new Map<number, string>([
    [0, 'PT0S'],
    [0.5, 'PT0.5S'],
    [60.5, 'PT1M0.5S'],
    [1800, 'PT30M'],
    [3600, 'PT1H'],
    [3720, 'PT1H2M'],
  ]);
  for (const seconds of samples) {
    const dt = formatTimeModel(duration(seconds)).datetime;
    assert.ok(dt, `datetime present for ${seconds}`);
    assert.match(dt, ISO_DURATION_RE);
    assert.ok(!dt.includes('e') && !dt.startsWith('-') && !dt.startsWith('PT-'));
    if (bySeconds.has(seconds) && seconds !== 0.0004) assert.equal(dt, bySeconds.get(seconds));
  }
  assert.equal(formatTimeModel(duration(0.0004)).datetime, 'PT0S');
});

test('pinned unit converts, fixes digits 0..2, keeps trailing .0, and defaults per unit', () => {
  const cases: Array<[TimeInput, string, string]> = [
    [duration(0.1234, { unit: 'ms', digits: 2 }), `123.40${NBSP}ms`, '123.4 milliseconds'],
    [duration(1, { unit: 's', digits: 2 }), `1.00${NBSP}s`, '1 second'],
    [duration(90, { unit: 'min' }), `1.5${NBSP}min`, '1.5 minutes'],
    [duration(3600, { unit: 'h' }), `1.0${NBSP}h`, '1 hour'],
    [duration(3600, { unit: 'h', digits: 0 }), `1${NBSP}h`, '1 hour'],
    [duration(65, { unit: 'min', digits: 2 }), `1.08${NBSP}min`, '1.08 minutes'],
    [duration(0.8, { unit: 's' }), `1${NBSP}s`, '1 second'],
  ];
  for (const [input, text, aria] of cases) {
    const model = formatTimeModel(input);
    assert.equal(model.text, text);
    assert.equal(model.aria, aria);
    assert.equal(model.segments.length, 1);
    assertCleanTypography(model.text);
  }
});

test('unitDisplay none strips symbols from text/segments but never from aria', () => {
  const model = formatTimeModel(duration(90, { unit: 'min' }), 'none');
  assert.equal(model.text, '1.5');
  assert.deepEqual(model.segments, [{ number: '1.5', unit: '' }]);
  assert.equal(model.aria, '1.5 minutes');
  assert.equal(formatTimeText(duration(90, { unit: 'min' }), 'none'), '1.5');
  assert.throws(() => formatTimeModel(duration(90), 'none'), /pinned unit/);
  assert.throws(() => formatTimeModel({ kind: 'delta', seconds: -5 }, 'none'), /pinned unit/);
  // Ignored for instant
  const instant = formatTimeModel({ kind: 'instant', iso: '2026-12-23' }, 'none');
  assert.equal(instant.text, '23 Dec 2026');
});

test('delta uses span tag, U+2212 / plus signs, absolute segments, and no datetime', () => {
  const neg = formatTimeModel({ kind: 'delta', seconds: -95 });
  assert.equal(neg.tag, 'span');
  assert.equal(neg.sign, MINUS);
  assert.equal(neg.text, `${MINUS}1${NBSP}min 35${NBSP}s`);
  assert.equal(neg.aria, 'minus 1 minute 35 seconds');
  assert.deepEqual(neg.segments, [
    { number: '1', unit: 'min' },
    { number: '35', unit: 's' },
  ]);
  assert.ok(!('datetime' in neg), 'delta must omit datetime key');
  assert.ok(!('dateText' in neg), 'delta must omit dateText');
  assertCleanTypography(neg.text);
  assert.ok(!neg.text.includes('-'));

  const pos = formatTimeModel({ kind: 'delta', seconds: 300 });
  assert.equal(pos.tag, 'span');
  assert.equal(pos.sign, '+');
  assert.equal(pos.text, `+5${NBSP}min`);
  assert.equal(pos.aria, 'plus 5 minutes');
  assert.ok(!('datetime' in pos));

  for (const zero of [0, -0]) {
    const z = formatTimeModel({ kind: 'delta', seconds: zero });
    assert.equal(z.sign, '');
    assert.equal(z.text, `0${NBSP}s`);
    assert.equal(z.aria, '0 seconds');
  }
});

test('instant date-only formats from parts and validates real calendar dates', () => {
  const ok = formatTimeModel({ kind: 'instant', iso: '2026-12-23' });
  assert.deepEqual(ok, {
    tag: 'time',
    datetime: '2026-12-23',
    text: '23 Dec 2026',
    aria: '23 December 2026',
    sign: '',
    segments: [],
    dateText: '23 Dec 2026',
  });
  assert.equal(formatTimeModel({ kind: 'instant', iso: '2024-02-29' }).aria, '29 February 2024');
  assert.equal(formatTimeModel({ kind: 'instant', iso: '2000-02-29' }).text, '29 Feb 2000');
  assert.equal(formatTimeModel({ kind: 'instant', iso: '2026-03-05' }).text, '5 Mar 2026');

  for (const bad of [
    '2026-02-30',
    '2023-02-29',
    '1900-02-29',
    '2026-00-10',
    '2026-13-10',
    '2026-01-00',
    '2026-04-31',
    '26-01-01',
    '2026/01/01',
  ]) {
    assert.throws(() => formatTimeModel({ kind: 'instant', iso: bad }), /Invalid|Unparseable/);
  }
});

test('instant date-time validates components, converts to UTC, keeps original datetime', () => {
  const cases: Array<[string, string, string]> = [
    ['2026-12-23T12:05:30Z', '23 Dec 2026, 12:05 UTC', '23 December 2026, 12:05 UTC'],
    ['2026-12-23T12:05Z', '23 Dec 2026, 12:05 UTC', '23 December 2026, 12:05 UTC'],
    ['2026-12-23T12:05:30.123+02:00', '23 Dec 2026, 10:05 UTC', '23 December 2026, 10:05 UTC'],
    ['2026-12-23T23:05:00-02:00', '24 Dec 2026, 01:05 UTC', '24 December 2026, 01:05 UTC'],
  ];
  for (const [iso, text, aria] of cases) {
    const model = formatTimeModel({ kind: 'instant', iso });
    assert.equal(model.tag, 'time');
    assert.equal(model.datetime, iso);
    assert.equal(model.text, text);
    assert.equal(model.aria, aria);
    assert.equal(model.dateText, text);
    assert.deepEqual(model.segments, []);
  }

  for (const bad of [
    '2026-02-30T10:00:00Z',
    '2023-02-29T10:00Z',
    '2026-13-01T00:00Z',
    '2026-12-23T24:00Z',
    '2026-12-23T23:60Z',
    '2026-12-23T23:59:60Z',
    '2026-12-23T23:59:59+25:00',
    '2026-12-23T23:59:59+02:60',
    '2026-12-23T14:05:00',
    '2026-12-23 14:05:00Z',
    '2026-12-23T14:05:00Zextra',
  ]) {
    assert.throws(() => formatTimeModel({ kind: 'instant', iso: bad }), Error, `should reject ${bad}`);
  }
});

test('instant UTC formatting is deterministic across process TZ settings', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const iso = '2026-12-23T23:05:00-02:00';
  const script = `import { formatTimeModel } from './packages/ui/src/components/Time/format.ts'; process.stdout.write(formatTimeModel({kind:'instant',iso:${JSON.stringify(iso)}}).text);`;
  const outputs = ['Pacific/Kiritimati', 'America/Adak', 'UTC'].map((TZ) =>
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      cwd: root,
      env: { ...process.env, TZ },
      encoding: 'utf8',
    }),
  );
  assert.deepEqual(outputs, ['24 Dec 2026, 01:05 UTC', '24 Dec 2026, 01:05 UTC', '24 Dec 2026, 01:05 UTC']);
});

test('explicit errors on invalid numeric, unit, digits, kind, and unitDisplay inputs', () => {
  for (const badSeconds of [Number.NaN, Infinity, -Infinity]) {
    assert.throws(() => formatTimeModel(duration(badSeconds)));
    assert.throws(() => formatTimeModel({ kind: 'delta', seconds: badSeconds }));
  }
  assert.throws(() => formatTimeModel(duration(-0.0001)));
  for (const badDigits of [-1, 3, 1.5, Number.NaN]) {
    assert.throws(() => formatTimeModel(duration(1, { unit: 's', digits: badDigits })), /digits/);
  }
  assert.doesNotThrow(() => formatTimeModel(duration(1, { unit: 's', digits: 1 })));
  assert.throws(
    () => formatTimeModel({ kind: 'duration', seconds: 1, unit: 'm' } as unknown as TimeInput),
    /unit/,
  );
  assert.throws(
    () => formatTimeModel({ kind: 'elapsed', seconds: 1 } as unknown as TimeInput),
    /kind/,
  );
  assert.throws(
    () => formatTimeModel(duration(1), 'words' as unknown as 'symbol'),
    /unitDisplay/,
  );
});

test('resolveGroupTimeFormat picks shared unit from max and common integer digits', () => {
  assert.deepEqual(resolveGroupTimeFormat([0, 0]), { unit: 'ms', digits: 0 });
  assert.deepEqual(resolveGroupTimeFormat([0.0005, 0.0008]), { unit: 'ms', digits: 1 });
  assert.deepEqual(resolveGroupTimeFormat([0.5, 1]), { unit: 's', digits: 1 });
  assert.deepEqual(resolveGroupTimeFormat([1, 2, 59]), { unit: 's', digits: 0 });
  assert.deepEqual(resolveGroupTimeFormat([1.2, 3]), { unit: 's', digits: 1 });
  assert.deepEqual(resolveGroupTimeFormat([60, 120]), { unit: 'min', digits: 0 });
  assert.deepEqual(resolveGroupTimeFormat([90]), { unit: 'min', digits: 1 });
  assert.deepEqual(resolveGroupTimeFormat([3600, 7200]), { unit: 'h', digits: 0 });
  assert.deepEqual(resolveGroupTimeFormat([3660]), { unit: 'h', digits: 1 });

  assert.throws(() => resolveGroupTimeFormat([]), /non-empty/);
  for (const bad of [[-1], [Number.NaN], [Infinity], [1, -0.5]]) {
    assert.throws(() => resolveGroupTimeFormat(bad));
  }
});

test('formatTimeText always equals formatTimeModel text', () => {
  const inputs: TimeInput[] = [
    duration(95),
    duration(90, { unit: 'min' }),
    { kind: 'delta', seconds: -42.25 },
    { kind: 'delta', seconds: 3600, unit: 'h', digits: 2 },
    { kind: 'instant', iso: '2026-12-23' },
    { kind: 'instant', iso: '2026-12-23T10:00:00Z' },
  ];
  for (const input of inputs) {
    assert.equal(formatTimeText(input), formatTimeModel(input).text);
    if (input.kind !== 'instant' && 'unit' in input && input.unit !== undefined) {
      assert.equal(formatTimeText(input, 'none'), formatTimeModel(input, 'none').text);
    }
  }
});

test('auto-unit rounded display carries cleanly across unit ceilings', () => {
  assert.equal(formatTimeText({ kind: 'duration', seconds: 0.9999995 }), `1${NBSP}s`);
  assert.equal(formatTimeText({ kind: 'duration', seconds: 59.9999995 }), `1${NBSP}min`);
  assert.equal(formatTimeText({ kind: 'duration', seconds: 3599.9999995 }), `1${NBSP}h`);
});
