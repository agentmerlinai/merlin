/* The Merlin provider bundle. It extracts no language facts: the TypeScript
   provider owns symbols, commands, and tokens. This provider owns the design
   system's fact namespace. */

import { PROTOCOL_VERSION, type ProviderBundle } from '@merlin/contracts';
import { buildMerlinFacts, type BuildMerlinFactsInput } from './model.ts';

export function buildMerlinBundle(input: BuildMerlinFactsInput): ProviderBundle {
  const facts = buildMerlinFacts(input);
  return {
    protocol: PROTOCOL_VERSION,
    provider: { id: 'merlin', language: 'typescript', version: '0.1.0' },
    capabilities: ['facts', 'components', 'tokens'],
    sources: [
      { path: 'packages/theme', role: 'theme' },
      { path: 'packages/ui/kit-manifest.json', role: 'kit' },
      { path: 'scripts/icons.ts', role: 'icons' },
    ],
    facts: {
      merlin: facts,
    },
  };
}
