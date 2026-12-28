import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { BRAND_COPY, BRAND_FAMILY, BRAND_FONT_FILE, BRAND_MARK_PATH, BRAND_TYPE_CASES, MARK_INK } from '../../packages/theme/brand.ts';
import { FONT_FAMILIES } from '../../packages/theme/fonts.ts';
import { MXENON } from '../../scripts/brand-type.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

test('brand: font hash agrees across file, sources.json, and generated outlines', () => {
  const sha = createHash('sha256').update(fs.readFileSync(path.join(root, 'packages/theme/fonts', BRAND_FONT_FILE))).digest('hex');
  const sources = JSON.parse(read('packages/theme/fonts/sources.json')) as { fonts: { family: string; file: string; sha256: string }[] };
  const entry = sources.fonts.find((f) => f.file === BRAND_FONT_FILE);
  assert.ok(entry, 'sources.json entry');
  assert.equal(entry.family, BRAND_FAMILY);
  assert.equal(entry.sha256, sha, 'sources.json hash drifted');
  assert.equal(MXENON.fontSha256, sha, 'brand-type outlines stale; run npm run brand:type');
});

test('brand: css wiring and registry pin the same family and file', () => {
  const css = read('packages/theme/fonts.css');
  assert.match(css, new RegExp(`font-family: '${BRAND_FAMILY}'`));
  assert.ok(css.includes(`./fonts/${BRAND_FONT_FILE}`), 'font file not wired');
  const face = FONT_FAMILIES[BRAND_FAMILY];
  assert.ok(face?.reserved, 'RFN flag');
  assert.deepEqual(face?.weights, [200, 800]);
});

test('brand: copy cases have outlines at brand weights', () => {
  assert.deepEqual(BRAND_TYPE_CASES, [
    { text: BRAND_COPY.title, weight: 700 },
    { text: BRAND_COPY.tagline, weight: 400 },
  ]);
  const outlines = MXENON.outlines as Record<string, unknown>;
  assert.ok(outlines[`700:${BRAND_COPY.title}`], 'title outline');
  assert.ok(outlines[`400:${BRAND_COPY.tagline}`], 'tagline outline');
});
test('brand: site .brand uses the brand face, not the heading role', () => {
  const css = read('apps/web/src/styles/site.css');
  const block = css.match(/\.brand\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(block.includes('var(--font-brand)'), '.brand must use --font-brand');
  assert.ok(!block.includes('--font-heading'), '.brand must not follow --font-heading');
});

async function paintedBox(): Promise<{ x0: number; x1: number; y0: number; y1: number }> {
  const pxPerUnit = 10;
  const { data, info } = await sharp(Buffer.from(read(BRAND_MARK_PATH)), { density: pxPerUnit * 72 })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * info.channels + 3]! < 8) continue;
    box.x0 = Math.min(box.x0, x / pxPerUnit); box.x1 = Math.max(box.x1, (x + 1) / pxPerUnit);
    box.y0 = Math.min(box.y0, y / pxPerUnit); box.y1 = Math.max(box.y1, (y + 1) / pxPerUnit);
  }
  return box;
}

test('brand: MARK_INK contains the painted box of mark.svg with bounded padding', async () => {
  const box = await paintedBox();
  /* Raster slack for antialiasing; padding bound covers the cone curve,
     whose control hull (MARK_INK derivation) sits outside the true curve. */
  const slack = 0.35;
  const padding = 1.0;
  assert.ok(box.x0 >= MARK_INK.x0 - slack && box.x0 - MARK_INK.x0 <= padding, `x0 painted ${box.x0} vs MARK_INK ${MARK_INK.x0}`);
  assert.ok(box.x1 <= MARK_INK.x1 + slack && MARK_INK.x1 - box.x1 <= padding, `x1 painted ${box.x1} vs MARK_INK ${MARK_INK.x1}`);
  assert.ok(box.y0 >= MARK_INK.y0 - slack && box.y0 - MARK_INK.y0 <= padding, `y0 painted ${box.y0} vs MARK_INK ${MARK_INK.y0}`);
  assert.ok(box.y1 <= MARK_INK.y1 + slack && MARK_INK.y1 - box.y1 <= padding, `y1 painted ${box.y1} vs MARK_INK ${MARK_INK.y1}`);
});
