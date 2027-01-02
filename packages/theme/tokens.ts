import {
  SHADE_NAMES,
  oklchToHex, oklchStr,
  contrastRatio, bestTextColor, relativeLuminance,
  maxGamutChroma, generateScale, computeOptimalShade,
  toOklab, deltaEOk, mixOklab,
} from './oklch.ts';
import type { Shade, OptimalShade } from './oklch.ts';
import { resolveSemanticHues, SEMANTIC_FIELDS } from './semantic-fields.ts';
import type { HueValidation } from './semantic-fields.ts';
import { DEFAULT_TYPE, fontVars, FONT_FAMILIES, TYPE_PRESETS, resolveFonts, resolveCode } from './fonts.ts';
import type { FontRole, CodeRole, FontFamily, FontCategory, TypePresetKey, TypeSelection, TypePreset } from './fonts.ts';
import { DEFAULT_RADIUS_STYLE, radiusVars, radiusParts, RADIUS_PARTS, ICON_CANVAS, ICON_OPTICAL_KEYLINE, ICON_ROLES, ICON_ROLE_NAMES } from './kits.ts';

export type MotionDurationKey = 'instant' | 'fast' | 'base' | 'slow' | 'drift' | 'orbit';
export type MotionEasingKey = 'standard' | 'entrance' | 'exit';
import type { RadiusKey, RadiusPart, RadiusScale, RadiusStyle } from './kits.ts';
import { THEME_LAYERS } from './axes.ts';
import { SPACE_BASE, SPACE_STEPS, resolveSizing, spaceVars } from './sizing.ts';
import type { ResolvedSizing } from './sizing.ts';
import { resolveLayout, layoutVars, layoutCss } from './layout.ts';
import type { ResolvedLayout } from './layout.ts';
import { resolveMeasure, measureVars } from './measure.ts';
import type { ResolvedMeasure } from './measure.ts';
import { resolveScale, scaleVars, resolveWeights, weightVars } from './scale.ts';
import type { ResolvedScale, ScaleConfig, WeightName } from './scale.ts';
import { resolveElevation, elevationVars, castOf } from './elevation.ts';
import type { ElevationConfig, ResolvedElevation } from './elevation.ts';
import { resolveStates, stateVars } from './states.ts';
import type { States } from './states.ts';
import { assertBlock, assertResetKeys, splitResets } from './merge.ts';
import type { Resets } from './merge.ts';
import { resolveTypeStyles } from './typography.ts';
import type { TypePosture, TypeStyleResolved } from './typography.ts';
import { diagramVars } from './diagram.ts';
import { codeVars } from './code.ts';
import { graphicsVars } from './graphics.ts';
import { MIN_DISTINCTION, separationReport } from './separation.ts';
import { CHART_SERIES_COUNT, CHART_SERIES_MIN_DISTINCTION, chartPalette } from './chart-palette.ts';
import type { ThemeSeparation } from './separation.ts';

export { MIN_DISTINCTION, SEPARATION_PAIRS, separationReport } from './separation.ts';
export type { SeparationReading, SeparationShortfall, ThemeSeparation } from './separation.ts';
export { CHART_SERIES_COUNT, CHART_SERIES_MIN_DISTINCTION, CHART_SERIES_CONTRAST, chartPalette } from './chart-palette.ts';
export type { ChartMode, ChartPaletteInput } from './chart-palette.ts';

export { resolveSemanticHues, snapTheme, SEMANTIC_FIELDS, MIN_BRAND_GAP, MIN_SEMANTIC_GAP } from './semantic-fields.ts';
export {
  FONT_ROLES, CODE_ROLES, FONT_VAR_KEYS, FONT_FAMILIES, FONT_CATEGORIES, TYPE_PRESETS, DEFAULT_TYPE,
  isFontFamily, isTypePreset, resolveFonts, resolveCode, fontStack, fontVars, familySlope, BRAND_FAMILY,
} from './fonts.ts';
export {
  TYPE_VOICES, TYPE_STYLES, TYPE_INTENTS, TYPE_POSTURES, TEXT_STYLE_KEYS,
  VOICE_FACE, typeCssVars, typeLaw, resolveTypeStyles,
} from './typography.ts';
export type { FontRole, CodeRole, FontFamily, FontCategory, TypePresetKey, TypeSelection, FontFace } from './fonts.ts';

export type ColourRole = 'primary' | 'accent' | 'tertiary' | 'error' | 'warning' | 'success';
export type ActionRole = 'accent' | 'primary';
export type HueRole = 'neutral' | 'tertiary' | 'error' | 'warning' | 'success';

/* A config or a caller may clear one nested value instead of
   dropping its block: `null` on a leaf is the reset marker, and `merge.ts`
   owns the type that states it. A resolved config never holds a null, so only
   the input types carry it. */
export type { Resets } from './merge.ts';

/* Public computeTheme input is a direct config, not a layered merge. Null reset
   markers are only meaningful after composing layers with mergeLayers. */
export type { ResolvedLayout } from './layout.ts';
export type { ResolvedMeasure } from './measure.ts';
export type { ResolvedSizing } from './sizing.ts';
export type { SemanticDiagnostics, SemanticViolation } from './semantic-fields.ts';

export type ThemeInput = Partial<ThemeConfig>;

export type ThemeConfig = {
  primaryHue: number;
  accentHue: number;
  roleHues?: Partial<Record<HueRole, number>>;
  chroma?: Partial<Record<ColourRole | 'neutral', number>>;
  palette?: Partial<Record<ColourRole | 'neutral', Record<string, string>>>;
  action?: ActionRole;
  families?: TypeSelection;
  weights?: Partial<Record<WeightName, number>>;
  scale?: ScaleConfig;
  radius?: RadiusStyle | RadiusScale;
  sizing?: Partial<ResolvedSizing>;
  layout?: Partial<ResolvedLayout>;
  measure?: Partial<ResolvedMeasure>;
  elevation?: ElevationConfig;
  states?: Partial<States>;
  semantic?: { light?: Record<string, string>; dark?: Record<string, string> };
  components?: Record<string, string>;
  motion?: {
    durations?: Partial<Record<MotionDurationKey, string>>;
    easing?: Partial<Record<MotionEasingKey, string>>;
  };
};

/* A merged config resolves every block, so callers read required values. The
   type is derived from the input type so the two never drift. */
export type ResolvedThemeConfig = Omit<
  ThemeConfig,
  'chroma' | 'scale' | 'weights' | 'sizing' | 'layout' | 'measure' | 'elevation' | 'states' | 'motion'
> & {
  chroma: Record<ColourRole | 'neutral', number>;
  scale: ResolvedScale;
  weights: Record<WeightName, number>;
  sizing: ResolvedSizing;
  layout: ResolvedLayout;
  measure: ResolvedMeasure;
  elevation: ResolvedElevation;
  states: States;
  motion: {
    durations: Record<MotionDurationKey, string>;
    easing: Record<MotionEasingKey, string>;
  };
};

export type ResolvedMotion = {
  durations: Record<MotionDurationKey, string>;
  easing: Record<MotionEasingKey, string>;
  instant: readonly string[];
};

export type PaletteShade = Omit<Shade, 'name'> & {
  name: number | string;
  isCTA?: boolean;
  textColor?: string;
  textCR?: number;
  score?: number;
};

export type PaletteScale = PaletteShade[] & {
  label?: string;
  ctaLight: OptimalShade;
  ctaDark: OptimalShade;
};

export type RoleConfig = {
  hue: number;
  peakChromaFraction: number;
  forceWhiteText?: boolean;
  label: string;
};

export type ThemeTypography = {
  posture: TypePosture;
  styles: Record<string, TypeStyleResolved>;
};

export type { Shade } from './oklch.ts';

export type ThemeContrast = {
  ok: boolean;
  violations: Array<{ theme: string; fg: string; bg: string; ratio: number; min: number }>;
};

export type Theme = {
  primitives: Record<string, string>;
  palettes: Record<string, PaletteScale>;
  ROLES: Record<string, unknown>;
  semanticLight: Record<string, string>;
  semanticDark: Record<string, string>;
  spacingSemantic: Record<string, string>;
  componentSemantic: Record<string, string>;
  layoutSemantic: Record<string, string>;
  measureSemantic: Record<string, string>;
  sizing: ResolvedSizing;
  layout: ResolvedLayout;
  measure: ResolvedMeasure;
  scale: ResolvedScale;
  weights: Record<WeightName, number>;
  chroma: Record<ColourRole | 'neutral', number>;
  elevation: ResolvedElevation;
  states: States;
  motion: ResolvedMotion;
  typography: ThemeTypography;
  semanticDiagnostics: HueValidation;
  semanticClimate: number;
  contrast: ThemeContrast;
  separation: ThemeSeparation;
};

