import {
  SHADE_NAMES, LIGHTNESS,
  oklchToHex, oklchStr,
  contrastRatio, bestTextColor, relativeLuminance,
  maxGamutChroma, generateScale, computeOptimalShade
} from './oklch.js';
import { resolveSemanticHues, SEMANTIC_FIELDS } from './semantic-fields.js';
import { DEFAULT_TYPE, fontVars, FONT_FAMILIES, resolveFonts, resolveCode } from './fonts.js';
import { DEFAULT_RADIUS_STYLE, radiusVars, radiusParts, RADIUS_PARTS } from './kits.js';
import { DEFAULT_DENSITY, THEME_LAYERS } from './axes.js';
import { SPACE_BASE, SPACE_STEPS, resolveSizing, spaceVars } from './sizing.js';
import { resolveLayout, layoutVars, layoutCss } from './layout.js';
import { resolveScale, scaleVars, resolveWeights, weightVars } from './scale.js';
import { resolveElevation, elevationVars } from './elevation.js';
import { resolveStates, stateVars } from './states.js';
import { assertBlock, assertResetKeys, splitResets } from './merge.js';

export { resolveSemanticHues, snapTheme, SEMANTIC_FIELDS, MIN_BRAND_GAP, MIN_SEMANTIC_GAP } from './semantic-fields.js';
export {
  FONT_ROLES, CODE_ROLES, FONT_VAR_KEYS, FONT_FAMILIES, FONT_CATEGORIES, TYPE_PRESETS, DEFAULT_TYPE,
  isFontFamily, isTypePreset, resolveFonts, resolveCode, fontStack, fontVars,
} from './fonts.js';

export const DEFAULT_THEME = {
  primaryHue: 280, // wizard archetype — intentional, see COLOR_GUIDE § intentional ownership
  accentHue: 90,
  families: DEFAULT_TYPE,
};

/* User density is a unitless multiplier. Component dimensions wrap their base
   value in calc() so one reader choice scales every control. Artwork geometry
   reads `--page-u`, so it follows the same one number. */
export const density = (value) => `calc(${value} * var(--density, 1))`;

/* One art unit: a quarter of the base step. At the default density it is 1px,
   so the existing 1:1 art values stay identical; a density change scales the
   whole illustration with the controls. */
export const PAGE_UNIT = 'calc(var(--space-1) * 0.25)';

/* A hairline is a value, not a length scale. Two widths cover every stroke. */
export const BORDER_WIDTH = { width: '1px', strong: '2px' };

export { SPACE_BASE, SPACE_STEPS };

/* Chroma is an axis, not a constant: an achromatic brand and a loud one are
   both one number, never eleven hex overrides. The semantic three keep their
   solved peak as the default, so the climate rule stays the single source. */
export const DEFAULT_CHROMA = Object.freeze({
  primary: 0.65,
  accent: 0.95,
  tertiary: 0.55,
  neutral: 0.09,
  error: SEMANTIC_FIELDS.error.peakChromaFraction,
  warning: SEMANTIC_FIELDS.warning.peakChromaFraction,
  success: SEMANTIC_FIELDS.success.peakChromaFraction,
});
export const CHROMA_KEYS = Object.keys(DEFAULT_CHROMA);

/* A null leaf is the reset marker this package owns (`merge.js`): a pack may
   spend `chroma.accent` and the reader may clear it back to the floor without
   dropping the whole block. The resolver sees the same marker, so the two
   cannot disagree, and a reset on an unknown role is still a typo. */
export function resolveChroma(overrides = {}) {
  const { concrete, reset } = splitResets(overrides);
  assertResetKeys('chroma', 'role', CHROMA_KEYS, reset);
  const chroma = { ...DEFAULT_CHROMA, ...concrete };
  for (const [role, value] of Object.entries(chroma)) {
    if (!CHROMA_KEYS.includes(role)) throw new Error(`chroma: unknown role "${role}"`);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`chroma.${role}: expected a number 0–1`);
    }
  }
  return chroma;
}

/* Semantic chroma follows the climate as well as the hue: a strong warm or cool
   brand lifts the signal slightly, so no semantic token is ever static. */
function semanticChroma(role, climate, chroma) {
  return chroma[role] * (0.9 + 0.2 * Math.abs(climate));
}

function semanticRole(role, hues, climate, chroma) {
  return {
    hue: hues[role],
    peakChromaFraction: semanticChroma(role, climate, chroma),
    label: `${role[0].toUpperCase()}${role.slice(1)} (H=${hues[role].toFixed(1)})`,
  };
}

function buildRoles(primaryHue, accentHue, hues, climate, chroma) {
  return {
    primary:  { hue: primaryHue, peakChromaFraction: chroma.primary, forceWhiteText: true, label: `Primary (H=${primaryHue})` },
    accent:   { hue: accentHue,  peakChromaFraction: chroma.accent, label: `Accent (H=${accentHue})` },
    tertiary: { hue: hues.tertiary, peakChromaFraction: chroma.tertiary, label: `Tertiary (H=${hues.tertiary.toFixed(1)})` },
    neutral:  { hue: hues.neutral, peakChromaFraction: chroma.neutral, label: 'Neutral (brand-tinted)' },
    error:    semanticRole('error', hues, climate, chroma),
    warning:  semanticRole('warning', hues, climate, chroma),
    success:  semanticRole('success', hues, climate, chroma),
  };
}

