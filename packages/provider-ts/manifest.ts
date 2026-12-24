/* Build-time manifest builder. It reads the ui project and is deliberately not
   imported by a package: the generated `kit-manifest.json` is the handoff.
   Discovery is the directory glob; the public barrel is an invariant, never the
   list. The checker resolves inherited types. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { KitManifest } from '@merlin/ui/contract';
import { discover } from './discover.ts';
import { createProgram } from './program.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function kitManifest({
  root: base = root,
  srcDir = path.join(base, 'packages/ui/src'),
}: { root?: string; srcDir?: string } = {}): KitManifest {
  const { program, checker } = createProgram(base);
  const components = discover({ root: base, program, checker, srcDir });
  components.sort((a, b) => (a.name < b.name ? -1 : 1));
  return { generated: 'do not edit — npm run generate', components };
}
