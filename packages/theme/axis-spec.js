/* One registry for the theme axes. The schema, the generated agent contract,
   the reference page, and the docs gate read this list, so an axis cannot be
   described in one place and accepted in another.

   The runtime validators live in `pack.js` and its owning registry; the
   `validator` field names the function that enforces the row. The default is
   always a valid input: `defaults.js` is the one floor. */

import {
  PALETTE_ROLES, PALETTE_STEPS, ROLE_HUE_KEYS, CHROMA_KEYS,
  semanticTokenKeys, componentTokenKeys,
} from './tokens.js';
import { DEFAULT_AXIS_INPUT } from './defaults.js';
import { DENSITY_RANGE } from './axes.js';
import { FONT_FAMILIES, FONT_ROLES, TYPE_PRESETS } from './fonts.js';
import { ICON_KIT_KEYS, RADIUS_KEYS, RADIUS_STYLES } from './kits.js';
import { SIZING_KEYS } from './sizing.js';
import { BREAKPOINT_LENGTH, LAYOUT_KEYS } from './layout.js';
import { REQUIRED_ROLES, WEIGHT_KEYS } from './scale.js';
import { REQUIRED_LEVELS } from './elevation.js';
import { STATE_KEYS } from './states.js';

const families = Object.keys(FONT_FAMILIES).sort();

/* The reset marker. A layer may clear one leaf, or a whole block, back to the
   computed floor instead of restating it (`merge.js`), and every resolver and
   validator accepts that. The published contract says the same: one wrapper here
   keeps the schema and the runtime from describing two shapes. */
const cleared = (schema) => schema.type === 'null'
  || (Array.isArray(schema.type) && schema.type.includes('null'))
  || (Array.isArray(schema.enum) && schema.enum.includes(null))
  || schema.anyOf?.some(cleared);

const reset = (schema) => {
  if (cleared(schema)) return schema;
  if (schema.enum) return { ...schema, enum: [...schema.enum, null] };
  if (typeof schema.type === 'string') return { ...schema, type: [schema.type, 'null'] };
  return { anyOf: [schema, { type: 'null' }] };
};

const hue = reset({ type: 'number', minimum: 0, maximum: 360 });
const length = reset({ type: 'string' });
const unit = reset({ type: 'number', minimum: 0, maximum: 1 });
const rung = reset({ type: 'integer', minimum: 100, maximum: 900 });
const familyMap = (roles) => Object.fromEntries(roles.map((role) => [role, reset({ enum: families })]));

const sizingShape = {
  base: reset({ type: 'number', exclusiveMinimum: 0 }),
  steps: reset({ type: 'array', items: { type: 'number', minimum: 0 } }),
  /* The range is the axis' own, so a pack that clears density and a pack that
     states it read the same bounds (`axes.js`). */
  density: reset({ type: 'number', minimum: DENSITY_RANGE[0], maximum: DENSITY_RANGE[1] }),
  typeDensity: reset({ type: 'number', minimum: DENSITY_RANGE[0], maximum: DENSITY_RANGE[1] }),
};

/* A block names its keys and nothing else. The root wrapper lands on every axis
   in one map at the end of this list, so a cleared axis is legal everywhere. */
const closed = (properties) => ({ type: 'object', additionalProperties: false, properties });

const layoutShape = {
  maxWidth: length,
  gutter: length,
  gutterCompact: length,
  columns: reset({ type: 'integer', minimum: 1 }),
  breakpoints: reset({ type: 'object', additionalProperties: reset({ type: 'string', pattern: BREAKPOINT_LENGTH }) }),
  stackBelow: length,
  gridGap: length,
  responsive: reset({
    type: 'object',
    additionalProperties: closed({ columns: reset({ type: 'integer', minimum: 1 }), gutter: length }),
  }),
};

const scaleShape = {
  roles: reset({
    type: 'object',
    additionalProperties: reset({
      type: 'object',
      properties: {
        size: length,
        leading: length,
        tracking: length,
        weight: rung,
        fluid: reset({ type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2 }),
      },
      required: ['size', 'leading'],
      additionalProperties: false,
    }),
  }),
};

