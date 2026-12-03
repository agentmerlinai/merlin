/* The brand is the persisted shape of the theme input. The block types come
   from the owning registries, so a new axis field lands there once. */
import type { TypeInput, TypeSelection } from './fonts';
import type { IconKit, RadiusScale, RadiusStyle } from './kits';
import type { ActionRole, Resets, ThemeConfig } from './tokens';
import type { ScaleConfig } from './scale';
import type { ElevationConfig } from './elevation';
import type { States } from './states';

/* An omitted axis inherits from the pack. A `null` axis or leaf resets to the
   computed floor (`merge.js`), not the pack. */
export type BrandState = {
  pack: string;
  primaryHue?: number | null;
  accentHue?: number | null;
  families?: TypeInput | null;
  iconKit?: IconKit | null;
  radius?: RadiusStyle | RadiusScale | null;
  roleHues?: Resets<ThemeConfig['roleHues']>;
  chroma?: Resets<ThemeConfig['chroma']>;
  palette?: Resets<ThemeConfig['palette']>;
  action?: ActionRole | null;
  weights?: Resets<ThemeConfig['weights']>;
  scale?: Resets<ScaleConfig>;
  sizing?: Resets<ThemeConfig['sizing']>;
  layout?: Resets<ThemeConfig['layout']>;
  elevation?: Resets<ElevationConfig>;
  states?: Resets<Partial<States>>;
  semantic?: Resets<ThemeConfig['semantic']>;
  components?: Resets<ThemeConfig['components']>;
  motion?: Resets<ThemeConfig['motion']>;
};

export type BrandRead = {
  state: BrandState;
  migrated: boolean;
  stale: boolean;
  /* Set when the record was unusable and the defaults were returned — another
     version, or layers that cannot paint together. The message is what to tell
     the reader, and `importBrand` throws it instead of applying the fallback. */
  reset?: string;
};

export type BrandResolution = {
  /* The merged layers: concrete values only, because a reset resolves here. */
  config: ThemeConfig & { iconKit?: IconKit };
  css: string;
  provenance: Record<string, { source: string; path?: string }>;
  resets: Array<{ path: string; source: string }>;
};

export const BRAND_STORAGE_KEY: string;
export const BRAND_VERSION: number;
export const BRAND_MAX_BYTES: number;
export const BRAND_VAR_KEYS: string[];
export const BRAND_AXES: string[];
export const DEFAULT_BRAND: BrandState;

export function readBrand(raw: string | null): BrandRead | null;
export function writeBrand(state: BrandState, css?: string): string;
export function brandVars(state: BrandState): Record<string, string>;
export function shouldPersist(stored: string | null, lastWritten: string | null): boolean;
export function packSelection(id: string): BrandState;
export function toThemeConfig(state: BrandState): ThemeConfig & { families: TypeSelection; iconKit: IconKit; radius: RadiusStyle | RadiusScale };
/* The whole brand in one call, with no DOM touched: the merged config, the
   sheet for it, and the layer that won each leaf. A brand that cannot paint
   throws here, which is what makes a store write one transaction. */
export function resolveBrand(state: BrandState): BrandResolution;
