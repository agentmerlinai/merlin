/* Semantic hue fields.
   Meaning is a window, not a point. Each role moves inside its colour category
   as the brand climate changes, then repels away from the brand hues so the
   status signal stays separable. See semantic-color-adaptation notebook page. */

export type SemanticRole = 'error' | 'warning' | 'success';

export type SemanticField = {
  window: readonly [number, number];
  cool: number;
  warm: number;
  peakChromaFraction: number;
};

export const SEMANTIC_FIELDS = {
  error:   { window: [15, 35],  cool: 15,  warm: 35,  peakChromaFraction: 0.61 },
  warning: { window: [55, 88],  cool: 57,  warm: 87,  peakChromaFraction: 0.92 },
  success: { window: [135, 175], cool: 175, warm: 135, peakChromaFraction: 0.87 },
} satisfies Record<SemanticRole, SemanticField>;

export const SEMANTIC_ROLES = ['error', 'warning', 'success'] as const;
export const MIN_SEMANTIC_GAP = 35;
export const MIN_BRAND_GAP = 30;
const BRAND_SAFE_RADIUS = 40;
const BRAND_PUSH = 10;
const SEMANTIC_PUSH = 8;
const CLIMATE_WARM_POLE = 50;
const PRIMARY_WEIGHT = 0.65;

export type SemanticViolation =
  | { type: 'brand-gap'; role: string; brand: string; gap: number }
  | { type: 'semantic-gap'; a: string; b: string; gap: number }
  | { type: 'window'; role: string }
  | { type: 'invalid-input' };

export type SemanticDiagnostics = {
  feasible: boolean;
  violations: SemanticViolation[];
};

export type ResolvedSemanticHues = {
  hues: Record<SemanticRole, number>;
  climate: number;
  brandAngle: number;
  diagnostics: HueValidation;
};

export type HueValidation = SemanticDiagnostics & {
  semanticGap: number;
  brandGap: number;
  hues: Record<SemanticRole, number>;
};

export type SnapResult = {
  primaryHue: number;
  accentHue: number;
  snapped: boolean;
  cost: number;
  hues: Record<SemanticRole, number>;
  climate: number;
  brandAngle: number;
  diagnostics: HueValidation;
};

const toRad = (deg: number) => (deg * Math.PI) / 180;
const wrap = (hue: number) => ((hue % 360) + 360) % 360;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smoothstep = (x: number) => x * x * (3 - 2 * x);

function unit(hue: number): [number, number] {
  return [Math.cos(toRad(hue)), Math.sin(toRad(hue))];
}

/* Signed shortest angle from `from` to `to`, in [-180, 180]. */
export function shortestDelta(from: number, to: number): number {
  return ((to - from + 540) % 360 + 360) % 360 - 180;
}

export function angularDistance(a: number, b: number): number {
  return Math.abs(shortestDelta(a, b));
}

/* Weighted mean direction of the two brand hues. A near-cancelling pair falls
   back to the primary, so the climate is never undefined. */
export function brandClimate(primaryHue: number, accentHue: number): { angle: number; climate: number } {
  const p = unit(primaryHue);
  const a = unit(accentHue);
  let x = PRIMARY_WEIGHT * p[0] + (1 - PRIMARY_WEIGHT) * a[0];
  let y = PRIMARY_WEIGHT * p[1] + (1 - PRIMARY_WEIGHT) * a[1];
  if (Math.hypot(x, y) < 0.15) [x, y] = p;
  const angle = wrap((Math.atan2(y, x) * 180) / Math.PI);
  const climate = Math.cos(toRad(angle - CLIMATE_WARM_POLE));
  return { angle, climate };
}

function baseHues(climate: number): Record<SemanticRole, number> {
  const t = (climate + 1) / 2;
  return {
    error: lerp(SEMANTIC_FIELDS.error.cool, SEMANTIC_FIELDS.error.warm, t),
    warning: lerp(SEMANTIC_FIELDS.warning.cool, SEMANTIC_FIELDS.warning.warm, t),
    success: lerp(SEMANTIC_FIELDS.success.cool, SEMANTIC_FIELDS.success.warm, t),
  };
}

