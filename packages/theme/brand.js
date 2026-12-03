/* The persisted brand is a pack plus the eighteen axes a reader may move. The
   axis table below mirrors `axis-spec.js` row for row: one reader per axis, so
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
} from './tokens.js';
import { DEFAULT_AXIS_INPUT } from './defaults.js';
import {
  DEFAULT_TYPE, FONT_ROLES, FONT_VAR_KEYS, isFontFamily, isTypePreset,
  resolveCode, resolveFonts, fontVars,
} from './fonts.js';
import {
  DEFAULT_ICON_KIT, DEFAULT_RADIUS_STYLE, RADIUS_VAR_KEYS, isIconKit, isRadiusScale,
  isRadiusStyle, radiusVars,
} from './kits.js';
import { resolveSizing } from './sizing.js';
import { resolveLayout } from './layout.js';
import { resolveScale, resolveWeights } from './scale.js';
import { resolveElevation } from './elevation.js';
import { resolveStates } from './states.js';
import { DEFAULT_PACK, getThemePack, isThemePack } from './packs/index.js';
import { resolvePackConfig } from './pack.js';

export const BRAND_STORAGE_KEY = 'merlin-brand';
/* Version six renamed `type` to `families`, deleted `rhythm`, and added chroma,
   weights, scale, elevation, and states. Earlier records are not readable as
   this shape, so the version is the only gate. */
export const BRAND_VERSION = 6;
/* The stored record carries the full generated sheet so the pre-paint script
   can restore a non-default pack without recomputing. A record above this cap
   is rejected rather than silently truncated. */
export const BRAND_MAX_BYTES = 65536;
export const BRAND_VAR_KEYS = [...FONT_VAR_KEYS, ...RADIUS_VAR_KEYS];

const isPlain = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/* One warning per broken key per page, not one per island: the four islands
   read the same record and would otherwise repeat the same line four times. */
const warned = new Set();
function warn(message) {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`merlin brand: ${message}`);
}

const isHue = (value) => Number.isFinite(value) && value >= 0 && value <= 360;

/* Reader input is not code: an unknown stored choice degrades to the default
   and is marked for rewrite. The generator still throws on unknown pack input. */
function choice(raw, is, fallback, key) {
  if (raw === undefined) return { value: fallback, migrated: false };
  if (is(raw)) return { value: raw, migrated: false };
  warn(`dropped invalid "${key}"; using the default`);
  return { value: fallback, migrated: true };
}

/* A block either passes its own resolver whole or is dropped whole: a
   half-applied scale is worse than the pack's value. The resolvers take the
   reset marker (`merge.js`), so a stored `null` leaf is a choice and stays. */
