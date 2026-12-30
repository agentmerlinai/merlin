/* One type scale for the whole product. Components read a role name, never a
   rung index or a control-specific size tier: a second tier is how a brand
   ends up half-restyled.

   `REQUIRED_ROLES` is the contract. A missing role is a definition-time error,
   because a component that reads an absent `--font-size-*` paints at the
   browser default and nothing else notices.

   A config may add roles beyond the required set (a 15-step Material scale, a
   fluid editorial scale). Extra roles cost nothing; they are emitted and
   readable, and no component depends on them. */

import { assertBlock, assertResetKeys, splitResets, type Resets } from './merge.ts';

export type WeightName = 'regular' | 'medium' | 'semibold' | 'bold';

export type ScaleRole = {
  size: string;
  leading: string;
  tracking?: string;
  weight?: number;
  fluid?: [string, string];
};

export type ScaleRoles = Record<string, ScaleRole>;

/* A layer states roles, and `null` is the reset marker (`merge.ts`): one rung or
   one field clears back to the floor instead of dropping the whole scale. */
export type ScaleConfig = {
  roles?: Partial<Record<string, Resets<Partial<ScaleRole>> | null>>;
  /* Viewport endpoints the fluid roles interpolate between. */
  range?: [string, string] | null;
};

export type ResolvedScale = { roles: Record<string, ScaleRole>; range: [string, string] };

/* 20rem–90rem (320–1440px at the default root). A fluid role interpolates
   between its two endpoints across this range. */
export const DEFAULT_FLUID_RANGE: [string, string] = Object.freeze(['20rem', '90rem']) as unknown as [string, string];

export const REQUIRED_ROLES = Object.freeze([
  'display', 'title', 'heading', 'body', 'label', 'control', 'meta',
] as const);

/* The UI family. A control paints text in these roles; a prose role (`lede`,
   `body`, the display ladder) carries paragraph leading and must never decide
   a control's box. The lint gate reads this list, not a copy of it. */
export const UI_ROLES: readonly string[] = Object.freeze(['control', 'field', 'label', 'caption', 'meta', 'time']);

/* Sizes are rem so a reader's browser font size still wins. `tracking` is
   omitted on purpose: it derives from the heading family's category, so a
   serif and a grotesque each get the tracking their optics need without a
   config author hand-writing four values per preset. */
export const DEFAULT_SCALE: Readonly<Record<string, ScaleRole>> = Object.freeze({
  display: Object.freeze({ size: '2.4375rem', leading: '1.05', weight: 700, fluid: Object.freeze(['1.875rem', '3rem']) as unknown as [string, string] }),
  title:   Object.freeze({ size: '1.9375rem', leading: '1.15', weight: 600, fluid: Object.freeze(['1.5rem', '2.25rem']) as unknown as [string, string] }),
  heading: Object.freeze({ size: '1.5625rem', leading: '1.25', weight: 600, fluid: Object.freeze(['1.375rem', '1.875rem']) as unknown as [string, string] }),
  /* A card or block title. Page composition picks the rung; the config still
     owns the weight, so a brand whose voice is 500 never paints a bold title. */
  subhead: Object.freeze({ size: '1.25rem',   leading: '1.4',  weight: 600 }),
  lede:    Object.freeze({ size: '1.25rem',   leading: '1.55', weight: 400, fluid: Object.freeze(['1.125rem', '1.375rem']) as unknown as [string, string] }),
  body:    Object.freeze({ size: '1rem',      leading: '1.6',  weight: 400, fluid: Object.freeze(['0.9375rem', '1.0625rem']) as unknown as [string, string] }),
  /* Dense document prose: a docs table note or a reference line. Same voice as
     body, one rung down; a page that needs it reads this role, never a
     hand-written 14px. */
  prose:   Object.freeze({ size: '0.875rem',  leading: '1.6',  weight: 400 }),
  /* A code block reads in lines, so it keeps its face's open leading. Inline
     code stays on the control rung. */
  'code-block': Object.freeze({ size: '0.8125rem', leading: '1.8', weight: 400 }),
  control: Object.freeze({ size: '0.8125rem', leading: '1.4',  weight: 600 }),
  /* A field value is a control-sized line that is read, not pressed, so it
     keeps the regular weight a button does not. */
  field:   Object.freeze({ size: '0.8125rem', leading: '1.4',  weight: 400 }),
  label:   Object.freeze({ size: '0.8rem',    leading: '1.45', weight: 600 }),
  /* Small caps and micro labels need air. Zero tracking on an 11px uppercase
     eyebrow is the defect this value closes. */
  caption: Object.freeze({ size: '0.6875rem', leading: '1.4',  weight: 500, tracking: '0.04em' }),
  meta:    Object.freeze({ size: '0.64rem',   leading: '1.35', weight: 500, tracking: '0.04em' }),
  /* Regular-weight code-voice readout: digits align in columns without the
     600 weight of a copyable literal. */
  time:    Object.freeze({ size: '0.75rem',   leading: '1.4',  weight: 400 }),
});

