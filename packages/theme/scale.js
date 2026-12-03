/* One type scale for the whole product. Components read a role name, never a
   rung index or a control-specific size tier: a second tier is how a brand
   ends up half-restyled.

   `REQUIRED_ROLES` is the contract. A missing role is a definition-time error,
   because a component that reads an absent `--font-size-*` paints at the
   browser default and nothing else notices.

   A pack may add roles beyond the required set (a 15-step Material scale, a
   fluid editorial scale). Extra roles cost nothing; they are emitted and
   readable, and no component depends on them. */

import { assertBlock, assertResetKeys, splitResets } from './merge.js';

export const REQUIRED_ROLES = Object.freeze([
  'display', 'title', 'heading', 'body', 'label', 'control', 'meta',
]);

/* The UI family. A control paints text in these roles; a prose role (`lede`,
   `body`, the display ladder) carries paragraph leading and must never decide
   a control's box. The lint gate reads this list, not a copy of it. */
export const UI_ROLES = Object.freeze(['control', 'label', 'caption', 'meta']);

/* Sizes are rem so a reader's browser font size still wins. `tracking` is
   omitted on purpose: it derives from the heading family's category, so a
   serif and a grotesque each get the tracking their optics need without a
   pack author hand-writing four values per preset. */
export const DEFAULT_SCALE = Object.freeze({
  display: Object.freeze({ size: '2.4375rem', leading: '1.05', weight: 700 }),
  title:   Object.freeze({ size: '1.9375rem', leading: '1.15', weight: 600 }),
  heading: Object.freeze({ size: '1.5625rem', leading: '1.25', weight: 600 }),
  /* A card or block title. Page composition picks the rung; the pack still
     owns the weight, so a brand whose voice is 500 never paints a bold title. */
  subhead: Object.freeze({ size: '1.25rem',   leading: '1.4',  weight: 500 }),
  lede:    Object.freeze({ size: '1.25rem',   leading: '1.55', weight: 400 }),
  body:    Object.freeze({ size: '1rem',      leading: '1.6',  weight: 400 }),
  control: Object.freeze({ size: '0.8125rem', leading: '1.4',  weight: 500 }),
  label:   Object.freeze({ size: '0.8rem',    leading: '1.45', weight: 500 }),
  caption: Object.freeze({ size: '0.6875rem', leading: '1.4',  weight: 500 }),
  meta:    Object.freeze({ size: '0.64rem',   leading: '1.35', weight: 500 }),
});

export const SCALE_FIELDS = ['size', 'leading', 'tracking', 'weight', 'fluid'];
const ROLE_NAME = /^[a-z][a-z0-9-]{0,31}$/;

const LENGTH = /^(?:\d*\.?\d+(?:px|rem|em|ch|vw|vh|vmin|vmax|%|pt)|clamp\([^;{}]+\))$/;
const LEADING = /^\d+(?:\.\d+)?$/;
const TRACKING = /^(?:0|-?\d*\.?\d+(?:em|rem|px|%))$/;

/* Optical tracking. A serif needs less negative tracking than a grotesque at
   the same size; this is the only place that knowledge lives. */
export function derivedTracking(category, role) {
  const displayish = role === 'display' || role === 'title' || role === 'heading';
  if (!displayish) return '0';
  return category === 'serif' ? '-0.012em' : '-0.03em';
}

/* A role states its fields, and the reset marker (`null`) on one field asks for
   the floor's value there. A role the floor does not state still owes `size` and
   `leading`, because a rung with no size paints at the browser default and
   nothing else notices. */
function assertRole(name, role, floor = {}) {
  if (!ROLE_NAME.test(name)) throw new Error(`scale: invalid role name "${name}"`);
  if (role === null || typeof role !== 'object' || Array.isArray(role)) {
    throw new Error(`scale.${name}: an object is required`);
  }
  const { concrete, reset } = splitResets(role);
  assertResetKeys(`scale.${name}`, 'field', SCALE_FIELDS, reset);
  const stated = { ...floor, ...concrete };
  for (const field of Object.keys(stated)) {
    if (!SCALE_FIELDS.includes(field)) throw new Error(`scale.${name}: unknown field "${field}"`);
  }
  if (!LENGTH.test(String(stated.size))) throw new Error(`scale.${name}.size: not a CSS length`);
  if (!LEADING.test(String(stated.leading))) throw new Error(`scale.${name}.leading: not a line-height number`);
  if (stated.tracking !== undefined && !TRACKING.test(String(stated.tracking))) {
    throw new Error(`scale.${name}.tracking: not a letter-spacing value`);
  }
  if (stated.weight !== undefined
    && (!Number.isInteger(stated.weight) || stated.weight < 100 || stated.weight > 900)) {
    throw new Error(`scale.${name}.weight: expected an integer 100–900`);
  }
  if (stated.fluid !== undefined
    && (!Array.isArray(stated.fluid) || stated.fluid.length !== 2
      || stated.fluid.some((v) => !LENGTH.test(String(v))))) {
    throw new Error(`scale.${name}.fluid: expected [min, max] lengths`);
  }
  return stated;
}

export function resolveScale(overrides) {
  const stated = overrides ?? {};
  assertBlock('scale', stated);
  for (const key of Object.keys(stated)) {
    if (key !== 'roles') throw new Error(`scale: unknown key "${key}"`);
  }
  /* A reset role name is legal whether or not the floor knows it: clearing a
     role a pack added is how a reader removes it. */
  const { concrete: declared, reset } = splitResets(stated.roles);
  assertResetKeys('scale', 'role', (name) => ROLE_NAME.test(name), reset);
  const roles = { ...DEFAULT_SCALE, ...declared };
  for (const [name, role] of Object.entries(roles)) roles[name] = assertRole(name, role, DEFAULT_SCALE[name]);
  const missing = REQUIRED_ROLES.filter((name) => !(name in roles));
  if (missing.length > 0) throw new Error(`scale: missing required role(s) ${missing.join(', ')}`);
  return { roles };
}

/* One multiplier moves every size the brand chose. A fluid role keeps its
   clamp and scales both ends. */
function sizeExpr(role) {
  const base = role.fluid ? `clamp(${role.fluid[0]}, ${role.size}, ${role.fluid[1]})` : role.size;
  return `calc(${base} * var(--type-density, 1))`;
}

export function scaleVars(scale, headingCategory = 'sans') {
  const vars = {};
  for (const [name, role] of Object.entries(scale.roles)) {
    const size = sizeExpr(role);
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

/* Weights are named by intent, not by number: a pack may set 450 for `medium`
   and every component that reads it follows. */
export const DEFAULT_WEIGHTS = Object.freeze({ regular: 400, medium: 500, semibold: 600, bold: 700 });
export const WEIGHT_KEYS = Object.keys(DEFAULT_WEIGHTS);

export function resolveWeights(overrides = {}) {
  assertBlock('weights', overrides);
  const { concrete, reset } = splitResets(overrides);
  assertResetKeys('weights', 'key', WEIGHT_KEYS, reset);
  const weights = { ...DEFAULT_WEIGHTS, ...concrete };
  for (const key of Object.keys(weights)) {
    if (!WEIGHT_KEYS.includes(key)) throw new Error(`weights: unknown key "${key}"`);
    if (!Number.isInteger(weights[key]) || weights[key] < 100 || weights[key] > 900) {
      throw new Error(`weights.${key}: expected an integer 100–900`);
    }
  }
  return weights;
}

export function weightVars(weights) {
  return Object.fromEntries(Object.entries(weights).map(([key, value]) => [`--weight-${key}`, String(value)]));
}