function block(key, raw, resolve) {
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
function readFamilies(raw) {
  if (raw === undefined || raw === null) return { value: raw, migrated: false };
  if (!isPlain(raw)) {
    warn('dropped an unknown typeface; using the declared preset');
    return { value: undefined, migrated: true };
  }
  let migrated = false;
  const value = {};
  if (raw.preset === null || isTypePreset(raw.preset)) value.preset = raw.preset;
  else if (raw.preset !== undefined) migrated = true;

  const overrides = {};
  for (const role of FONT_ROLES) {
    const family = raw?.overrides?.[role];
    /* A null keeps its place as the reset marker: that role goes back to the
       preset's own face instead of being pinned to a family. */
    if (family === null) overrides[role] = null;
    else if (family === undefined) continue;
    else if (isFontFamily(family)) overrides[role] = family;
    else migrated = true;
  }
  if (raw?.overrides && Object.keys(raw.overrides).length !== Object.keys(overrides).length) {
    migrated = true;
  }
  if (migrated) warn('dropped an unknown typeface; using the declared preset');
  if (Object.keys(overrides).length) value.overrides = overrides;
  return { value, migrated };
}

/* A pack may declare a custom radius scale, not only a preset. A stored scale
   is validated by the same writer that paints it, so a hand-edited corner
   cannot reach a declaration. */
function readRadius(raw) {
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
/* A stored null is the reset marker (`merge.js`): the reader cleared one role
   and wants the pack's own solve back, so it survives the read untouched. */
function readRoleHues(raw) {
  if (raw === undefined) return { value: undefined, migrated: false };
  /* A whole-block null is the reset marker (`merge.js`): the reader clears the
     block back to the computed floor. Dropping it would pin the pack value and
     could reset an otherwise usable record. */
  if (raw === null) return { value: null, migrated: false };
  if (!isPlain(raw)) {
    warn('dropped invalid "roleHues"; the pack value applies');
    return { value: undefined, migrated: true };
  }
  const value = {};
  let migrated = false;
  for (const [role, hue] of Object.entries(raw)) {
    if (!ROLE_HUE_KEYS.includes(role)) {
      migrated = true;
      continue;
    }
    if (hue === null) value[role] = null;
    else if (isHue(hue)) value[role] = hue;
    else migrated = true;
  }
  if (migrated) warn('dropped an unknown role hue; the rest apply');
  return { value: Object.keys(value).length ? value : undefined, migrated };
}

/* Palette steps are per-key too: a forged step drops, a valid sibling survives,
   and a null step is the reset marker that unpins the pack's colour. */
function readPalette(raw) {
  if (raw === undefined) return { value: undefined, migrated: false };
  /* Whole-block null is the reset marker: see readRoleHues. */
  if (raw === null) return { value: null, migrated: false };
  if (!isPlain(raw)) {
    warn('dropped invalid "palette"; the pack value applies');
    return { value: undefined, migrated: true };
  }
  const value = {};
  let migrated = false;
  for (const [role, steps] of Object.entries(raw)) {
    if (!PALETTE_ROLES.includes(role)) {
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
    const kept = {};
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
        kept[step] = color;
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
function readChroma(raw) {
  if (raw === undefined) return { value: undefined, migrated: false };
  /* Whole-block null is the reset marker: see readRoleHues. */
  if (raw === null) return { value: null, migrated: false };
  if (!isPlain(raw)) {
    warn('dropped invalid "chroma"; the pack value applies');
    return { value: undefined, migrated: true };
  }
  const value = {};
  let migrated = false;
  for (const [role, spend] of Object.entries(raw)) {
    if (!CHROMA_KEYS.includes(role)) migrated = true;
    else if (spend === null) value[role] = null;
    else if (typeof spend === 'number' && Number.isFinite(spend) && spend >= 0 && spend <= 1) value[role] = spend;
    else migrated = true;
  }
  if (migrated) warn('dropped an unusable chroma role; the rest apply');
  return { value: Object.keys(value).length ? value : undefined, migrated };
}

function axisChoice(raw, is, fallback, key) {
  return raw == null ? { value: raw, migrated: false } : choice(raw, is, fallback, key);
}

/* The axis table. Order is the axis-spec order, so a stored record reads like
   the schema. Each reader answers `{ value, migrated }`; `value: undefined`
   means "inherit from the pack". */
const READERS = {
  primaryHue: (raw) => axisChoice(raw, isHue, DEFAULT_THEME.primaryHue, 'primaryHue'),
  accentHue: (raw) => axisChoice(raw, isHue, DEFAULT_THEME.accentHue, 'accentHue'),
  roleHues: readRoleHues,
  chroma: readChroma,
  palette: readPalette,
  action: (raw) => axisChoice(raw, (value) => ACTION_ROLES.includes(value), DEFAULT_AXIS_INPUT.action, 'action'),
  families: readFamilies,
  weights: (raw) => block('weights', raw, resolveWeights),
  scale: (raw) => block('scale', raw, resolveScale),
  iconKit: (raw) => axisChoice(raw, isIconKit, DEFAULT_ICON_KIT, 'iconKit'),
  radius: readRadius,
  sizing: (raw) => block('sizing', raw, resolveSizing),
  layout: (raw) => block('layout', raw, resolveLayout),
  elevation: (raw) => block('elevation', raw, resolveElevation),
  states: (raw) => block('states', raw, resolveStates),
  semantic: (raw) => block('semantic', raw, resolveSemanticOverrides),
  components: (raw) => block('components', raw, resolveComponentOverrides),
  motion: (raw) => block('motion', raw, resolveMotion),
};

export const BRAND_AXES = Object.keys(READERS);

function readAxes(raw) {
  const state = {};
  let migrated = false;
  for (const key of BRAND_AXES) {
    const read = READERS[key](raw[key]);
    if (read.value !== undefined) state[key] = read.value;
    if (read.migrated) migrated = true;
  }
  return { state, migrated };
}

/* The defaults are the readers applied to an empty record: one definition, so
   a new axis cannot be added to the table and forgotten here. */
export const DEFAULT_BRAND = { pack: DEFAULT_PACK, ...readAxes({}).state };

const pick = (source, keys) =>
  Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));

function varsFor(state) {
  const { config } = resolvePackConfig(getThemePack(state.pack), pick(state, ['families', 'radius']));
  return {
    ...fontVars(resolveFonts(config.families), resolveCode(config.families)),
    ...radiusVars(config.radius),
  };
}

/* `raw` is the localStorage string. Unreadable JSON is ignored; a readable
   record with any other version resets to the defaults. Both warn once.

   A record can be valid axis by axis and still not paint: the layers are
   checked together only when they resolve (`pack.js`), so a stored `action`
   that leaves the pack's zero chroma with no fill has no brand to show. Such a
   record resets whole, and `reset` carries the reason so the lab can say it. */
export function readBrand(raw) {
  if (!raw) return null;
  let parsed;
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
  if (parsed.v !== BRAND_VERSION) {
    warn(`ignored a version-${parsed.v} record; only version ${BRAND_VERSION} is read, so the defaults apply`);
    return {
      state: { ...DEFAULT_BRAND },
      migrated: true,
      stale: true,
      reset: `it was written by version ${parsed.v}, and only version ${BRAND_VERSION} is read`,
    };
  }
  const pack = choice(parsed.pack, isThemePack, DEFAULT_PACK, 'pack');
  const { state: axes, migrated } = readAxes(parsed);
  const state = { pack: pack.value, ...axes };
  const reason = unusable(state);
  if (reason) {
    warn(`reset an unusable record; the defaults apply (${reason})`);
    return { state: { ...DEFAULT_BRAND }, migrated: true, stale: true, reset: reason };
  }
  const stale = !isPlain(parsed.vars) || JSON.stringify(parsed.vars) !== JSON.stringify(varsFor(state));
  return { state, migrated: migrated || pack.migrated || stale, stale };
}

/* The one place that asks "can this brand paint?". A throw is the answer, and
   its message is what the reader is told. */
function unusable(state) {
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
export function writeBrand(state, css) {
  const record = {
    v: BRAND_VERSION,
    pack: state.pack ?? DEFAULT_PACK,
    ...pick(state, BRAND_AXES),
    vars: varsFor(state),
    ...(typeof css === 'string' && css ? { css } : {}),
  };
  const json = JSON.stringify(record);
  if (new TextEncoder().encode(json).length > BRAND_MAX_BYTES) {
    throw new Error(`brand record: over ${BRAND_MAX_BYTES} bytes`);
  }
  return json;
}

export function brandVars(state) {
  return varsFor(state);
}

/* The store may write only while its own record is still in storage. Another
   writer (a second tab, a fixture) means the sheet in hand is stale. */
export function shouldPersist(stored, lastWritten) {
  return stored === lastWritten;
}

/* Selecting a pack is a fresh start: its declared own axes become the reader's,
   so a later per-axis tweak has a base. Inherited blocks stay with the pack, so
   the next pack is not pinned by the previous one. */
export function packSelection(id) {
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
function layersFor(state) {
  return resolvePackConfig(getThemePack(state.pack), pick(state, BRAND_AXES));
}

export function toThemeConfig(state) {
  return layersFor(state).config;
}

/* Resolve a brand to everything a writer needs at once: the merged config, the
   sheet for it, and the layer that won each leaf. It touches no DOM, so a
   caller can resolve before it commits and treat a write as one transaction —
   an unusable brand throws here, with nothing to undo. */
export function resolveBrand(state) {
  const { config, provenance, resets } = layersFor(state);
  return { config, provenance, resets, css: generateCSS(config) };
}