const semanticKeys = semanticTokenKeys();
const componentKeys = componentTokenKeys();

/* A layer may clear a whole axis as well as one leaf inside it, so every axis
   root takes the reset marker. One map here keeps the list below about shapes. */
const AXIS_SHAPES = [
  {
    key: 'primaryHue',
    label: 'Primary hue',
    group: 'Colour',
    path: 'primaryHue',
    default: DEFAULT_AXIS_INPUT.primaryHue,
    values: '0–360, an OKLCH hue angle',
    validator: 'assertHue',
    doc: 'Builds the primary ramp and re-solves its CTA fill and text.',
    example: '{ "primaryHue": 210 }',
    jsonSchema: hue,
  },
  {
    key: 'accentHue',
    label: 'Accent hue',
    group: 'Colour',
    path: 'accentHue',
    default: DEFAULT_AXIS_INPUT.accentHue,
    values: '0–360, an OKLCH hue angle',
    validator: 'assertHue',
    doc: 'Builds the accent ramp; the climate also shifts the semantic hues.',
    example: '{ "accentHue": 25 }',
    jsonSchema: hue,
  },
  {
    key: 'roleHues',
    label: 'Role hues',
    group: 'Colour',
    path: 'roleHues',
    default: {},
    values: `${ROLE_HUE_KEYS.join(', ')}; each 0–360`,
    validator: 'assertRoleHues',
    doc: 'Pins one role hue; the rest keep the solved climate.',
    example: '{ "roleHues": { "tertiary": 340 } }',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(ROLE_HUE_KEYS.map((role) => [role, { ...hue }])),
    },
  },
  {
    key: 'chroma',
    label: 'Chroma',
    group: 'Colour',
    path: 'chroma',
    default: DEFAULT_AXIS_INPUT.chroma,
    values: `${CHROMA_KEYS.join(', ')}; each 0–1`,
    validator: 'resolveChroma',
    doc: 'Sets ramp saturation per role. Zero is an achromatic brand, not 66 hex overrides.',
    example: '{ "chroma": { "neutral": 0, "primary": 0 } }',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(CHROMA_KEYS.map((role) => [role, unit])),
    },
  },
  {
    key: 'palette',
    label: 'Palette',
    group: 'Colour',
    path: 'palette',
    default: {},
    values: `${PALETTE_ROLES.join(', ')}; steps ${PALETTE_STEPS.join(', ')}`,
    validator: 'assertPalette',
    doc: 'Replaces single ramp steps. Contrast is reported, never used to reject.',
    example: '{ "palette": { "primary": { "500": "…" } } }',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(PALETTE_ROLES.map((role) => [role, reset({
        type: 'object',
        propertyNames: { enum: [...PALETTE_STEPS] },
        additionalProperties: length,
      })])),
    },
  },
  {
    key: 'action',
    label: 'Action fill',
    group: 'Colour',
    path: 'action',
    default: DEFAULT_AXIS_INPUT.action,
    values: 'accent, primary',
    validator: 'assertActionDeclaration',
    doc: 'Picks the role that supplies the fill a reader clicks. Accent carries the brand hue; primary carries an ink action.',
    example: '{ "action": "primary" }',
    jsonSchema: reset({ enum: ['accent', 'primary'] }),
  },
  {
    key: 'families',
    label: 'Typefaces',
    group: 'Type and shape',
    path: 'families',
    default: DEFAULT_AXIS_INPUT.families,
    values: `presets ${Object.keys(TYPE_PRESETS).join(', ')}; per-role families ${families.length} bundled, or any face a pack registers`,
    validator: 'resolveFonts / resolveCode',
    doc: 'Selects a preset, then optionally one family per role. A pack may register its own faces.',
    example: '{ "families": { "preset": "plex" } }',
    jsonSchema: closed({
      preset: reset({ enum: Object.keys(TYPE_PRESETS) }),
      overrides: closed(familyMap(FONT_ROLES)),
    }),
  },
  {
    key: 'weights',
    label: 'Weights',
    group: 'Type and shape',
    path: 'weights',
    default: DEFAULT_AXIS_INPUT.weights,
    values: `${WEIGHT_KEYS.join(', ')}; each 100–900`,
    validator: 'resolveWeights',
    doc: 'Names the four weights components read, so no sheet hardcodes a number.',
    example: '{ "weights": { "semibold": 650 } }',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(WEIGHT_KEYS.map((key) => [key, rung])),
    },
  },
  {
    key: 'scale',
    label: 'Type scale',
    group: 'Type and shape',
    path: 'scale',
    default: DEFAULT_AXIS_INPUT.scale,
    values: `roles: required ${REQUIRED_ROLES.join(', ')}; each { size, leading, tracking?, weight?, fluid? }`,
    validator: 'resolveScale',
    doc: 'The whole type scale. A role carries its own size, leading, tracking, and weight; extras are free.',
    example: '{ "scale": { "roles": { "display": { "size": "4rem", "leading": "1", "fluid": ["2.5rem", "4.5rem"] } } } }',
    jsonSchema: { type: 'object', additionalProperties: false, properties: scaleShape },
  },
  {
    key: 'iconKit',
    label: 'Icon kit',
    group: 'Type and shape',
    path: 'iconKit',
    default: 'phosphor',
    values: ICON_KIT_KEYS.join(', '),
    validator: 'isIconKit',
    doc: 'Reveals one sprite per kit; markup names a registry id, never a kit.',
    example: '{ "iconKit": "lucide" }',
    jsonSchema: reset({ enum: [...ICON_KIT_KEYS] }),
  },
  {
    key: 'radius',
    label: 'Corners',
    group: 'Type and shape',
    path: 'radius',
    default: 'soft',
    values: `${Object.keys(RADIUS_STYLES).join(', ')}, or a scale object (${RADIUS_KEYS.join(', ')} + dot + control/field rungs)`,
    validator: 'radiusVars',
    doc: 'Chooses a corner preset or replaces individual radius steps. A control and a field each pick their own rung.',
    example: '{ "radius": { "control": "full" } }',
    jsonSchema: {
      oneOf: [
        { enum: [...Object.keys(RADIUS_STYLES)] },
        closed({
          scale: reset({ type: 'object', additionalProperties: length }),
          dot: length,
          control: reset({ enum: [...RADIUS_KEYS] }),
          field: reset({ enum: [...RADIUS_KEYS] }),
        }),
      ],
    },
  },
  {
    key: 'sizing',
    label: 'Sizing',
    group: 'Space and layout',
    path: 'sizing',
    default: DEFAULT_AXIS_INPUT.sizing,
    values: SIZING_KEYS.join(', '),
    validator: 'resolveSizing',
    doc: 'Moves the space base, the step list, and both density multipliers.',
    example: '{ "sizing": { "base": 4.5, "density": 0.9 } }',
    jsonSchema: closed(Object.fromEntries(SIZING_KEYS.map((key) => [key, sizingShape[key]]))),
  },
  {
    key: 'layout',
    label: 'Layout',
    group: 'Space and layout',
    path: 'layout',
    default: DEFAULT_AXIS_INPUT.layout,
    values: LAYOUT_KEYS.join(', '),
    validator: 'resolveLayout',
    doc: 'Owns the container, the gutters, the column count, the grid rungs, and the per-breakpoint ladder.',
    example: '{ "layout": { "responsive": { "lg": { "columns": 8 } } } }',
    jsonSchema: closed(Object.fromEntries(LAYOUT_KEYS.map((key) => [key, layoutShape[key]]))),
  },
  {
    key: 'elevation',
    label: 'Elevation',
    group: 'Space and layout',
    path: 'elevation',
    default: DEFAULT_AXIS_INPUT.elevation,
    values: `levels 1–9; required ${REQUIRED_LEVELS.join(', ')}; each { shadow, shadowDark?, surface?, surfaceDark? }`,
    validator: 'resolveElevation',
    doc: 'The depth ladder. A level may also lift its container to a named surface, which is tonal elevation.',
    example: '{ "elevation": { "levels": { "4": { "shadow": "…", "surface": "var(--surface-3)" } } } }',
    jsonSchema: closed({
      levels: reset({
        type: 'object',
        additionalProperties: reset(closed({
          shadow: length,
          shadowDark: length,
          surface: length,
          surfaceDark: length,
        })),
      }),
    }),
  },
  {
    key: 'states',
    label: 'States',
    group: 'Motion and rhythm',
    path: 'states',
    default: DEFAULT_AXIS_INPUT.states,
    values: `${STATE_KEYS.join(', ')}; each 0–1`,
    validator: 'resolveStates',
    doc: 'Interaction opacities. Components composite these over their own container with color-mix.',
    example: '{ "states": { "hover": 0.12 } }',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(STATE_KEYS.map((key) => [key, unit])),
    },
  },
  {
    key: 'semantic',
    label: 'Semantic tokens',
    group: 'Tokens',
    path: 'semantic',
    default: {},
    values: `light and dark maps over ${semanticKeys.light.length} declared tokens`,
    validator: 'resolveSemanticOverrides',
    doc: 'Replaces a light or dark role value: surfaces, inks, elevations, brand inks.',
    example: '{ "semantic": { "dark": { "--surface-1": "…" } } }',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        light: reset({ type: 'object', propertyNames: { enum: semanticKeys.light }, additionalProperties: length }),
        dark: reset({ type: 'object', propertyNames: { enum: semanticKeys.dark }, additionalProperties: length }),
      },
    },
  },
  {
    key: 'components',
    label: 'Component tokens',
    group: 'Tokens',
    path: 'components',
    default: {},
    values: `${componentKeys.length} declared component tokens`,
    validator: 'resolveComponentOverrides',
    doc: 'Retunes one shared control metric for every component that reads it.',
    example: '{ "components": { "--control-pad-md": "…" } }',
    jsonSchema: {
      type: 'object',
      propertyNames: { enum: componentKeys },
      additionalProperties: length,
    },
  },
  {
    key: 'motion',
    label: 'Motion',
    group: 'Motion and rhythm',
    path: 'motion',
    default: DEFAULT_AXIS_INPUT.motion,
    values: `durations ${Object.keys(DEFAULT_AXIS_INPUT.motion.durations).join(', ')}; easing ${Object.keys(DEFAULT_AXIS_INPUT.motion.easing).join(', ')}`,
    validator: 'resolveMotion',
    doc: 'Sets four durations and three curves; components read `--motion-*` / `--ease-*`.',
    example: '{ "motion": { "durations": { "fast": "120ms" } } }',
    jsonSchema: closed({
      durations: closed(Object.fromEntries(
        Object.keys(DEFAULT_AXIS_INPUT.motion.durations).map((key) => [key, length]),
      )),
      easing: closed(Object.fromEntries(
        Object.keys(DEFAULT_AXIS_INPUT.motion.easing).map((key) => [key, length]),
      )),
    }),
  },
];

export const AXIS_SPEC = Object.freeze(
  AXIS_SHAPES.map((axis) => ({ ...axis, jsonSchema: reset(axis.jsonSchema) }))
);

export const AXIS_KEYS = AXIS_SPEC.map((axis) => axis.key);export const AXIS_BY_KEY = Object.fromEntries(AXIS_SPEC.map((axis) => [axis.key, axis]));
export const AXIS_GROUPS = [...new Set(AXIS_SPEC.map((axis) => axis.group))];

export function axisSpec(key) {
  const axis = AXIS_BY_KEY[key];
  if (!axis) throw new Error(`axis-spec: unknown axis "${key}"`);
  return axis;
}

/* Engine inputs that are not pack axes still belong in the schema: a caller
   may pass them to computeTheme, but a pack may not pin a resolved face. */
export const ENGINE_INPUTS = Object.freeze({
  name: { type: 'string' },
  pack: { type: 'string', description: 'Named pack; its axes sit under the reader overrides' },
});
