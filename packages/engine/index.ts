/* Public entry of the provider-neutral docs engine. It imports no design
   system, no UI kit, and no renderer. */

export {
  assertBundle,
  bundleProblems,
  mergeBundles,
  type MergedBundles,
  type ModelSourceRef,
  type ModelTopicLink,
  type ProviderFactOwner,
} from './bundle.ts';
export {
  buildModel,
  MODEL_VERSION,
  type BuildModelInput,
  type Model,
  type ModelProvider,
  type Provenance,
} from './model.ts';
export { assertModel, modelProblems } from './validate.ts';
export {
  assertClaims,
  authoredCopy,
  claimIndexFrom,
  claimProblems,
  declaredTokens,
  defaultIndex,
  sourcedSymbols,
  sourcedTokens,
  symbolsOf,
  walk,
  type ClaimIndex,
  type ClaimOptions,
} from './claims.ts';
export { checkArtifacts, writeArtifacts } from './artifacts.ts';

export { runProvider, runProviders } from './providers.ts';
