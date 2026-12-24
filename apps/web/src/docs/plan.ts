/* The authored half of the docs IA. This file names documents, their order,
   their copy, and the collections that fill them. It never names an individual
   component, token, or reference leaf: those come from the generated model.
   The site config resolves this plan into route records, so a
   The site config resolves this plan into route records; a new component or a
   moved value cannot leave the navigation behind.

   `entry` and `styles` are delivery facts, not structure: one per page kind. */

import { TIERS, type Tier } from './tiers.ts';
import { REFERENCE_DOMAINS, type ReferenceDomain } from '../pages/design-system/reference-meta.ts';

export type PageKind = {
  entry: string;
  styles: string[];
  ssr?: boolean;
};

/* Entry is per kind. Every route except home (extra paint wait) and the probe
   (client-only) shares one thin entry that delegates to `client-entry.tsx`.
   Styles stay per kind: the page sheet rides with the page. */
export const KINDS: Record<string, PageKind> = {
  home: { entry: '/src/pages/home/client.tsx', styles: ['/src/styles/base.css', '/src/pages/home/styles.css'] },
  docs: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/docs/styles.css'] },
  story: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  catalog: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'catalog-tier': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'catalog-component': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  reference: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'reference-domain': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  brands: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system-brands/styles.css'] },
  probe: { entry: '/src/pages/design-system-probe/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'], ssr: false },
  'surface-thesis': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-architecture': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-customization': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-safety': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-integration': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-milestone': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  process: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/process/styles.css'] },
  'process-design': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'process-execution': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'process-gates': {
    entry: '/src/pages/client-entry.tsx',
    styles: ['/src/styles/base.css', '/src/pages/process-gates/styles.css'],
  },
  'process-precommit-review': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/process/styles.css'] },
  'process-pr-review': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/process/styles.css'] },
  batch: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  diagrams: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  engine: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'engine-contracts': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'engine-providers': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'engine-renderers': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'engine-reference': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
};

export type Home = {
  id: string;
  path: string;
  kind: string;
  title: string;
  description: string;
};

export const HOME: Home = {
  id: 'home',
  path: '/',
  kind: 'home',
  title: 'Merlin — docs, presentations, and prototypes with agents',
  description:
    'Build docs sites, presentations, and UI prototypes with your agents and a design system they can use, shape, and extend.',
};

export type DocumentNode = {
  id: string;
  label: string;
  lead: string;
  path: string;
  kind: string;
  title: string;
  description: string;
  children?: DocumentNode[];
  tiers?: Tier[];
  base?: string;
  domains?: ReferenceDomain[];
};