function buildPalettes(ROLES, lightBg, darkBg) {
  const palettes = {};
  for (const [role, cfg] of Object.entries(ROLES)) {
    const scale = generateScale(cfg.hue, cfg.peakChromaFraction);
    scale.label = cfg.label;

    /* The fill keeps the solved lightness and takes the role's chroma. The
       reference chroma maps to 1, so a default pack is unchanged and
       `chroma: 0` really is achromatic. */
    const chromaFactor = cfg.peakChromaFraction / DEFAULT_CHROMA[role];
    const optLight = computeOptimalShade(cfg.hue, lightBg, cfg.forceWhiteText, chromaFactor);
    const optDark  = computeOptimalShade(cfg.hue, darkBg,  cfg.forceWhiteText, chromaFactor);
    if (!optLight) throw new Error(`No WCAG AA shade for hue ${cfg.hue} on light bg`);
    if (!optDark)  throw new Error(`No WCAG AA shade for hue ${cfg.hue} on dark bg`);

    scale.ctaLight = { ...optLight };
    scale.ctaDark  = { ...optDark };

    scale.push(
      { name: 'cta-light', ...optLight,  hue: cfg.hue, oklch: oklchStr(optLight.L,  optLight.C,  cfg.hue), isCTA: true },
      { name: 'cta-dark',  ...optDark,   hue: cfg.hue, oklch: oklchStr(optDark.L,   optDark.C,   cfg.hue), isCTA: true },
    );

    palettes[role] = scale;
  }
  return palettes;
}

function buildPrimitives(palettes, fonts, code, radius, sizing) {
  const primitives = {};

  for (const [role, scale] of Object.entries(palettes)) {
    for (const s of scale) primitives[`--color-${role}-${s.name}`] = s.hex;
    primitives[`--color-${role}-cta-light`] = scale.ctaLight.hex;
    primitives[`--color-${role}-cta-dark`]  = scale.ctaDark.hex;
  }

  Object.assign(primitives, spaceVars(sizing));
  primitives['--density'] = String(sizing.density);
  primitives['--type-density'] = String(sizing.typeDensity);
  Object.assign(primitives, radiusVars(radius));

  /* Both maps arrive resolved: a Monaspace preset keeps its metric-compatible
     code mix, every other preset collapses to one code face. */
  Object.assign(primitives, fontVars(fonts, code));

  return primitives;
}

function resolveSemanticLight(role, palettes, primitives) {
  const p = palettes[role];
  return {
    [`--color-${role}`]:           p.ctaLight.hex,
    [`--on-${role}`]:              p.ctaLight.textColor,
    [`--color-${role}-fg`]:        primitives[`--color-${role}-600`],
    [`--color-${role}-subtle`]:    primitives[`--color-${role}-50`],
    [`--color-${role}-container`]: primitives[`--color-${role}-100`],
    [`--on-${role}-container`]:    primitives[`--color-${role}-950`],
  };
}

function resolveSemanticDark(role, palettes, primitives) {
  const p = palettes[role];
  return {
    [`--color-${role}`]:           p.ctaDark.hex,
    [`--on-${role}`]:              p.ctaDark.textColor,
    [`--color-${role}-fg`]:        primitives[`--color-${role}-300`],
    [`--color-${role}-subtle`]:    primitives[`--color-${role}-950`],
    [`--color-${role}-container`]: primitives[`--color-${role}-800`],
    [`--on-${role}-container`]:    primitives[`--color-${role}-100`],
  };
}

/* The action family is a rename of the chosen role's family. It is resolved
   last, so a pack that pins the role's ink or tint carries it through. The
   page reads one name; the pack changes one axis. */
function actionRoles(semantic, role) {
  const read = (prefix, suffix) => semantic[`${prefix}${role}${suffix}`];
  const family = {
    '--color-action':           read('--color-', ''),
    '--on-action':              read('--on-', ''),
    '--color-action-fg':        read('--color-', '-fg'),
    '--color-action-subtle':    read('--color-', '-subtle'),
    '--color-action-container': read('--color-', '-container'),
    '--on-action-container':    read('--on-', '-container'),
  };
  for (const [key, value] of Object.entries(family)) {
    if (typeof value !== 'string') throw new Error(`action: ${key} is missing`);
  }
  return family;
}

/* The hat's four inks are illustration roles, not UI roles. The contour is
   line art: it stays the darkest ink in both themes so folds read as ink, not
   as highlights. Dark lifts only the body and shadow fills to separate them
   from the dark plate; it never flips the contour. */
function brandInkRoles(primitives, bodyStep, shadowStep, accent) {
  return {
    '--brand-outline': primitives['--color-primary-950'],
    '--brand-body':    primitives[`--color-primary-${bodyStep}`],
    '--brand-shadow':  primitives[`--color-primary-${shadowStep}`],
    '--brand-accent':  accent,
  };
}

/* Code inks sit on --surface-3, one step deeper than the page/surface pair.
   The -fg family is calibrated for --surface-1 and --surface-2, so it would
   fall under AA on the muted well. Keep one semantic family for each surface. */
