/* Theme packs are named, validated bundles of theme axes. A pack is data, not
   code: it declares the same partial config a caller may pass to computeTheme,
   and the provider boundary resolves it with the fixed layer order
   computed < pack < user. Components never import a pack, so a second pack
   swaps every token without touching `@merlin/ui`.

   `applyOverrides` is the one writer for explicit per-token overrides. It is
   deliberately strict: stored input is not trusted, and an unknown property or
   a value that could escape the declaration is dropped, not applied.

   A `null` leaf in a pack or a reader layer is the reset marker the merge
   applies (`merge.js`): it clears one nested value back to the computed floor
   instead of dropping the whole block. Every axis validator reads that marker,
   so a pack can state `{ chroma: { accent: null } }` and keep its other fills. */

import {
  PALETTE_ROLES, PALETTE_STEPS, ROLE_HUE_KEYS, ACTION_ROLES, assertColorValue,
  resolveChroma, resolveComponentOverrides, resolveMotion,
  resolveSemanticOverrides,
} from './tokens.js';
import { DEFAULT_AXIS_INPUT } from './defaults.js';
import { resolveCode, resolveFonts } from './fonts.js';
import { isIconKit, radiusVars } from './kits.js';
import { resolveSizing } from './sizing.js';
import { resolveLayout } from './layout.js';
import { resolveScale, resolveWeights } from './scale.js';
import { resolveElevation } from './elevation.js';
import { resolveStates } from './states.js';
import { assertResetKeys, mergeLayers, splitResets } from './merge.js';

const PACK_ID = /^[a-z][a-z0-9-]{1,23}$/;
export const PACK_AXES = [
  'primaryHue', 'accentHue', 'roleHues', 'chroma', 'palette', 'action',
  'families', 'weights', 'scale', 'iconKit', 'radius', 'sizing', 'layout',
  'elevation', 'states', 'semantic', 'components', 'motion',
];

/* The computed floor. A null anywhere above it resets to these values, so an
   override never silently keeps a pack value it meant to clear. */
const FLOOR = DEFAULT_AXIS_INPUT;

const isPlain = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function assertHue(key, value) {
  if (!Number.isFinite(value) || value < 0 || value > 360) {
    throw new Error(`${key}: not a hue angle`);
  }
}

function assertRoleHues(roleHues) {
  if (!isPlain(roleHues)) throw new Error('roleHues: an object is required');
  const { concrete, reset } = splitResets(roleHues);
  assertResetKeys('roleHues', 'role', ROLE_HUE_KEYS, reset);
  for (const [role, hue] of Object.entries(concrete)) {
    if (!ROLE_HUE_KEYS.includes(role)) throw new Error(`roleHues: unknown role "${role}"`);
    assertHue(`roleHues.${role}`, hue);
  }
}

function assertPalette(palette) {
  if (!isPlain(palette)) throw new Error('palette: an object is required');
  const { concrete: roles, reset: resetRoles } = splitResets(palette);
  assertResetKeys('palette', 'role', PALETTE_ROLES, resetRoles);
  for (const [role, steps] of Object.entries(roles)) {
    if (!PALETTE_ROLES.includes(role)) throw new Error(`palette: unknown role "${role}"`);
    if (!isPlain(steps)) throw new Error(`palette.${role}: an object is required`);
    const { concrete, reset } = splitResets(steps);
    assertResetKeys(`palette.${role}`, 'step', PALETTE_STEPS, reset);
    for (const [step, value] of Object.entries(concrete)) {
      if (!PALETTE_STEPS.includes(step)) throw new Error(`palette.${role}: unknown step "${step}"`);
      assertColorValue(role, step, value);
    }
  }
}

/* Every branch delegates to the owning resolver, so a pack cannot invent a
   value the generator would reject later. A null means "reset" and is legal. */
