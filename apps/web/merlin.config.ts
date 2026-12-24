/* The dogfood site config. This is the only place that names this site's IA,
   page kinds, and section lists. `@merlin/site` reads it as data, so no system
   package imports this app. The Vite adapter imports `merlin.paths.ts` only. */

import { defineSite } from '@merlin/site/config';
import { buildDocArtifacts } from './src/doctrine/artifacts.ts';
import { docsPreset } from '@merlin/preset-docs';
import paths from './merlin.paths.ts';
import { DOCS, HOME, KINDS } from './src/docs/plan.ts';
import { JOURNEYS } from './src/docs/journeys.ts';
import { COMPONENT_SECTIONS } from './src/pages/design-system/component-meta.ts';
import { STORY_SECTIONS } from './src/pages/design-system/story-meta.ts';
import { REFERENCE_DOMAINS } from './src/pages/design-system/reference-meta.ts';
import { DIAGRAMS_SECTIONS } from './src/pages/diagram-meta.ts';
import {
  ENGINE_CONTRACTS_SECTIONS,
  ENGINE_PROVIDERS_SECTIONS,
  ENGINE_REFERENCE_SECTIONS,
  ENGINE_RENDERERS_SECTIONS,
  ENGINE_SECTIONS,
} from './src/pages/engine-meta.ts';
import {
  SURFACE_ARCHITECTURE_SECTIONS,
  SURFACE_CUSTOMIZATION_SECTIONS,
  SURFACE_INTEGRATION_SECTIONS,
  SURFACE_MILESTONE_SECTIONS,
  SURFACE_SAFETY_SECTIONS,
  SURFACE_THESIS_SECTIONS,
} from './src/pages/surface-meta.ts';
import { BATCH_SECTIONS } from './src/pages/batch-meta.ts';
import {
  PROCESS_DESIGN_SECTIONS,
  PROCESS_EXECUTION_SECTIONS,
  PROCESS_GATES_SECTIONS,
  PROCESS_PRECOMMIT_REVIEW_SECTIONS,
  PROCESS_PR_REVIEW_SECTIONS,
  PROCESS_SECTIONS,
} from './src/pages/process-meta.ts';

/* The preset owns the docs routing vocabulary. The site supplies the authored
   maps; a new page kind only adds a row here. */
const sections = docsPreset({
  referenceDomains: REFERENCE_DOMAINS,
  componentSections: COMPONENT_SECTIONS,
  storySections: STORY_SECTIONS,
  surfaceSections: {
    'surface-thesis': SURFACE_THESIS_SECTIONS,
    'surface-architecture': SURFACE_ARCHITECTURE_SECTIONS,
    'surface-customization': SURFACE_CUSTOMIZATION_SECTIONS,
    'surface-safety': SURFACE_SAFETY_SECTIONS,
    'surface-integration': SURFACE_INTEGRATION_SECTIONS,
    'surface-milestone': SURFACE_MILESTONE_SECTIONS,
    process: PROCESS_SECTIONS,
    'process-design': PROCESS_DESIGN_SECTIONS,
    'process-execution': PROCESS_EXECUTION_SECTIONS,
    'process-gates': PROCESS_GATES_SECTIONS,
    'process-precommit-review': PROCESS_PRECOMMIT_REVIEW_SECTIONS,
    'process-pr-review': PROCESS_PR_REVIEW_SECTIONS,
    batch: BATCH_SECTIONS,
    diagrams: DIAGRAMS_SECTIONS,
    engine: ENGINE_SECTIONS,
    'engine-contracts': ENGINE_CONTRACTS_SECTIONS,
    'engine-providers': ENGINE_PROVIDERS_SECTIONS,
    'engine-renderers': ENGINE_RENDERERS_SECTIONS,
    'engine-reference': ENGINE_REFERENCE_SECTIONS,
  },
});

export default defineSite({
  ...paths,
  plan: {
    origin: 'https://agentmerlin.ai',
    siteName: 'Merlin',
    home: HOME,
    docs: DOCS,
    journeys: JOURNEYS,
    kinds: KINDS,
    sections,
  },
  claims: {
    sourceDirs: ['packages/ui/src', 'packages/theme', 'packages/provider-merlin', 'packages/provider-ts', 'packages/engine', 'packages/contracts', 'packages/surface', 'packages/site', 'scripts'],
    copyDirs: ['apps/web/src/docs', 'apps/web/src/pages', 'apps/web/src/surfaces', 'apps/web/src/doctrine'],
    tokenDirs: ['packages/theme', 'packages/ui/src', 'apps/web/src/styles'],
  },
  extraArtifacts: (model) => buildDocArtifacts(model, [paths.targets.docImpact, paths.targets.publicDocImpact]),
  system: {
    readOrder: [
      { path: 'apps/web/public/llms.txt', why: 'Commands, the ten constraints, where each fact lives.' },
      { path: 'apps/web/public/design-system.json', why: 'Axes, rules, packs, and the paths to the value files.' },
      { path: 'DESIGN_SYSTEM.md', why: 'The prose contract: precedence, grid, seams, stance.' },
    ],
  },
});