/* Push `hue` away from `target` when they are closer than `radius`.
   The push grows smoothly toward zero at the radius, so no hard snap. */
function repel(
  hue: number,
  target: number,
  radius: number,
  strength: number,
  [lo, hi]: readonly [number, number],
): number {
  const delta = shortestDelta(hue, target);
  const distance = Math.abs(delta);
  if (distance >= radius) return 0;
  const weight = smoothstep(1 - distance / radius);
  const direction = distance < 1e-6 ? (hi - hue > hue - lo ? 1 : -1) : -Math.sign(delta);
  return direction * strength * weight;
}

function clampToWindow(hue: number, [lo, hi]: readonly [number, number]): number {
  return clamp(hue, lo, hi);
}

/* Move `hue` away from `target` until the gap reaches `minGap`, or the window
   runs out of room. `fraction` splits a pair move between both roles. */
function nudgeAway(
  hue: number,
  target: number,
  minGap: number,
  [lo, hi]: readonly [number, number],
  fraction = 1,
): number {
  const delta = shortestDelta(hue, target);
  const distance = Math.abs(delta);
  if (distance >= minGap) return hue;
  const roomUp = hi - hue;
  const roomDown = hue - lo;
  const direction = distance < 1e-9 ? (roomUp > roomDown ? 1 : -1) : -Math.sign(delta);
  const room = direction > 0 ? roomUp : roomDown;
  return clamp(hue + direction * Math.min((minGap - distance) * fraction, room), lo, hi);
}

function rolePairs(): Array<[SemanticRole, SemanticRole]> {
  return [
    ['error', 'warning'],
    ['warning', 'success'],
  ];
}

/* Relaxation leaves a fixed point just inside a guard because the push fades to
   zero at the radius. This projection closes that gap exactly, or clamps at the
   role window and lets validation report the residual. */
function enforceGaps(
  hues: Record<SemanticRole, number>,
  primaryHue: number,
  accentHue: number,
): void {
  for (let pass = 0; pass < 4; pass++) {
    for (const role of SEMANTIC_ROLES) {
      const window = SEMANTIC_FIELDS[role].window;
      for (const brand of [primaryHue, accentHue]) hues[role] = nudgeAway(hues[role], brand, MIN_BRAND_GAP, window);
    }
    for (const [lower, upper] of rolePairs()) {
      if (hues[upper] - hues[lower] >= MIN_SEMANTIC_GAP) continue;
      const lowHue = hues[lower];
      const highHue = hues[upper];
      hues[lower] = nudgeAway(lowHue, highHue, MIN_SEMANTIC_GAP, SEMANTIC_FIELDS[lower].window, 0.5);
      hues[upper] = nudgeAway(highHue, lowHue, MIN_SEMANTIC_GAP, SEMANTIC_FIELDS[upper].window, 0.5);
    }
  }
}

/* One relaxation pass: brand repulsion first, then role-to-role separation.
   Windows make the order error < warning < success impossible to invert. */
function relaxPass(
  hues: Record<SemanticRole, number>,
  primaryHue: number,
  accentHue: number,
): void {
  for (const role of SEMANTIC_ROLES) {
    const window = SEMANTIC_FIELDS[role].window;
    let push = 0;
    for (const brand of [primaryHue, accentHue]) {
      push += repel(hues[role], brand, BRAND_SAFE_RADIUS, BRAND_PUSH, window);
    }
    for (const other of SEMANTIC_ROLES) {
      if (other === role) continue;
      push += repel(hues[role], hues[other], MIN_SEMANTIC_GAP, SEMANTIC_PUSH, window);
    }
    hues[role] = clampToWindow(hues[role] + push, window);
  }
}

function collectViolations(
  hues: Record<SemanticRole, number>,
  primaryHue: number,
  accentHue: number,
): SemanticViolation[] {
  const violations: SemanticViolation[] = [];
  for (const role of SEMANTIC_ROLES) {
    const [lo, hi] = SEMANTIC_FIELDS[role].window;
    if (hues[role] < lo - 1e-9 || hues[role] > hi + 1e-9) violations.push({ type: 'window', role });
  }
  for (const [a, b] of rolePairs()) {
    const gap = hues[b] - hues[a];
    if (gap < MIN_SEMANTIC_GAP - 1e-9) violations.push({ type: 'semantic-gap', a, b, gap });
  }
  for (const role of SEMANTIC_ROLES) {
    for (const [brand, hue] of [['primary', primaryHue], ['accent', accentHue]] as const) {
      const gap = angularDistance(hues[role], hue);
      if (gap < MIN_BRAND_GAP - 1e-9) violations.push({ type: 'brand-gap', role, brand, gap });
    }
  }
  return violations;
}

