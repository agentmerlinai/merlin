/* The elevation ladder. A brand states how many depths it has and what each
   one looks like; components ask for a level by number, never for a shadow.

   `surface` is what makes tonal elevation expressible: a level may also name
   the surface it lifts its container to, which is how Material couples depth
   to a background step instead of a shadow.

   `shadowDark` / `surfaceDark` exist because a dark theme needs a stronger
   shadow for the same perceived depth, and a deeper tonal step. A shadow and
   its dark pair are one declaration: a layer that changes the light cast
   states the dark one too, because the floor's dark shadow belongs to the
   floor's light shadow. */

import { assertBlock, assertResetKeys, splitResets, type Resets } from './merge.ts';

export type ElevationLevel = {
  shadow: string;
  shadowDark?: string;
  surface?: string;
  surfaceDark?: string;
};

/* A layer states ladder levels, and `null` is the reset marker (`merge.ts`): one
   level or one field clears back to the floor. */
export type ElevationConfig = { levels?: Record<string, Resets<Partial<ElevationLevel>> | null> };

export type ResolvedElevation = { levels: Record<string, ElevationLevel> };

export const DEFAULT_ELEVATION: Readonly<{ levels: Readonly<Record<string, Readonly<ElevationLevel>>> }> = Object.freeze({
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

/* Components read these two; a theme that omits one fails at definition time. */
export const REQUIRED_LEVELS = Object.freeze(['1', '2'] as const);

const LEVEL_NAME = /^[1-9]$/;
const FIELD_KEYS = ['shadow', 'shadowDark', 'surface', 'surfaceDark'];
const UNSAFE = /[;{}<>]|url\s*\(/i;

function assertValue(name: string, value: unknown, { allowNone = false }: { allowNone?: boolean } = {}): void {
  const ok = typeof value === 'string' && value.trim() === value && value !== '' && !UNSAFE.test(value)
    && (allowNone ? true : value !== 'none');
  if (!ok) throw new Error(`${name}: not a CSS shadow value`);
}

export function resolveElevation(overrides?: Resets<ElevationConfig>): ResolvedElevation {
  const block = overrides ?? {};
  assertBlock('elevation', block);
  for (const key of Object.keys(block)) {
    if (key !== 'levels') throw new Error(`elevation: unknown key "${key}"`);
  }
  /* A null level or field is the reset marker (`merge.ts`): the rung falls back
     to the ladder below it, and a ladder that has no such rung loses it. */
  assertBlock('elevation.levels', block.levels);
  const stated = splitResets(block.levels);
  assertResetKeys('elevation.levels', 'level', (name) => LEVEL_NAME.test(name), stated.reset);
  const levels: Record<string, unknown> = { ...DEFAULT_ELEVATION.levels, ...stated.concrete };
  for (const [name, level] of Object.entries(levels)) {
    if (!LEVEL_NAME.test(name)) throw new Error(`elevation.levels: invalid level "${name}"`);
    const fields = splitResets(level);
    assertResetKeys(`elevation.levels.${name}`, 'field', FIELD_KEYS, fields.reset);
    /* A stated light shadow must state its dark pair. The floor's dark shadow
       describes the floor's light shadow; inheriting it would silently swap a
       theme's cast for the engine's when the mode changes. */
    if ('shadow' in fields.concrete && !('shadowDark' in fields.concrete)) {
      throw new Error(`elevation.levels.${name}: a stated shadow needs its dark pair (shadowDark)`);
    }
    /* The floor's rung is under every stated one, so a cleared field returns to
       the ladder's own depth instead of leaving the level without a shadow. */
    const floor: Record<string, unknown> = { ...(DEFAULT_ELEVATION.levels[name] ?? {}) };
    const statedLevel: Record<string, unknown> = { ...floor, ...fields.concrete };
    levels[name] = statedLevel;
    assertValue(`elevation.levels.${name}.shadow`, statedLevel['shadow'], { allowNone: true });
    for (const field of ['shadowDark', 'surface', 'surfaceDark']) {
      if (statedLevel[field] !== undefined) {
        assertValue(`elevation.levels.${name}.${field}`, statedLevel[field], { allowNone: field === 'shadowDark' });
      }
    }
  }
  const resolved = levels as Record<string, ElevationLevel>;
  const missing = REQUIRED_LEVELS.filter((name) => !(name in resolved));
  if (missing.length > 0) throw new Error(`elevation: missing required level(s) ${missing.join(', ')}`);
  return { levels: resolved };
}

/* Both themes come from one ladder, so a level cannot exist in light and be
   missing in dark. */
export function elevationVars(elevation: ResolvedElevation): {
  light: Record<string, string>;
  dark: Record<string, string>;
} {
  const light: Record<string, string> = {};
  const dark: Record<string, string> = {};
  for (const [name, level] of Object.entries(elevation.levels)) {
    light[`--elevation-${name}`] = level.shadow;
    dark[`--elevation-${name}`] = level.shadowDark ?? level.shadow;
    if (level.surface !== undefined) light[`--elevation-${name}-surface`] = level.surface;
    if (level.surfaceDark !== undefined) dark[`--elevation-${name}-surface`] = level.surfaceDark;
    else if (level.surface !== undefined) dark[`--elevation-${name}-surface`] = level.surface;
  }
  return { light, dark };
}

/* A cast is the same rung in its SVG form. CSS `drop-shadow()` cannot read a
   box-shadow string, and it has no spread, so the cast is derived here instead
   of being authored beside the shadow: one owner, no pair to drift. The offset,
   blur, and colour are the shadow's own; the spread is dropped because the
   filter has no such form. A level with no visible outer layer — `none`, an
   inset, or a ring it cannot express — yields no cast, so an elevation that is
   a hairline stays a hairline. */
const PX = String.raw`(?:0|-?(?:\d*\.?\d+)px)`;
const LENGTH = /^-?(?:\d*\.?\d+)px$/;
const LAYER = new RegExp(`^(?<x>${PX})\\s+(?<y>${PX})(?:\\s+(?<blur>${PX}))?(?:\\s+(?<spread>${PX}))?\\s+(?<color>.+)$`);

type CastLayer = { x: string; y: string; blur: string; color: string };

/* Split on top-level commas only: a colour may hold its own list. */
function splitLayers(shadow: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < shadow.length; index += 1) {
    const char = shadow[index];
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (char === ',' && depth === 0) {
      layers.push(shadow.slice(start, index).trim());
      start = index + 1;
    }
  }
  layers.push(shadow.slice(start).trim());
  return layers;
}

function parseLayer(layer: string): CastLayer | undefined {
  const { groups } = LAYER.exec(layer) ?? {};
  if (groups === undefined) return undefined;
  const color = groups['color'] ?? '';
  if (color.startsWith('inset') || LENGTH.test(color)) return undefined;
  return { x: groups['x'] ?? '0', y: groups['y'] ?? '0', blur: groups['blur'] ?? '0', color };
}

const lengthOf = (value: string): number => Number(value.endsWith('px') ? value.slice(0, -2) : value);

export function castOf(shadow: string): string | undefined {
  const value = shadow.trim();
  if (value === '' || value === 'none' || value.startsWith('inset')) return undefined;
  const casts: string[] = [];
  for (const layer of splitLayers(value)) {
    const parsed = parseLayer(layer);
    if (parsed === undefined) return undefined;
    /* A zero-size shadow paints nothing; casting it would only cost a pass. */
    if (lengthOf(parsed.x) === 0 && lengthOf(parsed.y) === 0 && lengthOf(parsed.blur) === 0) continue;
    casts.push(`drop-shadow(${parsed.x} ${parsed.y} ${parsed.blur} ${parsed.color})`);
  }
  return casts.length > 0 ? casts.join(' ') : undefined;
}
