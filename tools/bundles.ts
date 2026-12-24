/* Repo-host bundle wiring. The providers own extraction; this adapter names
   the repo paths and scripts each provider reads for the Merlin site. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProviderBundle } from '@merlin/contracts';
import { DEFAULT_THEME, computeTheme } from '@merlin/theme/tokens';
import { buildTypeScriptBundle } from '@merlin/provider-ts';
import { buildMerlinBundle, type Manifest } from '@merlin/provider-merlin';
import { loadWorkflowBundle } from '@merlin/provider-workflows';
import type { SiteConfig } from '@merlin/site/config';

const DEFAULT_SOURCE_DIRS = ['packages/ui/src', 'packages/theme', 'packages/provider-merlin', 'scripts'];
const DEFAULT_TOKEN_DIRS = ['packages/theme', 'packages/ui/src'];

export function repoBundles(
  config: SiteConfig,
  manifest: Manifest,
  options: { refreshWorkflow?: boolean; workflowRoot?: string } = {},
): ProviderBundle[] {
  const scripts = (JSON.parse(readFileSync(join(config.root, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  }).scripts;
  const sourceDirs = config.claims?.sourceDirs ?? DEFAULT_SOURCE_DIRS;
  const tokenDirs = config.claims?.tokenDirs ?? DEFAULT_TOKEN_DIRS;
  const theme = computeTheme(DEFAULT_THEME);
  return [
    buildTypeScriptBundle({ root: config.root, sourceDirs, tokenDirs, scripts }),
    buildMerlinBundle({ theme, manifest, scripts, readOrder: config.system?.readOrder }),
    loadWorkflowBundle({
      refresh: options.refreshWorkflow === true,
      ...(options.workflowRoot === undefined ? {} : { root: options.workflowRoot }),
    }),
  ];
}
