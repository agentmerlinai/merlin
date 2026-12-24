/* Structure guardrail: fail on the drift this repo kept re-introducing.
   Runs as `npm run check:clean` — a repo check, not a build step. */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIRS = ['apps/web/src', 'packages/ui/src', 'packages/surface/src', 'packages/site/src'];
const ALLOWED_ONE_LINE_BARRELS = new Set([
  join(ROOT, 'packages/ui/src/index.ts'),
  join(ROOT, 'packages/ui/src/layouts/index.ts'),
]);

const problems: string[] = [];

function scan(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(full);
      continue;
    }
    /* One-line re-export barrels are shells unless they are a public API
       surface. The kit's per-component barrels were removed; keep the two
       real module entries. */
    if (entry.name === 'index.ts' && !ALLOWED_ONE_LINE_BARRELS.has(full)) {
      const lines = readFileSync(full, 'utf8').split('\n').filter((line) => line.trim());
      if (lines.length <= 1) problems.push(`${relative(ROOT, full)}: one-line barrel (shell file)`);
    }
  }
}

for (const dir of SRC_DIRS) scan(join(ROOT, dir));

if (problems.length > 0) {
  console.error(`check:clean — ${problems.length} violation(s):\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('check:clean — structure clean');
