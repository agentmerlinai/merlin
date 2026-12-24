/* Shared icon-canvas math. Vendored packs draw on different grids; sprites map
   each kit's keyline to the one canvas so a CSS box reads at one optical size
   across packs. Pure functions: safe for the build and the dev server. */
import { createHash } from 'node:crypto';
import { ICON_CANVAS } from '../../packages/theme/kits.ts';

export type InkBox = { x: number; y: number; w: number; h: number };
export type GlyphMetric = { ink: InkBox; keyline: number };
export type KitMetric = { side: number; keyline: number; glyphs: Record<string, GlyphMetric> };
export type IconMetrics = Record<string, KitMetric>;

/* Outliers that bleed past a kit's keyline (for example a full-bleed slash)
   must not shrink every glyph. The 90th percentile is the kit's working
   keyline: the box the set's largest intended glyphs fill. */
export const KEYLINE_PERCENTILE = 0.9;

/* One fingerprint ties a generated metrics file to the art it measured; a
   hand-edited glyph without regenerated metrics fails the unit guard. */
export function artFingerprint(art: Record<string, { viewBox: string; icons: Record<string, string> }>): string {
  return createHash('sha256').update(JSON.stringify(art)).digest('hex');
}

export function parseViewBox(viewBox: string): [number, number, number, number] {
  const parts = viewBox.trim().split(/\s+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n)) || parts[2] <= 0 || parts[3] <= 0) {
    throw new Error(`icon viewBox: invalid "${viewBox}"`);
  }
  return parts as [number, number, number, number];
}

export function percentileKeyline(values: number[]): number {
  const sorted = [...values].sort((a, b) => b - a);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor((1 - KEYLINE_PERCENTILE) * sorted.length)));
  return sorted[index] ?? 0;
}

export function normalizedViewBox(viewBox: string, kitKeyline: number): string {
  const [x, y, w, h] = parseViewBox(viewBox);
  const factor = kitKeyline / ICON_CANVAS.activeFraction;
  const nw = w * factor;
  const nh = h * factor;
  return [x + (w - nw) / 2, y + (h - nh) / 2, nw, nh].map((n) => +n.toFixed(4)).join(' ');
}
