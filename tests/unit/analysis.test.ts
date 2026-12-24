/* Discovery and bail-outs are behaviour, not implementation details. These
   fixtures prove a missing public export and an opaque props type stop the
   build instead of silently dropping a component. */

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { kitManifest } from '@merlin/provider-ts';

const FIXTURE = path.resolve(import.meta.dirname, '../fixtures/ui');

test('analysis: a component dir outside the public barrel fails', () => {
  assert.throws(
    () => kitManifest({ root: FIXTURE }),
    /Hidden: not exported from packages\/ui\/src\/index\.ts/,
  );
});

test('analysis: an opaque props type fails instead of an empty table', () => {
  assert.throws(
    () => kitManifest({ root: FIXTURE }),
    /Opaque: unsupported props type "any"/,
  );
});

test('analysis: Object.assign parts are discovered without an export', () => {
  const card = kitManifest().components.find((component) => component.name === 'Card');
  assert.ok(card, 'the Card component is in the manifest');
  assert.deepEqual(card.parts.map((part) => part.name), ['Header', 'Index']);
  const header = card.parts.find((part) => part.name === 'Header');
  assert.ok(header, 'the Card exposes a Header part');
  assert.deepEqual(header.variants.titleSize, ['sm', 'md', 'lg', 'xl']);
  assert.deepEqual(header.defaults, { titleAs: 'h3', titleSize: 'md' });
});
