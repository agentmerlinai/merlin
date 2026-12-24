#!/usr/bin/env node
/**
 * Generates brand SVG assets for Merlin.
 * Reads packages/theme/assets/mark.svg and the MXenon outlines in
 * scripts/brand-type.ts, writes the brand assets to apps/web/public/assets/brand/.
 *
 * Type ships as outlines, never as live text: librsvg (and therefore every sharp
 * preview) ignores an embedded @font-face and draws a system face instead. The
 * outlines come from the vendored woff2 via `npm run brand:type`.
 *
 * Colours resolve from packages/theme/tokens.ts, the same computed theme that
 * the live page consumes. The logo's source inks are declared once in
 * scripts/brand-ink.ts and mapped to the four --brand-* roles.
 *
 *   Light wordmark: transparent, light brand inks
 *   Dark wordmark + social preview: dark page, dark brand inks
 *   Avatar/favicons: dark brand inks (theme-neutral asset)
 */

import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { computeTheme } from '../packages/theme/tokens.ts';
import { brandInnerArt, tintBrandArt } from './brand-ink.ts';
import { BRAND_COPY } from './brand-copy.ts';
import { MXENON } from './brand-type.ts';
import type { BrandInk } from './brand-ink.ts';
import type { Theme } from '../packages/theme/tokens.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const outDir = join(root, 'apps/web/public/assets/brand');

const { semanticLight: light, semanticDark: dark } = computeTheme();
const inkOf = (semantic: Theme['semanticLight']): BrandInk => ({
  outline: semantic['--brand-outline'],
  body: semantic['--brand-body'],
  shadow: semantic['--brand-shadow'],
  emboss: semantic['--brand-emboss'],
  accent: semantic['--brand-accent'],
});
const LIGHT_INK = inkOf(light);
const DARK_INK = inkOf(dark);

// --- Type ---

/* MXenon ships as outlines (scripts/brand-type.ts): librsvg, and therefore every
   sharp preview, ignores an embedded @font-face and falls back to a system face.
   Outlines keep the chosen typeface on every renderer and drop the 570 KB font. */
const typeOutline = (weight: number, text: string) => {
  const key = `${weight}:${text}`;
  const outline = (MXENON.outlines as Record<string, { d: string; advance: number } | undefined>)[key];
  if (!outline) throw new Error(`brand-type: no outline for "${key}" — run npm run brand:type`);
  return outline;
};

/* Baseline-anchored text. Font units are y-up, so the scale flips y. */
const typePath = ({ text, weight, x, baseline, size, fill }: {
  text: string;
  weight: number;
  x: number;
  baseline: number;
  size: number;
  fill: string;
}): string => {
  const scale = size / MXENON.upem;
  return `<path d="${typeOutline(weight, text).d}" transform="translate(${x},${baseline}) scale(${scale},${-scale})" fill="${fill}"/>`;
};

// --- Read source assets ---

const innerPaths = brandInnerArt(
  readFileSync(join(root, 'packages/theme/assets/mark.svg'), 'utf-8')
);

const tintArt = (ink: BrandInk, label: string): string =>
  tintBrandArt(innerPaths, (role) => ink[role], label);


/* The mark's painted box in its 64-unit canvas, stroke included. Placements
   fit this box, never the canvas: the canvas margin is air, not ink. */
const MARK_INK = { x0: 2.5, x1: 61.5, y0: 2.7, y1: 56.4 };

/* Map the mark so its ink keeps `inkHeight` and its centre lands on (cx, cy).
   One helper for every placement: the wordmark, the social card and the avatar
   cannot drift apart. */
const fitMark = ({ inkHeight, cx, cy }: { inkHeight: number; cx: number; cy: number }): string => {
  const scale = inkHeight / (MARK_INK.y1 - MARK_INK.y0);
  const x = cx - ((MARK_INK.x0 + MARK_INK.x1) / 2) * scale;
  const y = cy - ((MARK_INK.y0 + MARK_INK.y1) / 2) * scale;
  return `translate(${x.toFixed(3)},${y.toFixed(3)}) scale(${scale.toFixed(6)})`;
};

/* Native raster: a 64-unit viewBox at 72 dpi is 64 px. Resizing up from that
   adds Lanczos ringing that reads as seams, so density carries the target. */
const raster = (svg: string, px: number, units = 64) =>
  sharp(Buffer.from(svg), { density: (px * 72) / units })
    .png({ compressionLevel: 9 })
    .toBuffer();

const typeWidth = (weight: number, text: string, size: number): number =>
  typeOutline(weight, text).advance * size / MXENON.upem;
