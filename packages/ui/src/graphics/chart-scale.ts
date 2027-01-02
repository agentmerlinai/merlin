/* Pure chart scales. Every helper fails fast: a chart with an invalid domain
   or an out-of-domain value is a caller bug, never a half-painted plot. */

export type ChartDomain = { readonly min: number; readonly max: number };

const fail = (message: string): never => {
  throw new Error(`chart-scale: ${message}`);
};

const clean = (value: number): number => Number(value.toPrecision(12));

const assertFinite = (value: number, label: string): void => {
  if (!Number.isFinite(value)) fail(`${label} must be finite, got ${String(value)}`);
};

const assertDomain = (domain: ChartDomain): void => {
  assertFinite(domain.min, 'domain min');
  assertFinite(domain.max, 'domain max');
  if (!(domain.min < domain.max)) fail(`domain min must be below max, got ${String(domain.min)}..${String(domain.max)}`);
  if (domain.min > 0 || domain.max < 0) fail(`domain must include zero, got ${String(domain.min)}..${String(domain.max)}`);
};

const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;

const niceStep = (rough: number): number => {
  const scale = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / scale;
  const step = NICE_STEPS.find((candidate) => candidate >= norm) ?? 10;
  return step * scale;
};

const gridOf = (min: number, max: number): { step: number; first: number; last: number } => {
  const step = niceStep((max - min) / 4);
  return {
    step,
    first: Math.ceil(clean(min / step)),
    last: Math.floor(clean(max / step)),
  };
};

/* Nice-step ticks inside a signed domain that includes zero: about four
   intervals, flush on the step grid, never past the bounds. */
export function chartTicks(domain: ChartDomain): number[] {
  assertDomain(domain);
  const { step, first, last } = gridOf(domain.min, domain.max);
  if (last < first) fail(`domain ${String(domain.min)}..${String(domain.max)} produced no ticks`);
  return Array.from({ length: last - first + 1 }, (_, i) => clean((first + i) * step));
}

/* The nice tick domain that covers every value and includes zero. */
export function chartDomain(values: readonly number[]): ChartDomain {
  if (values.length === 0) fail('domain needs at least one value');
  for (const value of values) assertFinite(value, 'value');
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  if (min === 0 && max === 0) fail('domain needs a non-zero value');
  const step = niceStep((max - min) / 4);
  return {
    min: clean(Math.floor(clean(min / step)) * step),
    max: clean(Math.ceil(clean(max / step)) * step),
  };
}

/* One linear share of the track: domain min maps to 0, domain max maps to 1.
   Out-of-domain values fail instead of clamping silently. */
export function valueShare(value: number, domain: ChartDomain): number {
  assertDomain(domain);
  assertFinite(value, 'value');
  if (value < domain.min || value > domain.max) {
    fail(`value ${String(value)} is outside domain ${String(domain.min)}..${String(domain.max)}`);
  }
  return (value - domain.min) / (domain.max - domain.min);
}

/* Signed bar extent: positive bars grow up from zero, negative bars grow down
   from zero, and a sub-minimum non-zero bar expands away from the axis to
   `minShare` of the span so it stays visible. A zero value paints a flat tick
   at the zero line, never a minimum slab. */
export type SignedBarExtent = { readonly low: number; readonly high: number; readonly zero: boolean };

export function signedBarExtent(value: number, domain: ChartDomain, minShare: number): SignedBarExtent {
  assertDomain(domain);
  assertFinite(value, 'value');
  if (!Number.isFinite(minShare) || minShare <= 0 || minShare >= 1) {
    fail(`minShare must be finite and in (0, 1), got ${String(minShare)}`);
  }
  if (value < domain.min || value > domain.max) {
    fail(`value ${String(value)} is outside domain ${String(domain.min)}..${String(domain.max)}`);
  }
  if (value === 0) return { low: 0, high: 0, zero: true };
  const minValue = minShare * (domain.max - domain.min);
  if (value > 0) return { low: 0, high: Math.min(domain.max, Math.max(value, minValue)), zero: false };
  return { low: Math.max(domain.min, Math.min(value, -minValue)), high: 0, zero: false };
}

/* 0.85 is the conservative px-per-unit lower bound: below ~14px painted, a
   band gets the 1px thin radius instead of radius-sm. */
export function thinBand(heightShare: number, plotBlockUnits: number): boolean {
  return heightShare * plotBlockUnits * 0.85 < 16;
}

const assertCountShare = (count: number, share: number): void => {
  if (!Number.isInteger(count) || count <= 0) fail(`count must be a positive integer, got ${String(count)}`);
  if (!Number.isFinite(share) || share <= 0 || share >= 1) fail(`share must be finite and in (0, 1), got ${String(share)}`);
};

const assertIndex = (index: number, count: number, label: string): void => {
  if (!Number.isInteger(index) || index < 0 || index >= count) fail(`${label} index ${String(index)} is outside 0..${String(count - 1)}`);
};

/* One equal slot subdivided by a centred column: slotSpan owns the slot maths
   so columns, value labels, and categories share edges. */
export function slotSpan(index: number, count: number, share: number): { left: number; width: number; centre: number } {
  assertCountShare(count, share);
  assertIndex(index, count, 'slot');
  return { left: ((index + (1 - share) / 2) / count) * 100, width: (share / count) * 100, centre: ((index + 0.5) / count) * 100 };
}
