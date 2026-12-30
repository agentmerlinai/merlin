/* The adapter contract: paths only. Vite imports this module, so it must not
   pull in the authored IA. The CLI imports the full config, including the plan. */

import { resolve } from 'node:path';
import type { ArtifactTargets, SourceInputs } from '@merlin/site/config';

export type AdapterPaths = {
  root: string;
  uiSource: string;
  targets: ArtifactTargets;
  inputs: SourceInputs;
  surfaces: { dir: string; publicDir: string };
  diagrams: { specDir: string; outDir: string };
  math: { outDir: string };
  generated: string[];
};

const targets: ArtifactTargets = {
  theme: 'packages/theme',
  kitManifest: 'packages/ui/kit-manifest.json',
  componentStyles: 'packages/ui/src/styles/components.ts',
  model: 'packages/provider-merlin/model.json',
  publicModel: 'apps/web/public/design-system/model.json',
  docImpact: 'packages/provider-merlin/doc-impact.json',
  publicDocImpact: 'apps/web/public/design-system/doc-impact.json',
  routes: 'apps/web/routes.json',
  docsIndex: 'packages/site/docs-index.json',
  agentPackage: 'packages/theme',
  agentPublic: 'apps/web/public',
};

/* The generated set the watcher must ignore. A test compares this list to the
   pipeline's own plan, so an added artifact cannot drift here unnoticed. */
const themeFiles = ['semantic.css', 'properties.css', 'layout.css', 'measure.css', 'layers.css', 'schema.json'];
const agentFiles = [
  'design-system.json',
  'llms.txt',
  'design-system/tokens.json',
  'design-system/components.json',
  'design-system/dtcg.json',
  'design-system/dtcg.dark.json',
];

const generated = [
  ...themeFiles.map((name) => `${targets.theme}/${name}`),
  ...agentFiles.flatMap((name) => [`${targets.agentPackage}/${name}`, `${targets.agentPublic}/${name}`]),
  targets.kitManifest,
  targets.componentStyles,
  targets.model,
  targets.publicModel,
  targets.docImpact,
  targets.publicDocImpact,
  targets.routes,
  targets.docsIndex,
];

export const paths: AdapterPaths = {
  root: resolve(import.meta.dirname, '../..'),
  uiSource: 'packages/ui/src',
  targets,
  inputs: {
    theme: [
      'packages/theme/tokens.ts',
      'packages/theme/kits.ts',
      'packages/theme/layout.ts',
      'packages/theme/measure.ts',
      'packages/theme/layers.ts',
      'packages/theme/schema.ts',
    ],
    ui: ['packages/ui/src', 'packages/ui/contract.ts'],
    analysis: ['packages/provider-ts'],
    model: [
      'packages/theme',
      'packages/ui/kit-manifest.json',
      'packages/provider-merlin/model.ts',
      'packages/provider-merlin/system.ts',
      'packages/provider-workflows/workflows.bundle.json',
      'packages/engine',
      'packages/contracts',
      'scripts/icons.ts',
    ],
    agent: ['packages/provider-merlin/emit.ts', 'packages/provider-merlin/model.ts'],
    routes: [
      'apps/web/src/docs',
      'apps/web/src/pages/design-system/component-meta.ts',
      'apps/web/src/pages/design-system/reference-meta.ts',
      'apps/web/src/pages/design-system/story-meta.ts',
      'apps/web/src/pages/surface-meta.ts',
      'apps/web/src/pages/process-meta.ts',
      'apps/web/src/doctrine',
      'apps/web/src/pages/process',
      'apps/web/src/pages/diagram-meta.ts',
      'packages/ui/src/components',
      'packages/site/src/routes.ts',
    ],
  },
  /* Surfaces live beside their route (one folder per screen). The compiler
     walks this tree recursively for `*.surface.ts`. */
  surfaces: { dir: 'apps/web/src/pages', publicDir: 'apps/web/public/design-system' },
  diagrams: { specDir: 'apps/web/src/diagrams/specs', outDir: 'apps/web/src/diagrams/generated' },
  math: { outDir: 'apps/web/src/surfaces/generated' },
  generated,
};

export default paths;
