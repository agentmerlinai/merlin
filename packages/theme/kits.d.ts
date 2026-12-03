export type IconKit = 'phosphor' | 'lucide' | 'pixel' | 'material-symbols' | (string & {});
export type RadiusStyle = 'soft' | 'sharp' | 'round';
export type RadiusKey = 'none' | 'sm' | 'md' | 'lg' | 'xl' | 'full';

export const ICON_KITS: Record<IconKit, { label: string; sprite: string; shapeRendering?: string }>;
export const ICON_KIT_KEYS: IconKit[];
export const DEFAULT_ICON_KIT: IconKit;
export function isIconKit(value: unknown): value is IconKit;
export function registerIconKit(kit: { key: string; label: string; sprite: string; shapeRendering?: string }): IconKit;
export function iconKitGateCss(): string;

export const RADIUS_KEYS: RadiusKey[];
export const RADIUS_DOT_VAR: string;
export const RADIUS_VAR_KEYS: string[];
export const RADIUS_STYLES: Record<
  RadiusStyle,
  { label: string; scale: Record<RadiusKey, string>; dot: string }
>;
export const RADIUS_STYLE_KEYS: RadiusStyle[];
export const DEFAULT_RADIUS_STYLE: RadiusStyle;
export function isRadiusStyle(value: unknown): value is RadiusStyle;
export type RadiusPart = 'control' | 'field';
/* `null` on a rung is the reset marker (`merge.js`): that corner returns to the
   preset it started from while the rest of the scale stays the reader's. */
export type RadiusScale = {
  scale?: Partial<Record<RadiusKey, string | null>>;
  dot?: string | null;
  control?: RadiusKey;
  field?: RadiusKey;
};
export function isRadiusScale(value: unknown): value is RadiusScale;
export function radiusVars(style?: RadiusStyle | RadiusScale): Record<string, string>;
export const RADIUS_PARTS: Record<RadiusPart, RadiusKey>;
export const RADIUS_PART_KEYS: RadiusPart[];
export function radiusParts(style?: RadiusStyle | RadiusScale): Record<RadiusPart, RadiusKey>;
