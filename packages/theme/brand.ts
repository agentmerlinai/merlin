/* The persisted brand is a pack plus the nineteen axes a reader may move. The
   axis table below mirrors `axis-spec.ts` row for row: one reader per axis, so
   a stored record, the schema, and the docs cannot name different fields.

   `vars` is a derived copy of the declarations the brand can move (fonts and
   radii). The pre-paint boot script replays it before the app loads, so the
   first paint never flashes a default then a swap. It is never read back as
   state: the selections are the source, and a stale `vars` is rewritten on
   hydration.

   A record from another version is not migrated. The axes were renamed, so an
   old field means something else now; the record falls back to the defaults
   and says so once, because a silent reset looks like a bug. */

import {
  DEFAULT_THEME, CHROMA_KEYS, PALETTE_ROLES, PALETTE_STEPS, ROLE_HUE_KEYS, ACTION_ROLES,
  assertColorValue, resolveComponentOverrides, generateCSS, resolveMotion, resolveSemanticOverrides,
} from './tokens.ts';
import type { ActionRole, Resets, ResolvedThemeConfig, ThemeConfig } from './tokens.ts';
import { DEFAULT_AXIS_INPUT } from './defaults.ts';
import {
  DEFAULT_TYPE, FONT_ROLES, FONT_VAR_KEYS, isFontFamily, isTypePreset,
  resolveCode, resolveFonts, fontVars,
} from './fonts.ts';
import type { FontRole, FontFamily, TypeInput, TypeSelection } from './fonts.ts';
import {
  DEFAULT_ICON_KIT, DEFAULT_RADIUS_STYLE, RADIUS_VAR_KEYS, isIconKit, isRadiusScale,
  isRadiusStyle, radiusVars,
} from './kits.ts';
import type { IconKit, RadiusScale, RadiusStyle } from './kits.ts';
import { resolveSizing } from './sizing.ts';
import { resolveLayout } from './layout.ts';
import { resolveMeasure } from './measure.ts';
import { resolveScale, resolveWeights } from './scale.ts';
import type { ScaleConfig } from './scale.ts';
import { resolveElevation } from './elevation.ts';
import type { ElevationConfig } from './elevation.ts';
import { resolveStates } from './states.ts';
import type { States } from './states.ts';
import { DEFAULT_PACK, getThemePack, isThemePack } from './packs/index.ts';
import { resolvePackConfig } from './pack.ts';

/* An omitted axis inherits from the pack. A `null` axis or leaf resets to the
   computed floor (`merge.ts`), not the pack. */
export type BrandState = {
  pack: string;
  primaryHue?: number | null;
  accentHue?: number | null;
  families?: TypeInput | null;
  iconKit?: IconKit | null;
  radius?: RadiusStyle | RadiusScale | null;
  roleHues?: Resets<ThemeConfig['roleHues']>;
  chroma?: Resets<ThemeConfig['chroma']>;
  palette?: Resets<ThemeConfig['palette']>;
  action?: ActionRole | null;
  weights?: Resets<ThemeConfig['weights']>;
  scale?: Resets<ScaleConfig>;
  sizing?: Resets<ThemeConfig['sizing']>;
  layout?: Resets<ThemeConfig['layout']>;
  measure?: Resets<ThemeConfig['measure']>;
  elevation?: Resets<ElevationConfig>;
  states?: Resets<Partial<States>>;
  semantic?: Resets<ThemeConfig['semantic']>;
  components?: Resets<ThemeConfig['components']>;
  motion?: Resets<ThemeConfig['motion']>;
};

export type BrandRead = {
  state: BrandState;
  migrated: boolean;
  stale: boolean;
  /* Set when the record was unusable and the defaults were returned — another
     version, or layers that cannot paint together. The message is what to tell
     the reader, and `importBrand` throws it instead of applying the fallback. */
  reset?: string;
};

export type BrandResolution = {
  /* The merged layers: concrete values only, because a reset resolves here. */
  config: ResolvedThemeConfig & { iconKit?: IconKit };
  css: string;
  provenance: Record<string, { source: string; path?: string }>;
  resets: Array<{ path: string; source: string }>;
};