function codeInkRoles(primitives, step) {
  return {
    '--code-keyword': primitives[`--color-primary-${step}`],
    '--code-string':  primitives[`--color-success-${step}`],
    '--code-fn':      primitives[`--color-accent-${step}`],
    '--code-comment': primitives[`--color-neutral-${step}`],
  };
}

export const COLOR_ROLES = ['primary', 'accent', 'tertiary', 'error', 'warning', 'success'];
/* The two roles a brand may route its action fill through. The pair is closed:
   error and warning are signals, not brand actions. */
export const ACTION_ROLES = ['accent', 'primary'];
/* A palette override may move any ramp, neutral included. Derived from the
   colour roles so the two lists cannot drift. */
export const PALETTE_ROLES = [...COLOR_ROLES, 'neutral'];
export const PALETTE_STEPS = [...SHADE_NAMES.map(String), 'cta', 'cta-light', 'cta-dark'];
/* Roles a brand may re-hue without leaving the semantic solver. Primary and
   accent have their own axes; the rest are the semantic climate plus the
   decorative third ramp. */
export const ROLE_HUE_KEYS = ['neutral', 'tertiary', 'error', 'warning', 'success'];

/* Explicit palette overrides are values, not derived data. A pack or a reader
   may replace one step; everything else keeps the computed ramp. Values stay
   inert strings here: contrast is reported elsewhere, never used to reject. */
