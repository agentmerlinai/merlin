/* Theme packs are named, validated bundles of theme axes. A pack is data, not
   code: it declares the same partial config a caller may pass to computeTheme,
   and the provider boundary resolves it with the fixed layer order
   computed < pack < user. Components never import a pack, so a second pack
   swaps every token without touching `@merlin/ui`.

   `applyOverrides` is the one writer for explicit per-token overrides. It is
   deliberately strict: stored input is not trusted, and an unknown property or
   a value that could escape the declaration is dropped, not applied.

   A `null` leaf in a pack or a reader layer is the reset marker the merge
   applies (`merge.ts`): it clears one nested value back to the computed floor
   instead of dropping the whole block. Every axis validator reads that marker,
   so a pack can state `{ chroma: { accent: null } }` and keep its other fills. */

import {
  PALETTE_ROLES, PALETTE_STEPS, ROLE_HUE_KEYS, ACTION_ROLES, assertColorValue,
  resolveChroma, resolveComponentOverrides, resolveMotion,
  resolveSemanticOverrides,
} from './tokens.ts';
import type { ActionRole, ResolvedThemeConfig, ThemeInput } from './tokens.ts';
import { DEFAULT_AXIS_INPUT } from './defaults.ts';
import { resolveCode, resolveFonts, familySlope, DEFAULT_TYPE, TYPE_PRESETS } from './fonts.ts';
import type { TypeInput, TypePreset } from './fonts.ts';
import { typeLaw } from './typography.ts';
import { isIconKit, radiusVars } from './kits.ts';
import { resolveSizing } from './sizing.ts';
import { resolveLayout } from './layout.ts';
import { resolveMeasure } from './measure.ts';
import { resolveScale, resolveWeights } from './scale.ts';
import { resolveElevation } from './elevation.ts';
import { resolveStates } from './states.ts';
import { assertResetKeys, mergeLayers, splitResets } from './merge.ts';

/* A pack states the same axes a caller may pass, and may carry the reset marker
   on any leaf (`merge.ts`): `{ chroma: { accent: null } }` clears one fill
   rather than the whole block. */
export type ThemePackConfig = ThemeInput;

export type ThemePack = {
  id: string;
  label: string;
  config: ThemePackConfig;
};

export type ThemePackDefinition = {
  id: string;
  label: string;
  config?: ThemePackConfig;
};

export type OverrideRoot = {
  style: { setProperty(name: string, value: string): void };
};

const PACK_ID = /^[a-z][a-z0-9-]{1,23}$/;
export const PACK_AXES: string[] = [
  'primaryHue', 'accentHue', 'roleHues', 'chroma', 'palette', 'action',
  'families', 'weights', 'scale', 'iconKit', 'radius', 'sizing', 'layout', 'measure',
  'elevation', 'states', 'semantic', 'components', 'motion',
];

/* The computed floor. A null anywhere above it resets to these values, so an
   override never silently keeps a pack value it meant to clear. */
const FLOOR = DEFAULT_AXIS_INPUT;

const isPlain = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function assertHue(key: string, value: unknown): void {
  if (!Number.isFinite(value) || (value as number) < 0 || (value as number) > 360) {
    throw new Error(`${key}: not a hue angle`);
  }
}

function assertRoleHues(roleHues: unknown): void {
  if (!isPlain(roleHues)) throw new Error('roleHues: an object is required');
  const { concrete, reset } = splitResets(roleHues);
  assertResetKeys('roleHues', 'role', ROLE_HUE_KEYS, reset);
  for (const [role, hue] of Object.entries(concrete)) {
    if (!(ROLE_HUE_KEYS as string[]).includes(role)) throw new Error(`roleHues: unknown role "${role}"`);
    assertHue(`roleHues.${role}`, hue);
  }
}

