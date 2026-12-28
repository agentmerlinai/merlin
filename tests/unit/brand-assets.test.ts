/* Generated brand assets are site artifacts. The theme owns the values; this
   gate checks the app's copies against them, so a stale asset fails here and
   not inside a pure engine test. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BRAND_FONT_FILE } from '../../packages/theme/brand.ts';
import { computeTheme } from '../../packages/theme/tokens.ts';
import { MXENON } from '../../scripts/brand-type.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const ASSETS = join(ROOT, 'apps/web/public/assets/brand');
const FONT = BRAND_FONT_FILE;

/* librsvg, and so every sharp preview, drops an embedded @font-face and draws a
   system face instead. A brand asset carrying live text therefore previews as a
   typeface nobody chose — outlines are the contract. */
test('brand assets draw MXenon as outlines, not live text', () => {
  const assets = ['merlin-wordmark-light.svg', 'merlin-wordmark-dark.svg', 'merlin-social-preview.svg'];
  for (const name of assets) {
    const svg = readFileSync(join(ASSETS, name), 'utf8');
    assert.ok(!svg.includes('@font-face'), `${name}: embedded font — run npm run brand`);
    assert.ok(!svg.includes('<text'), `${name}: live text falls back — run npm run brand`);
  }
});

/* scripts/brand-type.ts is generated from the vendored font. If the font is
   swapped without regenerating, the shipped glyphs are stale. */
test('brand outlines are generated from the vendored MXenon', () => {
  const sources = JSON.parse(readFileSync(join(ROOT, 'packages/theme/fonts/sources.json'), 'utf8'));
  const xenon = sources.fonts.find((font: { file: string }) => font.file === FONT);
  assert.ok(xenon, 'sources.json no longer lists ' + FONT);
  assert.equal(MXENON.fontSha256, xenon.sha256, 'brand-type.ts is stale — run npm run brand:type');
});

test('dark wordmark is transparent; social preview keeps the page surface', () => {
  const { semanticDark } = computeTheme();
  const wordmark = readFileSync(join(ASSETS, 'merlin-wordmark-dark.svg'), 'utf8');
  assert.ok(!wordmark.includes(`fill="${semanticDark['--surface-1']}"`), 'dark wordmark: opaque ground boxes on unknown dark surfaces');
  assert.ok(!wordmark.includes('undefined'), 'dark wordmark: unresolved value');
  const social = readFileSync(join(ASSETS, 'merlin-social-preview.svg'), 'utf8');
  assert.ok(social.includes(`fill="${semanticDark['--surface-1']}"`), 'social preview: stale background');
  assert.ok(!social.includes('undefined'), 'social preview: unresolved value');
});

/* The source mark is one authored asset: geometry, mirror group and outline
   contract live here, and both brand paths read it. A regression in the source
   reaches every placement, so the contract is asserted before tinting. */
test('mark source keeps the 64-unit mirror and stroke contract', () => {
  const svg = readFileSync(join(ROOT, 'packages/theme/assets/mark.svg'), 'utf8');
  assert.ok(svg.includes('viewBox="0 0 64 64"'), 'mark: canvas changed');
  assert.ok(svg.includes('translate(64,0) scale(-1,1)'), 'mark: mirror group missing');
  assert.ok(svg.includes('stroke-width="3"'), 'mark: 3u outline missing');
  assert.ok(svg.includes('id="merlin-mark-cone"'), 'mark: clip id changed');
  assert.ok(!svg.includes('id="coneA"'), 'mark: duplicate document id');
  assert.ok(!svg.includes('<text'), 'mark: live text is not a glyph');
  assert.ok(!svg.includes('@font-face'), 'mark: embedded font');
});

test('brand assets use the computed brand inks', () => {
  const { semanticLight, semanticDark } = computeTheme();
  const assets: Array<[string, Record<string, string>]> = [
    ['merlin-wordmark-light.svg', semanticLight],
    ['merlin-wordmark-dark.svg', semanticDark],
    ['merlin-avatar.svg', semanticDark],
    ['merlin-social-preview.svg', semanticDark],
  ];
  for (const [name, semantic] of assets) {
    const svg = readFileSync(join(ROOT, 'apps/web/public/assets/brand', name), 'utf8');
    for (const role of ['outline', 'body', 'shadow', 'emboss', 'accent']) {
      const color = semantic[`--brand-${role}`] ?? '';
      assert.ok(svg.includes(`fill="${color}"`) || svg.includes(`stroke="${color}"`),
        `${name}: missing ${role} ${color} — run npm run brand`);
    }
    for (const stale of ['#202149', '#5f61b2', '#7174d0', '#a3a7ff']) {
      assert.ok(!svg.includes(stale), `${name}: stale source ink ${stale} — run npm run brand`);
    }
  }
});