export function assertColorValue(role, step, value) {
  const safe = typeof value === 'string' && value.length <= 120 &&
    value.trim() === value && !/[;{}<>]/.test(value) && !/url\s*\(/i.test(value);
  if (!safe) throw new Error(`palette.${role}.${step}: not a CSS colour value`);
  /* A CTA fill solves its own ink; that solve needs a hex. A var() or a
     colour function would silently pair the fill with black. */
  const isCta = step === 'cta' || step === 'cta-light' || step === 'cta-dark';
  if (isCta && !/^#[0-9a-f]{6}$/i.test(value)) {
    throw new Error(`palette.${role}.${step}: a CTA fill must be a 6-digit hex`);
  }
}

function applyPaletteOverrides(palettes, overrides = {}) {
  for (const [role, steps] of Object.entries(overrides)) {
    const scale = palettes[role];
    if (!scale) throw new Error(`palette: unknown role "${role}"`);
    for (const [step, value] of Object.entries(steps)) {
      assertColorValue(role, step, value);
      /* An explicit fill keeps its own ink. Leaving the solved text colour in
         place would pair a pinned dark fill with white text. */
      const ink = bestTextColor(value);
      if (step === 'cta') {
        scale.ctaLight = { ...scale.ctaLight, hex: value, textColor: ink };
        scale.ctaDark = { ...scale.ctaDark, hex: value, textColor: ink };
        continue;
      }
      const entry = scale.find((shade) => String(shade.name) === String(step));
      if (!entry) throw new Error(`palette.${role}: unknown step "${step}"`);
      entry.hex = value;
      if (entry.isCTA) {
        const key = step === 'cta-light' ? 'ctaLight' : 'ctaDark';
        scale[key] = { ...scale[key], hex: value, textColor: ink };
      }
    }
  }
}

function resolveHues(primaryHue, accentHue, roleHues) {
  const resolved = resolveSemanticHues(primaryHue, accentHue);
  /* Tertiary is decorative, not a signal: it sits 60° off the brand climate so
     it never reads as a status colour. A pack may pin it like any role. */
  const hues = {
    ...resolved.hues,
    neutral: primaryHue,
    tertiary: (resolved.brandAngle + 60) % 360,
  };
  for (const [role, hue] of Object.entries(roleHues ?? {})) {
    if (!ROLE_HUE_KEYS.includes(role)) {
      throw new Error(`roleHues: unknown role "${role}"`);
    }
    if (!Number.isFinite(hue)) throw new Error(`roleHues.${role}: not a hue angle`);
    hues[role] = hue;
  }
  return { ...resolved, hues };
}

/* Component tokens are the third contract layer: components consume these
   names, never a primitive step or a raw pixel. Density wraps the box values,
   so a reader scale never reaches into a component sheet. Type sizes are not
   here: a component reads its role from `--font-size-*`. */

/* Motion is data too: a reader may slow every transition without touching a
   component sheet. The three curves name intent, not a shape. */
export const DEFAULT_MOTION = Object.freeze({
  durations: Object.freeze({ instant: '80ms', fast: '150ms', base: '240ms', slow: '400ms' }),
  easing: Object.freeze({
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    entrance: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
    exit: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
  }),
  /* The properties a state may change without a timeline. A discrete swap has
     no midpoint, and a focus ring must never lag the key that asked for it.
     The state-delta gate reads this list, so "never animates" is one fact. */
  instant: Object.freeze([
    'content', 'cursor', 'display', 'visibility', 'pointer-events',
    'outline', 'outline-color', 'outline-offset', 'outline-style', 'outline-width',
  ]),
});

function componentSemantic(overrides = {}, parts = RADIUS_PARTS) {
  return {
    '--control-pad-sm': `${density('0.25rem')} ${density('0.625rem')}`,
    '--control-pad-md': `${density('0.5rem')} ${density('1rem')}`,
    '--control-pad-lg': `${density('0.75rem')} ${density('1.5rem')}`,
    '--control-gap': density('0.375rem'),
    '--control-radius': `var(--radius-${parts.control})`,
    /* The ring is the only border a control may spend layout on, and it is a
       token so a brand can pin a hairline. A fill variant spends zero. */
    '--control-border-width': 'var(--border-width)',
    /* A text field and a button are different shapes in a shape-scale system
       (M3: field 4, button full). Separate names keep one pack from squaring
       the field to give the button its stadium. Each reads its own rung. */
    '--field-radius': `var(--radius-${parts.field})`,
    '--focus-ring-width': density('3px'),
    /* The air between the ring and the box it marks. One token so a page
       never measures a second offset. */
    '--focus-ring-offset': density('3px'),
    '--badge-pad': `${density('0.125rem')} ${density('0.5rem')}`,
    '--badge-gap': density('0.25rem'),
    '--badge-dot': density('0.375rem'),
    '--input-pad': `${density('0.5rem')} ${density('0.75rem')}`,
    '--input-label-gap': density('0.25rem'),
    '--code-pad': `${density('1rem')} ${density('1.25rem')}`,
    /* Three faces need a leading no type role carries: code stays open, a
       metric detail stays one numeral block, a disclosure row stays its touch
       target. Declaring them keeps the value pack-expressible and readable. */
    '--code-leading': '1.8',
    '--definition-metric-leading': '1.2',
    '--disclosure-leading': '1',
    '--agent-icon': density('1.75rem'),
    '--agent-dot': density('0.375rem'),
    '--agent-pulse': '1.5s',
    '--disclosure-min-block': density('2.75rem'),
    /* A kit sheet names its rhythm; it never reads a space rung. Pages and the
       definitions below own the scale, so a pack retunes one slot and every
       reader follows. */
    '--card-pad': 'var(--space-4)',
    '--card-gap': 'var(--space-3)',
    '--card-header-gap': 'var(--space-3)',
    '--card-heading-gap': 'var(--space-1)',
    '--card-eyebrow-gap': 'var(--space-1)',
    '--card-icon-gap': 'var(--space-2)',
    '--card-actions-gap': 'var(--space-2)',
    '--disclosure-top-gap': 'var(--space-4)',
    '--disclosure-gap': 'var(--space-2)',
    '--disclosure-pad-block': 'var(--space-4)',
    '--disclosure-pad-inline': 'var(--space-4)',
    '--disclosure-mark-gap': 'var(--space-2)',
    '--agent-pad-block': 'var(--space-3)',
    '--agent-pad-inline': 'var(--space-4)',
    '--agent-gap': 'var(--space-2)',
    '--agent-tile-pad-block': 'var(--space-1_5)',
    '--agent-tile-pad-inline': 'var(--space-2)',
    '--agent-list-gap': 'var(--space-1_5)',
    '--agent-foot-pad-block': 'var(--space-2)',
    '--rail-marker-gap': 'var(--space-4)',
    '--rail-index': 'var(--space-8)',
    '--rail-gap': 'var(--space-2)',
    '--rail-pad': 'var(--space-2)',
    '--rail-marker-sm': 'var(--space-1_5)',
    '--rail-marker-md': 'var(--space-2)',
    '--rail-marker-lg': 'var(--space-3)',
    '--numbered-gap': 'var(--space-3)',
    '--numbered-index': 'var(--space-8)',
    '--numbered-item-gap': 'var(--space-3)',
    '--numbered-item-pad': 'var(--space-3)',
    '--definition-gap-block': 'var(--space-3)',
    '--definition-gap-inline': 'var(--space-4)',
    '--definition-item-gap': 'var(--space-1)',
    '--definition-rule-gap': 'var(--space-4)',
    '--definition-rule-pad': 'var(--space-3)',
    '--table-pad-block': 'var(--space-3)',
    '--table-pad-inline': 'var(--space-4)',
    '--table-pad-block-sm': 'var(--space-2)',
    '--table-pad-inline-sm': 'var(--space-3)',
    '--table-summary-min': 'var(--space-8)',
    '--table-summary-pad-block': 'var(--space-1)',
    '--table-panel-pad-start': 'var(--space-2)',
    '--table-panel-pad-end': 'var(--space-3)',
    '--table-stack-pad': 'var(--space-2)',
    '--table-stack-row-pad-inline': 'var(--space-3)',
    '--table-stack-cell-pad-block': 'var(--space-1)',
    '--table-col-min': density('6rem'),
    '--table-col-lead': density('8.25rem'),
    '--icon-size-2xs': density('7px'),
    '--icon-size-xs': density('8px'),
    '--icon-size-sm': density('9px'),
    '--icon-size-md': density('10px'),
    '--icon-size-lg': density('11px'),
    '--icon-size-xl': density('12px'),
    '--icon-size-2xl': density('13px'),
    '--icon-size-3xl': density('14px'),
    '--icon-size-4xl': density('16px'),
    '--icon-size-5xl': density('17px'),
    '--icon-size-6xl': density('18px'),
    '--icon-size-7xl': density('20px'),
    '--icon-size-8xl': density('28px'),
    '--icon-size-9xl': density('30px'),
    ...overrides,
  };
}

/* Every override block is validated against the tokens the engine actually
   emits. A name the engine never writes would paint nothing, so it is a
   definition-time error, not a silent no-op. */
const UNSAFE_TOKEN_VALUE = /[;{}<>]|url\s*\(|@import|expression\s*\(|javascript:/i;

export function assertTokenValue(name, value) {
  const safe = typeof value === 'string' && value.length <= 200 &&
    value.trim() === value && value !== '' && !UNSAFE_TOKEN_VALUE.test(value);
  if (!safe) throw new Error(`${name}: not a safe CSS value`);
}

function assertTokenBlock(block, keys, owner) {
  if (block === null || typeof block !== 'object' || Array.isArray(block)) {
    throw new Error(`${owner}: an object is required`);
  }
  for (const [key, value] of Object.entries(block)) {
    if (!keys.includes(key)) throw new Error(`${owner}: unknown token "${key}"`);
    assertTokenValue(`${owner}.${key}`, value);
  }
}

let defaultKeys;
let resolvingKeys = false;
/* Key discovery calls computeTheme once, and computeTheme validates empty
   override blocks through this function. Re-entry therefore sees no keys: the
   inner call has no overrides, so the empty list is never consulted. */
function engineKeys() {
  if (defaultKeys) return defaultKeys;
  if (resolvingKeys) return { light: [], dark: [], components: [] };
  resolvingKeys = true;
  try {
    const theme = computeTheme();
    defaultKeys = {
      light: Object.keys(theme.semanticLight),
      dark: Object.keys(theme.semanticDark),
      components: Object.keys(theme.componentSemantic),
    };
  } finally {
    resolvingKeys = false;
  }
  return defaultKeys;
}

export function semanticTokenKeys() {
  const keys = engineKeys();
  return { light: [...keys.light], dark: [...keys.dark] };
}

export function componentTokenKeys() {
  return [...engineKeys().components];
}

export function resolveSemanticOverrides(overrides = {}) {
  /* Absent and the reset marker (`merge.js`) both mean "this layer pins no
     token"; anything but a map is a shape error. */
  assertBlock('semantic', overrides);
  /* A whole-block null is the reset marker: this layer pins no token. Read
     through one map so a null cannot reach a property read below. */
  const input = overrides ?? {};
  for (const theme of Object.keys(input)) {
    if (theme !== 'light' && theme !== 'dark') throw new Error(`semantic: unknown theme "${theme}"`);
  }
  const keys = semanticTokenKeys();
  /* A null token clears a pin from the layer below, so the engine's own solve
     is back in charge of that pair. */
  const themes = { light: keys.light, dark: keys.dark };
  const resolved = {};
  for (const [theme, tokenKeys] of Object.entries(themes)) {
    assertBlock(`semantic.${theme}`, input[theme]);
    const { concrete, reset } = splitResets(input[theme]);
    assertResetKeys(`semantic.${theme}`, 'token', tokenKeys, reset);
    resolved[theme] = concrete;
  }
  for (const theme of ['light', 'dark']) {
    for (const key of Object.keys(resolved[theme])) {
      if (/^--(?:color|on)-action(?:-|$)/.test(key)) {
        throw new Error(`semantic.${theme}.${key}: derived from the action axis`);
      }
    }
  }
  assertTokenBlock(resolved.light, keys.light, 'semantic.light');
  assertTokenBlock(resolved.dark, keys.dark, 'semantic.dark');
  return resolved;
}

/* Radius parts are rungs on the scale: a raw length here would be a second
   shape source. The axis is `radius.control` / `radius.field`. */
const DERIVED_COMPONENT = new Set(['--control-radius', '--field-radius']);

export function resolveComponentOverrides(overrides = {}) {
  const keys = componentTokenKeys();
  assertBlock('components', overrides);
  const { concrete, reset } = splitResets(overrides);
  assertResetKeys('components', 'token', keys, reset);
  for (const key of Object.keys(concrete)) {
    if (DERIVED_COMPONENT.has(key)) {
      throw new Error(`components.${key}: derived from radius.control / radius.field`);
    }
  }
  assertTokenBlock(concrete, keys, 'components');
  return { ...concrete };
}

const DURATION = /^\d+(?:\.\d+)?(?:ms|s)$/;
const EASING = /^(?:linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier\([^)]*\)|steps\([^)]*\))$/;

function assertMotionPart(value, pattern, name) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error(`${name}: not a CSS ${pattern === DURATION ? 'duration' : 'easing'}`);
}