type AxisRead = { value: unknown; migrated: boolean };

export const BRAND_STORAGE_KEY = 'merlin-brand';
/* Version six renamed `type` to `families`, deleted `rhythm`, and added chroma,
   weights, scale, elevation, and states. Earlier records are not readable as
   this shape, so the version is the only gate. */
export const BRAND_VERSION = 6;
/* The stored record carries the full generated sheet so the pre-paint script
   can restore a non-default pack without recomputing. A record above this cap
   is rejected rather than silently truncated. */
export const BRAND_MAX_BYTES = 65536;
export const BRAND_VAR_KEYS: string[] = [...FONT_VAR_KEYS, ...RADIUS_VAR_KEYS];

const isPlain = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/* One warning per broken key per page, not one per island: the four islands
   read the same record and would otherwise repeat the same line four times. */
const warned = new Set<string>();
function warn(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`merlin brand: ${message}`);
}

const isHue = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 360;

/* Reader input is not code: an unknown stored choice degrades to the default
   and is marked for rewrite. The generator still throws on unknown pack input. */
function choice(raw: unknown, is: (value: unknown) => boolean, fallback: unknown, key: string): AxisRead {
  if (raw === undefined) return { value: fallback, migrated: false };
  if (is(raw)) return { value: raw, migrated: false };
  warn(`dropped invalid "${key}"; using the default`);
  return { value: fallback, migrated: true };
}

/* A block either passes its own resolver whole or is dropped whole: a
   half-applied scale is worse than the pack's value. The resolvers take the
   reset marker (`merge.ts`), so a stored `null` leaf is a choice and stays. */
function block(key: string, raw: unknown, resolve: (input: unknown) => unknown): AxisRead {
  if (raw === undefined) return { value: undefined, migrated: false };
  try {
    resolve(raw);
    return { value: raw, migrated: false };
  } catch {
    warn(`dropped invalid "${key}"; the pack value applies`);
    return { value: undefined, migrated: true };
  }
}

/* A preset is a starting point, not a lock. Valid per-role overrides survive;
   an unknown family is dropped, so a stored value cannot poison the font layer. */
function readFamilies(raw: unknown): AxisRead {
  if (raw === undefined || raw === null) return { value: raw, migrated: false };
  if (!isPlain(raw)) {
    warn('dropped an unknown typeface; using the declared preset');
    return { value: undefined, migrated: true };
  }
  let migrated = false;
  const value: { preset?: string | null; overrides?: Partial<Record<FontRole, FontFamily | null>> } = {};
  const preset = raw['preset'];
  if (preset === null || isTypePreset(preset)) value.preset = preset;
  else if (preset !== undefined) migrated = true;

  const overrides: Partial<Record<FontRole, FontFamily | null>> = {};
  const rawOverrides = raw['overrides'];
  for (const role of FONT_ROLES) {
    const family = isPlain(rawOverrides) ? rawOverrides[role] : undefined;
    /* A null keeps its place as the reset marker: that role goes back to the
       preset's own face instead of being pinned to a family. */
    if (family === null) overrides[role] = null;
    else if (family === undefined) continue;
    else if (isFontFamily(family)) overrides[role] = family;
    else migrated = true;
  }
  if (isPlain(rawOverrides) && Object.keys(rawOverrides).length !== Object.keys(overrides).length) {
    migrated = true;
  }
  if (migrated) warn('dropped an unknown typeface; using the declared preset');
  if (Object.keys(overrides).length) value.overrides = overrides;
  return { value, migrated };
}

/* A pack may declare a custom radius scale, not only a preset. A stored scale
   is validated by the same writer that paints it, so a hand-edited corner
   cannot reach a declaration. */
function readRadius(raw: unknown): AxisRead {
  if (raw === undefined || raw === null) return { value: raw, migrated: false };
  if (isRadiusStyle(raw)) return { value: raw, migrated: false };
  if (isRadiusScale(raw)) {
    try {
      radiusVars(raw);
      return { value: raw, migrated: false };
    } catch {
      /* falls through to the warning below */
    }
  }
  warn('dropped an unknown corner style; using the default');
  return { value: DEFAULT_RADIUS_STYLE, migrated: true };
}

