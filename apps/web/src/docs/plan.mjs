/* The authored half of the docs IA. This file names documents, their order,
   their copy, and the collections that fill them. It never names an individual
   component, token, or reference leaf: those come from the generated model.
   `packages/docs-model/routes.mjs` resolves this plan into route records, so a
   new component or a moved value cannot leave the navigation behind.

   `entry` and `styles` are delivery facts, not structure: one per page kind. */

import { TIERS } from './tiers.mjs';
import { REFERENCE_DOMAINS } from '../pages/design-system/reference-meta.mjs';

export const KINDS = {
  home: { entry: '/src/pages/home/client.tsx', styles: ['/src/styles/base.css', '/src/pages/home/styles.css'] },
  docs: { entry: '/src/pages/docs/client.tsx', styles: ['/src/styles/base.css', '/src/pages/docs/styles.css'] },
  architecture: { entry: '/src/pages/architecture/client.tsx', styles: ['/src/styles/base.css', '/src/pages/architecture/styles.css'] },
  roadmap: { entry: '/src/pages/architecture-roadmap/client.tsx', styles: ['/src/styles/base.css', '/src/pages/architecture/styles.css'] },
  story: { entry: '/src/pages/design-system/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  catalog: { entry: '/src/pages/design-system-components/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'catalog-tier': { entry: '/src/pages/design-system-components-tier/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'catalog-component': { entry: '/src/pages/design-system-component/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  reference: { entry: '/src/pages/design-system-reference/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'reference-domain': { entry: '/src/pages/design-system-reference-domain/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  brands: { entry: '/src/pages/design-system-brands/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system-brands/styles.css'] },
  probe: { entry: '/src/pages/design-system-probe/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'], ssr: false },
};

export const HOME = {
  id: 'home',
  path: '/',
  kind: 'home',
  title: 'Merlin — a minimal base for collaborative agentic experiences',
  description:
    'Merlin is a minimal base for collaborative agentic experiences. One signed, live record that people and agents share. One process, inside your perimeter.',
};

const DOCUMENTS = [
  {
    id: 'architecture',
    label: 'Model abstraction',
    lead: 'A design proposal for @merlin/ai: one stable contract for chat, classifier, embedding, and rerank, and the milestones that ship it.',
    path: '/architecture/',
    kind: 'architecture',
    title: 'Merlin model abstraction — design proposal and roadmap',
    description:
      'A design proposal for @merlin/ai, one module inside Merlin’s architecture. It separates provider identity, wire protocol, and kernel policy, and tracks the milestones that ship 44 pull requests.',
    children: [
      {
        id: 'architecture-roadmap',
        label: 'Roadmap',
        lead: 'Every milestone, spec, and pull request, with its entry needs and its proof.',
        path: '/architecture/roadmap/',
        kind: 'roadmap',
        title: 'Merlin model abstraction — roadmap',
        description:
          'Every milestone and pull request in the model abstraction, with the entry needs, the contract each one adds, and the proof it ships.',
      },
    ],
  },
  {
    id: 'design-system',
    label: 'Design system',
    lead: 'A design system built for agents to edit: designed knobs, one owner per value, and a build that proves the pages.',
    path: '/design-system/',
    kind: 'story',
    title: 'Merlin design system',
    description:
      'Designed knobs, one owner per value, and deterministic proof. The problem, the principles, the computed sheet, the three component tiers, and the seams that let an agent change it safely.',
    children: [
      {
        id: 'design-system-components',
        label: 'Components',
        lead: 'Every piece, its parsed contract, and the tier it belongs to.',
        path: '/design-system/components/',
        kind: 'catalog',
        title: 'Merlin design system — components',
        description:
          'Blocks, structures, and compositions, grouped by the decision each one makes. Every page is generated from the parsed contract.',
        tiers: TIERS,
        base: '/design-system/components/',
      },
      {
        id: 'design-system-reference',
        label: 'Reference',
        lead: 'The sheet, unfolded.',
        path: '/design-system/reference/',
        kind: 'reference',
        title: 'Merlin design system — reference',
        description:
          'Every token, axis, guard, and seam in the Merlin design system. Values are imported from the live registries, and every table reads the same object the engine and the tests read.',
        domains: REFERENCE_DOMAINS,
      },
      {
        id: 'design-system-brands',
        label: 'Brands',
        lead: 'Brands from one engine.',
        path: '/design-system/brands/',
        kind: 'brands',
        title: 'Merlin design system — brands',
        description:
          'Brands from one engine: established systems and systems built on Merlin. Every card is live engine output for its pack.',
      },
    ],
  },
];

/* The docs hub is the nav root: both documents hang from it, so the tree has
   one caption and one breadcrumb origin. */
export const DOCS = {
  id: 'docs',
  label: 'Docs',
  path: '/docs/',
  kind: 'docs',
  lead: 'One home per decision, and a build that proves it. The model boundary and the design system boundary.',
  title: 'Merlin documentation',
  description:
    'One home per decision, and a build that proves it. The model abstraction owns its boundary; the design system owns its values. Start with either; each keeps its own trail.',
  children: DOCUMENTS,
};

export { DOCUMENTS };
