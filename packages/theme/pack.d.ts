import type { ThemeConfig, ThemeInput } from './tokens';

/* A pack states the same axes a caller may pass, and may carry the reset marker
   on any leaf (`merge.js`): `{ chroma: { accent: null } }` clears one fill
   rather than the whole block. */
export type ThemePackConfig = ThemeInput;

export type ThemePack = {
  id: string;
  label: string;
  config: ThemePackConfig;
};

export const PACK_AXES: string[];

export function defineThemePack(pack: { id: string; label: string; config?: ThemePackConfig }): ThemePack;
export function defineThemePackFromJson(
  value: string | { id: string; label: string; config?: ThemePackConfig }
): ThemePack;
export function resolvePackConfig(
  pack: ThemePack,
  overrides?: ThemePackConfig
): {
  /* The merged layers hold concrete values only: a reset resolves against the
     computed floor before it reaches a caller. */
  config: ThemeConfig & Pick<ThemeConfig, 'primaryHue' | 'accentHue'>;
  provenance: Record<string, { source: string; path?: string }>;
  resets: Array<{ path: string; source: string }>;
};
export function applyOverrides(
  root: { style: { setProperty(name: string, value: string): void } },
  overrides?: Record<string, string | null>
): string[];
