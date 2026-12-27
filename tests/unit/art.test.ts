import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ART_SCENE_MARKERS } from '../../packages/ui/contract.ts';
import { DESIGN_RULES } from '../../packages/theme/rules.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    return /\.tsx$/.test(entry.name) ? [file] : [];
  });
}

/* The scene marker belongs to the L2 frame. A page writes parts and occluders
   through the shared constants; it never opens a second scene root. */
test('art: the scene marker has one owner', () => {
  assert.deepEqual(ART_SCENE_MARKERS, {
    scene: 'data-art',
    part: 'data-art-part',
    occluder: 'data-art-occluder',
  });
  for (const file of walk(path.join(ROOT, 'apps/web/src'))) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /\bdata-art(?:-part|-occluder)?(?=[\s"'={])/,  `${path.relative(ROOT, file)} hand-writes the scene marker`);
  }
  assert.match(read('packages/ui/src/components/ArtScene/ArtScene.tsx'), /scene/);
});

test('art: the scene and diagram lattice rules publish measurable bounds', () => {
  const art = DESIGN_RULES['art.scene'];
  assert.ok(art, 'art.scene is missing');
  assert.match(art.bound ?? '', /data-art-part/);
  assert.match(art.bound ?? '', /data-art-occluder/);
  const grid = DESIGN_RULES['diagram.grid'];
  assert.ok(grid, 'diagram.grid is missing');
  assert.match(grid.bound ?? '', /--graphics-unit/);
  const copy = DESIGN_RULES['composition.figure-copy'];
  assert.ok(copy, 'composition.figure-copy is missing');
  assert.match(copy.bound ?? '', /\[data-art-copy\]/);
  assert.match(copy.bound ?? '', /\[data-art\]/);
});