function assertAxisValues(config) {
  for (const key of ['primaryHue', 'accentHue']) {
    if (config[key] != null) assertHue(key, config[key]);
  }
  if (config.roleHues != null) assertRoleHues(config.roleHues);
  if (config.chroma != null) resolveChroma(config.chroma);
  if (config.palette != null) assertPalette(config.palette);
  if (config.action != null && !ACTION_ROLES.includes(config.action)) {
    throw new Error(`action: unknown role "${config.action}"`);
  }
  if (config.families != null) {
    resolveFonts(config.families);
    resolveCode(config.families);
  }
  if (config.weights != null) resolveWeights(config.weights);
  if (config.scale != null) resolveScale(config.scale);
  if (config.iconKit != null && !isIconKit(config.iconKit)) {
    throw new Error(`iconKit: unknown kit "${config.iconKit}"`);
  }
  if (config.radius != null) radiusVars(config.radius);
  if (config.sizing != null) resolveSizing(config.sizing);
  if (config.layout != null) resolveLayout(config.layout);
  if (config.elevation != null) resolveElevation(config.elevation);
  if (config.states != null) resolveStates(config.states);
  if (config.semantic != null) resolveSemanticOverrides(config.semantic);
  if (config.components != null) resolveComponentOverrides(config.components);
  if (config.motion != null) resolveMotion(config.motion);
}

function assertConfig(config, owner) {
  if (!isPlain(config)) throw new Error(`${owner}: a config object is required`);
  for (const key of Object.keys(config)) {
    if (!PACK_AXES.includes(key)) throw new Error(`${owner}: unknown axis "${key}"`);
  }
  assertAxisValues(config);
}

/* An achromatic role has no hue to spend: the CTA solve would invent a
   mid-grey, and a grey action reads as disabled. A pack must route its action
   through a role that carries a fill, or pin that role's CTA itself. */
function assertActionDeclaration(config, owner) {
  const action = config.action ?? DEFAULT_AXIS_INPUT.action;
  const chroma = resolveChroma(config.chroma ?? {});
  if (chroma[action] !== 0) return;
  const steps = config.palette?.[action] ?? {};
  if ('cta' in steps || 'cta-light' in steps || 'cta-dark' in steps) return;
  throw new Error(
    `${owner}: action "${action}" has zero chroma and no declared CTA; ` +
    `declare action "primary" or palette.${action}.cta`,
  );
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export function defineThemePack({ id, label, config = {} } = {}) {
  if (typeof id !== 'string' || !PACK_ID.test(id)) {
    throw new Error(`theme pack id: invalid "${id}"`);
  }
  if (typeof label !== 'string' || label.trim() === '') {
    throw new Error(`theme pack ${id}: label required`);
  }
  assertConfig(config, `pack ${id}`);
  assertActionDeclaration(config, `pack ${id}`);
  return Object.freeze({ id, label: label.trim(), config: deepFreeze(config) });
}

/* JSON is the untrusted wire form of the same data: a stored pack arrives as a
   string, so parse first and hand the object to the one validator. A malformed
   payload fails here, never at render. */
export function defineThemePackFromJson(value) {
  if (typeof value !== 'string') return defineThemePack(value);
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('theme pack JSON: invalid');
  }
  if (parsed === null || typeof parsed !== 'object') {
    throw new Error('theme pack JSON: an object is required');
  }
  return defineThemePack(parsed);
}

/* Resolve a pack with the reader's overrides. The result is a full config plus
   provenance for every leaf, so a lab can name the layer that won. */
export function resolvePackConfig(pack, overrides = {}) {
  assertConfig(pack?.config, 'pack');
  assertConfig(overrides, 'overrides');
  const merged = mergeLayers([
    { source: 'computed', config: FLOOR },
    { source: 'pack', config: pack.config },
    { source: 'user', config: overrides },
  ]);
  /* Each layer validates alone, but only the merged config paints: a
     cross-field pair split across the layers (a breakpoint the pack added and
     the reader cleared while the pack's stackBelow still names it), or a null
     reset that un-states a pack-added optional leaf, is invisible until they
     meet. A merged config no resolver accepts never reaches the sheet. */
  assertAxisValues(merged.config);
  assertActionDeclaration(merged.config, `pack ${pack?.id ?? '?'}`);
  return merged;
}

/* A pack is already the shape computeTheme reads: no normalizer, no second
   vocabulary. `families` carries preset + per-role overrides straight through. */

const PROPERTY = /^--[a-z][a-z0-9-]*$/;
const UNSAFE_VALUE = /[;{}<>!]|url\s*\(/i;

export function applyOverrides(root, overrides = {}) {
  if (!root?.style?.setProperty) throw new Error('applyOverrides: a root element is required');
  const applied = [];
  for (const [property, value] of Object.entries(overrides)) {
    if (!PROPERTY.test(property) || typeof value !== 'string') continue;
    if (value.trim() === '' || UNSAFE_VALUE.test(value)) continue;
    root.style.setProperty(property, value);
    applied.push(property);
  }
  return applied;
}
