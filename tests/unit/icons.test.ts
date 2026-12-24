/* Icon registry contract: every page inlines the whole kit registry, so
   the registry must equal the ids the source references and every kit must
   carry the same canonical glyph names. A missing glyph paints an empty box at
   runtime; a dead entry bloats every page for nothing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CANONICAL_NAMES, icons } from '../../scripts/icons.ts';
import { ICON_REF, renderSprite } from '../../scripts/sprites.ts';
import { ICON_KITS } from '../../packages/theme/kits.ts';
import * as phosphor from '../../scripts/icon-kits/phosphor.ts';
import * as lucide from '../../scripts/icon-kits/lucide.ts';
import * as pixel from '../../scripts/icon-kits/pixel.ts';
import * as material from '../../scripts/icon-kits/material-symbols.ts';
import { ICON_ART_FINGERPRINT, ICON_METRICS } from '../../scripts/icon-kits/metrics.ts';
import { artFingerprint, normalizedViewBox } from '../../scripts/icon-kits/viewbox.ts';

const ROOT = join(import.meta.dirname, '../..');
const SOURCES = ['apps/web/src', 'packages/ui/src', 'packages/provider-merlin'];
const CODE = /\.(?:tsx?|jsx?|mjs)$/;

function* walk(dir: string): Generator<string, void, void> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (CODE.test(entry.name)) yield path;
  }
}

const spriteIds = Object.values(ICON_KITS).map((kit) => kit.sprite);
/* Any kit symbol in source is drift, so derive the prefixes from the registry
   itself: a new kit joins the guard with no second edit. */
const KIT_SYMBOL = new RegExp(`(?:${spriteIds.join('|')})-[a-z0-9-]+`, 'g');

test('icons: no legacy ph- ids remain in source', () => {
  const legacy = [];
  for (const dir of SOURCES) {
    for (const file of walk(join(ROOT, dir))) {
      for (const [id] of readFileSync(file, 'utf8').matchAll(KIT_SYMBOL)) legacy.push(`${file}: ${id}`);
    }
  }
  assert.deepEqual(legacy, [], 'source names canonical icon-* ids, not kit symbols');
});

test('icons: every vendored kit names its release, licence, and hashes', () => {
  type IconSource = { version: string; license: string; urlTemplate: string; licenseFile: string; hashes: Record<string, string> };
  const sources = JSON.parse(readFileSync(join(ROOT, 'scripts/icon-kits/sources.json'), 'utf8')) as Record<string, IconSource>;
  for (const [kit, entry] of Object.entries(sources)) {
    assert.ok(kit in ICON_KITS, `${kit}: a source row for an unregistered kit`);
    assert.ok(entry.version && entry.license && entry.urlTemplate, `${kit}: provenance is incomplete`);
    const licence = join(ROOT, 'scripts/icon-kits', entry.licenseFile);
    assert.ok(statSync(licence).size > 0, `${kit}: licence file ${entry.licenseFile} is missing or empty`);
    assert.deepEqual(Object.keys(entry.hashes).sort(), [...CANONICAL_NAMES].sort(),
      `${kit}: one hash per canonical name, so a refetch cannot swap art silently`);
    for (const hash of Object.values(entry.hashes)) assert.match(hash, /^[0-9a-f]{64}$/);
  }
  /* Phosphor is hand-maintained: no fetch, so no hashes to guard. */
  assert.ok(!('phosphor' in sources));
});

test('icons: the docs inventory equals the registry', () => {
  const envelope = JSON.parse(readFileSync(join(ROOT, 'packages/provider-merlin/model.json'), 'utf8')) as { facts: { merlin: { icons: { canonical: string[] } } } };
  assert.deepEqual(envelope.facts.merlin.icons.canonical, CANONICAL_NAMES,
    'the reference must publish every canonical glyph');
});

test('icons: every kit carries every canonical name', () => {
  for (const kit of spriteIds) {
    for (const name of CANONICAL_NAMES) {
      assert.ok(`${kit}-${name}` in icons, `${kit} is missing ${name}`);
    }
  }
  const expected = CANONICAL_NAMES.length * spriteIds.length;
  const kitEntries = Object.keys(icons).filter((id) => spriteIds.some((kit) => id.startsWith(`${kit}-`)));
  assert.equal(kitEntries.length, expected, 'a kit carries an extra or missing glyph');
});

test('icons: the sprite guard covers every kit prefix', () => {
  const guard = new RegExp(ICON_REF.source);
  for (const kit of Object.values(ICON_KITS)) {
    assert.match(`#${kit.sprite}-cube`, guard, `${kit.label}: prefix is not guarded`);
  }
});

test('icons: symbols never nest an <svg>', () => {
  for (const [id, icon] of Object.entries(icons)) {
    assert.doesNotMatch(icon.content, /<svg\b/, `${id}: a symbol must contain graphics, not a document`);
  }
});

test('icons: the sprite carries every registry symbol', () => {
  const sprite = renderSprite();
  for (const id of Object.keys(icons)) {
    assert.ok(sprite.includes(`<symbol id="${id}"`), `sprite is missing ${id}`);
  }
});

test('icons: the inlined sprite stays inside one page budget', () => {
  const bytes = Buffer.byteLength(renderSprite());
  assert.ok(bytes < 72 * 1024, `sprite is ${bytes} bytes; every page pays for it`);
});

const KIT_ART = { phosphor, lucide, pixel, 'material-symbols': material };

test('icons: generated metrics match the vendored art', () => {
  assert.equal(ICON_ART_FINGERPRINT, artFingerprint(KIT_ART),
    'icon art changed without regenerating metrics: run npm run icons:metrics');
  for (const kit of Object.keys(KIT_ART)) {
    const metric = ICON_METRICS[kit];
    assert.ok(metric && metric.keyline > 0 && metric.keyline <= 1, `${kit}: metrics missing or out of range`);
    assert.deepEqual(Object.keys(metric.glyphs), CANONICAL_NAMES, `${kit}: one metric per glyph`);
  }
});

test('icons: every kit symbol shares one normalized canvas', () => {
  for (const [kit, art] of Object.entries(KIT_ART)) {
    const sprite = ICON_KITS[kit].sprite;
    const keyline = ICON_METRICS[kit]?.keyline ?? 0;
    const expected = normalizedViewBox(art.viewBox, keyline);
    for (const name of CANONICAL_NAMES) {
      assert.equal(icons[`${sprite}-${name}`]?.viewBox, expected, `${sprite}-${name}: unnormalized canvas`);
    }
  }
});
