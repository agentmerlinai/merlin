import type { Resets } from './tokens';

export type ElevationLevel = {
  shadow: string;
  shadowDark?: string;
  surface?: string;
  surfaceDark?: string;
};

/* A layer states ladder levels, and `null` is the reset marker (`merge.js`): one
   level or one field clears back to the floor. */
export type ElevationConfig = { levels?: Record<string, Resets<Partial<ElevationLevel>> | null> };

export type ResolvedElevation = { levels: Record<string, ElevationLevel> };

export const DEFAULT_ELEVATION: Readonly<{ levels: Readonly<Record<string, Readonly<ElevationLevel>>> }>;
export const REQUIRED_LEVELS: readonly ['1', '2'];

export function resolveElevation(overrides?: Resets<ElevationConfig>): ResolvedElevation;
export function elevationVars(elevation: ResolvedElevation): {
  light: Record<string, string>;
  dark: Record<string, string>;
};
