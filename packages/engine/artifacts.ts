/* Artifact comparison and writes are language-neutral. Builders return bytes;
   this module only decides which files differ and writes those. */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';

/* Compare the built bytes to the tree. Never writes. */
export function checkArtifacts(files: Map<string, string>, { root }: { root: string }): string[] {
  const stale: string[] = [];
  for (const [relative, body] of files) {
    const file = join(root, relative);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== body) stale.push(relative);
  }
  return stale;
}

/* Write only files whose bytes changed. A no-op regeneration must not wake the
   dev watcher or dirty git. */
export function writeArtifacts(
  files: Map<string, string>,
  { root, outDir }: { root: string; outDir?: string },
): string[] {
  const target = outDir ? (isAbsolute(outDir) ? outDir : join(root, outDir)) : root;
  const changed: string[] = [];
  for (const [relative, body] of files) {
    const file = join(target, relative);
    if (existsSync(file) && readFileSync(file, 'utf8') === body) continue;
    mkdirSync(dirname(file), { recursive: true });
    /* Atomic rename: a concurrent generator or the dev watcher must never
       observe a half-written artifact. Write to a sibling temp file, then
       rename over the target. */
    const tmp = join(dirname(file), `.${basename(file)}.tmp`);
    writeFileSync(tmp, body, 'utf8');
    renameSync(tmp, file);
    changed.push(relative);
  }
  return changed;
}