/* Role hues are per-key: one forged entry drops, its siblings survive. */
/* A stored null is the reset marker (`merge.ts`): the reader cleared one role
   and wants the pack's own solve back, so it survives the read untouched. */
function readRoleHues(raw: unknown): AxisRead {
  if (raw === undefined) return { value: undefined, migrated: false };
  /* A whole-block null is the reset marker (`merge.ts`): the reader clears the
     block back to the computed floor. Dropping it would pin the pack value and
     could reset an otherwise usable record. */
  if (raw === null) return { value: null, migrated: false };
  if (!isPlain(raw)) {
    warn('dropped invalid "roleHues"; the pack value applies');
    return { value: undefined, migrated: true };
  }
  const value: Record<string, number | null> = {};
  let migrated = false;
  for (const [role, hue] of Object.entries(raw)) {
    if (!(ROLE_HUE_KEYS as string[]).includes(role)) {
      migrated = true;
      continue;
    }
    if (hue === null) value[role] = null;
    else if (isHue(hue)) value[role] = hue as number;
    else migrated = true;
  }
  if (migrated) warn('dropped an unknown role hue; the rest apply');
  return { value: Object.keys(value).length ? value : undefined, migrated };
}

/* Palette steps are per-key too: a forged step drops, a valid sibling survives,
   and a null step is the reset marker that unpins the pack's colour. */
function readPalette(raw: unknown): AxisRead {
  if (raw === undefined) return { value: undefined, migrated: false };
  /* Whole-block null is the reset marker: see readRoleHues. */
  if (raw === null) return { value: null, migrated: false };
  if (!isPlain(raw)) {
    warn('dropped invalid "palette"; the pack value applies');
    return { value: undefined, migrated: true };
  }
  const value: Record<string, Record<string, string | null> | null> = {};
  let migrated = false;
  for (const [role, steps] of Object.entries(raw)) {
    if (!(PALETTE_ROLES as string[]).includes(role)) {
      migrated = true;
      continue;
    }
    if (steps === null) {
      value[role] = null;
      continue;
    }
    if (!isPlain(steps)) {
      migrated = true;
      continue;
    }
    const kept: Record<string, string | null> = {};
    for (const [step, color] of Object.entries(steps)) {
      if (!PALETTE_STEPS.includes(step)) {
        migrated = true;
        continue;
      }
      if (color === null) {
        kept[step] = null;
        continue;
      }
      try {
        assertColorValue(role, step, color);
        kept[step] = color as string;
      } catch {
        migrated = true;
      }
    }
    if (Object.keys(kept).length) value[role] = kept;
  }
  if (migrated) warn('dropped an unknown palette step; the rest apply');
  return { value: Object.keys(value).length ? value : undefined, migrated };
}

/* Chroma is per-role like the hues: one out-of-range number drops that role and
   its siblings survive, because losing the whole block would silently undo
   fills the reader chose. A null keeps its place as the reset marker. */
function readChroma(raw: unknown): AxisRead {
  if (raw === undefined) return { value: undefined, migrated: false };
  /* Whole-block null is the reset marker: see readRoleHues. */
  if (raw === null) return { value: null, migrated: false };
  if (!isPlain(raw)) {
    warn('dropped invalid "chroma"; the pack value applies');
    return { value: undefined, migrated: true };
  }
  const value: Record<string, number | null> = {};
  let migrated = false;
  for (const [role, spend] of Object.entries(raw)) {
    if (!(CHROMA_KEYS as string[]).includes(role)) migrated = true;
    else if (spend === null) value[role] = null;
    else if (typeof spend === 'number' && Number.isFinite(spend) && spend >= 0 && spend <= 1) value[role] = spend;
    else migrated = true;
  }
  if (migrated) warn('dropped an unusable chroma role; the rest apply');
  return { value: Object.keys(value).length ? value : undefined, migrated };
}

function axisChoice(raw: unknown, is: (value: unknown) => boolean, fallback: unknown, key: string): AxisRead {
  return raw == null ? { value: raw, migrated: false } : choice(raw, is, fallback, key);
}

