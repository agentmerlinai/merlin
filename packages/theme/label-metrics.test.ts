/* The generated label table is a cache of the vendored fonts. A font update
   must regenerate it, so the hash is the guard: a silent drift would size
   labels for a face the page no longer paints. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LABEL_FACES, LABEL_FONT_HASH } from './label-metrics.ts';

const FONTS = join(import.meta.dirname, 'fonts');

const fontHash = (): string => {
  const names = readdirSync(FONTS)
    .filter((name) => name.endsWith('.woff2') && !name.includes('Italic'))
    .sort();
  const digest = createHash('sha256');
  for (const name of names) {
    digest.update(name);
    digest.update(readFileSync(join(FONTS, name)));
  }
  return digest.digest('hex');
};

test('label metrics: the table matches the vendored fonts', () => {
  assert.equal(LABEL_FONT_HASH, fontHash(), 'run `npm run label:metrics`');
  assert.ok(LABEL_FACES.length > 0, 'at least one face is measured');
  assert.ok(LABEL_FACES.some((face) => face.face === 'Source Sans 3'), 'the default body face is present');
});
