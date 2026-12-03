/* Independent theme axes and the CSS layer order. A reader can change one axis
   without touching another; the layers give every override source a fixed rank
   so no selector-specificity accident decides precedence. */

export const THEME_AXES = Object.freeze({
  theme: 'data-theme',
  brand: 'data-brand',
  iconKit: 'data-icon-kit',
});

/* Computed tokens are the floor. Component sheets consume them. Pack and user
   layers are the only writers allowed above the computed floor. */
/* Pack and reader values are merged in JavaScript before the sheet is written,
   so they own no CSS layer. The three authored layers are the whole cascade. */
export const THEME_LAYERS = Object.freeze([
  'tokens.primitives',
  'tokens.semantic',
  'tokens.components',
]);

export const DEFAULT_DENSITY = 1;
export const DENSITY_RANGE = Object.freeze([0.8, 1.2]);

export function clampDensity(value) {
  const scale = Number(value);
  if (!Number.isFinite(scale)) return DEFAULT_DENSITY;
  const [min, max] = DENSITY_RANGE;
  return Math.min(max, Math.max(min, scale));
}
