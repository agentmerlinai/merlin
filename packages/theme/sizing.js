/* The space scale. A pack may replace the base or the whole step list; a
   reader may scale density. Type sizes are not here: `scale.js` owns them.

   Validation is deliberate. A broken scale must fail at build time, not paint
   a half-sized page. */

import { clampDensity } from './axes.js';
import { assertBlock, splitResets } from './merge.js';

export const SPACE_BASE = 4;
export const SPACE_STEPS = [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24];

/* `density` moves every box; `typeDensity` moves every type size. Two
   multipliers, because a reader may want tighter boxes without smaller text. */
export const DEFAULT_SIZING = Object.freeze({
  base: SPACE_BASE,
  steps: [...SPACE_STEPS],
  density: 1,
  typeDensity: 1,
});

export const SIZING_KEYS = Object.keys(DEFAULT_SIZING);

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

/* Unknown input is a code error: a pack or caller that invents a scale field
   must fail at build time, not paint a half-sized page. */
function assertKnownKeys(overrides) {
  for (const key of Object.keys(overrides ?? {})) {
    if (!SIZING_KEYS.includes(key)) throw new Error(`sizing: unknown key "${key}"`);
  }
}

function validate(sizing) {
  if (!finite(sizing.base) || sizing.base <= 0) throw new Error('sizing.base must be a positive number');
  if (!Array.isArray(sizing.steps) || sizing.steps.length === 0) throw new Error('sizing.steps must be a non-empty array');
  if (sizing.steps.some((step) => !finite(step) || step < 0)) throw new Error('sizing.steps must be non-negative numbers');
  if (sizing.steps.some((step, index) => index > 0 && step <= sizing.steps[index - 1])) {
    throw new Error('sizing.steps must be strictly increasing');
  }
  return sizing;
}

/* A null leaf is the reset marker (`merge.js`): clearing `base` asks for the
   engine's base, not for a zero. `assertKnownKeys` still runs on the whole
   block, so a reset on an invented field fails. */
export function resolveSizing(overrides = {}) {
  assertBlock('sizing', overrides);
  assertKnownKeys(overrides);
  const { concrete } = splitResets(overrides);
  return validate({
    ...DEFAULT_SIZING,
    ...concrete,
    steps: concrete.steps ?? DEFAULT_SIZING.steps,
    density: clampDensity(concrete.density ?? DEFAULT_SIZING.density),
    typeDensity: clampDensity(concrete.typeDensity ?? DEFAULT_SIZING.typeDensity),
  });
}

export function spaceVars(sizing) {
  return Object.fromEntries(
    sizing.steps.map((step) => [
      `--space-${String(step).replace('.', '_')}`,
      `calc(${step * sizing.base}px * var(--density, 1))`,
    ])
  );
}