export const SCALE_FIELDS = ['size', 'leading', 'tracking', 'weight', 'fluid'] as const;
const ROLE_NAME = /^[a-z][a-z0-9-]{0,31}$/;

const LENGTH = /^(?:\d*\.?\d+(?:px|rem|em|ch|vw|vh|vmin|vmax|%|pt)|clamp\([^;{}]+\))$/;
const FLUID_LENGTH = /^\d*\.?\d+(?:px|rem)$/;
const LEADING = /^\d+(?:\.\d+)?$/;
const TRACKING = /^(?:0|-?\d*\.?\d+(?:em|rem|px|%))$/;

const toPx = (value: string): number => parseFloat(value) * (value.endsWith('rem') ? 16 : 1);

function assertFluid(label: string, value: unknown): void {
  if (!Array.isArray(value) || value.length !== 2 || value.some((v) => typeof v !== 'string' || !FLUID_LENGTH.test(v))) {
    throw new Error(`${label}.fluid: expected [min, max] rem or px lengths`);
  }
  if (!(toPx(value[0] as string) < toPx(value[1] as string))) {
    throw new Error(`${label}.fluid: min must be below max`);
  }
}

function assertRange(value: unknown): [string, string] {
  if (!Array.isArray(value) || value.length !== 2 || value.some((v) => typeof v !== 'string' || !FLUID_LENGTH.test(v))) {
    throw new Error('scale.range: expected [min, max] rem or px lengths');
  }
  if (!(toPx(value[0] as string) < toPx(value[1] as string))) {
    throw new Error('scale.range: min must be below max');
  }
  return [value[0] as string, value[1] as string];
}

/* Optical tracking. A serif needs less negative tracking than a grotesque at
   the same size; this is the only place that knowledge lives. */
export function derivedTracking(category: string, role: string): string {
  const displayish = role === 'display' || role === 'title' || role === 'heading';
  if (!displayish) return '0';
  return category === 'serif' ? '-0.012em' : '-0.03em';
}

/* A role states its fields, and the reset marker (`null`) on one field asks for
   the floor's value there. A role the floor does not state still owes `size` and
   `leading`, because a rung with no size paints at the browser default and
   nothing else notices. */
function assertRole(name: string, role: unknown, floor: Partial<ScaleRole> = {}): ScaleRole {
  if (!ROLE_NAME.test(name)) throw new Error(`scale: invalid role name "${name}"`);
  if (role === null || typeof role !== 'object' || Array.isArray(role)) {
    throw new Error(`scale.${name}: an object is required`);
  }
  const { concrete, reset } = splitResets(role);
  assertResetKeys(`scale.${name}`, 'field', SCALE_FIELDS, reset);
  const stated: Record<string, unknown> = { ...floor, ...concrete };
  for (const field of Object.keys(stated)) {
    if (!(SCALE_FIELDS as readonly string[]).includes(field)) throw new Error(`scale.${name}: unknown field "${field}"`);
  }
  if (!LENGTH.test(String(stated['size']))) throw new Error(`scale.${name}.size: not a CSS length`);
  if (!LEADING.test(String(stated['leading']))) throw new Error(`scale.${name}.leading: not a line-height number`);
  const tracking = stated['tracking'];
  if (tracking !== undefined && (typeof tracking !== 'string' || !TRACKING.test(tracking))) {
    throw new Error(`scale.${name}.tracking: not a letter-spacing value`);
  }
  if (stated['weight'] !== undefined
    && (!Number.isInteger(stated['weight']) || (stated['weight'] as number) < 100 || (stated['weight'] as number) > 900)) {
    throw new Error(`scale.${name}.weight: expected an integer 100–900`);
  }
  if (stated['fluid'] !== undefined) assertFluid(`scale.${name}`, stated['fluid']);
  return stated as ScaleRole;
}

