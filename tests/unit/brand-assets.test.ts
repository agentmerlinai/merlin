/* Generated brand assets are site artifacts. The theme owns the values; this
   gate checks the app's copies against them, so a stale asset fails here and
   not inside a pure engine test. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { computeTheme } from '../../packages/theme/tokens.ts';
import { MXENON } from '../../scripts/brand-type.ts';
import { BRAND_COPY } from '../../scripts/brand-copy.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const ASSETS = join(ROOT, 'apps/web/public/assets/brand');
const FONT = 'Monaspace Xenon Var.woff2';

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

test('wordmarks and social preview carry the current brand tagline', () => {
  const outlines = MXENON.outlines as Record<string, { d: string } | undefined>;
  const tagline = outlines[`400:${BRAND_COPY.tagline}`];
  assert.ok(tagline, 'tagline outline is stale — run npm run brand:type');
  for (const name of ['merlin-wordmark-light.svg', 'merlin-wordmark-dark.svg', 'merlin-social-preview.svg']) {
    const svg = readFileSync(join(ASSETS, name), 'utf8');
    assert.ok(svg.includes(`d="${tagline.d}"`), `${name}: stale tagline — run npm run brand`);
  }
});

test('dark brand assets use the page surface', () => {
  const { semanticDark } = computeTheme();
  for (const name of ['merlin-wordmark-dark.svg', 'merlin-social-preview.svg']) {
    const svg = readFileSync(join(ASSETS, name), 'utf8');
    assert.ok(svg.includes(`fill="${semanticDark['--surface-1']}"`), `${name}: stale background`);
    assert.ok(!svg.includes('undefined'), `${name}: unresolved value`);
  }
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
