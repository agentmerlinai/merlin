/* Brand identity, one owner. Site text, the sprite, and static assets all
   read this module; computed ink values stay in tokens.ts (brandInkRoles)
   and font provenance/hash stay in fonts/sources.json. A heading preset
   cannot move the logo: the brand face is a constant, not a theme role. */

export const BRAND_COPY = {
  title: 'Merlin',
  tagline: 'Keep your stack. Cut the bill. Cage the agent.',
} as const;

/* Weight is a brand decision: the wordmark is MXenon bold, taglines regular. */
export const BRAND_TYPE_CASES = [
  { text: BRAND_COPY.title, weight: 700 },
  { text: BRAND_COPY.tagline, weight: 400 },
] as const;

export const BRAND_FAMILY = 'Monaspace Xenon';
export const BRAND_FONT_FILE = 'Monaspace Xenon Var.woff2';
/* Repo-relative mark source; consumers resolve it from the repo root. */
export const BRAND_MARK_PATH = 'packages/theme/assets/mark.svg';

/* The mark's painted box in its 64-unit canvas, stroke included. Placements
   fit this box, never the canvas: the canvas margin is air, not ink.
   Derivation: brim ellipse (cx 32, rx 28, cy 48, ry 6.9) and cone control
   hull, each expanded by half the 3-unit outline stroke. Guarded against
   mark.svg by tests/unit/brand.test.ts. */
export const MARK_INK = { x0: 2.5, x1: 61.5, y0: 2.7, y1: 56.4 };

export type BrandRole = 'outline' | 'shadow' | 'body' | 'emboss' | 'accent';
export type BrandInk = Record<BrandRole, string>;

/* The hat's source inks in mark.svg and their semantic roles. The live
   sprite maps each role to a CSS var; static assets resolve the same roles
   to concrete theme colors (tokens.ts brandInkRoles). */
export const BRAND_SOURCE_INKS: Record<string, BrandRole> = {
  '#1b174e': 'outline',
  '#4336b1': 'shadow',
  '#6e6ced': 'body',
  '#a3a7ff': 'emboss',
  '#f4c423': 'accent',
};

export const brandCssVar = (role: BrandRole): string => `var(--brand-${role})`;

export function brandInnerArt(svg: string): string {
  return svg
    .replace(/<\?xml[^?]*\?>\s*/g, '')
    .replace(/^[\s\S]*?<svg[^>]*>\s*/, '')
    .replace(/\s*<\/svg>\s*$/, '')
    .trim();
}

/* A new source ink fails the build instead of shipping unthemed. Both paint
   attributes carry a role: contour is a stroke, folds/emboss are fills. */
export function tintBrandArt(
  art: string,
  resolve: (role: BrandRole) => string,
  label: string,
): string {
  return art.replace(/(fill|stroke)="(#[0-9a-f]{6})"/gi, (match, paint: string, hex: string) => {
    const role = BRAND_SOURCE_INKS[hex.toLowerCase()];
    if (!role) throw new Error(`${label}: unmapped ${paint} ${hex}`);
    return `${paint}="${resolve(role)}"`;
  });
}