export function resolveScale(overrides?: Resets<ScaleConfig>): ResolvedScale {
  const stated = overrides ?? {};
  assertBlock('scale', stated);
  const { concrete, reset } = splitResets(stated);
  assertResetKeys('scale', 'key', ['roles', 'range'], reset);
  for (const key of Object.keys(concrete)) {
    if (key !== 'roles' && key !== 'range') throw new Error(`scale: unknown key "${key}"`);
  }
  /* A reset role name is legal whether or not the floor knows it: clearing a
     role a theme added is how an override removes it. */
  const { concrete: declared, reset: resetRoles } = splitResets(concrete['roles']);
  assertResetKeys('scale', 'role', (name) => ROLE_NAME.test(name), resetRoles);
  const roles: Record<string, unknown> = { ...DEFAULT_SCALE, ...declared };
  for (const [name, role] of Object.entries(roles)) {
    roles[name] = assertRole(name, role, DEFAULT_SCALE[name] ?? {});
  }
  const missing = REQUIRED_ROLES.filter((name) => !(name in roles));
  if (missing.length > 0) throw new Error(`scale: missing required role(s) ${missing.join(', ')}`);
  const range = concrete['range'] === undefined ? [...DEFAULT_FLUID_RANGE] as [string, string] : assertRange(concrete['range']);
  return { roles: roles as Record<string, ScaleRole>, range };
}

const trim = (value: number): string => String(Number(value.toFixed(4)));

/* The bounded fluid curve: the preferred term carries a rem intercept so
   browser zoom and user font size still scale the text (WCAG 1.4.4). */
function fluidPreferred(min: string, max: string, range: [string, string]): string {
  const minPx = toPx(min);
  const maxPx = toPx(max);
  const vMin = toPx(range[0]);
  const vMax = toPx(range[1]);
  if (!(vMax > vMin)) throw new Error('scale.range: max must be above min');
  const slope = (maxPx - minPx) / (vMax - vMin);
  const interceptPx = minPx - slope * vMin;
  return `calc(${trim(interceptPx / 16)}rem + ${trim(slope * 100)}vw)`;
}

/* One multiplier moves every size the brand chose. A fluid role keeps its
   bounded clamp and scales both ends. */
function sizeExpr(role: ScaleRole, range: [string, string]): string {
  const base = role.fluid
    ? `clamp(${role.fluid[0]}, ${fluidPreferred(role.fluid[0], role.fluid[1], range)}, ${role.fluid[1]})`
    : role.size;
  return `calc(${base} * var(--type-density, 1))`;
}

export function scaleVars(scale: ResolvedScale, headingCategory = 'sans'): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, role] of Object.entries(scale.roles)) {
    const size = sizeExpr(role, scale.range);
    vars[`--font-size-${name}`] = size;
    vars[`--font-leading-${name}`] = role.leading;
    /* Size and leading are one decision, so they travel as one value. A
       component that reads this pair cannot keep a size and lose its leading
       to inheritance; the `font` shorthand carries both in one declaration. */
    vars[`--font-metrics-${name}`] = `${size}/${role.leading}`;
    vars[`--font-tracking-${name}`] = role.tracking ?? derivedTracking(headingCategory, name);
    vars[`--font-weight-${name}`] = String(role.weight ?? 400);
  }
  return vars;
}

/* Weights are named by intent, not by number: a config may set 450 for `medium`
   and every component that reads it follows. */
export const DEFAULT_WEIGHTS: Readonly<Record<WeightName, number>> = Object.freeze({
  regular: 400, medium: 500, semibold: 600, bold: 700,
});
export const WEIGHT_KEYS: WeightName[] = Object.keys(DEFAULT_WEIGHTS) as WeightName[];

function isWeightName(key: string): key is WeightName {
  return (WEIGHT_KEYS as string[]).includes(key);
}

export function resolveWeights(
  overrides: Resets<Partial<Record<WeightName, number>>> = {},
): Record<WeightName, number> {
  assertBlock('weights', overrides);
  const { concrete, reset } = splitResets(overrides);
  assertResetKeys('weights', 'key', WEIGHT_KEYS, reset);
  const weights: Record<string, unknown> = { ...DEFAULT_WEIGHTS, ...concrete };
  for (const key of Object.keys(weights)) {
    if (!isWeightName(key)) throw new Error(`weights: unknown key "${key}"`);
    const value = weights[key];
    if (!Number.isInteger(value) || (value as number) < 100 || (value as number) > 900) {
      throw new Error(`weights.${key}: expected an integer 100–900`);
    }
  }
  return weights as Record<WeightName, number>;
}

export function weightVars(weights: Record<WeightName, number>): Record<string, string> {
  return Object.fromEntries(Object.entries(weights).map(([key, value]) => [`--weight-${key}`, String(value)]));
}
