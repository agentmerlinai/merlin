import type { Resets } from './tokens';

export type WeightName = 'regular' | 'medium' | 'semibold' | 'bold';

export type ScaleRole = {
  size: string;
  leading: string;
  tracking?: string;
  weight?: number;
  fluid?: [string, string];
};

export type ScaleRoles = Record<string, ScaleRole>;

/* A layer states roles, and `null` is the reset marker (`merge.js`): one rung or
   one field clears back to the floor instead of dropping the whole scale. */
export type ScaleConfig = { roles?: Partial<Record<string, Resets<Partial<ScaleRole>> | null>> };

export type ResolvedScale = { roles: Record<string, ScaleRole> };

export const REQUIRED_ROLES: readonly ['display', 'title', 'heading', 'body', 'label', 'control', 'meta'];
export const DEFAULT_SCALE: Readonly<Record<string, Readonly<ScaleRole>>>;
export const SCALE_FIELDS: readonly ['size', 'leading', 'tracking', 'weight', 'fluid'];

export function derivedTracking(category: string, role: string): string;
export function resolveScale(overrides?: Resets<ScaleConfig>): ResolvedScale;
export function scaleVars(scale: ResolvedScale, headingCategory?: string): Record<string, string>;

export const DEFAULT_WEIGHTS: Readonly<Record<WeightName, number>>;
export const WEIGHT_KEYS: WeightName[];
export function resolveWeights(overrides?: Resets<Partial<Record<WeightName, number>>>): Record<WeightName, number>;
export function weightVars(weights: Record<WeightName, number>): Record<string, string>;