/* The axis table. Order is the axis-spec order, so a stored record reads like
   the schema. Each reader answers `{ value, migrated }`; `value: undefined`
   means "inherit from the pack". */
const READERS: Record<string, (raw: unknown) => AxisRead> = {
  primaryHue: (raw) => axisChoice(raw, isHue, DEFAULT_THEME.primaryHue, 'primaryHue'),
  accentHue: (raw) => axisChoice(raw, isHue, DEFAULT_THEME.accentHue, 'accentHue'),
  roleHues: readRoleHues,
  chroma: readChroma,
  palette: readPalette,
  action: (raw) => axisChoice(raw, (value) => typeof value === 'string' && (ACTION_ROLES as string[]).includes(value), DEFAULT_AXIS_INPUT.action, 'action'),
  families: readFamilies,
  weights: (raw) => block('weights', raw, (input) => resolveWeights(input as ThemeConfig['weights'])),
  scale: (raw) => block('scale', raw, (input) => resolveScale(input as ScaleConfig)),
  iconKit: (raw) => axisChoice(raw, isIconKit, DEFAULT_ICON_KIT, 'iconKit'),
  radius: readRadius,
  sizing: (raw) => block('sizing', raw, (input) => resolveSizing(input as ThemeConfig['sizing'])),
  layout: (raw) => block('layout', raw, (input) => resolveLayout(input as ThemeConfig['layout'])),
  measure: (raw) => block('measure', raw, (input) => resolveMeasure(input as ThemeConfig['measure'])),
  elevation: (raw) => block('elevation', raw, (input) => resolveElevation(input as ElevationConfig)),
  states: (raw) => block('states', raw, (input) => resolveStates(input as ThemeConfig['states'])),
  semantic: (raw) => block('semantic', raw, (input) => resolveSemanticOverrides(input as ThemeConfig['semantic'])),
  components: (raw) => block('components', raw, (input) => resolveComponentOverrides(input as ThemeConfig['components'])),
  motion: (raw) => block('motion', raw, (input) => resolveMotion(input as ThemeConfig['motion'])),
};

export const BRAND_AXES: string[] = Object.keys(READERS);

function readAxes(raw: Record<string, unknown>): { state: Record<string, unknown>; migrated: boolean } {
  const state: Record<string, unknown> = {};
  let migrated = false;
  for (const key of BRAND_AXES) {
    const read = READERS[key];
    if (!read) continue;
    const result = read(raw[key]);
    if (result.value !== undefined) state[key] = result.value;
    if (result.migrated) migrated = true;
  }
  return { state, migrated };
}

/* The defaults are the readers applied to an empty record: one definition, so
   a new axis cannot be added to the table and forgotten here. */
export const DEFAULT_BRAND: BrandState = { pack: DEFAULT_PACK, ...readAxes({}).state };

function pick(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

function varsFor(state: BrandState): Record<string, string> {
  const source = state as unknown as Record<string, unknown>;
  const { config } = resolvePackConfig(getThemePack(state.pack), pick(source, ['families', 'radius']));
  const families = config.families as TypeInput;
  return {
    ...fontVars(resolveFonts(families), resolveCode(families)),
    ...radiusVars(config.radius),
  };
}

/* `raw` is the localStorage string. Unreadable JSON is ignored; a readable
   record with any other version resets to the defaults. Both warn once.

   A record can be valid axis by axis and still not paint: the layers are
   checked together only when they resolve (`pack.ts`), so a stored `action`
   that leaves the pack's zero chroma with no fill has no brand to show. Such a
   record resets whole, and `reset` carries the reason so the lab can say it. */
export function readBrand(raw: string | null): BrandRead | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    warn('ignored an unreadable record; using the defaults');
    return null;
  }
  if (!isPlain(parsed)) {
    warn('ignored a record that is not an object; using the defaults');
    return null;
  }
  const version = parsed['v'];
  if (version !== BRAND_VERSION) {
    warn(`ignored a version-${String(version)} record; only version ${BRAND_VERSION} is read, so the defaults apply`);
    return {
      state: { ...DEFAULT_BRAND },
      migrated: true,
      stale: true,
      reset: `it was written by version ${String(version)}, and only version ${BRAND_VERSION} is read`,
    };
  }
  const pack = choice(parsed['pack'], isThemePack, DEFAULT_PACK, 'pack');
  const { state: axes, migrated } = readAxes(parsed);
  const state = { pack: pack.value as string, ...axes } as BrandState;
  const reason = unusable(state);
  if (reason) {
    warn(`reset an unusable record; the defaults apply (${reason})`);
    return { state: { ...DEFAULT_BRAND }, migrated: true, stale: true, reset: reason };
  }
  const vars = parsed['vars'];
  const stale = !isPlain(vars) || JSON.stringify(vars) !== JSON.stringify(varsFor(state));
  return { state, migrated: migrated || pack.migrated || stale, stale };
}

