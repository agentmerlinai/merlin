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
 * the live page consumes. Brand copy, source inks, and the painted mark box
 * are declared once in packages/theme/brand.ts.
 *
 *   Light wordmark: transparent, light brand inks
 *   Dark wordmark: transparent, dark brand inks (reads on any dark ground)
 *   Social preview: dark page, dark brand inks
 *   Avatar/favicons: dark brand inks (theme-neutral asset)
 *
 * `--check` builds in memory and byte-compares against the checked-in
 * assets; it writes nothing.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import sharp from 'sharp';
import { MARK_INK, BRAND_COPY, BRAND_MARK_PATH, brandInnerArt, tintBrandArt } from '../packages/theme/brand.ts';
import type { BrandInk } from '../packages/theme/brand.ts';
import { computeTheme } from '../packages/theme/tokens.ts';
import { MXENON } from './brand-type.ts';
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
  text: string; weight: number; x: number; baseline: number; size: number; fill: string;
}): string => {
  const scale = size / MXENON.upem;
  return `<path d="${typeOutline(weight, text).d}" transform="translate(${x},${baseline}) scale(${scale},${-scale})" fill="${fill}"/>`;
};

const innerPaths = brandInnerArt(readFileSync(join(root, BRAND_MARK_PATH), 'utf-8'));
const tintArt = (ink: BrandInk, label: string): string => tintBrandArt(innerPaths, (role) => ink[role], label);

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
  sharp(Buffer.from(svg), { density: (px * 72) / units }).png({ compressionLevel: 9 }).toBuffer();
const typeWidth = (weight: number, text: string, size: number): number =>
  typeOutline(weight, text).advance * size / MXENON.upem;
const fitType = (weight: number, text: string, width: number, maxSize: number): number =>
  Math.min(maxSize, width * MXENON.upem / typeOutline(weight, text).advance);
const wordmarkTaglineSize = fitType(400, BRAND_COPY.tagline, 330, 18);
const wordmarkTextWidth = Math.max(typeWidth(700, BRAND_COPY.title, 66), typeWidth(400, BRAND_COPY.tagline, wordmarkTaglineSize));
const wordmarkMarkX = (680 - 112 - 20 - wordmarkTextWidth) / 2;
const wordmarkTextX = wordmarkMarkX + 112 + 20;

function wordmark({ title, taglineInk, ink }: { title: string; taglineInk: string; ink: BrandInk }): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 120">
  <g transform="${fitMark({ inkHeight: 99.8, cx: wordmarkMarkX + 56, cy: 59.9 })}">
    ${tintArt(ink, 'wordmark')}
  </g>
  ${typePath({ text: BRAND_COPY.title, weight: 700, x: wordmarkTextX, baseline: 74, size: 66, fill: title })}
  ${typePath({ text: BRAND_COPY.tagline, weight: 400, x: wordmarkTextX, baseline: 97, size: wordmarkTaglineSize, fill: taglineInk })}
</svg>
`;
}

/* The avatar is theme-neutral: dark inks keep the lightest body and the
   vivid accent, so the mark reads on both light and dark browser chrome. */
const avatarSvg = (): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  ${tintArt(DARK_INK, 'avatar')}
</svg>
`;
function socialSvg(): string {
  const taglineSize = fitType(400, BRAND_COPY.tagline, 600, 28);
  const textWidth = Math.max(typeWidth(700, BRAND_COPY.title, 116), typeWidth(400, BRAND_COPY.tagline, taglineSize));
  const markX = (1200 - 224 - 64 - textWidth) / 2;
  const textX = markX + 224 + 64;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${dark['--surface-1']}"/>
  <g transform="${fitMark({ inkHeight: 200.2, cx: markX + 112, cy: 316.1 })}">
    ${tintArt(DARK_INK, 'social preview')}
  </g>
  ${typePath({ text: BRAND_COPY.title, weight: 700, x: textX, baseline: 340, size: 116, fill: dark['--color-primary-fg'] })}
  ${typePath({ text: BRAND_COPY.tagline, weight: 400, x: textX, baseline: 376, size: taglineSize, fill: dark['--color-accent'] })}
</svg>
`;
}
export async function brandArtifacts(): Promise<Map<string, Buffer>> {
  const avatar = avatarSvg();
  const social = socialSvg();
  return new Map<string, Buffer>([
    ['merlin-wordmark-light.svg', Buffer.from(wordmark({ title: light['--color-primary-fg'], taglineInk: light['--text-muted'], ink: LIGHT_INK }))],
    ['merlin-wordmark-dark.svg', Buffer.from(wordmark({ title: dark['--color-primary-fg'], taglineInk: dark['--color-accent'], ink: DARK_INK }))],
    ['merlin-avatar.svg', Buffer.from(avatar)],
    ['merlin-avatar.png', await raster(avatar, 828)],
    ['favicon-32x32.png', await raster(avatar, 32)],
    ['apple-touch-icon.png', await raster(avatar, 180)],
    ['merlin-social-preview.svg', Buffer.from(social)],
    ['merlin-social-preview.png', await raster(social, 2400, 1200)],
  ]);
}
async function checkArtifacts(artifacts: Map<string, Buffer>): Promise<boolean> {
  const stale: string[] = [];
  for (const [name, bytes] of artifacts) {
    let current: Buffer | undefined;
    try { current = readFileSync(join(outDir, name)); } catch { current = undefined; }
    if (!current || !current.equals(bytes)) stale.push(name);
  }
  if (stale.length) {
    console.error(`Brand assets stale: ${stale.join(', ')} — run npm run generate:brand`);
    return false;
  }
  console.log(`Brand assets up to date (${artifacts.size})`);
  return true;
}

async function main(): Promise<void> {
  const artifacts = await brandArtifacts();
  if (process.argv.includes('--check')) {
    if (!(await checkArtifacts(artifacts))) process.exit(1);
    return;
  }
  mkdirSync(outDir, { recursive: true });
  for (const [name, bytes] of artifacts) writeFileSync(join(outDir, name), bytes);
  console.log(`Generated ${artifacts.size} brand assets in apps/web/public/assets/brand/ (4 SVG + 4 PNG)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
