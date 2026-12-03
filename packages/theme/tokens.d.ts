import type { TypeSelection } from './fonts';
import type { IconKit, RadiusScale, RadiusStyle } from './kits';
import type { ElevationConfig, ResolvedElevation } from './elevation';
import type { ResolvedScale, ScaleConfig, WeightName } from './scale';
import type { States } from './states';

export type ColourRole = 'primary' | 'accent' | 'tertiary' | 'error' | 'warning' | 'success';
export type ActionRole = 'accent' | 'primary';
export type HueRole = 'neutral' | 'tertiary' | 'error' | 'warning' | 'success';

/* A pack, a stored record, or a caller may clear one nested value instead of
   dropping its block: `null` on a leaf is the reset marker, and `merge.d.ts`
   owns the type that states it. A resolved config never holds a null, so only
   the input types carry it. */
export type { Resets } from './merge';

/* Public computeTheme input is a direct config, not a layered merge. Null reset
   markers are only meaningful after composing layers with mergeLayers. */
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
  iconKit?: IconKit;
  radius?: RadiusStyle | RadiusScale;
  sizing?: Partial<{
    base: number;
    steps: number[];
    density: number;
    typeDensity: number;
  }>;
  layout?: Partial<{
    maxWidth: string;
    gutter: string;
    gutterCompact: string;
    columns: number;
    breakpoints: Record<string, string>;
    stackBelow: string;
    gridGap: string;
    responsive: Record<string, { columns?: number; gutter?: string }>;
  }>;
  elevation?: ElevationConfig;
  states?: Partial<States>;
  semantic?: { light?: Record<string, string>; dark?: Record<string, string> };
  components?: Record<string, string>;
  motion?: {
    durations?: Record<'instant' | 'fast' | 'base' | 'slow', string>;
    easing?: Record<'standard' | 'entrance' | 'exit', string>;
  };
};

/* `computeTheme` always resolves every block, so the returned values carry no
   optional members. */
export type ResolvedLayout = {
  maxWidth: string;
  gutter: string;
  gutterCompact: string;
  columns: number;
  breakpoints: Record<string, string>;
  stackBelow: string;
  gridGap: string;
  responsive: Record<string, { columns?: number; gutter?: string }>;
};

export type ResolvedMotion = {
  durations: Record<'instant' | 'fast' | 'base' | 'slow', string>;
  easing: Record<'standard' | 'entrance' | 'exit', string>;
};

export type ResolvedSizing = {
  base: number;
  steps: number[];
  density: number;
  typeDensity: number;
};

export type Shade = {
  name: string;
  hex: string;
  isCTA?: boolean;
  [key: string]: unknown;
};

export type SemanticViolation =
  | { type: 'brand-gap'; role: string; brand: string; gap: number }
  | { type: 'semantic-gap'; a: string; b: string; gap: number }
  | { type: 'window'; role: string }
  | { type: 'invalid-input' };

export type SemanticDiagnostics = {
  feasible: boolean;
  violations: SemanticViolation[];
};

export type Theme = {
  primitives: Record<string, string>;
  palettes: Record<string, Shade[]>;
  ROLES: Record<string, unknown>;
  semanticLight: Record<string, string>;
  semanticDark: Record<string, string>;
  spacingSemantic: Record<string, string>;
  componentSemantic: Record<string, string>;
  layoutSemantic: Record<string, string>;
  sizing: ResolvedSizing;
  layout: ResolvedLayout;
  scale: ResolvedScale;
  weights: Record<WeightName, number>;
  chroma: Record<ColourRole | 'neutral', number>;
  elevation: ResolvedElevation;
  states: States;
  motion: ResolvedMotion;
  semanticDiagnostics: SemanticDiagnostics;
  semanticClimate: number;
  contrast: { ok: boolean; violations: Array<{ theme: string; fg: string; bg: string; ratio: number; min: number }> };
};

export const DEFAULT_THEME: ThemeConfig;

export function computeTheme(config?: ThemeInput): Theme;
export function contrastReport(theme: { semanticLight: Record<string, string>; semanticDark: Record<string, string> }): Theme['contrast'];
export function density(value: string): string;
export function generateCSS(config?: ThemeInput): string;
export function applyTheme(config?: ThemeInput): string;
/* Paint a sheet the caller already resolved. One writer for the node, so a
   store can validate a brand, paint it, and hand the previous sheet back. */
export function paintThemeSheet(css: string): string;
export function snapTheme(
  primaryHue: number,
  accentHue: number,
  options?: { maxShift?: number; step?: number }
): ThemeConfig & { snapped: boolean; cost: number };

export const PAGE_UNIT: string;
export const BORDER_WIDTH: { width: string; strong: string };
export const DEFAULT_MOTION: {
  durations: Record<'instant' | 'fast' | 'base' | 'slow', string>;
  easing: Record<'standard' | 'entrance' | 'exit', string>;
};
export const DEFAULT_CHROMA: Readonly<Record<ColourRole | 'neutral', number>>;
export const ACTION_ROLES: ActionRole[];
export const CHROMA_KEYS: Array<ColourRole | 'neutral'>;
export function resolveChroma(block?: Resets<ThemeConfig['chroma']>): Record<ColourRole | 'neutral', number>;
export function semanticTokenKeys(): { light: string[]; dark: string[] };
export function componentTokenKeys(): string[];
export function resolveSemanticOverrides(block?: Resets<ThemeConfig['semantic']>): { light: Record<string, string>; dark: Record<string, string> };
export function resolveComponentOverrides(block?: Resets<ThemeConfig['components']>): Record<string, string>;
export function resolveMotion(block?: Resets<ThemeConfig['motion']>): ResolvedMotion;
export function assertTokenValue(name: string, value: unknown): void;
export const SPACE_BASE: number;
export const SPACE_STEPS: number[];
export const COLOR_ROLES: ColourRole[];
export const PALETTE_ROLES: Array<ColourRole | 'neutral'>;
export const PALETTE_STEPS: string[];
export const ROLE_HUE_KEYS: HueRole[];
export function assertColorValue(role: string, step: string, value: unknown): void;

export type { FontRole, CodeRole, FontFamily, FontCategory, TypePresetKey, TypeSelection, FontFace } from './fonts';
export {
  FONT_ROLES,
  CODE_ROLES,
  FONT_VAR_KEYS,
  FONT_FAMILIES,
  FONT_CATEGORIES,
  TYPE_PRESETS,
  DEFAULT_TYPE,
  isFontFamily,
  isTypePreset,
  resolveFonts,
  resolveCode,
  fontStack,
  fontVars,
} from './fonts';
