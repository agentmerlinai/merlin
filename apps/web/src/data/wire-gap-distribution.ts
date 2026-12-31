/* Each edge owns two disjoint masses: exact equality, then the open
   interval up to the next edge. Keep zero-delay turns at zero. */
export const WIRE_GAP_EDGES_SECONDS: readonly number[] = [
  0, 1, 5, 15, 30, 60, 120, 240, 300, 600, 900, 1800, 3600, 7200, 14_400, 43_200,
  ...[15, 18, 21, 24, 30, 36, 48, 72, 96, 120, 168].map(h => h * 3600),
];
export const GAP_BINS = 2 * WIRE_GAP_EDGES_SECONDS.length;
export const OVERFLOW_EDGE_SEC = WIRE_GAP_EDGES_SECONDS[WIRE_GAP_EDGES_SECONDS.length - 1];
export type WireGapDistribution = {
  readonly meanSec: number;
  /** P(G >= seconds | nonterminal): a read at expiry misses. */
  readonly survival: (seconds: number) => number;
  /** Lower inverse CDF. Endpoints are the bounds of occupied support. */
  readonly quantile: (p: number) => number;
};

export const gapBin = (seconds: number): number => {
  let i = 0;
  while (i + 1 < WIRE_GAP_EDGES_SECONDS.length && seconds >= WIRE_GAP_EDGES_SECONDS[i + 1]) i++;
  return 2 * i + Number(seconds > WIRE_GAP_EDGES_SECONDS[i]);
};

type Segment = { lo: number; hi: number; before: number; after: number };

/* A repeated endpoint is an atom. The empirical overflow beyond one week
   uses a single pooled centroid; no unbounded flat survival or invented cap. */
const segmentsOf = (mass: readonly number[], overflowSec: number): Segment[] => {
  const out: Segment[] = [];
  let suffix = 0;
  for (let i = mass.length - 1; i >= 0; i--) {
    if (!mass[i]) continue;
    const overflow = i === GAP_BINS - 1;
    const lo = overflow ? overflowSec : WIRE_GAP_EDGES_SECONDS[i >> 1];
    const hi = overflow ? overflowSec : WIRE_GAP_EDGES_SECONDS[(i + 1) >> 1];
    out.push({ lo, hi, before: suffix + mass[i], after: suffix });
    suffix += mass[i];
  }
  if (!suffix) throw new Error('Cannot predict an idle gap without nonterminal observations');
  return out.reverse().map(s => ({ ...s, before: s.before / suffix, after: s.after / suffix }));
};

const survival = (segments: Segment[], seconds: number): number => {
  if (Number.isNaN(seconds)) throw new Error('Invalid wire lifetime');
  for (const { lo, hi, before, after } of segments) {
    if (seconds <= lo) return before;
    if (seconds < hi) return Math.min(before, after + (before - after) * ((hi - seconds) / (hi - lo)));
  }
  return 0;
};

const quantile = (segments: Segment[], p: number): number => {
  if (!(p >= 0 && p <= 1)) throw new Error('Gap quantile requires 0 <= p <= 1');
  for (const { lo, hi, before, after } of segments) {
    if (1 - p < after) continue;
    if (1 - p >= before) return lo;
    return lo + (hi - lo) * ((before - (1 - p)) / (before - after));
  }
  return segments[segments.length - 1].hi;
};

export const gapDistribution = (mass: readonly number[], overflowSec: number): WireGapDistribution => {
  const segments = segmentsOf(mass, overflowSec);
  return {
    meanSec: segments.reduce((sum, s) => sum + (s.lo / 2 + s.hi / 2) * (s.before - s.after), 0),
    survival: seconds => survival(segments, seconds),
    quantile: p => quantile(segments, p),
  };
};