export const DEFAULT_THEME: ThemeConfig = {
  primaryHue: 280, // wizard archetype — intentional, see COLOR_GUIDE § intentional ownership
  accentHue: 90,
  families: DEFAULT_TYPE,
  /* Prose, lists, and leads share one readable cap so every reading block
     stays at a measured line length; headings and band objects fill their
     slot. */
  measure: { reading: '60ch' },
};

/* User density is a unitless multiplier. Component dimensions wrap their base
   value in calc() so one reader choice scales every control. Artwork geometry
   reads `--page-u`, so it follows the same one number. */
export const density = (value: string): string => `calc(${value} * var(--density, 1))`;

/* One art unit: a quarter of the base step. At the default density it is 1px,
   so the existing 1:1 art values stay identical; a density change scales the
   whole illustration with the controls. */
export const PAGE_UNIT = 'calc(var(--space-1) * 0.25)';

/* A hairline is a value, not a length scale. Two widths cover every stroke. */
export const BORDER_WIDTH: { width: string; strong: string } = { width: '1px', strong: '2px' };

export { SPACE_BASE, SPACE_STEPS };

/* Chroma is an axis, not a constant: an achromatic brand and a loud one are
   both one number, never eleven hex overrides. The semantic three keep their
   solved peak as the default, so the climate rule stays the single source. */
export const DEFAULT_CHROMA: Readonly<Record<ColourRole | 'neutral', number>> = Object.freeze({
  primary: 0.65,
  accent: 0.95,
  tertiary: 0.55,
  neutral: 0.09,
  error: SEMANTIC_FIELDS.error.peakChromaFraction,
  warning: SEMANTIC_FIELDS.warning.peakChromaFraction,
  success: SEMANTIC_FIELDS.success.peakChromaFraction,
});
export const CHROMA_KEYS: Array<ColourRole | 'neutral'> = Object.keys(DEFAULT_CHROMA) as Array<ColourRole | 'neutral'>;

function chromaReference(role: string): number {
  const value = (DEFAULT_CHROMA as Record<string, number>)[role];
  if (value === undefined) throw new Error(`chroma: unknown role "${role}"`);
  return value;
}

/* A null leaf is the reset marker this package owns (`merge.ts`): a config may
   set `chroma.accent` and a later layer may clear it back to the floor without
   dropping the whole block. The resolver sees the same marker, so the two
   cannot disagree, and a reset on an unknown role is still a typo. */
export function resolveChroma(overrides: Resets<ThemeConfig['chroma']> = {}): Record<ColourRole | 'neutral', number> {
  const { concrete, reset } = splitResets(overrides);
  assertResetKeys('chroma', 'role', CHROMA_KEYS, reset);
  const chroma: Record<string, unknown> = { ...DEFAULT_CHROMA, ...concrete };
  for (const [role, value] of Object.entries(chroma)) {
    if (!(CHROMA_KEYS as string[]).includes(role)) throw new Error(`chroma: unknown role "${role}"`);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`chroma.${role}: expected a number 0–1`);
    }
  }
  return chroma as Record<ColourRole | 'neutral', number>;
}

/* Semantic chroma follows the climate as well as the hue: a strong warm or cool
   brand lifts the signal slightly, so no semantic token is ever static. */
function semanticChroma(role: string, climate: number, chroma: Record<ColourRole | 'neutral', number>): number {
  const value = (chroma as Record<string, number>)[role];
  if (value === undefined) throw new Error(`chroma: unknown role "${role}"`);
  return value * (0.9 + 0.2 * Math.abs(climate));
}

function semanticRole(
  role: 'error' | 'warning' | 'success',
  hues: Record<string, number>,
  climate: number,
  chroma: Record<ColourRole | 'neutral', number>,
): RoleConfig {
  const hue = hues[role] ?? 0;
  return {
    hue,
    peakChromaFraction: semanticChroma(role, climate, chroma),
    label: `${role[0]?.toUpperCase() ?? ''}${role.slice(1)} (H=${hue.toFixed(1)})`,
  };
}

function buildRoles(
  primaryHue: number,
  accentHue: number,
  hues: Record<string, number>,
  climate: number,
  chroma: Record<ColourRole | 'neutral', number>,
): Record<string, RoleConfig> {
  return {
    primary:  { hue: primaryHue, peakChromaFraction: chroma.primary, forceWhiteText: true, label: `Primary (H=${primaryHue})` },
    accent:   { hue: accentHue,  peakChromaFraction: chroma.accent, label: `Accent (H=${accentHue})` },
    tertiary: { hue: hues['tertiary'] ?? 0, peakChromaFraction: chroma.tertiary, label: `Tertiary (H=${(hues['tertiary'] ?? 0).toFixed(1)})` },
    neutral:  { hue: hues['neutral'] ?? 0, peakChromaFraction: chroma.neutral, label: 'Neutral (brand-tinted)' },
    error:    semanticRole('error', hues, climate, chroma),
    warning:  semanticRole('warning', hues, climate, chroma),
    success:  semanticRole('success', hues, climate, chroma),
  };
}

function buildPalettes(ROLES: Record<string, RoleConfig>, lightBg: string, darkBg: string): Record<string, PaletteScale> {
  const palettes: Record<string, PaletteScale> = {};
  for (const [role, cfg] of Object.entries(ROLES)) {
    const scale = Object.assign(generateScale(cfg.hue, cfg.peakChromaFraction), {}) as PaletteScale;
    scale.label = cfg.label;

    /* The fill keeps the solved lightness and takes the role's chroma. The
       reference chroma maps to 1, so the default config is unchanged and
       `chroma: 0` really is achromatic. */
    const chromaFactor = cfg.peakChromaFraction / chromaReference(role);
    const optLight = computeOptimalShade(cfg.hue, lightBg, cfg.forceWhiteText, chromaFactor);
    const optDark = computeOptimalShade(cfg.hue, darkBg, cfg.forceWhiteText, chromaFactor);
    if (!optLight) throw new Error(`No WCAG AA shade for hue ${cfg.hue} on light bg`);
    if (!optDark) throw new Error(`No WCAG AA shade for hue ${cfg.hue} on dark bg`);

    scale.ctaLight = { ...optLight };
    scale.ctaDark = { ...optDark };

    scale.push(
      { name: 'cta-light', ...optLight, hue: cfg.hue, oklch: oklchStr(optLight.L, optLight.C, cfg.hue), isCTA: true },
      { name: 'cta-dark', ...optDark, hue: cfg.hue, oklch: oklchStr(optDark.L, optDark.C, cfg.hue), isCTA: true },
    );

    palettes[role] = scale;
  }
  return palettes;
}

