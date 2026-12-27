/* Independent theme axes and the CSS layer order. The one runtime axis is the
   colour scheme; the layers give every override source a fixed rank so no
   selector-specificity accident decides precedence. */

export type ThemeAxis = 'theme';

export const THEME_AXES = Object.freeze({
  theme: 'data-theme',
} satisfies Record<ThemeAxis, string>);

/* Computed tokens are the floor. Component sheets consume them. Reader and
   instance layers are the only writers allowed above the computed floor. */
/* Reader values are merged in JavaScript before the sheet is written, so they
   own no CSS layer. The three authored layers are the whole cascade. */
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
