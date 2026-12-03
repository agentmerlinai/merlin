#!/usr/bin/env node
/* The repo-facing CLI. `generate` writes; `check` never writes; `report`
   prints counts. The dev adapter imports the same functions. */

import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildArtifacts,
  checkArtifacts,
  writeArtifacts,
} from './pipeline.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

const [, , mode = 'generate', ...args] = process.argv;
const outFlag = args.indexOf('--out');
const jsonFlag = args.includes('--json');

function fail(lines) {
  for (const line of lines) console.error(line);
  process.exitCode = 1;
}

function generate() {
  const { files, model } = buildArtifacts({ root: ROOT });
  if (outFlag > -1) {
    const outDir = args[outFlag + 1];
    const changed = writeArtifacts(files, { root: ROOT, outDir });
    console.log(`wrote ${changed.length} artifacts to ${relative(ROOT, join(ROOT, outDir))}`);
    return;
  }
  const changed = writeArtifacts(files, { root: ROOT });
  if (jsonFlag) {
    console.log(JSON.stringify({ changed }));
    return;
  }
  console.log(`generated ${files.size} artifacts (${changed.length} changed)`);
  console.log(`model: ${model.components.length} components, ${model.axes.config.length} axes`);
}

function check() {
  const { files } = buildArtifacts({ root: ROOT });
  const stale = checkArtifacts(files, { root: ROOT });
  if (stale.length > 0) {
    fail([
      'generated artifacts are stale. Run `npm run generate`.',
      ...stale.map((file) => `  ${file}`),
    ]);
    return;
  }
  console.log(`generated artifacts are current (${files.size} files)`);
}

function report() {
  const { model } = buildArtifacts({ root: ROOT });
  const { theme } = model;
  console.log(`schema version: ${model.schemaVersion}`);
  console.log(`components: ${model.components.length}`);
  console.log(`axes: ${model.axes.config.length} config, ${Object.keys(model.axes.runtime).length} runtime`);
  console.log(`tokens: ${Object.keys(theme.semanticLight).length} light, ${Object.keys(theme.semanticDark).length} dark`);
  console.log(`component tokens: ${Object.keys(theme.componentSemantic).length}`);
  console.log(`rules: ${Object.keys(model.rules).length}`);
  console.log(`packs: ${model.packs.length}`);
  console.log(`icon kits: ${model.iconKits.length} × ${model.icons.canonical.length} glyphs`);
  console.log(`fonts: ${model.fonts.families.length} families, ${model.fonts.presets.length} presets`);
}

if (mode === 'generate') generate();
else if (mode === 'check') check();
else if (mode === 'report') report();
else fail([`unknown mode "${mode}". Use generate, check, or report.`]);