/* Motion is a two-group block so a duration and a curve can never share a
   name. Unknown groups and keys fail; the emitted names are derived. */
export function resolveMotion(overrides = {}) {
  for (const group of Object.keys(overrides ?? {})) {
    if (group !== 'durations' && group !== 'easing') throw new Error(`motion: unknown group "${group}"`);
  }
  /* A null duration or curve returns that name to the engine's own table. */
  const groups = {
    durations: Object.keys(DEFAULT_MOTION.durations),
    easing: Object.keys(DEFAULT_MOTION.easing),
  };
  const concrete = {};
  for (const [group, names] of Object.entries(groups)) {
    assertBlock(`motion.${group}`, overrides?.[group]);
    const split = splitResets(overrides?.[group]);
    assertResetKeys(`motion.${group}`, 'key', names, split.reset);
    concrete[group] = split.concrete;
  }
  const durations = { ...DEFAULT_MOTION.durations, ...concrete.durations };
  const easing = { ...DEFAULT_MOTION.easing, ...concrete.easing };
  for (const key of Object.keys(durations)) {
    if (!(key in DEFAULT_MOTION.durations)) throw new Error(`motion.durations: unknown key "${key}"`);
    assertMotionPart(durations[key], DURATION, `motion.durations.${key}`);
  }
  for (const key of Object.keys(easing)) {
    if (!(key in DEFAULT_MOTION.easing)) throw new Error(`motion.easing: unknown key "${key}"`);
    assertMotionPart(easing[key], EASING, `motion.easing.${key}`);
  }
  /* `instant` is contract, not brand input: a reader may slow the axis, never
     declare a painted property non-animatable. No override group is accepted. */
  return { durations, easing, instant: [...DEFAULT_MOTION.instant] };
}

