/* Icon registry contract: every page inlines the sprite registry, so the
   registry must equal the ids the source references and the Phosphor art must
   carry every canonical glyph name. A missing glyph paints an empty box at
   runtime; a dead entry bloats every page for nothing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CANONICAL_NAMES, icons } from '../../scripts/icons.ts';
import { ICON_REF, renderSprite } from '../../scripts/sprites.ts';
import { ICON_ROLES, ICON_ROLE_NAMES, ICON_SPRITE_PREFIX } from '../../packages/theme/kits.ts';
import * as phosphor from '../../scripts/icon-kits/phosphor.ts';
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

const KIT_SYMBOL = new RegExp(`${ICON_SPRITE_PREFIX}-[a-z0-9-]+`, 'g');

test('icons: no legacy ph- ids remain in source', () => {
  const legacy = [];
  for (const dir of SOURCES) {
    for (const file of walk(join(ROOT, dir))) {
      for (const [id] of readFileSync(file, 'utf8').matchAll(KIT_SYMBOL)) legacy.push(`${file}: ${id}`);
    }
  }
  assert.deepEqual(legacy, [], 'source names canonical icon-* ids, not sprite symbols');
});

test('icons: the docs inventory equals the registry', () => {
  const envelope = JSON.parse(readFileSync(join(ROOT, 'packages/provider-merlin/model.json'), 'utf8')) as { facts: { merlin: { icons: { canonical: string[] } } } };
  assert.deepEqual(envelope.facts.merlin.icons.canonical, CANONICAL_NAMES,
    'the reference must publish every canonical glyph');
});

test('icons: the sprite carries every canonical name', () => {
  const glyphs = Object.keys(icons).filter((id) => id.startsWith(`${ICON_SPRITE_PREFIX}-`));
  assert.equal(glyphs.length, CANONICAL_NAMES.length, 'the sprite carries an extra or missing glyph');
  for (const name of CANONICAL_NAMES) {
    assert.ok(`${ICON_SPRITE_PREFIX}-${name}` in icons, `phosphor is missing ${name}`);
  }
});

test('icons: the sprite guard covers every icon prefix', () => {
  const guard = new RegExp(ICON_REF.source);
  assert.match(`#${ICON_SPRITE_PREFIX}-cube`, guard, 'prefix is not guarded');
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

test('icons: generated metrics match the vendored art', () => {
  assert.equal(ICON_ART_FINGERPRINT, artFingerprint({ phosphor }),
    'icon art changed without regenerating metrics: run npm run icons:metrics');
  const metric = ICON_METRICS['phosphor'];
  assert.ok(metric && metric.keyline > 0 && metric.keyline <= 1, 'phosphor metrics missing or out of range');
  assert.deepEqual(Object.keys(metric.glyphs), CANONICAL_NAMES, 'phosphor: one metric per glyph');
});

test('icons: one art set carries both layers and the role controls the fill', () => {
  for (const [name, art] of Object.entries(phosphor.icons)) {
    assert.match(art, /style="fill-opacity:var\(--icon-fill-opacity,0\)"/, `${name}: missing role-controlled fill layer`);
    assert.doesNotMatch(art, /opacity="0\.2"/, `${name}: hardcoded duotone opacity`);
    assert.equal((art.match(/<path /g) ?? []).length, 2, `${name}: expected one fill and one outline path`);
  }
});

test('icons: roles resolve one fill token and one scope rule', () => {
  const semantic = readFileSync(join(ROOT, 'packages/theme/semantic.css'), 'utf8');
  const global = readFileSync(join(ROOT, 'packages/ui/src/styles/global.css'), 'utf8');
  assert.match(semantic, /--icon-fill-opacity: var\(--icon-fill-chrome\);/, 'root default is the chrome role');
  for (const role of ICON_ROLE_NAMES) {
    assert.ok(semantic.includes(`--icon-fill-${role}: ${ICON_ROLES[role].fill};`), `${role}: missing fill token`);
    assert.ok(global.includes(`[data-icon-role='${role}'] { --icon-fill-opacity: var(--icon-fill-${role}); }`), `${role}: missing scope rule`);
    assert.ok(ICON_ROLES[role].minSize > 0, `${role}: missing size floor`);
  }
});

test('icons: a page names no weight or role scope', () => {
  const pageScope = ['apps/web/src/pages', 'apps/web/src/islands'];
  const hits: string[] = [];
  for (const dir of pageScope) {
    for (const file of walk(join(ROOT, dir))) {
      if (/data-icon-role|icon-fill-opacity|weight=(?:"|')(?:thin|light|regular|bold|fill|duotone)/i.test(readFileSync(file, 'utf8'))) hits.push(file);
    }
  }
  assert.deepEqual(hits, [], 'the placing layer owns the icon role, never a page');
});

test('icons: every sprite symbol shares one normalized canvas', () => {
  const keyline = ICON_METRICS['phosphor']?.keyline ?? 0;
  const expected = normalizedViewBox(phosphor.viewBox, keyline);
  for (const name of CANONICAL_NAMES) {
    assert.equal(icons[`${ICON_SPRITE_PREFIX}-${name}`]?.viewBox, expected, `${ICON_SPRITE_PREFIX}-${name}: unnormalized canvas`);
  }
});
