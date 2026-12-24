/* The TypeScript provider's claim facts. Symbols, commands, and declared
   tokens come from the project; the engine only verifies authored claims
   against this index. */

import type { ProviderBundle } from '@merlin/contracts';
import { sourcedSymbols, sourcedTokens } from '@merlin/engine';

export type TypeScriptClaimsInput = {
  root: string;
  sourceDirs: readonly string[];
  tokenDirs: readonly string[];
  scripts: Readonly<Record<string, string>>;
};

export function typeScriptClaims({ root, sourceDirs, tokenDirs, scripts }: TypeScriptClaimsInput) {
  return {
    symbols: [...sourcedSymbols(root, sourceDirs)].sort(),
    commands: Object.keys(scripts).map((name) => `npm run ${name}`).sort(),
    commandVerbs: ['npm run'],
    tokens: [...sourcedTokens(root, tokenDirs)].sort(),
  };
}

export function buildTypeScriptBundle(input: TypeScriptClaimsInput): ProviderBundle {
  const { root, sourceDirs, tokenDirs, scripts } = input;
  return {
    protocol: 1,
    provider: { id: 'typescript', language: 'typescript', version: '0.1.0' },
    capabilities: ['symbols', 'commands', 'tokens'],
    sources: [
      ...sourceDirs.map((path) => ({ path, role: 'source' })),
      ...tokenDirs.map((path) => ({ path, role: 'tokens' })),
    ],
    facts: {},
    claims: typeScriptClaims({ root, sourceDirs, tokenDirs, scripts }),
  };
}
