/* The hat's source inks and their semantic roles. Both brand build paths read
   this module: the live sprite maps each role to a CSS var, while the static
   assets resolve the same roles to concrete theme colors. */

export type BrandRole = 'outline' | 'shadow' | 'body' | 'emboss' | 'accent';
export type BrandInk = Record<BrandRole, string>;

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

/* A new source ink fails the build instead of shipping unthemed. */
/* Both paint attributes carry a role: the contour is a stroke, the folds and
   the emboss are fills. `fill="none"` has no hex and stays untouched. */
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
