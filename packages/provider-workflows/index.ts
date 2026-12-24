/* Snapshot boundary for the external workflow service repo. CI reads the
   committed bundle; local generate and docs:affected refresh it when the
   configured source root exists. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProviderBundle } from '@merlin/contracts';
import { buildWorkflowBundle, extractWorkflowFacts, workflowRoot } from './extract.ts';

export { buildWorkflowBundle, extractWorkflowFacts, workflowRoot } from './extract.ts';
export type { ProviderBundle };

const HERE = dirname(fileURLToPath(import.meta.url));
export const SNAPSHOT_PATH = join(HERE, 'workflows.bundle.json');

export function writeWorkflowBundle(bundle: ProviderBundle, out = SNAPSHOT_PATH): string {
  writeFileSync(out, `${JSON.stringify(bundle, null, 2)}\n`);
  return out;
}

export function readWorkflowSnapshot(path = SNAPSHOT_PATH): ProviderBundle {
  if (!existsSync(path)) throw new Error(`provider-workflows: snapshot missing at ${path}. Run the workflow provider refresh.`);
  return JSON.parse(readFileSync(path, 'utf8')) as ProviderBundle;
}

/* Generate refreshes the snapshot when the external source is reachable. CI
   reads the snapshot alone, so it never needs the user's home directory. */
export function loadWorkflowBundle(options: { root?: string; refresh?: boolean } = {}): ProviderBundle {
  const root = options.root ?? workflowRoot();
  const sourceAvailable = existsSync(join(root, 'workflows/precommit-review.js'))
    && existsSync(join(root, 'workflows/docs/precommit-review.json'));
  if (!sourceAvailable) return readWorkflowSnapshot();
  const fresh = buildWorkflowBundle({ root });
  if (options.refresh === true) writeWorkflowBundle(fresh);
  return fresh;
}

export function snapshotMatchesSource(root = workflowRoot()): boolean {
  if (!existsSync(SNAPSHOT_PATH)) return false;
  if (!existsSync(join(root, 'workflows/precommit-review.js'))) return true;
  const snapshot = readWorkflowSnapshot();
  const fresh = buildWorkflowBundle({ root });
  return JSON.stringify(snapshot.facts) === JSON.stringify(fresh.facts)
    && JSON.stringify(snapshot.sourceRefs) === JSON.stringify(fresh.sourceRefs);
}

export { extractWorkflowFacts as extract };
export { workflowDiagramSources } from './views.ts';