function assertPalette(palette: unknown): void {
  if (!isPlain(palette)) throw new Error('palette: an object is required');
  const { concrete: roles, reset: resetRoles } = splitResets(palette);
  assertResetKeys('palette', 'role', PALETTE_ROLES, resetRoles);
  for (const [role, steps] of Object.entries(roles)) {
    if (!(PALETTE_ROLES as string[]).includes(role)) throw new Error(`palette: unknown role "${role}"`);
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
function assertAxisValues(config: Record<string, unknown>): void {
  for (const key of ['primaryHue', 'accentHue']) {
    const value = config[key];
    if (value != null) assertHue(key, value);
  }
  if (config['roleHues'] != null) assertRoleHues(config['roleHues']);
  if (config['chroma'] != null) resolveChroma(config['chroma']);
  if (config['palette'] != null) assertPalette(config['palette']);
  const action = config['action'];
  if (action != null) {
    if (typeof action !== 'string') throw new Error(`action: expected a role, got ${typeof action}`);
    if (!(ACTION_ROLES as string[]).includes(action)) throw new Error(`action: unknown role "${action}"`);
  }
  const families = config['families'];
  if (families != null) {
    resolveFonts(families);
    resolveCode(families);
  }
  if (config['weights'] != null) resolveWeights(config['weights']);
  if (config['scale'] != null) resolveScale(config['scale']);
  /* A reader or pack may move a family or a rung; the type law still holds.
     Validate both together, because a valid face with the wrong posture is a
     body copy in the wrong voice. */
  if (families != null || config['scale'] != null) {
    const fonts = resolveFonts(families ?? DEFAULT_AXIS_INPUT.families);
    const scale = resolveScale(config['scale'] ?? {});
    const preset = (TYPE_PRESETS as Record<string, TypePreset>)[
      (families as TypeInput | undefined)?.preset ?? DEFAULT_TYPE.preset
    ];
    if (!preset) throw new Error(`Unknown type preset "${String((families as TypeInput | undefined)?.preset)}"`);
    const problems = typeLaw({ posture: preset.posture, fonts, scale, slopeOf: familySlope });
    if (problems.length > 0) throw new Error(`type: ${problems[0]}`);
  }
  if (config['iconKit'] != null && !isIconKit(config['iconKit'])) {
    throw new Error(`iconKit: unknown kit "${typeof config['iconKit'] === 'string' ? config['iconKit'] : JSON.stringify(config['iconKit'])}"`);
  }
  if (config['radius'] != null) radiusVars(config['radius']);
  if (config['sizing'] != null) resolveSizing(config['sizing']);
  if (config['layout'] != null) resolveLayout(config['layout']);
  if (config['measure'] != null) resolveMeasure(config['measure']);
  if (config['elevation'] != null) resolveElevation(config['elevation']);
  if (config['states'] != null) resolveStates(config['states']);
  if (config['semantic'] != null) resolveSemanticOverrides(config['semantic']);
  if (config['components'] != null) resolveComponentOverrides(config['components']);
  if (config['motion'] != null) resolveMotion(config['motion']);
}

function assertConfig(config: unknown, owner: string): asserts config is Record<string, unknown> {
  if (!isPlain(config)) throw new Error(`${owner}: a config object is required`);
  for (const key of Object.keys(config)) {
    if (!PACK_AXES.includes(key)) throw new Error(`${owner}: unknown axis "${key}"`);
  }
  assertAxisValues(config);
}

/* An achromatic role has no hue to spend: the CTA solve would invent a
   mid-grey, and a grey action reads as disabled. A pack must route its action
   through a role that carries a fill, or pin that role's CTA itself. */
function assertActionDeclaration(config: ThemePackConfig, owner: string): void {
  const action: ActionRole = config.action ?? DEFAULT_AXIS_INPUT.action;
  const chroma = resolveChroma(config.chroma ?? {});
  if (chroma[action] !== 0) return;
  const steps = config.palette?.[action] ?? {};
  if ('cta' in steps || 'cta-light' in steps || 'cta-dark' in steps) return;
  throw new Error(
    `${owner}: action "${action}" has zero chroma and no declared CTA; ` +
    `declare action "primary" or palette.${action}.cta`,
  );
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

export function defineThemePack({ id, label, config = {} }: ThemePackDefinition): ThemePack {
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
export function defineThemePackFromJson(value: string | ThemePackDefinition): ThemePack {
  if (typeof value !== 'string') return defineThemePack(value);
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('theme pack JSON: invalid');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('theme pack JSON: an object is required');
  }
  return defineThemePack(parsed as ThemePackDefinition);
}

/* Resolve a pack with the reader's overrides. The result is a full config plus
   provenance for every leaf, so a lab can name the layer that won. */
export function resolvePackConfig(
  pack: ThemePack,
  overrides: ThemePackConfig = {},
): {
  /* The merged layers hold concrete values only: a reset resolves against the
     computed floor before it reaches a caller. */
  config: ResolvedThemeConfig;
  provenance: Record<string, { source: string; path?: string }>;
  resets: Array<{ path: string; source: string }>;
} {
  assertConfig(pack.config, 'pack');
  assertConfig(overrides, 'overrides');
  const merged = mergeLayers<ThemePackConfig>([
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
  assertActionDeclaration(merged.config, `pack ${pack.id}`);
  return {
    ...merged,
    config: merged.config as ResolvedThemeConfig,
  };
}

/* A pack is already the shape computeTheme reads: no normalizer, no second
   vocabulary. `families` carries preset + per-role overrides straight through. */

const PROPERTY = /^--[a-z][a-z0-9-]*$/;
const UNSAFE_VALUE = /[;{}<>!]|url\s*\(/i;

export function applyOverrides(
  root: OverrideRoot | null | undefined,
  overrides: Record<string, string | null> = {},
): string[] {
  if (!root?.style.setProperty) throw new Error('applyOverrides: a root element is required');
  const applied: string[] = [];
  for (const [property, value] of Object.entries(overrides)) {
    if (!PROPERTY.test(property) || typeof value !== 'string') continue;
    if (value.trim() === '' || UNSAFE_VALUE.test(value)) continue;
    root.style.setProperty(property, value);
    applied.push(property);
  }
  return applied;
}