function buildPrimitives(
  palettes: Record<string, PaletteScale>,
  fonts: Record<FontRole, FontFamily>,
  code: Record<CodeRole, FontFamily>,
  radius: RadiusStyle | RadiusScale,
  sizing: ResolvedSizing,
): Record<string, string> {
  const primitives: Record<string, string> = {};

  for (const [role, scale] of Object.entries(palettes)) {
    for (const s of scale) primitives[`--color-${role}-${s.name}`] = s.hex;
    primitives[`--color-${role}-cta-light`] = scale.ctaLight.hex;
    primitives[`--color-${role}-cta-dark`] = scale.ctaDark.hex;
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

function primitive(primitives: Record<string, string>, key: string): string {
  const value = primitives[key];
  if (value === undefined) throw new Error(`theme: missing primitive "${key}"`);
  return value;
}

function palette(palettes: Record<string, PaletteScale>, role: string): PaletteScale {
  const value = palettes[role];
  if (value === undefined) throw new Error(`theme: missing palette "${role}"`);
  return value;
}

function resolveSemanticLight(role: string, palettes: Record<string, PaletteScale>, primitives: Record<string, string>): Record<string, string> {
  const p = palette(palettes, role);
  return {
    [`--color-${role}`]:           p.ctaLight.hex,
    [`--on-${role}`]:              p.ctaLight.textColor,
    [`--color-${role}-fg`]:        primitive(primitives, `--color-${role}-600`),
    [`--color-${role}-subtle`]:    primitive(primitives, `--color-${role}-50`),
    [`--color-${role}-container`]: primitive(primitives, `--color-${role}-100`),
    [`--on-${role}-container`]:    primitive(primitives, `--color-${role}-950`),
  };
}

function resolveSemanticDark(role: string, palettes: Record<string, PaletteScale>, primitives: Record<string, string>): Record<string, string> {
  const p = palette(palettes, role);
  return {
    [`--color-${role}`]:           p.ctaDark.hex,
    [`--on-${role}`]:              p.ctaDark.textColor,
    [`--color-${role}-fg`]:        primitive(primitives, `--color-${role}-300`),
    [`--color-${role}-subtle`]:    primitive(primitives, `--color-${role}-950`),
    [`--color-${role}-container`]: primitive(primitives, `--color-${role}-800`),
    [`--on-${role}-container`]:    primitive(primitives, `--color-${role}-100`),
  };
}

/* The action family is a rename of the chosen role's family. It is resolved
   last, so a config that pins the role's ink or tint carries it through. The
   page reads one name; the config changes one axis. */
function actionRoles(semantic: Record<string, string>, role: string): Record<string, string> {
  const read = (prefix: string, suffix: string) => semantic[`${prefix}${role}${suffix}`];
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
  return family as Record<string, string>;
}

/* The hat's five inks are illustration roles, not UI roles. The contour is
   line art: it stays the darkest ink in both themes so folds read as ink, not
   as highlights. Dark lifts only the body, shadow and emboss fills to separate
   them from the dark plate; it never flips the contour. The emboss is two
   rungs above the body in each theme, so the letter keeps a visible edge on
   the brim face instead of collapsing into it. The accent is the role fill,
   not `accent-fg`: ornaments are flat ink on the mark, not text that must pass
   contrast, and `accent-fg` turns the light-mode stars into dark mustard. */
type BrandInks = {
  '--brand-outline': string;
  '--brand-body': string;
  '--brand-shadow': string;
  '--brand-emboss': string;
  '--brand-accent': string;
};

function brandInkRoles(
  primitives: Record<string, string>,
  bodyStep: number,
  shadowStep: number,
  accent: string,
): BrandInks {
  return {
    '--brand-outline': primitive(primitives, '--color-primary-950'),
    '--brand-body':    primitive(primitives, `--color-primary-${bodyStep}`),
    '--brand-shadow':  primitive(primitives, `--color-primary-${shadowStep}`),
    '--brand-emboss':  primitive(primitives, `--color-primary-${bodyStep - 200}`),
    '--brand-accent':  accent,
  };
}

/* Code inks sit on --surface-3, one step deeper than the page/surface pair.
   The -fg family is calibrated for --surface-1 and --surface-2, so it would
   fall under AA on the muted well. Keep one semantic family for each surface:
   each syntax role reads one config-aware colour family at the same step. */
function codeInkRoles(primitives: Record<string, string>, step: number): Record<string, string> {
  return {
    '--code-keyword':  primitive(primitives, `--color-tertiary-${step}`),
    '--code-string':   primitive(primitives, `--color-success-${step}`),
    '--code-fn':       primitive(primitives, `--color-accent-${step}`),
    '--code-comment':  primitive(primitives, `--color-neutral-${step}`),
    '--code-type':     primitive(primitives, `--color-primary-${step}`),
    '--code-constant': primitive(primitives, `--color-warning-${step}`),
  };
}

/* Merge the six colour-role families in order. One loop keeps the insertion
   order the CSS output depends on; a spread of an array of sources would hide
   that order from the type checker. */
function colourRoleTokens(
  palettes: Record<string, PaletteScale>,
  primitives: Record<string, string>,
  dark: boolean,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const role of COLOR_ROLES) {
    Object.assign(out, dark ? resolveSemanticDark(role, palettes, primitives) : resolveSemanticLight(role, palettes, primitives));
  }
  return out;
}

export const COLOR_ROLES: ColourRole[] = ['primary', 'accent', 'tertiary', 'error', 'warning', 'success'];
/* The two roles a brand may route its action fill through. The pair is closed:
   error and warning are signals, not brand actions. */
export const ACTION_ROLES: ActionRole[] = ['accent', 'primary'];
/* A palette override may move any ramp, neutral included. Derived from the
   colour roles so the two lists cannot drift. */
export const PALETTE_ROLES: Array<ColourRole | 'neutral'> = [...COLOR_ROLES, 'neutral'];
export const PALETTE_STEPS: string[] = [...SHADE_NAMES.map(String), 'cta', 'cta-light', 'cta-dark'];
/* Roles a brand may re-hue without leaving the semantic solver. Primary and
   accent have their own axes; the rest are the semantic climate plus the
   decorative third ramp. */
export const ROLE_HUE_KEYS: HueRole[] = ['neutral', 'tertiary', 'error', 'warning', 'success'];

/* Explicit palette overrides are values, not derived data. A theme or a reader
   may replace one step; everything else keeps the computed ramp. Values stay
   inert strings here: contrast is reported elsewhere, never used to reject. */
export function assertColorValue(role: string, step: string, value: unknown): void {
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

function applyPaletteOverrides(palettes: Record<string, PaletteScale>, overrides: ThemeConfig['palette'] = {}): void {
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
      const entry = scale.find((shade) => String(shade.name) === step);
      if (!entry) throw new Error(`palette.${role}: unknown step "${step}"`);
      entry.hex = value;
      if (entry.isCTA) {
        const key = step === 'cta-light' ? 'ctaLight' : 'ctaDark';
        scale[key] = { ...scale[key], hex: value, textColor: ink };
      }
    }
  }
}