function motionVars(motion) {
  return {
    ...Object.fromEntries(Object.entries(motion.durations).map(([key, value]) => [`--motion-${key}`, value])),
    ...Object.fromEntries(Object.entries(motion.easing).map(([key, value]) => [`--ease-${key}`, value])),
  };
}

/* Muted is text, not decoration: it holds AA on the lightest surface it may
   sit on. The ink is interpolated between the two ramp steps that bracket the
   floor instead of pinning a step, so a pack's chroma cannot drop muted text
   under 4.5:1 without the contrast report catching it. */
function solvedInk(scale, surfaceHex, fromName, toName, min = 4.6) {
  const from = scale.find((step) => step.name === fromName);
  const to = scale.find((step) => step.name === toName);
  if (!from || !to) throw new Error(`solvedInk: no ramp step ${fromName}→${toName}`);
  if (contrastRatio(from.hex, surfaceHex) >= min) return from.hex;
  const at = (t) => oklchToHex(
    from.L + (to.L - from.L) * t,
    from.C + (to.C - from.C) * t,
    from.hue,
  );
  if (contrastRatio(at(1), surfaceHex) < min) {
    throw new Error(`solvedInk: ${fromName}→${toName} cannot reach ${min}:1 on ${surfaceHex}`);
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(at(mid), surfaceHex) >= min) hi = mid;
    else lo = mid;
  }
  return at(hi);
}

