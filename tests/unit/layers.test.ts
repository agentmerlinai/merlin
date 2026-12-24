import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { CSS_HEADER } from '../../packages/theme/tokens.ts';
import { LAYER_KEYS, LAYER_ROLES, layersCss, mayOverlap } from '../../packages/theme/layers.ts';
import { LAYOUTS } from '../../packages/ui/layouts.ts';
import { DESIGN_RULES } from '../../packages/theme/rules.ts';
import type { DesignRule } from '../../packages/theme/rules.ts';

type LayoutSpec = {
  slotLayers?: Record<string, string>;
  layer?: string;
};
const LAYOUT_SPECS = LAYOUTS as Record<string, LayoutSpec>;
const RULES = DESIGN_RULES as Record<string, DesignRule>;

const ROOT = path.resolve(import.meta.dirname, '../..');
const sheet = readFileSync(path.join(ROOT, 'packages/theme/layers.css'), 'utf8');

/* Roles are one axis: paint order and permitted intersection read the same
   table. A page or component names a role; it never names a z-index. */
test('layers: paint order is strictly ascending', () => {
  const z = LAYER_KEYS.map((role) => LAYER_ROLES[role].z);
  assert.deepEqual(z, [...z].sort((a, b) => a - b));
  assert.equal(new Set(z).size, z.length);
});

test('layers: the matrix is symmetric and same-role denied', () => {
  for (const a of LAYER_KEYS) {
    assert.equal(mayOverlap(a, a), false, `${a} may not overlap itself`);
    for (const b of LAYER_KEYS) {
      assert.equal(mayOverlap(a, b), mayOverlap(b, a), `${a}/${b} symmetry`);
    }
  }
});

test('layers: the declared intersections hold', () => {
  assert.equal(mayOverlap('flow', 'art'), true);
  assert.equal(mayOverlap('flow', 'flow'), false);
  assert.equal(mayOverlap('flow', 'chrome'), false);
  assert.equal(mayOverlap('floating', 'flow'), true);
  assert.equal(mayOverlap('floating', 'chrome'), false);
  assert.equal(mayOverlap('transient', 'chrome'), true);
  assert.equal(mayOverlap('transient', 'transient'), false);
  assert.throws(() => mayOverlap('flow', 'unknown'), /unknown role/);
});

test('layers: the generated sheet matches the engine', () => {
  assert.equal(sheet, `${CSS_HEADER}${layersCss()}`);
  for (const role of LAYER_KEYS) {
    assert.match(sheet, new RegExp(`--layer-${role}: ${LAYER_ROLES[role].z};`));
  }
});

test('layers: every layout names a valid role or slot role', () => {
  for (const [name, layout] of Object.entries(LAYOUT_SPECS)) {
    if (layout.layer !== undefined) {
      assert.ok((LAYER_KEYS as readonly string[]).includes(layout.layer), `${name}: unknown layer "${layout.layer}"`);
    }
    for (const [slot, role] of Object.entries(layout.slotLayers ?? {})) {
      assert.ok((LAYER_KEYS as readonly string[]).includes(role), `${name}.${slot}: unknown role "${role}"`);
    }
  }
  assert.equal(LAYOUT_SPECS.PageFrame.slotLayers?.default, 'flow');
  assert.deepEqual(LAYOUT_SPECS.DocumentFrame.slotLayers, { aside: 'chrome', trail: 'flow', main: 'flow' });
  assert.equal(LAYOUT_SPECS.Hero.layer, 'flow');
  assert.equal(LAYOUT_SPECS.Section.layer, 'flow');
  assert.equal(LAYOUT_SPECS.PageHeader.layer, 'flow');
  assert.equal(LAYOUT_SPECS.Floating.layer, 'floating');
});

test('layers: every component declares an overlap role', () => {
  const root = path.join(ROOT, 'packages/ui/src/components');
  const files = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(root, entry.name, 'contract.json'));
  assert.ok(files.length > 0);
  for (const file of files) {
    const contract = JSON.parse(readFileSync(file, 'utf8'));
    assert.ok((LAYER_KEYS as readonly string[]).includes(contract.overlap), `${file}: unknown overlap "${contract.overlap}"`);
  }
});

test('layers: the four rules are published', () => {
  for (const id of ['overlap.role', 'layout.containment', 'chrome.focus', 'floating.inset']) {
    assert.ok(RULES[id], `${id} is missing`);
    assert.ok(RULES[id].statement.length > 0);
    assert.ok((RULES[id].bound ?? '').length > 0);
  }
});
