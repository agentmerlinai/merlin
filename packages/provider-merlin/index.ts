/* Public entry for the Merlin design-system provider. The generic model
   envelope and its validation live in `@merlin/engine`. */

export { buildMerlinBundle } from './bundle.ts';
export {
  buildMerlinFacts,
  type Axis,
  type BuildMerlinFactsInput,
  type Component,
  type Manifest,
  type MerlinFacts,
  type ReadOrderEntry,
} from './model.ts';
export { agentArtifacts, componentsJson, designSystemJson, dtcgDarkJson, dtcgJson, llmsTxt, tokensJson } from './emit.ts';
export { assertModel, merlinFactsProblems, modelProblems } from './validate.ts';
export { SYSTEM } from './system.ts';