export function computeTheme({
  primaryHue = DEFAULT_THEME.primaryHue,
  accentHue = DEFAULT_THEME.accentHue,
  roleHues = {},
  chroma: chromaOverrides = {},
  palette = {},
  action = 'accent',
  families = DEFAULT_TYPE,
  radius = DEFAULT_RADIUS_STYLE,
  sizing: sizingOverrides = {},
  layout: layoutOverrides = {},
  scale: scaleOverrides = {},
  weights: weightsOverrides = {},
  elevation: elevationOverrides = {},
  states: statesOverrides = {},
  semantic: semanticOverrides = {},
  components: componentOverrides = {},
  motion: motionOverrides = {},
} = {}) {
  const sizing = resolveSizing(sizingOverrides);
  if (!ACTION_ROLES.includes(action)) throw new Error(`action: unknown role "${action}"`);
  const radiusConfig = radiusParts(radius);
  const layout = resolveLayout(layoutOverrides);
  const scale = resolveScale(scaleOverrides);
  const weights = resolveWeights(weightsOverrides);
  const elevation = resolveElevation(elevationOverrides);
  const states = resolveStates(statesOverrides);
  const motion = resolveMotion(motionOverrides);
  const semantic = resolveSemanticOverrides(semanticOverrides);
  const componentTokens = resolveComponentOverrides(componentOverrides);
  const chroma = resolveChroma(chromaOverrides);
  const { hues, climate, diagnostics } = resolveHues(primaryHue, accentHue, roleHues);
  const ROLES = buildRoles(primaryHue, accentHue, hues, climate, chroma);
  const neutralScale = generateScale(primaryHue, chroma.neutral);
  const darkBg = neutralScale.find(s => s.name === 800).hex;
  /* The light surface is a near-white tint of the brand, not #ffffff. Every
     surface and pair then re-solves against a moving background. */
  const surfaceC = Math.min(0.008, maxGamutChroma(0.985, primaryHue) * 0.9);
  const lightBg = oklchToHex(0.985, surfaceC, primaryHue);
  const palettes = buildPalettes(ROLES, lightBg, darkBg);
  applyPaletteOverrides(palettes, palette);
  const fontsResolved = resolveFonts(families);
  const primitives = buildPrimitives(palettes, fontsResolved, resolveCode(families), radius, sizing);
  primitives['--page-u'] = PAGE_UNIT;
  primitives['--border-width'] = BORDER_WIDTH.width;
  primitives['--border-width-strong'] = BORDER_WIDTH.strong;
  primitives['--sr-size'] = '1px';
  Object.assign(primitives, scaleVars(scale, FONT_FAMILIES[fontsResolved.heading].category));
  Object.assign(primitives, weightVars(weights), stateVars(states), motionVars(motion));
  const elevationRoles = elevationVars(elevation);

  const semanticLight = {
    '--surface-1':      primitives['--color-neutral-50'],
    '--surface-2':      lightBg,
    '--surface-3':      primitives['--color-neutral-100'],
    '--surface-4':      primitives['--color-neutral-200'],
    '--surface-5':      primitives['--color-neutral-300'],
    '--bg-inverse':     primitives['--color-neutral-900'],
    '--scrim':          'oklch(0 0 0 / .5)',
    '--surface-tint':   primitives['--color-primary-600'],
    '--text-primary':   primitives['--color-neutral-900'],
    '--text-secondary': primitives['--color-neutral-600'],
    '--text-muted':     primitives['--color-neutral-500'],
    '--text-inverse':   primitives['--color-neutral-50'],
    ...codeInkRoles(primitives, 700),
    ...Object.assign({}, ...COLOR_ROLES.map(r => resolveSemanticLight(r, palettes, primitives))),
    '--border-default': primitives['--color-neutral-500'],
    '--border-muted':   primitives['--color-neutral-300'],
    '--border-strong':  primitives['--color-neutral-600'],
    '--focus-ring':     primitives['--color-primary-600'],
  };
  Object.assign(
    semanticLight,
    elevationRoles.light,
    brandInkRoles(primitives, 500, 700, semanticLight['--color-accent-fg']),
    semantic.light,
  );

  const semanticDark = {
    '--surface-1':      primitives['--color-neutral-900'],
    '--surface-2':      primitives['--color-neutral-800'],
    '--surface-3':      primitives['--color-neutral-700'],
    '--surface-4':      primitives['--color-neutral-600'],
    '--surface-5':      primitives['--color-neutral-500'],
    '--bg-inverse':     primitives['--color-neutral-50'],
    '--scrim':          'oklch(0 0 0 / .6)',
    '--surface-tint':   primitives['--color-primary-300'],
    '--text-primary':   primitives['--color-neutral-50'],
    '--text-secondary': primitives['--color-neutral-300'],
    '--text-muted':     primitives['--color-neutral-400'],
    '--text-inverse':   primitives['--color-neutral-900'],
    ...codeInkRoles(primitives, 200),
    ...Object.assign({}, ...COLOR_ROLES.map(r => resolveSemanticDark(r, palettes, primitives))),
    '--border-default': primitives['--color-neutral-400'],
    '--border-muted':   primitives['--color-neutral-600'],
    '--border-strong':  primitives['--color-neutral-300'],
    /* 500 is a fill step: on the dark surfaces it reads under 3:1. */
    '--focus-ring':     primitives['--color-primary-300'],
  };
  Object.assign(
    semanticDark,
    elevationRoles.dark,
    brandInkRoles(primitives, 400, 600, semanticDark['--color-accent-fg']),
    semantic.dark,
  );

  /* One action name for every page. `action` picks the role, so an ink brand
     and a hued brand differ in one declared value, never in a page rule. */
  Object.assign(semanticLight, actionRoles(semanticLight, action));
  Object.assign(semanticDark, actionRoles(semanticDark, action));

  /* A pack that pins muted keeps its value; the contrast report then judges
     it. Otherwise the engine solves it against the worse reading surface —
     the darkest light or the lightest dark, whichever is nearest the ink. */
  const mutedBase = (surfaces, up) => surfaces.reduce((worst, hex) => {
    const closer = up
      ? relativeLuminance(hex) > relativeLuminance(worst)
      : relativeLuminance(hex) < relativeLuminance(worst);
    return closer ? hex : worst;
  });
  if (semantic.light['--text-muted'] === undefined) {
    const surface = mutedBase([semanticLight['--surface-1'], semanticLight['--surface-2']], false);
    semanticLight['--text-muted'] = solvedInk(palettes.neutral, surface, 500, 700);
  }
  if (semantic.dark['--text-muted'] === undefined) {
    const surface = mutedBase([semanticDark['--surface-1'], semanticDark['--surface-2']], true);
    semanticDark['--text-muted'] = solvedInk(palettes.neutral, surface, 400, 200);
  }

  const spacingSemantic = {
    '--space-inline-xs': primitives['--space-1'],
    '--space-inline-sm': primitives['--space-2'],
    '--space-inline-md': primitives['--space-3'],
    '--space-inline-lg': primitives['--space-5'],
    '--space-stack-xs':  primitives['--space-1'],
    '--space-stack-sm':  primitives['--space-2'],
    '--space-stack-md':  primitives['--space-4'],
    '--space-stack-lg':  primitives['--space-6'],
    '--space-stack-xl':  primitives['--space-10'],
    '--space-inset-xs':  primitives['--space-1'],
    '--space-inset-sm':  primitives['--space-2'],
    '--space-inset-md':  primitives['--space-4'],
    '--space-inset-lg':  primitives['--space-6'],
    '--space-gap-sm':    primitives['--space-2'],
    '--space-gap-md':    primitives['--space-3'],
    '--space-gap-lg':    primitives['--space-5'],
  };

  return {
    palettes, primitives, ROLES, semanticLight, semanticDark, spacingSemantic,
    componentSemantic: componentSemantic(componentTokens, radiusConfig), layoutSemantic: layoutVars(layout),
    sizing, layout, scale, weights, chroma, elevation, states, motion,
    semanticDiagnostics: diagnostics, semanticClimate: climate,
    contrast: contrastReport({ semanticLight, semanticDark }),
  };
}

/* The one list of pairs the system promises. The report names a shortfall;
   the tests gate the computed floor and every preset. Composing a new pair in
   a sheet is not covered here: the rendered audit reads the page itself.
   Advisory, not a gate: explicit overrides are the reader's choice. */