function resolveHues(
  primaryHue: number,
  accentHue: number,
  roleHues: ThemeConfig['roleHues'],
): { hues: Record<string, number>; climate: number; brandAngle: number; diagnostics: HueValidation } {
  const resolved = resolveSemanticHues(primaryHue, accentHue);
  /* Tertiary is decorative, not a signal: it sits 60° off the brand climate so
     it never reads as a status colour. A theme may pin it like any role. */
  const hues: Record<string, number> = {
    ...resolved.hues,
    neutral: primaryHue,
    tertiary: (resolved.brandAngle + 60) % 360,
  };
  for (const [role, hue] of Object.entries(roleHues ?? {})) {
    if (!(ROLE_HUE_KEYS as string[]).includes(role)) {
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
   component sheet. The four curves name intent, not a shape. Float is the
   seamless looping curve: zero-speed ends keep an eased loop from snapping. */
export const DEFAULT_MOTION = Object.freeze({
  durations: Object.freeze({ instant: '80ms', fast: '150ms', base: '240ms', slow: '400ms', drift: '20s', orbit: '36s' }),
  easing: Object.freeze({
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    entrance: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
    exit: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
    float: 'cubic-bezier(0.37, 0, 0.63, 1)',
  }),
  /* The properties a state may change without a timeline. A discrete swap has
     no midpoint, and a focus ring must never lag the key that asked for it.
     The state-delta gate reads this list, so "never animates" is one fact. */
  instant: Object.freeze([
    'content', 'cursor', 'display', 'visibility', 'pointer-events',
    'outline', 'outline-color', 'outline-offset', 'outline-style', 'outline-width',
    'stroke', 'stroke-width',
  ]),
});

function componentSemantic(
  overrides: Record<string, string> = {},
  parts: Record<RadiusPart, RadiusKey> = RADIUS_PARTS,
): Record<string, string> {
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
       (M3: field 4, button full). Separate names keep one theme from squaring
       the field to give the button its stadium. Each reads its own rung. */
    '--field-radius': `var(--radius-${parts.field})`,
    '--focus-ring-width': density('3px'),
    /* The air between the ring and the box it marks. One token so a page
       never measures a second offset. */
    '--focus-ring-offset': density('3px'),
    '--badge-air': density('0.125rem'),
    /* A pill's radius is half its line-plus-air, and its inline pad clears that
       radius, so a cap never reaches into the label. The plate adds its hairline
       outside the box: one pixel less than a full pill is still a capsule. */
    '--badge-radius': 'min(var(--radius-full), calc((var(--font-size-caption) * var(--font-leading-caption) + 2 * var(--badge-air)) / 2))',
    '--badge-pad-inline': 'max(var(--space-2), var(--badge-radius))',
    '--badge-pad': 'var(--badge-air) var(--badge-pad-inline)',
    '--badge-gap': density('0.25rem'),
    '--badge-dot': density('0.375rem'),
    '--input-pad': `${density('0.5rem')} ${density('0.75rem')}`,
    '--input-label-gap': density('0.25rem'),
    /* A select is a field plus its kit chevron: the end pad clears the icon
       box and its gap, so the chosen label can never slide under the glyph. */
    '--select-pad-end': 'calc(var(--space-2) + var(--icon-size-4xl) + var(--space-2))',
    /* A slider is a panel item: the basis token owns its intrinsic column width
       and the max token caps a stretched track, so any wrap container lays it
       into dynamic columns without page-side layout. */
    '--slider-basis': density('26rem'),
    '--slider-max': 'calc(var(--slider-basis) * 1.5)',
    '--slider-swatch': density('0.75rem'),
    '--slider-track': density('0.375rem'),
    '--slider-thumb': density('1.125rem'),
    /* Field touch floor and search trigger touch floor. The floor does not
       follow density: a theme may compact a desktop control, not a finger. */
    '--field-touch-min': '44px',
    '--search-trigger-touch-min': '44px',
    /* One pointer floor for chrome and shell targets. Density may compact a
       control, never a finger. */
    '--touch-target-min': '44px',
    '--code-inset-block': density('1rem'),
    '--code-inset-inline': density('1.25rem'),
    '--code-pad': 'var(--code-inset-block) var(--code-inset-inline)',
    '--code-header-gap': 'var(--space-3)',
    /* The header shares the code's inline edge so metadata and actions align
       with the glyph column. */
    '--code-header-pad': 'var(--space-1) var(--code-inset-inline)',
    '--code-heading-gap': 'var(--space-2)',
    '--code-actions-gap': 'var(--space-1)',
    '--code-gutter-gap': 'var(--space-3)',
    '--agent-icon': density('1.75rem'),
    '--agent-dot': density('0.375rem'),
    '--agent-pulse': '1.5s',
    '--disclosure-min-block': density('2.75rem'),
    /* A callout is a tinted well for an inline aside: the surface owns fill,
       border, and radius; these tokens own its inner rhythm. */
    '--callout-pad': 'var(--space-4)',
    '--callout-gap': 'var(--space-2)',
    /* A kit sheet names its rhythm; it never reads a space rung. Pages and the
       definitions below own the scale, so a theme retunes one slot and every
       reader follows. */
    '--card-pad': 'var(--space-4)',
    '--card-gap': 'var(--space-3)',
    '--card-header-gap': 'var(--space-3)',
    '--card-heading-gap': 'var(--space-1)',
    '--card-eyebrow-gap': 'var(--space-1)',
    '--card-icon-gap': 'var(--space-2)',
    '--card-actions-gap': 'var(--space-2)',
    /* A diagram inspector is a narrow reading rail: compact padding gives the
       note voice enough measure to read without widening the rail past the
       drawing's own reading threshold. */
    '--inspector-pad': 'var(--space-3)',
    '--inspector-gap': 'var(--space-3)',
    '--inspector-chip-pad': 'var(--space-1)',
    '--inspector-reveal-offset': 'var(--space-1)',
    /* Page-tier components. The page shell owns the section rhythm; these
       tokens own the parts inside a heading, a prose block, a feature group,
       an action group, and a figure. */
    '--header-gap': 'var(--space-3)',
    '--header-row-gap': 'var(--space-3)',
    '--header-lead-gap': 'var(--space-2)',
    /* Icons sit on one normalized canvas (ICON_CANVAS), so the box is derived
       from the title's cap height once and every kit follows the heading role. */
    '--header-icon-size': `calc(${+(ICON_OPTICAL_KEYLINE / ICON_CANVAS.activeFraction).toFixed(3)}cap)`,
    '--header-icon-gap': '0.3em',
    '--prose-gap': 'var(--space-4)',
    '--prose-heading-gap': 'var(--space-6)',
    '--prose-list-gap': 'var(--space-2)',
    '--prose-list-indent': 'var(--space-5)',
    '--inline-code-pad': 'var(--space-0_5) var(--space-1_5)',
    '--prose-quote-indent': 'var(--space-4)',
    '--prose-link-offset': 'var(--space-0_5)',
    '--feature-grid-gap': 'var(--space-4)',
    '--feature-item-gap': 'var(--space-1)',
    '--feature-icon-gap': 'var(--space-2)',
    '--feature-pad': 'var(--space-4)',
    '--feature-col-min': density('12rem'),
    /* A ruled index separates cells with a hairline and air instead of boxes.
       The larger rhythm keeps three columns readable at a short measure. */
    '--feature-ruled-gap-block': 'var(--space-10)',
    '--feature-ruled-gap-inline': 'var(--space-8)',
    '--feature-ruled-item-gap': 'var(--space-3)',
    '--feature-ruled-pad': 'var(--space-5)',
    '--feature-plate-size': density('2.25rem'),
    '--feature-plate-icon': 'var(--icon-size-7xl)',
    '--feature-plate-radius': 'var(--radius-lg)',
    '--cta-gap': 'var(--space-3)',
    /* The reading-order pager is a band of doors. One slot owns its seam,
       pads, and arrow travel, so a theme or density moves them together. */
    '--pager-gap': 'var(--space-3)',
    '--pager-seam': 'var(--space-seam-lg)',
    '--pager-pad-block': 'var(--space-3)',
    '--pager-pad-inline': 'var(--space-4)',
    '--pager-label-gap': 'var(--space-1)',
    '--pager-arrow-gap': 'var(--space-2)',
    '--pager-arrow-nudge': 'var(--space-1)',
    '--figure-gap': 'var(--space-3)',
    '--figure-caption-gap': 'var(--space-2)',
    '--figure-pad': 'var(--space-4)',
    /* The token rail is a compact evidence strip. One pair of lengths keeps
       every page from inventing its own swatch rhythm. */
    '--token-row-gap': 'var(--space-3)',
    '--token-row-item-gap': 'var(--space-2)',
    '--token-row-swatch': 'var(--space-4)',
    ...graphicsVars(),
    ...diagramVars(),
    ...codeVars(),
    '--disclosure-gap': 'var(--space-2)',
    '--disclosure-pad-block': 'var(--space-4)',
    '--disclosure-pad-inline': 'var(--space-4)',
    '--disclosure-mark-gap': 'var(--space-2)',
    /* A tab strip is a rail on one side. The rail width is a density length, not
       a page unit, so the kit and an illustration cannot share a number. */
    '--tabs-pad-block': 'var(--space-2)',
    '--tabs-pad-inline': 'var(--space-3)',
    '--tabs-icon-gap': 'var(--space-2)',
    '--tabs-min-block': density('2.75rem'),
    '--tabs-marker': density('0.125rem'),
    '--tabs-rail': density('9rem'),
    '--tabs-rail-narrow': density('5rem'),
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
    '--numbered-index': 'var(--space-8)',
    '--numbered-item-gap': 'var(--space-3)',
    '--numbered-item-pad': 'var(--space-3)',
    /* One indentation geometry: the nested group owns the step, the row owns
       the inset, and a guide reimburses its margin so both child list types
       land on the same text column. */
    '--nest-indent': 'var(--space-3)',
    '--nest-row-pad-block': 'var(--space-1)',
    '--nest-row-pad-inline': 'var(--space-2)',
    '--nest-group-gap': 'var(--space-0_5)',
    '--nest-guide-width': 'var(--border-width)',
    '--nest-guide-inset': 'var(--space-2)',
    '--definition-gap-block': 'var(--space-3)',
    '--definition-gap-inline': 'var(--space-4)',
    '--definition-item-gap': 'var(--space-1)',
    '--definition-term-column': '14ch',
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
    /* Icon roles resolve one fill opacity; the default is the chrome role. */
    ...Object.fromEntries(ICON_ROLE_NAMES.map((role) => [`--icon-fill-${role}`, ICON_ROLES[role].fill])),
    '--icon-fill-opacity': 'var(--icon-fill-chrome)',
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

export function assertTokenValue(name: string, value: unknown): void {
  const safe = typeof value === 'string' && value.length <= 200 &&
    value.trim() === value && value !== '' && !UNSAFE_TOKEN_VALUE.test(value);
  if (!safe) throw new Error(`${name}: not a safe CSS value`);
}

function assertTokenBlock(block: unknown, keys: string[], owner: string): void {
  if (block === null || typeof block !== 'object' || Array.isArray(block)) {
    throw new Error(`${owner}: an object is required`);
  }
  for (const [key, value] of Object.entries(block as Record<string, unknown>)) {
    if (!keys.includes(key)) throw new Error(`${owner}: unknown token "${key}"`);
    assertTokenValue(`${owner}.${key}`, value);
  }
}

type EngineKeys = { light: string[]; dark: string[]; components: string[] };

let defaultKeys: EngineKeys | undefined;
let resolvingKeys = false;
/* Key discovery calls computeTheme once, and computeTheme validates empty
   override blocks through this function. Re-entry therefore sees no keys: the
   inner call has no overrides, so the empty list is never consulted. */
function engineKeys(): EngineKeys {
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

export function semanticTokenKeys(): { light: string[]; dark: string[] } {
  const keys = engineKeys();
  return { light: [...keys.light], dark: [...keys.dark] };
}

export function componentTokenKeys(): string[] {
  return [...engineKeys().components];
}

export function resolveSemanticOverrides(
  overrides: Resets<ThemeConfig['semantic']> = {},
): { light: Record<string, string>; dark: Record<string, string> } {
  /* Absent and the reset marker (`merge.ts`) both mean "this layer pins no
     token"; anything but a map is a shape error. */
  assertBlock('semantic', overrides);
  /* A whole-block null is the reset marker: this layer pins no token. Read
     through one map so a null cannot reach a property read below. */
  const input = (overrides ?? {}) as Record<string, unknown>;
  for (const theme of Object.keys(input)) {
    if (theme !== 'light' && theme !== 'dark') throw new Error(`semantic: unknown theme "${theme}"`);
  }
  const keys = semanticTokenKeys();
  /* A null token clears a pin from the layer below, so the engine's own solve
     is back in charge of that pair. */
  const themes: Record<string, string[]> = { light: keys.light, dark: keys.dark };
  const resolved: Record<string, Record<string, string>> = {};
  for (const [theme, tokenKeys] of Object.entries(themes)) {
    assertBlock(`semantic.${theme}`, input[theme]);
    const { concrete, reset } = splitResets(input[theme]);
    assertResetKeys(`semantic.${theme}`, 'token', tokenKeys, reset);
    resolved[theme] = concrete as Record<string, string>;
  }
  for (const theme of ['light', 'dark']) {
    for (const key of Object.keys(resolved[theme] ?? {})) {
      if (/^--(?:color|on)-action(?:-|$)/.test(key)) {
        throw new Error(`semantic.${theme}.${key}: derived from the action axis`);
      }
    }
  }
  const light = resolved['light'] ?? {};
  const dark = resolved['dark'] ?? {};
  assertTokenBlock(light, keys.light, 'semantic.light');
  assertTokenBlock(dark, keys.dark, 'semantic.dark');
  return { light, dark };
}

/* Radius parts are rungs on the scale: a raw length here would be a second
   shape source. The axis is `radius.control` / `radius.field`. */
const DERIVED_COMPONENT = new Set(['--control-radius', '--field-radius']);

export function resolveComponentOverrides(overrides: Resets<ThemeConfig['components']> = {}): Record<string, string> {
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
  return { ...(concrete as Record<string, string>) };
}

const DURATION = /^\d+(?:\.\d+)?(?:ms|s)$/;
const EASING = /^(?:linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier\([^)]*\)|steps\([^)]*\))$/;

function assertMotionPart(value: unknown, pattern: RegExp, name: string): void {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error(`${name}: not a CSS ${pattern === DURATION ? 'duration' : 'easing'}`);
}

/* Motion is a two-group block so a duration and a curve can never share a
   name. Unknown groups and keys fail; the emitted names are derived. */
export function resolveMotion(overrides: Resets<ThemeConfig['motion']> = {}): ResolvedMotion {
  const input = (overrides ?? {}) as Record<string, unknown>;
  for (const group of Object.keys(input)) {
    if (group !== 'durations' && group !== 'easing') throw new Error(`motion: unknown group "${group}"`);
  }
  /* A null duration or curve returns that name to the engine's own table. */
  const groups: Record<string, string[]> = {
    durations: Object.keys(DEFAULT_MOTION.durations),
    easing: Object.keys(DEFAULT_MOTION.easing),
  };
  const concrete: Record<string, Record<string, string>> = {};
  for (const [group, names] of Object.entries(groups)) {
    assertBlock(`motion.${group}`, input[group]);
    const split = splitResets(input[group]);
    assertResetKeys(`motion.${group}`, 'key', names, split.reset);
    concrete[group] = split.concrete as Record<string, string>;
  }
  const durations = { ...DEFAULT_MOTION.durations, ...concrete['durations'] };
  const easing = { ...DEFAULT_MOTION.easing, ...concrete['easing'] };
  for (const key of Object.keys(durations)) {
    if (!(key in DEFAULT_MOTION.durations)) throw new Error(`motion.durations: unknown key "${key}"`);
    assertMotionPart((durations as Record<string, unknown>)[key], DURATION, `motion.durations.${key}`);
  }
  for (const key of Object.keys(easing)) {
    if (!(key in DEFAULT_MOTION.easing)) throw new Error(`motion.easing: unknown key "${key}"`);
    assertMotionPart((easing as Record<string, unknown>)[key], EASING, `motion.easing.${key}`);
  }
  /* `instant` is contract, not brand input: a reader may slow the axis, never
     declare a painted property non-animatable. No override group is accepted. */
  return {
    durations,
    easing,
    instant: [...DEFAULT_MOTION.instant],
  };
}

function motionVars(motion: ResolvedMotion): Record<string, string> {
  return {
    ...Object.fromEntries(Object.entries(motion.durations).map(([key, value]) => [`--motion-${key}`, value])),
    ...Object.fromEntries(Object.entries(motion.easing).map(([key, value]) => [`--ease-${key}`, value])),
  };
}

/* Muted is text, not decoration: it holds AA on the lightest surface it may
   sit on. The ink is interpolated between the two ramp steps that bracket the
   floor instead of pinning a step, so a theme's chroma cannot drop muted text
   under 4.5:1 without the contrast report catching it. */
function solvedInk(scale: PaletteScale, surfaceHex: string, fromName: number, toName: number, min = 4.6): string {
  const from = scale.find((step) => step.name === fromName);
  const to = scale.find((step) => step.name === toName);
  if (!from || !to) throw new Error(`solvedInk: no ramp step ${fromName}→${toName}`);
  if (contrastRatio(from.hex, surfaceHex) >= min) return from.hex;
  const at = (t: number) => oklchToHex(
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

function headingCategory(family: FontFamily): FontCategory {
  const face = FONT_FAMILIES[family];
  if (!face) throw new Error(`Unknown font family "${family}"`);
  return face.category;
}

function presetPosture(preset: TypePresetKey | null | undefined): TypePosture {
  const key = preset ?? DEFAULT_TYPE.preset;
  const resolved = (TYPE_PRESETS as Record<string, TypePreset>)[key];
  if (!resolved) throw new Error(`Unknown type preset "${key}"`);
  return resolved.posture;
}

/* A quiet tile is seen against two surfaces: the band it sits in and the frame
   behind the drawing. The base fill is the role's calm tint. When a theme
   collapses that tint onto a surface, one lightness step re-separates it
   without changing the role hue. The tile moves; the band never does. */
const QUIET_SURFACES = ['--surface-1'] as const;
const QUIET_STEP = 0.015;
const QUIET_MAX_STEPS = 6;

const minDistance = (fill: string, surfaces: readonly string[]): number =>
  Math.min(...surfaces.map((surface) => deltaEOk(fill, surface) ?? 0));

const shiftLightness = (value: string, delta: number): string | null => {
  const lab = toOklab(value);
  if (lab === null) return null;
  const [lightness, a, b] = lab;
  const chroma = Math.hypot(a, b);
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  return oklchToHex(Math.min(0.99, Math.max(0.03, lightness + delta)), chroma, hue);
};

/* Both directions are tried; the first candidate that clears the floor wins.
   Without one, the farthest candidate is kept so the shortfall is as small as
   the step allows and the gate names it. */
const separateFromSurfaces = (base: string, surfaces: readonly string[]): string => {
  let best = base;
  let bestScore = minDistance(base, surfaces);
  if (bestScore >= MIN_DISTINCTION) return base;
  for (let step = 1; step <= QUIET_MAX_STEPS; step += 1) {
    for (const delta of [step * QUIET_STEP, -step * QUIET_STEP]) {
      const candidate = shiftLightness(base, delta);
      if (candidate === null) continue;
      const score = minDistance(candidate, surfaces);
      if (score > bestScore) { best = candidate; bestScore = score; }
      if (score >= MIN_DISTINCTION) return candidate;
    }
  }
  return best;
};

/* The deck tile is the product's entry: the accent field with the primary
   keyline. Two role families meet in one panel — the field marks the product's
   moment, the violet rim ties it to the brand and separates it from the
   accent-edged automation tiles. The key declares the brand mark, so the gold
   is not read as a tone. A theme may pin any of the three; a pinned value
   wins. Values, not aliases: `@property` cannot take a `var()` initial value,
   and the contrast report resolves every promised pair to a colour. */
function deckRoles(semantic: Record<string, string>): void {
  const field = semantic['--color-accent-container'];
  const ink = semantic['--on-accent-container'];
  const rim = semantic['--color-primary-fg'];
  if (field === undefined || ink === undefined || rim === undefined) {
    throw new Error('theme: the deck tile needs the accent field, its ink, and the primary edge');
  }
  const roles: Record<string, string> = {
    '--bg-deck': field,
    '--text-deck': ink,
    '--border-deck': rim,
  };
  for (const [key, value] of Object.entries(roles)) {
    if (semantic[key] === undefined) semantic[key] = value;
  }
}

/* Illustration inks share the solved role values; a page never maps its own
   art classes to unrelated colour roles. `--art-surface` names the plate the
   art sits on, so illustrations and charts agree on their backdrop. Washes
   are solved here, in OKLab, so a hue 180 degrees from the plate cannot flip
   through magenta the way `color-mix(in oklch)` does. */
function artTokens(semantic: Record<string, string>): Record<string, string> {
  const read = (name: string): string => {
    const value = semantic[name];
    if (value === undefined) throw new Error(`theme: illustration needs ${name}`);
    return value;
  };
  const tokens: Record<string, string> = {
    '--art-ink-primary': read('--color-primary-fg'),
    '--art-ink-accent': read('--color-accent-fg'),
    '--art-ink-tertiary': read('--color-tertiary-fg'),
    '--art-ink-contrast': read('--text-primary'),
    '--art-surface': read('--surface-2'),
  };
  const washes: Array<[string, string, number]> = [
    ['--art-wash-primary', '--brand-body', 0.24],
    ['--art-wash-primary-halo', '--brand-body', 0.20],
    ['--art-wash-accent', '--brand-accent', 0.16],
    ['--art-wash-tertiary', '--brand-emboss', 0.20],
    ['--art-wash-next', '--brand-accent', 0.12],
  ];
  for (const [token, ink, tint] of washes) {
    /* A palette override may carry a non-tone placeholder; omit the wash then
       instead of inventing a colour. Real themes always resolve. */
    const value = mixOklab(read(ink), read('--surface-2'), tint);
    if (value !== null) tokens[token] = value;
  }
  return tokens;
}

/* Chart tokens read the dedicated categorical solver for series paint and
   structural tokens for everything else. They never alias UI role or text inks
   for series. A pinned semantic chart token wins over the solved value. */
function chartTokens(semantic: Record<string, string>, series: readonly string[]): Record<string, string> {
  if (series.length !== CHART_SERIES_COUNT) {
    throw new Error(`theme: chart palette returned ${String(series.length)} series`);
  }
  const read = (name: string): string => {
    const value = semantic[name];
    if (value === undefined) throw new Error(`theme: chart needs ${name}`);
    return value;
  };
  /* Pattern ink is a quiet tone-on-tone wash of the chart ink into the chart
     surface, solved in OKLab like the art washes. Alpha would fail @property
     initial values and DTCG round trips, so the tone is solved opaque here. */
  const patternInk = mixOklab(read('--text-primary'), read('--surface-2'), 0.24);
  if (patternInk === null) throw new Error('theme: chart pattern ink needs tone tokens');
  const entries: Array<[string, string]> = [
    ...series.map((value, index): [string, string] => [`--chart-series-${String(index + 1)}`, value]),
    ['--chart-surface', read('--surface-2')],
    ['--chart-separator', read('--surface-2')],
    ['--chart-grid', read('--border-muted')],
    ['--chart-axis', read('--text-secondary')],
    ['--chart-ink', read('--text-primary')],
    ['--chart-muted', read('--text-secondary')],
    ['--chart-connector', read('--border-default')],
    ['--chart-pattern-ink', patternInk],
    ['--chart-focus', read('--focus-ring')],
  ];
  const out: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (semantic[key] === undefined) out[key] = value;
  }
  return out;
}

export function computeTheme({
  primaryHue = DEFAULT_THEME.primaryHue,
  accentHue = DEFAULT_THEME.accentHue,
  roleHues = {},
  chroma: chromaOverrides = {},
  palette: paletteOverrides = {},
  action = 'accent',
  families = DEFAULT_TYPE,
  radius = DEFAULT_RADIUS_STYLE,
  sizing: sizingOverrides = {},
  layout: layoutOverrides = {},
  measure: measureOverrides = {},
  scale: scaleOverrides = {},
  weights: weightsOverrides = {},
  elevation: elevationOverrides = {},
  states: statesOverrides = {},
  semantic: semanticOverrides = {},
  components: componentOverrides = {},
  motion: motionOverrides = {},
}: ThemeInput = {}): Theme {
  const sizing = resolveSizing(sizingOverrides);
  if (!ACTION_ROLES.includes(action)) throw new Error(`action: unknown role "${action}"`);
  const radiusConfig = radiusParts(radius);
  const layout = resolveLayout(layoutOverrides);
  const measure = resolveMeasure(measureOverrides);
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
  const darkBg = neutralScale.find(s => s.name === 800)?.hex ?? '#000000';
  /* The light surface is a near-white tint of the brand, not #ffffff. Every
     surface and pair then re-solves against a moving background. */
  const surfaceC = Math.min(0.008, maxGamutChroma(0.985, primaryHue) * 0.9);
  const lightBg = oklchToHex(0.985, surfaceC, primaryHue);
  const palettes = buildPalettes(ROLES, lightBg, darkBg);
  applyPaletteOverrides(palettes, paletteOverrides);
  const fontsResolved = resolveFonts(families);
  const primitives = buildPrimitives(palettes, fontsResolved, resolveCode(families), radius, sizing);
  primitives['--page-u'] = PAGE_UNIT;
  primitives['--border-width'] = BORDER_WIDTH.width;
  primitives['--border-width-strong'] = BORDER_WIDTH.strong;
  primitives['--sr-size'] = '1px';
  Object.assign(primitives, scaleVars(scale, headingCategory(fontsResolved.heading)));
  Object.assign(primitives, weightVars(weights), stateVars(states), motionVars(motion));
  const elevationRoles = elevationVars(elevation);

  const semanticLight: Record<string, string> = {
    '--surface-1':      primitive(primitives, '--color-neutral-50'),
    '--surface-2':      lightBg,
    '--surface-3':      primitive(primitives, '--color-neutral-100'),
    '--surface-4':      primitive(primitives, '--color-neutral-200'),
    '--surface-5':      primitive(primitives, '--color-neutral-300'),
    '--bg-inverse':     primitive(primitives, '--color-neutral-900'),
    '--scrim':          'oklch(0 0 0 / .5)',
    '--surface-tint':   primitive(primitives, '--color-primary-600'),
    '--text-primary':   primitive(primitives, '--color-neutral-900'),
    '--text-secondary': primitive(primitives, '--color-neutral-600'),
    '--text-muted':     primitive(primitives, '--color-neutral-500'),
    '--text-inverse':   primitive(primitives, '--color-neutral-50'),
    ...codeInkRoles(primitives, 700),
    ...colourRoleTokens(palettes, primitives, false),
    '--border-default': primitive(primitives, '--color-neutral-500'),
    '--border-muted':   primitive(primitives, '--color-neutral-300'),
    '--border-strong':  primitive(primitives, '--color-neutral-600'),
    '--focus-ring':     primitive(primitives, '--color-primary-600'),
    /* Art roles name the atmosphere a surface draws behind its flow. A theme
       moves the hues; the art follows without a page-owned colour recipe. */
    '--art-glow':        'var(--color-primary-500)',
    '--art-glow-accent': 'var(--color-accent-500)',
    '--art-grid-line':   'var(--text-primary)',
    '--art-grid-major':  'var(--text-primary)',
    '--art-veil':        'var(--surface-1)',
  };
  const brandLight = brandInkRoles(primitives, 500, 700, primitive(semanticLight, '--color-accent'));
  Object.assign(
    semanticLight,
    elevationRoles.light,
    brandLight,
    semantic.light,
  );

  const semanticDark: Record<string, string> = {
    '--surface-1':      primitive(primitives, '--color-neutral-900'),
    '--surface-2':      primitive(primitives, '--color-neutral-800'),
    '--surface-3':      primitive(primitives, '--color-neutral-700'),
    '--surface-4':      primitive(primitives, '--color-neutral-600'),
    '--surface-5':      primitive(primitives, '--color-neutral-500'),
    '--bg-inverse':     primitive(primitives, '--color-neutral-50'),
    '--scrim':          'oklch(0 0 0 / .6)',
    '--surface-tint':   primitive(primitives, '--color-primary-300'),
    '--text-primary':   primitive(primitives, '--color-neutral-50'),
    '--text-secondary': primitive(primitives, '--color-neutral-300'),
    '--text-muted':     primitive(primitives, '--color-neutral-400'),
    '--text-inverse':   primitive(primitives, '--color-neutral-900'),
    ...codeInkRoles(primitives, 200),
    ...colourRoleTokens(palettes, primitives, true),
    '--border-default': primitive(primitives, '--color-neutral-400'),
    '--border-muted':   primitive(primitives, '--color-neutral-600'),
    '--border-strong':  primitive(primitives, '--color-neutral-300'),
    /* 500 is a fill step: on the dark surfaces it reads under 3:1. */
    '--focus-ring':     primitive(primitives, '--color-primary-300'),
    /* The dark field lifts the two glows and keeps the grid one quiet step
       above the page. */
    '--art-glow':        'var(--color-primary-400)',
    '--art-glow-accent': 'var(--color-accent-400)',
    '--art-grid-line':   'var(--text-primary)',
    '--art-grid-major':  'var(--text-primary)',
    '--art-veil':        'var(--surface-1)',
  };
  const brandDark = brandInkRoles(primitives, 400, 600, primitive(semanticDark, '--color-accent'));
  Object.assign(
    semanticDark,
    elevationRoles.dark,
    brandDark,
    semantic.dark,
  );

  /* One action name for every page. `action` picks the role, so an ink brand
     and a hued brand differ in one declared value, never in a page rule. */
  Object.assign(semanticLight, actionRoles(semanticLight, action));
  Object.assign(semanticDark, actionRoles(semanticDark, action));

  /* A theme that pins muted keeps its value; the contrast report then judges
     it. Otherwise the engine solves it against the worse reading surface —
     the darkest light or the lightest dark, whichever is nearest the ink. */
  const mutedBase = (surfaces: string[], up: boolean) => surfaces.reduce((worst, hex) => {
    const closer = up
      ? relativeLuminance(hex) > relativeLuminance(worst)
      : relativeLuminance(hex) < relativeLuminance(worst);
    return closer ? hex : worst;
  });
  if (semantic.light['--text-muted'] === undefined) {
    const surface = mutedBase([primitive(semanticLight, '--surface-1'), primitive(semanticLight, '--surface-2')], false);
    semanticLight['--text-muted'] = solvedInk(palette(palettes, 'neutral'), surface, 500, 700);
  }
  if (semantic.dark['--text-muted'] === undefined) {
    const surface = mutedBase([primitive(semanticDark, '--surface-1'), primitive(semanticDark, '--surface-2')], true);
    semanticDark['--text-muted'] = solvedInk(palette(palettes, 'neutral'), surface, 400, 200);
  }

  /* Chart tokens resolve after every theme/reader semantic override so a theme
     re-hue carries into charts without a second palette. */
  Object.assign(semanticLight, artTokens(semanticLight));
  Object.assign(semanticDark, artTokens(semanticDark));
  const statusHues = ['error', 'warning', 'success']
    .map((role) => hues[role])
    .filter((hue): hue is number => Number.isFinite(hue));
  const lightSurface = semanticLight['--surface-2'] ?? primitive(primitives, '--color-neutral-50');
  const darkSurface = semanticDark['--surface-2'] ?? primitive(primitives, '--color-neutral-900');
  Object.assign(semanticLight, chartTokens(semanticLight, chartPalette({
    primaryHue, surface: lightSurface, mode: 'light', statusHues,
  })));
  Object.assign(semanticDark, chartTokens(semanticDark, chartPalette({
    primaryHue, surface: darkSurface, mode: 'dark', statusHues,
  })));

  const spacingSemantic: Record<string, string> = {
    '--space-inline-xs': primitive(primitives, '--space-1'),
    '--space-inline-sm': primitive(primitives, '--space-2'),
    '--space-inline-md': primitive(primitives, '--space-3'),
    '--space-inline-lg': primitive(primitives, '--space-5'),
    '--space-stack-xs':  primitive(primitives, '--space-1'),
    '--space-stack-sm':  primitive(primitives, '--space-2'),
    '--space-stack-md':  primitive(primitives, '--space-4'),
    '--space-stack-lg':  primitive(primitives, '--space-6'),
    '--space-stack-xl':  primitive(primitives, '--space-10'),
    /* A seam is the air either side of a band's leading line. The frame gap
       reads this step and the following band's leading inset reads the same
       step, so the line is centred by construction. */
    '--space-seam-lg':   primitive(primitives, '--space-10'),
    /* The shell trail leads into page content with no band line between them,
       so the pair reads a stack step, never the seam. */
    '--space-trail-gap': primitive(primitives, '--space-6'),
    '--space-inset-xs':  primitive(primitives, '--space-1'),
    '--space-inset-sm':  primitive(primitives, '--space-2'),
    '--space-inset-md':  primitive(primitives, '--space-4'),
    '--space-inset-lg':  primitive(primitives, '--space-6'),
    '--space-gap-sm':    primitive(primitives, '--space-2'),
    '--space-gap-md':    primitive(primitives, '--space-3'),
    '--space-gap-lg':    primitive(primitives, '--space-5'),
  };

  /* A quiet role fill must be seen against the surfaces it composes on, not
     only against the other role. The container is the calm tint when the two
     roles separate. When a theme spends one hue on both roles or derives one
     from the other, the container is the loud highlight, so the subtle is the
     base. Either base is then separated
     from the band and frame; a theme may still pin a quiet token explicitly. */
  const containersApart = (semantic: Record<string, string>): boolean => {
    const primary = semantic['--color-primary-container'];
    const accent = semantic['--color-accent-container'];
    if (primary === undefined || accent === undefined) return false;
    return (deltaEOk(primary, accent) ?? 0) >= MIN_DISTINCTION;
  };
  const applyQuietFills = (semantic: Record<string, string>): void => {
    const surfaces = QUIET_SURFACES.map((token) => {
      const value = semantic[token];
      if (value === undefined) throw new Error('theme: a quiet fill needs --surface-1 and --surface-2');
      return value;
    });
    const apart = containersApart(semantic);
    for (const role of ['primary', 'accent']) {
      const token = `--color-${role}-quiet`;
      if (semantic[token] !== undefined) continue;
      const member = apart ? '-container' : '-subtle';
      const base = semantic[`--color-${role}${member}`];
      if (base === undefined) throw new Error(`theme: --color-${role}${member} is missing`);
      /* The other role's loud tile is the neighbour a quiet tile must not
         repeat, in the lane or in the key. */
      const other = role === 'primary' ? 'accent' : 'primary';
      const otherContainer = semantic[`--color-${other}-container`];
      if (otherContainer === undefined) throw new Error(`theme: --color-${other}-container is missing`);
      semantic[token] = separateFromSurfaces(base, [...surfaces, otherContainer]);
    }
  };
  applyQuietFills(semanticLight);
  applyQuietFills(semanticDark);
  deckRoles(semanticLight);
  deckRoles(semanticDark);

  /* The cast is derived from the emitted shadow, not declared beside it. Doing
     it after every merge means a theme's `semantic` override of `--elevation-n`
     moves the cast with it. An unexpressible rung drops the token, so a sheet
     falls back to no filter instead of a stale cast. */
  const attachCasts = (semantic: Record<string, string>): void => {
    for (const [key, shadow] of Object.entries(semantic)) {
      if (!/^--elevation-[1-9]$/.test(key)) continue;
      const cast = castOf(shadow);
      if (cast === undefined) Reflect.deleteProperty(semantic, `${key}-cast`);
      else semantic[`${key}-cast`] = cast;
    }
  };
  attachCasts(semanticLight);
  attachCasts(semanticDark);

  const separation = separationReport({ semanticLight, semanticDark });

  return {
    palettes, primitives, ROLES, semanticLight, semanticDark, spacingSemantic,
    componentSemantic: componentSemantic(componentTokens, radiusConfig), layoutSemantic: layoutVars(layout),
    measureSemantic: measureVars(measure),
    sizing, layout, measure, scale, weights, chroma, elevation, states, motion,
    typography: {
      posture: presetPosture(families.preset),
      styles: resolveTypeStyles({ scale, fonts: fontsResolved }),
    },
    semanticDiagnostics: diagnostics, semanticClimate: climate,
    contrast: contrastReport({ semanticLight, semanticDark }),
    separation,
  };
}

/* The one list of pairs the system promises. The report names a shortfall;
   the tests gate the computed floor and every preset. Composing a new pair in
   a sheet is not covered here: the rendered audit reads the page itself.
   Advisory, not a gate: explicit overrides are the reader's choice.

   `ink: false` marks a non-text promise: the pair must hold its ratio, but the
   foreground is a boundary, not an ink a sheet may paint text with. */
export const CONTRAST_PAIRS: Array<{ fg: string; bg: string; min?: number; ink?: boolean }> = [
  { fg: '--text-primary', bg: '--surface-1' },
  { fg: '--text-secondary', bg: '--surface-1' },
  { fg: '--text-secondary', bg: '--surface-2' },
  { fg: '--text-inverse', bg: '--bg-inverse' },
  { fg: '--text-muted', bg: '--surface-1' },
  { fg: '--text-muted', bg: '--surface-2' },
  { fg: '--text-primary', bg: '--surface-2' },
  /* The lifted band and the code well share this step, so the page ink it
     carries is a promised pair, not an accident in one component. */
  { fg: '--text-primary', bg: '--surface-3' },
  /* The action pair is the one fill every page reads. It duplicates the source
     role's pair by design: the names are the contract, the values are one. */
  { fg: '--on-action', bg: '--color-action' },
  { fg: '--color-action-fg', bg: '--surface-1' },
  { fg: '--color-action-fg', bg: '--surface-2' },
  { fg: '--color-action-fg', bg: '--color-action-subtle' },
  { fg: '--text-primary', bg: '--color-action-subtle' },
  { fg: '--color-action-fg', bg: '--color-action-container', min: 3, ink: false },
  { fg: '--on-action-container', bg: '--color-action-container' },
  { fg: '--code-keyword', bg: '--surface-3' },
  { fg: '--code-string', bg: '--surface-3' },
  { fg: '--code-fn', bg: '--surface-3' },
  { fg: '--code-comment', bg: '--surface-3' },
  { fg: '--code-type', bg: '--surface-3' },
  { fg: '--code-constant', bg: '--surface-3' },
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
    /* The subtle fill is a background a page composes with a role's own ink:
       the pressed chip, the active nav row, the tinted container. */
    { fg: `--color-${role}-fg`, bg: `--color-${role}-subtle` },
    { fg: '--text-primary', bg: `--color-${role}-subtle` },
    { fg: `--on-${role}`, bg: `--color-${role}` },
    { fg: `--on-${role}-container`, bg: `--color-${role}-container` },
    /* A tinted container may draw its boundary in the role ink: the diagram
       card does, and its dashed border is the only non-hue carrier when a theme
       collapses two tones. WCAG 2.2 SC 1.4.11 wants that edge at 3:1. The page
       ink on a tint is still the wrong member for text. */
    { fg: `--color-${role}-fg`, bg: `--color-${role}-container`, min: 3, ink: false },
  ]),
  /* The deck tile is the product's entry: the accent field with the primary
     keyline. Its label reads the field's paired ink; the rim is the boundary. */
  { fg: '--text-deck', bg: '--bg-deck' },
  { fg: '--border-deck', bg: '--bg-deck', min: 3, ink: false },
  /* A quiet tile's dashed edge is the channel carrier when the fill is calm.
     The solid edge is decorative; this pair covers the dashed promise. */
  ...(['primary', 'accent'] as const).flatMap((role) => [
    { fg: `--color-${role}-fg`, bg: `--color-${role}-quiet`, min: 3, ink: false },
  ]),
  /* A quiet diagram tile wears the role's quiet fill with the container's
     paired ink. The quiet fill is either that container or the subtle; both
     hold the pair, and a theme may pin either end. */
  { fg: '--on-primary-container', bg: '--color-primary-quiet' },
  { fg: '--on-accent-container', bg: '--color-accent-quiet' },
  /* Illustration inks paint marks on a surface. `--brand-body` is the one
     theme-wide surface pair that holds 3:1 (the contour, shadow, accent, and
     emboss are flat mark geometry whose hues vary; `--art-*` glows alias
     CSS vars and the report ignores non-hex values). Every visible art mark
     still owes 3:1 against its painted backdrop under `art.scene`. */
  { fg: '--brand-body', bg: '--surface-2', min: 3, ink: false },
  /* Chart marks hold the 3:1 non-text floor against the chart surface. The
     ordered series list is the one categorical palette; a theme may re-hue it.
     Connectors share the mark floor so they stay visible across the plot. */
  ...Array.from({ length: CHART_SERIES_COUNT }, (_, index) => ({
    fg: `--chart-series-${String(index + 1)}`,
    bg: '--surface-2',
    min: 3,
    ink: false,
  })),
  { fg: '--chart-connector', bg: '--surface-2', min: 3, ink: false },
];

export function contrastReport({
  semanticLight,
  semanticDark,
}: { semanticLight: Record<string, string>; semanticDark: Record<string, string> }): ThemeContrast {
  const violations: ThemeContrast['violations'] = [];
  const themes: Array<[string, Record<string, string>]> = [['light', semanticLight], ['dark', semanticDark]];
  for (const [theme, semantic] of themes) {
    for (const { fg, bg, min = 4.5 } of CONTRAST_PAIRS) {
      const fgValue = semantic[fg];
      const bgValue = semantic[bg];
      if (fgValue === undefined || bgValue === undefined) continue;
      if (!/^#[0-9a-f]{6}$/i.test(fgValue) || !/^#[0-9a-f]{6}$/i.test(bgValue)) continue;
      const ratio = contrastRatio(fgValue, bgValue);
      if (ratio < min) violations.push({ theme, fg, bg, ratio: Number(ratio.toFixed(2)), min });
    }
  }
  return { ok: violations.length === 0, violations };
}

// Header for the generated sheets. Lives here so the generator and the
// sync-check test cannot drift apart.
export const CSS_HEADER = '/* Generated by @merlin/provider-merlin — do not edit manually */\n\n';

export function themeCss(theme: Theme, includeLayout = true): string {
  const { primitives, semanticLight, semanticDark, spacingSemantic, componentSemantic: components, layoutSemantic, measureSemantic, layout } = theme;

  const order = `@layer ${THEME_LAYERS.join(', ')};\n\n`;
  const rootLines = ['@layer tokens.primitives {', ':root {'];
  for (const [k, v] of Object.entries(primitives)) rootLines.push(`  ${k}: ${v};`);
  rootLines.push('}', '}');

  const semanticLines = ['@layer tokens.semantic {', ':root {'];
  for (const [k, v] of Object.entries(semanticLight)) semanticLines.push(`  ${k}: ${v};`);
  for (const [k, v] of Object.entries(spacingSemantic)) semanticLines.push(`  ${k}: ${v};`);
  for (const [k, v] of Object.entries(layoutSemantic)) semanticLines.push(`  ${k}: ${v};`);
  for (const [k, v] of Object.entries(measureSemantic)) semanticLines.push(`  ${k}: ${v};`);
  for (const [k, v] of Object.entries(components)) semanticLines.push(`  ${k}: ${v};`);
  semanticLines.push('}', '[data-theme="dark"] {');
  for (const [k, v] of Object.entries(semanticDark)) semanticLines.push(`  ${k}: ${v};`);
  semanticLines.push('}', '}');

  const placeholders = THEME_LAYERS.slice(2).map((layer) => `@layer ${layer} {}`).join('\n');
  return order + rootLines.join('\n') + '\n' + semanticLines.join('\n') + '\n' + placeholders + '\n' + (includeLayout ? layoutCss(layout, true) : '');
}

export function generateCSS(themeConfig?: ThemeInput, includeLayout = true): string {
  return themeCss(computeTheme(themeConfig), includeLayout);
}

/* The sheet node is the one output surface. `applyTheme` computes then writes,
   so a config that cannot resolve leaves the painted sheet untouched;
   `paintThemeSheet` takes a sheet a caller already resolved, which is what lets
   the store paint a value it validated before it committed. */
export function applyTheme(themeConfig?: ThemeInput): string {
  return paintThemeSheet(generateCSS(themeConfig));
}

export function paintThemeSheet(css: string): string {
  let el = document.getElementById('merlin-primitives');
  if (!el) {
    el = document.createElement('style');
    el.id = 'merlin-primitives';
    document.head.appendChild(el);
  }
  el.textContent = css;
  document.documentElement.setAttribute('data-merlin-layout', '');
  return css;
}