const fitType = (weight: number, text: string, width: number, maxSize: number): number =>
  Math.min(maxSize, width * MXENON.upem / typeOutline(weight, text).advance);
const wordmarkTaglineSize = fitType(400, BRAND_COPY.tagline, 330, 18);
const wordmarkTextWidth = Math.max(typeWidth(700, BRAND_COPY.title, 66), typeWidth(400, BRAND_COPY.tagline, wordmarkTaglineSize));
const wordmarkMarkX = (680 - 112 - 20 - wordmarkTextWidth) / 2;
const wordmarkTextX = wordmarkMarkX + 112 + 20;
type WordmarkOptions = {
  bg: string | null;
  title: string;
  taglineInk: string;
  ink: BrandInk;
};

function wordmark({ bg, title, taglineInk, ink }: WordmarkOptions): string {
  const bgRect = bg ? `<rect width="680" height="120" fill="${bg}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 120">
  ${bgRect}
  <g transform="${fitMark({ inkHeight: 99.8, cx: wordmarkMarkX + 56, cy: 59.9 })}">
    ${tintArt(ink, 'wordmark')}
  </g>
  ${typePath({ text: BRAND_COPY.title, weight: 700, x: wordmarkTextX, baseline: 74, size: 66, fill: title })}
  ${typePath({ text: BRAND_COPY.tagline, weight: 400, x: wordmarkTextX, baseline: 97, size: wordmarkTaglineSize, fill: taglineInk })}
</svg>
`;
}

mkdirSync(outDir, { recursive: true });

// 1. merlin-wordmark-light.svg — transparent background
writeFileSync(join(outDir, 'merlin-wordmark-light.svg'),
  wordmark({
    bg: null,
    title: light['--color-primary-fg'],
    taglineInk: light['--text-muted'],
    ink: LIGHT_INK,
  }));

// 2. merlin-wordmark-dark.svg — opaque dark background
writeFileSync(join(outDir, 'merlin-wordmark-dark.svg'),
  wordmark({
    bg: dark['--surface-1'],
    title: dark['--color-primary-fg'],
    taglineInk: dark['--color-accent'],
    ink: DARK_INK,
  }));

// 3. merlin-avatar.svg + .png — mark centered on square canvas, transparent bg
// The avatar is theme-neutral. The dark ink set keeps the lightest body and
// the vivid accent, so the mark reads on both light and dark browser chrome.
const avatarSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  ${tintArt(DARK_INK, 'avatar')}
</svg>
`;
writeFileSync(join(outDir, 'merlin-avatar.svg'), avatarSvg);
const avatarPng = await raster(avatarSvg, 828);
writeFileSync(join(outDir, 'merlin-avatar.png'), avatarPng);

// favicon-32x32.png
const fav32 = await raster(avatarSvg, 32);
writeFileSync(join(outDir, 'favicon-32x32.png'), fav32);

// apple-touch-icon.png (180×180)
const touchIcon = await raster(avatarSvg, 180);
writeFileSync(join(outDir, 'apple-touch-icon.png'), touchIcon);

// 4. Social preview: center the mark and measured text block on the OG canvas.
const socialTaglineSize = fitType(400, BRAND_COPY.tagline, 600, 28);
const socialTextWidth = Math.max(typeWidth(700, BRAND_COPY.title, 116), typeWidth(400, BRAND_COPY.tagline, socialTaglineSize));
const socialMarkX = (1200 - 224 - 64 - socialTextWidth) / 2;
const socialTextX = socialMarkX + 224 + 64;
const socialSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${dark['--surface-1']}"/>
  <g transform="${fitMark({ inkHeight: 200.2, cx: socialMarkX + 112, cy: 316.1 })}">
    ${tintArt(DARK_INK, 'social preview')}
  </g>
  ${typePath({ text: BRAND_COPY.title, weight: 700, x: socialTextX, baseline: 340, size: 116, fill: dark['--color-primary-fg'] })}
  ${typePath({ text: BRAND_COPY.tagline, weight: 400, x: socialTextX, baseline: 376, size: socialTaglineSize, fill: dark['--color-accent'] })}
</svg>
`;
writeFileSync(join(outDir, 'merlin-social-preview.svg'), socialSvg);

// PNG at 2× for HiDPI; declare 1200×630 in HTML meta tags
const png = await raster(socialSvg, 2400, 1200);
writeFileSync(join(outDir, 'merlin-social-preview.png'), png);

console.log('Generated 8 brand assets in apps/web/public/assets/brand/ (4 SVG + 4 PNG)');