/* The one place that asks "can this brand paint?". A throw is the answer, and
   its message is what the reader is told. */
function unusable(state: BrandState): string {
  try {
    layersFor(state);
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/* `css` is the sheet the store painted for this state. Persisting it is what
   removes the non-default pack flash: boot replays the exact sheet instead of
   recomputing a partial one. */
export function writeBrand(state: BrandState, css?: string): string {
  const source = state as unknown as Record<string, unknown>;
  const record: Record<string, unknown> = {
    v: BRAND_VERSION,
    pack: state.pack,
    ...pick(source, BRAND_AXES),
    vars: varsFor(state),
    ...(typeof css === 'string' && css ? { css } : {}),
  };
  const json = JSON.stringify(record);
  if (new TextEncoder().encode(json).length > BRAND_MAX_BYTES) {
    throw new Error(`brand record: over ${BRAND_MAX_BYTES} bytes`);
  }
  return json;
}

export function brandVars(state: BrandState): Record<string, string> {
  return varsFor(state);
}

/* The store may write only while its own record is still in storage. Another
   writer (a second tab, a fixture) means the sheet in hand is stale. */
export function shouldPersist(stored: string | null, lastWritten: string | null): boolean {
  return stored === lastWritten;
}

/* Selecting a pack is a fresh start: its declared own axes become the reader's,
   so a later per-axis tweak has a base. Inherited blocks stay with the pack, so
   the next pack is not pinned by the previous one. */
export function packSelection(id: string): BrandState {
  const pack = getThemePack(id);
  const config = pack.config;
  return {
    pack: pack.id,
    primaryHue: config.primaryHue ?? DEFAULT_THEME.primaryHue,
    accentHue: config.accentHue ?? DEFAULT_THEME.accentHue,
    families: config.families ?? DEFAULT_TYPE,
    iconKit: config.iconKit ?? DEFAULT_ICON_KIT,
    radius: config.radius ?? DEFAULT_RADIUS_STYLE,
  };
}

/* The persisted axes are the user layer; the pack is the layer below it. Both
   are validated before they reach the merge, so a stored value cannot throw
   during paint. The merged config is already the shape `computeTheme` reads. */
function layersFor(state: BrandState): ReturnType<typeof resolvePackConfig> {
  const source = state as unknown as Record<string, unknown>;
  return resolvePackConfig(getThemePack(state.pack), pick(source, BRAND_AXES));
}

export function toThemeConfig(
  state: BrandState,
): ResolvedThemeConfig & { families: TypeSelection; iconKit: IconKit; radius: RadiusStyle | RadiusScale } {
  return layersFor(state).config as ResolvedThemeConfig & {
    families: TypeSelection;
    iconKit: IconKit;
    radius: RadiusStyle | RadiusScale;
  };
}

/* Resolve a brand to everything a writer needs at once: the merged config, the
   sheet for it, and the layer that won each leaf. It touches no DOM, so a
   caller can resolve before it commits and treat a write as one transaction —
   an unusable brand throws here, with nothing to undo. */
export function resolveBrand(state: BrandState): BrandResolution {
  const { config, provenance, resets } = layersFor(state);
  return { config, provenance, resets, css: generateCSS(config) };
}
