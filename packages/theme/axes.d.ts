export type ThemeAxis = 'theme' | 'brand' | 'iconKit';

export const THEME_AXES: Readonly<Record<ThemeAxis, string>>;
export const THEME_LAYERS: readonly string[];
export const DEFAULT_DENSITY: number;
export const DENSITY_RANGE: readonly [number, number];

export function clampDensity(value: unknown): number;
