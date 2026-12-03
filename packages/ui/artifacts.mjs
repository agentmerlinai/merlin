// Builds the component contract manifest from the TypeScript implementation.
// One source: packages/ui/src/**. Discovery is the directory glob; the public
// barrel is an invariant, never the list. The checker resolves inherited types.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover } from './analysis/discover.mjs';
import { createProgram } from './analysis/program.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function kitManifest({ root: base = root, srcDir = path.join(base, 'packages/ui/src') } = {}) {
  const { program, checker } = createProgram(base);
  const components = discover({ root: base, program, checker, srcDir });
  components.sort((a, b) => (a.name < b.name ? -1 : 1));
  return { generated: 'do not edit — npm run generate', components };
}
