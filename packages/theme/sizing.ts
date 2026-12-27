/* The space scale. A config may replace the base or the whole step list; a
   reader may scale density. Type sizes are not here: `scale.ts` owns them.

   Validation is deliberate. A broken scale must fail at build time, not paint
   a half-sized page. */

import { clampDensity } from './axes.ts';
import { assertBlock, splitResets, type Resets } from './merge.ts';

export type SizingConfig = {
  base?: number;
  steps?: number[];
  density?: number;
  typeDensity?: number;
};

export type ResolvedSizing = {
  base: number;
  steps: number[];
  density: number;
  typeDensity: number;
};

export const SPACE_BASE = 4;
export const SPACE_STEPS = [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24];

/* `density` moves every box; `typeDensity` moves every type size. Two
   multipliers, because a reader may want tighter boxes without smaller text. */
export const DEFAULT_SIZING: Readonly<ResolvedSizing> = Object.freeze({
  base: SPACE_BASE,
  steps: [...SPACE_STEPS],
  density: 1,
  typeDensity: 1,
});

export const SIZING_KEYS: string[] = Object.keys(DEFAULT_SIZING);

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/* Unknown input is a code error: a config or caller that invents a scale field
   must fail at build time, not paint a half-sized page. */
function assertKnownKeys(overrides: Record<string, unknown>): void {
  for (const key of Object.keys(overrides)) {
    if (!SIZING_KEYS.includes(key)) throw new Error(`sizing: unknown key "${key}"`);
  }
}

function validate(sizing: Record<string, unknown>): ResolvedSizing {
  const base = sizing['base'];
  const steps = sizing['steps'];
  if (!finite(base) || base <= 0) throw new Error('sizing.base must be a positive number');
  if (!Array.isArray(steps) || steps.length === 0) throw new Error('sizing.steps must be a non-empty array');
  if (steps.some((step) => !finite(step) || step < 0)) throw new Error('sizing.steps must be non-negative numbers');
  if (steps.some((step, index) => index > 0 && step <= (steps[index - 1] as number))) {
    throw new Error('sizing.steps must be strictly increasing');
  }
  return {
    base,
    steps: steps as number[],
    density: sizing['density'] as number,
    typeDensity: sizing['typeDensity'] as number,
  };
}

/* A null leaf is the reset marker (`merge.ts`): clearing `base` asks for the
   engine's base, not for a zero. `assertKnownKeys` still runs on the whole
   block, so a reset on an invented field fails. */
export function resolveSizing(overrides: Resets<SizingConfig> = {}): ResolvedSizing {
  assertBlock('sizing', overrides);
  const block = (overrides ?? {}) as Record<string, unknown>;
  assertKnownKeys(block);
  const { concrete } = splitResets(block);
  return validate({
    ...DEFAULT_SIZING,
    ...concrete,
    steps: concrete['steps'] ?? DEFAULT_SIZING.steps,
    density: clampDensity(concrete['density'] ?? DEFAULT_SIZING.density),
    typeDensity: clampDensity(concrete['typeDensity'] ?? DEFAULT_SIZING.typeDensity),
  });
}

export function spaceVars(sizing: ResolvedSizing): Record<string, string> {
  return Object.fromEntries(
    sizing.steps.map((step) => [
      `--space-${String(step).replace('.', '_')}`,
      `calc(${step * sizing.base}px * var(--density, 1))`,
    ]),
  );
}
