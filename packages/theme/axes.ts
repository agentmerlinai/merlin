/* Independent theme axes and the CSS layer order. A reader can change one axis
   without touching another; the layers give every override source a fixed rank
   so no selector-specificity accident decides precedence. */

export type ThemeAxis = 'theme' | 'brand' | 'iconKit';

export const THEME_AXES = Object.freeze({
  theme: 'data-theme',
  brand: 'data-brand',
  iconKit: 'data-icon-kit',
} satisfies Record<ThemeAxis, string>);

/* Computed tokens are the floor. Component sheets consume them. Pack and user
   layers are the only writers allowed above the computed floor. */
/* Pack and reader values are merged in JavaScript before the sheet is written,
   so they own no CSS layer. The three authored layers are the whole cascade. */
export const THEME_LAYERS: readonly string[] = Object.freeze([
  'tokens.primitives',
  'tokens.semantic',
  'tokens.components',
]);

export const DEFAULT_DENSITY = 1;
export const DENSITY_RANGE = Object.freeze([0.8, 1.2] as const);

export function clampDensity(value: unknown): number {
  const scale = Number(value);
  if (!Number.isFinite(scale)) return DEFAULT_DENSITY;
  const [min, max] = DENSITY_RANGE;
  return Math.min(max, Math.max(min, scale));
}
