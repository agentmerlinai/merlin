/* The elevation ladder. A brand states how many depths it has and what each
   one looks like; components ask for a level by number, never for a shadow.

   `surface` is what makes tonal elevation expressible: a level may also name
   the surface it lifts its container to, which is how Material couples depth
   to a background step instead of a shadow.

   `shadowDark` / `surfaceDark` exist because a dark theme needs a stronger
   shadow for the same perceived depth, and a deeper tonal step. */

import { assertBlock, assertResetKeys, splitResets } from './merge.js';

export const DEFAULT_ELEVATION = Object.freeze({
  levels: Object.freeze({
    1: Object.freeze({ shadow: '0 1px 2px oklch(0 0 0 / .05)', shadowDark: '0 1px 2px oklch(0 0 0 / .20)' }),
    2: Object.freeze({
      shadow: '0 2px 8px oklch(0 0 0 / .08), 0 1px 2px oklch(0 0 0 / .04)',
      shadowDark: '0 2px 8px oklch(0 0 0 / .30), 0 1px 2px oklch(0 0 0 / .15)',
    }),
    3: Object.freeze({
      shadow: '0 4px 16px oklch(0 0 0 / .10), 0 2px 4px oklch(0 0 0 / .04)',
      shadowDark: '0 4px 16px oklch(0 0 0 / .40), 0 2px 4px oklch(0 0 0 / .20)',
    }),
  }),
});

/* Components read these two; a pack that omits one fails at definition time. */
export const REQUIRED_LEVELS = Object.freeze(['1', '2']);

const LEVEL_NAME = /^[1-9]$/;
const FIELD_KEYS = ['shadow', 'shadowDark', 'surface', 'surfaceDark'];
const UNSAFE = /[;{}<>]|url\s*\(/i;

function assertValue(name, value, { allowNone = false } = {}) {
  const ok = typeof value === 'string' && value.trim() === value && value !== '' && !UNSAFE.test(value)
    && (allowNone ? true : value !== 'none');
  if (!ok) throw new Error(`${name}: not a CSS shadow value`);
}

export function resolveElevation(overrides) {
  const block = overrides ?? {};
  assertBlock('elevation', block);
  for (const key of Object.keys(block)) {
    if (key !== 'levels') throw new Error(`elevation: unknown key "${key}"`);
  }
  /* A null level or field is the reset marker (`merge.js`): the rung falls back
     to the ladder below it, and a ladder that has no such rung loses it. */
  assertBlock('elevation.levels', block.levels);
  const stated = splitResets(block.levels);
  assertResetKeys('elevation.levels', 'level', (name) => LEVEL_NAME.test(name), stated.reset);
  const levels = { ...DEFAULT_ELEVATION.levels, ...stated.concrete };
  for (const [name, level] of Object.entries(levels)) {
    if (!LEVEL_NAME.test(name)) throw new Error(`elevation.levels: invalid level "${name}"`);
    const fields = splitResets(level);
    assertResetKeys(`elevation.levels.${name}`, 'field', FIELD_KEYS, fields.reset);
    /* The floor's rung is under every stated one, so a cleared field returns to
       the ladder's own depth instead of leaving the level without a shadow. */
    const statedLevel = { ...DEFAULT_ELEVATION.levels[name], ...fields.concrete };
    levels[name] = statedLevel;
    assertValue(`elevation.levels.${name}.shadow`, statedLevel.shadow, { allowNone: true });
    for (const field of ['shadowDark', 'surface', 'surfaceDark']) {
      if (statedLevel[field] !== undefined) assertValue(`elevation.levels.${name}.${field}`, statedLevel[field]);
    }
  }
  const missing = REQUIRED_LEVELS.filter((name) => !(name in levels));
  if (missing.length > 0) throw new Error(`elevation: missing required level(s) ${missing.join(', ')}`);
  return { levels };
}

/* Both themes come from one ladder, so a level cannot exist in light and be
   missing in dark. */
export function elevationVars(elevation) {
  const light = {};
  const dark = {};
  for (const [name, level] of Object.entries(elevation.levels)) {
    light[`--elevation-${name}`] = level.shadow;
    dark[`--elevation-${name}`] = level.shadowDark ?? level.shadow;
    if (level.surface !== undefined) light[`--elevation-${name}-surface`] = level.surface;
    if (level.surfaceDark !== undefined) dark[`--elevation-${name}-surface`] = level.surfaceDark;
    else if (level.surface !== undefined) dark[`--elevation-${name}-surface`] = level.surface;
  }
  return { light, dark };
}
