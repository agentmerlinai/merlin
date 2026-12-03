import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { buildArchitectureData } from '../../apps/web/src/data/architecture-source.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SPEC_DIR = path.join(ROOT, 'specs/provider-abstraction');

/* The page parser reads these files at build time. Tests feed it the same
   text, so a spec change either updates the page or fails a test. */
export function architectureInputs() {
  const specs = Object.fromEntries(
    readdirSync(SPEC_DIR)
      .filter((file) => file.endsWith('.md'))
      .map((file) => [`specs/provider-abstraction/${file}`, readFileSync(path.join(SPEC_DIR, file), 'utf8')])
  );
  return {
    design: readFileSync(path.join(ROOT, 'Provider-Abstraction.md'), 'utf8'),
    overview: specs['specs/provider-abstraction/00-overview.md'],
    specs,
  };
}

export const architectureData = (inputs = architectureInputs()) => buildArchitectureData(inputs);
