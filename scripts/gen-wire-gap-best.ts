#!/usr/bin/env node
/* Generates apps/web/src/data/wire-gap-best.json: the calculator's opening
   preset and the homepage saving figure, from the one search definition in
   wire-gap-best.ts (native slice-default pairings, argmax savingsVsLivePct).
   `--check` byte-compares in memory and writes nothing, mirroring gen-brand.
   No writer may hand-edit the JSON: regen via `npm run generate`. */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findBestWireGap, type WireGapBest } from '../apps/web/src/pages/runtime-routing/wire-gap-best.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outPath = join(root, 'apps/web/src/data/wire-gap-best.json');

const serialize = (best: WireGapBest): string => `${JSON.stringify(best, null, 2)}\n`;

function main(): void {
  const rendered = serialize(findBestWireGap());
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(outPath, 'utf-8');
    } catch {
      current = '';
    }
    if (current !== rendered) {
      console.error('wire-gap-best.json is stale; run npm run generate:wire-gap-best');
      process.exit(1);
    }
    console.log('wire-gap-best.json up to date');
    return;
  }
  writeFileSync(outPath, rendered);
  console.log(`Wrote wire-gap-best.json (${JSON.parse(rendered).conversationId})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