const DOCUMENTS: DocumentNode[] = [
  {
    id: 'surface',
    label: 'Surface compiler',
    lead: 'An agent writes a page as intent. The compiler proves the page fits your design system. You approve rendered sections. One tree emits static HTML and a typed React surface.',
    path: '/surface/',
    kind: 'surface-thesis',
    title: 'Merlin surface compiler — the thesis',
    description:
      'A design system is a type system for pages. Merlin makes it executable: an agent writes one typed surface; TypeScript and a Zod catalog prove the shape and the graph; the build emits a static site and a typed React surface from one component tree.',
    children: [
      {
        id: 'surface-architecture',
        label: 'Architecture',
        lead: 'One compiler, two stop points. The source layers, the pipeline, the invariants, and the artifacts.',
        path: '/surface/architecture/',
        kind: 'surface-architecture',
        title: 'Merlin surface compiler — architecture',
        description:
          'A typed surface lowers to a React tree; live products stop there; static builds continue the same tree to HTML. The static entry imports the same surface module, never a generated copy.',
      },
      {
        id: 'surface-customization',
        label: 'Customization',
        lead: 'Total control inside a declared design space. Every key has one level; no page writes CSS.',
        path: '/surface/customization/',
        kind: 'surface-customization',
        title: 'Merlin surface compiler — customization',
        description:
          'Tokens, variants, slots, layouts, motion, states, and content are all customizable through declared keys. Kit, pack, surface, section, and element each own one rung of the merge.',
      },
      {
        id: 'surface-safety',
        label: 'Safe editing',
        lead: 'The agent may change any page, not the system that makes pages safe. The boundary, the laws, and section review.',
        path: '/surface/safety/',
        kind: 'surface-safety',
        title: 'Merlin surface compiler — safe editing',
        description:
          'The agent writes typed surface edits and the pack selection. Deterministic laws run before a human sees a rendered section. The review packet is approver-first at section granularity.',
      },
      {
        id: 'surface-integration',
        label: 'Integration',
        lead: 'A typed React surface when a product embeds it; static HTML when it deploys. One ABI, two stop points.',
        path: '/surface/integration/',
        kind: 'surface-integration',
        title: 'Merlin surface compiler — integration',
        description:
          'The Surface definition and the app component map are the ABI. Live renders the React tree; static prerenders the same pair. The adapter stays replaceable.',
      },
      {
        id: 'surface-milestone',
        label: 'Milestone 1',
        lead: 'The smallest proof: slices, the first demo, the metrics, and what stays out.',
        path: '/surface/milestone/',
        kind: 'surface-milestone',
        title: 'Merlin surface compiler — milestone 1',
        description:
          'Five slices, one pricing demo, and the non-goals that keep the runtime agent out of milestone 1. Every metric is measured or labeled a target.',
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
      'Designed knobs, one owner per value, and deterministic proof. The problem, the principles, the computed sheet, the component tiers, and the seams that let an agent change it safely.',
    children: [
      {
        id: 'design-system-components',
        label: 'Components',
        lead: 'Every piece, its parsed contract, and the tier it belongs to.',
        path: '/design-system/components/',
        kind: 'catalog',
        title: 'Merlin design system — components',
        description:
          'Blocks, structures, compositions, and page pieces, grouped by the decision each one makes. Every page is generated from the parsed contract.',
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
  {
    id: 'diagrams',
    label: 'Diagrams',
    lead: 'A diagram is data: one contract owns meaning, the build lays out every reading, and the kit paints the compiled result.',
    path: '/diagrams/',
    kind: 'diagrams',
    title: 'Merlin diagrams',
    description:
      'The diagram compiler contract: closed roles, shapes, fields, and limits; build-time ELK layout; typed drawing modules; derived keys, structure lists, and inspector panels.',
  },
  {
    id: 'engine',
    label: 'Engine',
    lead: 'The docs engine that proves every page: contracts, language providers, renderers, and the model envelope.',
    path: '/engine/',
    kind: 'engine',
    title: 'Merlin docs engine',
    description:
      'A language-neutral docs engine: provider bundles, a validated model, claim checks, and renderer conformance.',
    children: [
      {
        id: 'engine-contracts',
        label: 'Contracts',
        lead: 'Protocol 1: provider bundle, model envelope, page schema, and claims.',
        path: '/engine/contracts/',
        kind: 'engine-contracts',
        title: 'Merlin docs engine — contracts',
        description: 'The wire contracts every provider and renderer shares.',
      },
      {
        id: 'engine-providers',
        label: 'Providers',
        lead: 'A language adapter extracts facts and never ships the site.',
        path: '/engine/providers/',
        kind: 'engine-providers',
        title: 'Merlin docs engine — providers',
        description: 'The provider boundary and the extraction matrix for TypeScript, Python, Go, Rust, and Java.',
      },
      {
        id: 'engine-renderers',
        label: 'Renderers',
        lead: 'A renderer consumes the model and passes the page law.',
        path: '/engine/renderers/',
        kind: 'engine-renderers',
        title: 'Merlin docs engine — renderers',
        description: 'Renderer inputs, the conformance suite, and the limits of unverified renderers.',
      },
      {
        id: 'engine-reference',
        label: 'Repo map',
        lead: 'This repository as the reference implementation.',
        path: '/engine/reference/',
        kind: 'engine-reference',
        title: 'Merlin docs engine — reference',
        description: 'Packages, the model envelope, and artifact provenance.',
      },
    ],
  },
  {
    id: 'process',
    label: 'Development process',
    lead: 'How Merlin is built: human-owned design, agent-run execution, and the HITL checkpoints between them.',
    path: '/process/',
    kind: 'process',
    title: 'Merlin development process',
    description:
      'Design by humans, execution by agents. Humans own the spec chain and quantitative acceptance; workflows run one-shot implementation, review sweeps, and fixes until the tree is clean.',
    children: [
      {
        id: 'process-design',
        label: 'Design',
        lead: 'One intent, narrowed into a chain of specs small enough to test and merge one at a time.',
        path: '/process/design/',
        kind: 'process-design',
        title: 'Merlin development process — design',
        description:
          'Phase I: the high-level spec, the adversarial grill, the milestone and micro split, and the deck that presents the chain. Design owns the contract.',
      },
      {
        id: 'process-execution',
        label: 'Execution',
        lead: 'One spec, one PR, 2–7 rounds: the spec grill, the one-shot, two swarms, and the report review.',
        path: '/process/execution/',
        kind: 'process-execution',
        title: 'Merlin development process — execution',
        description:
          'Phase II: grill the spec against main, one-shot the work, converge it with two swarms, inspect the report, and merge. The report is the only input to the next round.',
      },
      {
        id: 'process-gates',
        label: 'Review gates',
        lead: 'Six review angles, and the two shared gates that apply them.',
        path: '/process/gates/',
        kind: 'process-gates',
        title: 'Merlin development process — review gates',
        description:
          'Both review workflows take the same six angles on a change: architecture, code quality, correctness, security, tests, UX and operations. Every angle reads the review core and passes the scope contract.',
      },
      {
        id: 'process-precommit-review',
        label: 'Precommit review',
        lead: 'A bounded round that sweeps, unifies, removes, fixes, and proves the worktree.',
        path: '/process/precommit-review/',
        kind: 'process-precommit-review',
        title: 'Merlin development process — precommit review',
        description:
          'precommit-review gates a worktree before commit in at most six rounds: selected gate sweeps, unified verification, out-of-scope removal, dependency-ordered fixes, post-work tests, and a human commit decision.',
      },
      {
        id: 'process-pr-review',
        label: 'Pull request',
        lead: 'One staged diff, one adaptive sweep, one deterministic report.',
        path: '/process/pr-review/',
        kind: 'process-pr-review',
        title: 'Merlin development process — PR review',
        description:
          'pr-review-ensemble shares the six gates, scope, severity, selection policy, depth thresholds, and unify contract with precommit review. It fetches the exact PR revisions, stages one diff, runs one concurrent gate sweep of at most four children, unifies the findings, and writes a deterministic report without touching the tree.',
      },
    ],
  },
  {
    id: 'batch',
    label: 'Batch orchestration',
    lead: 'Patient agent work takes a slower, cheaper road; urgent work stays instant.',
    path: '/batch/',
    kind: 'batch',
    title: 'Batch orchestration — batch inference economics',
    description:
      'AI agents run many similar jobs that are not urgent. This idea sends waiting work down a cheaper, slower path and picks it up again when ready, while urgent work answers immediately. A simulation explores what that could save.',
  },

];

/* The docs hub is the nav root: every document hangs from it, in manifest
   order, so the tree has one caption and one breadcrumb origin. */
export type Docs = {
  id: string;
  label: string;
  path: string;
  kind: string;
  lead: string;
  title: string;
  description: string;
  children: DocumentNode[];
};

export const DOCS: Docs = {
  id: 'docs',
  label: 'Docs',
  path: '/docs/',
  kind: 'docs',
  lead: 'One home per decision, and a build that proves it. Tokens own the values, the kit owns the components, the surface owns the page.',
  title: 'Merlin documentation',
  description:
    'Three layers, one owner each: the design system supplies tokens and the kit, the surface compiler turns intent into a page, and the build enforces the seams.',
  children: DOCUMENTS,
};

export { DOCUMENTS };