export function validateHues(
  hues: Record<SemanticRole, number>,
  primaryHue: number,
  accentHue: number,
): HueValidation {
  const finite = Number.isFinite(primaryHue) && Number.isFinite(accentHue)
    && SEMANTIC_ROLES.every((role) => Number.isFinite(hues[role]));
  if (!finite) {
    return { feasible: false, violations: [{ type: 'invalid-input' }], semanticGap: 0, brandGap: 0, hues: { ...hues } };
  }
  const violations = collectViolations(hues, primaryHue, accentHue);
  const semanticGap = Math.min(hues.warning - hues.error, hues.success - hues.warning);
  const brandGap = Math.min(
    ...SEMANTIC_ROLES.flatMap((role) => [
      angularDistance(hues[role], primaryHue),
      angularDistance(hues[role], accentHue),
    ]),
  );
  return { feasible: violations.length === 0, violations, semanticGap, brandGap, hues: { ...hues } };
}

/* Resolve the three semantic hues for a brand pair. Runs a handful of cheap
   relaxation passes, then reports whether the result satisfies every guard. */
export function resolveSemanticHues(primaryHue: number, accentHue: number): ResolvedSemanticHues {
  if (!Number.isFinite(primaryHue) || !Number.isFinite(accentHue)) {
    const hues = baseHues(0);
    return { hues, climate: 0, brandAngle: 0, diagnostics: validateHues(hues, primaryHue, accentHue) };
  }
  const { angle, climate } = brandClimate(primaryHue, accentHue);
  const hues = baseHues(climate);
  for (let pass = 0; pass < 5; pass++) relaxPass(hues, primaryHue, accentHue);
  enforceGaps(hues, primaryHue, accentHue);
  const diagnostics = validateHues(hues, primaryHue, accentHue);
  return { hues, climate, brandAngle: angle, diagnostics };
}

/* Snap a preset to the nearest feasible brand pair. Single-knob moves win over
   two-knob moves; ties prefer the primary. If nothing is feasible in range,
   return the original pair and keep the diagnostics for the caller. */
export function snapTheme(
  primaryHue: number,
  accentHue: number,
  { maxShift = 30, step = 1 }: { maxShift?: number; step?: number } = {},
): SnapResult {
  if (!Number.isFinite(primaryHue) || !Number.isFinite(accentHue)) {
    return { primaryHue, accentHue, snapped: false, cost: 0, ...resolveSemanticHues(primaryHue, accentHue) };
  }
  const initial = resolveSemanticHues(primaryHue, accentHue);
  if (initial.diagnostics.feasible) {
    return { primaryHue, accentHue, snapped: false, cost: 0, ...initial };
  }

  let best: SnapResult | null = null;
  for (let d = -maxShift; d <= maxShift; d += step) best = snapCandidate(wrap(primaryHue + d), accentHue, Math.abs(d), best);
  for (let d = -maxShift; d <= maxShift; d += step) best = snapCandidate(primaryHue, wrap(accentHue + d), Math.abs(d), best);
  if (!best) {
    for (let dp = -maxShift; dp <= maxShift; dp += step) {
      for (let da = -maxShift; da <= maxShift; da += step) {
        best = snapCandidate(wrap(primaryHue + dp), wrap(accentHue + da), Math.abs(dp) + Math.abs(da), best);
      }
    }
  }

  return best ?? { primaryHue, accentHue, snapped: false, cost: 0, ...initial };
}

function snapCandidate(p: number, a: number, cost: number, current: SnapResult | null): SnapResult | null {
  const result = resolveSemanticHues(p, a);
  if (!result.diagnostics.feasible) return current;
  if (current && cost >= current.cost) return current;
  return { primaryHue: p, accentHue: a, cost, snapped: true, ...result };
}