export const CONTRAST_PAIRS = [
  { fg: '--text-primary', bg: '--surface-1' },
  { fg: '--text-secondary', bg: '--surface-2' },
  { fg: '--text-muted', bg: '--surface-1' },
  { fg: '--text-muted', bg: '--surface-2' },
  { fg: '--text-primary', bg: '--surface-2' },
  /* The action pair is the one fill every page reads. It duplicates the source
     role's pair by design: the names are the contract, the values are one. */
  { fg: '--on-action', bg: '--color-action' },
  { fg: '--on-action-container', bg: '--color-action-container' },
  { fg: '--code-keyword', bg: '--surface-3' },
  { fg: '--code-string', bg: '--surface-3' },
  { fg: '--code-fn', bg: '--surface-3' },
  { fg: '--code-comment', bg: '--surface-3' },
  /* Non-text contrast (WCAG 2.2 SC 1.4.11): a focus ring and a control
     boundary are user-visible parts, so they hold 3:1 against every surface
     they may sit on. */
  { fg: '--focus-ring', bg: '--surface-1', min: 3 },
  { fg: '--focus-ring', bg: '--surface-2', min: 3 },
  { fg: '--focus-ring', bg: '--surface-3', min: 3 },
  { fg: '--border-default', bg: '--surface-1', min: 3 },
  { fg: '--border-default', bg: '--surface-2', min: 3 },
  ...COLOR_ROLES.flatMap((role) => [
    { fg: `--color-${role}-fg`, bg: '--surface-1' },
    { fg: `--color-${role}-fg`, bg: '--surface-2' },
    /* The quiet fill is a background a page composes with a role's own ink:
       the pressed chip, the active nav row, the tinted container. */
    { fg: `--color-${role}-fg`, bg: `--color-${role}-subtle` },
    { fg: '--text-primary', bg: `--color-${role}-subtle` },
    { fg: `--on-${role}`, bg: `--color-${role}` },
    { fg: `--on-${role}-container`, bg: `--color-${role}-container` },
  ]),
];

export function contrastReport({ semanticLight, semanticDark }) {
  const violations = [];
  for (const [theme, semantic] of [['light', semanticLight], ['dark', semanticDark]]) {
    for (const { fg, bg, min = 4.5 } of CONTRAST_PAIRS) {
      const fgValue = semantic[fg];
      const bgValue = semantic[bg];
      if (!/^#[0-9a-f]{6}$/i.test(fgValue ?? '') || !/^#[0-9a-f]{6}$/i.test(bgValue ?? '')) continue;
      const ratio = contrastRatio(fgValue, bgValue);
      if (ratio < min) violations.push({ theme, fg, bg, ratio: Number(ratio.toFixed(2)), min });
    }
  }
  return { ok: violations.length === 0, violations };
}

// Header for the generated sheets. Lives here so the generator and the
// sync-check test cannot drift apart.
export const CSS_HEADER = '/* Generated by @merlin/docs-model — do not edit manually */\n\n';

export function generateCSS(themeConfig, includeLayout = true) {
  const { primitives, semanticLight, semanticDark, spacingSemantic, componentSemantic, layoutSemantic, layout } = computeTheme(themeConfig);

  const order = `@layer ${THEME_LAYERS.join(', ')};\n\n`;
  const rootLines = ['@layer tokens.primitives {', ':root {'];
  for (const [k, v] of Object.entries(primitives)) rootLines.push(`  ${k}: ${v};`);
  rootLines.push('}', '}');

  const semanticLines = ['@layer tokens.semantic {', ':root {'];
  for (const [k, v] of Object.entries(semanticLight)) semanticLines.push(`  ${k}: ${v};`);
  for (const [k, v] of Object.entries(spacingSemantic)) semanticLines.push(`  ${k}: ${v};`);
  for (const [k, v] of Object.entries(layoutSemantic)) semanticLines.push(`  ${k}: ${v};`);
  for (const [k, v] of Object.entries(componentSemantic)) semanticLines.push(`  ${k}: ${v};`);
  semanticLines.push('}', '[data-theme="dark"] {');
  for (const [k, v] of Object.entries(semanticDark)) semanticLines.push(`  ${k}: ${v};`);
  semanticLines.push('}', '}');

  const placeholders = THEME_LAYERS.slice(2).map((layer) => `@layer ${layer} {}`).join('\n');
  return order + rootLines.join('\n') + '\n' + semanticLines.join('\n') + '\n' + placeholders + '\n' + (includeLayout ? layoutCss(layout, true) : '');
}

/* The sheet node is the one output surface. `applyTheme` computes then writes,
   so a config that cannot resolve leaves the painted sheet untouched;
   `paintThemeSheet` takes a sheet a caller already resolved, which is what lets
   the store paint a value it validated before it committed. */
export function applyTheme(themeConfig) {
  return paintThemeSheet(generateCSS(themeConfig));
}

export function paintThemeSheet(css) {
  let el = document.getElementById('merlin-primitives');
  if (!el) {
    el = document.createElement('style');
    el.id = 'merlin-primitives';
    document.head.appendChild(el);
  }
  el.textContent = css;
  document.documentElement.setAttribute('data-merlin-layout', '');
  document.getElementById('merlin-brand-boot')?.remove();
  return css;
}
