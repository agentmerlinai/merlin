/* The authored half of the docs IA. This file names documents, their order,
   their copy, and the collections that fill them. It never names an individual
   component, token, or reference leaf: those come from the generated model.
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
  redirect: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  story: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  catalog: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'catalog-tier': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'catalog-component': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  reference: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  'reference-domain': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'] },
  probe: { entry: '/src/pages/design-system-probe/client.tsx', styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'], ssr: false },
  'surface-overview': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-architecture': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-customization': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-safety': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'surface-integration': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  process: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/process/styles.css'] },
  'process-design': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'process-execution': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'process-gates': {
    entry: '/src/pages/client-entry.tsx',
    styles: ['/src/styles/base.css', '/src/pages/process-gates/styles.css'],
  },
  'process-precommit-review': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/process/styles.css'] },
  'process-pr-review': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css', '/src/pages/process/styles.css'] },
  'runtime-overview': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'runtime-freeze-and-resume': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'runtime-durability': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'runtime-isolation': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'runtime-spawning': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'runtime-lifecycle-hooks': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'runtime-queueing': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'runtime-routing': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  'runtime-tooling': { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
  galahad: { entry: '/src/pages/client-entry.tsx', styles: ['/src/styles/base.css'] },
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
  title: 'Merlin — Cheaper agents. Sealed sandboxes. Factory magic.',
  description:
    'An agent factory runtime with an operator routing policy: declare provider, model, tier, and cache TTL in YAML. Spot hosts, zero standing secrets.',
};

export type DocumentNode = {
  id: string;
  /* Root documents only: the sidebar domain. Runtime documents say how
     agents run; presentation documents say how the UI is built. */
  group?: string;
  label: string;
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
    id: 'runtime',
    group: 'How work runs',
    label: 'Runtime',
    path: '/runtime/',
    kind: 'runtime-overview',
    title: 'Merlin runtime — architecture',
    description:
      'Your routing policy declares provider, model, tier, and cache TTL. Pause agents during deferred calls and run on Spot hosts without guest credentials.',
    children: [
      {
        id: 'runtime-freeze-and-resume',
        label: 'Freeze, resume',
        path: '/runtime/freeze-and-resume/',
        kind: 'runtime-freeze-and-resume',
        title: 'Merlin runtime — freeze and resume',
        description:
          'Why deferred calls need freeze and resume: harnesses assume live timing and would time out on a deferred wait, so the whole microVM freezes — clocks included — and resumes delivering the reply as if live. What the cycle enables, what a snapshot preserves, and where waiting has limits.',
      },
      {
        id: 'runtime-durability',
        label: 'Durability',
        path: '/runtime/durability/',
        kind: 'runtime-durability',
        title: 'Merlin runtime — durability',
        description:
          'Freeze handles a planned deferred wait; durability handles host loss. The snapshot at the inference boundary plus the recorded outbound call resume with no tool re-run and no re-decision — never exactly-once external effects. How long the resume point survives is inherited from the host storage tier.',
      },
      {
        id: 'runtime-isolation',
        label: 'Isolation',
        path: '/runtime/isolation/',
        kind: 'runtime-isolation',
        title: 'Merlin runtime — isolation',
        description:
          'Security posture: own kernel per agent, a shared read-only root it references rather than copies, a private writable home it seals, and real credentials that never enter the guest — placeholders by name, swapped at the host.',
      },
      {
        id: 'runtime-routing',
        label: 'Routing policy',
        path: '/runtime/routing/',
        kind: 'runtime-routing',
        title: 'Merlin runtime — routing policy',
        description:
          'An illustrative Claude Code PR review from factory defaults to a declared Merlin routing policy: model fit, cache TTLs, API classes, provider pins, and the YAML policy contract.',
      },
      {
        id: 'runtime-queueing',
        label: 'Queueing',
        path: '/runtime/queueing/',
        kind: 'runtime-queueing',
        title: 'Merlin runtime — queueing',
        description:
          'Idle workers pull turn-jobs from a sharded queue; waiting agents cost disk, not RAM. Pull, shards, triggers, and the two clocks every VM keeps across a freeze.',
      },
      {
        id: 'runtime-spawning',
        label: 'Spawning',
        path: '/runtime/spawning/',
        kind: 'runtime-spawning',
        title: 'Merlin runtime — spawning',
        description:
          'Built-in spawners run as threads in the parent loop and cannot freeze or bill separately, so the image disables them and every spawn becomes a turn-job in its own VM.',
      },
      {
        id: 'runtime-lifecycle-hooks',
        label: 'Lifecycle hooks',
        path: '/runtime/lifecycle-hooks/',
        kind: 'runtime-lifecycle-hooks',
        title: 'Merlin runtime — lifecycle hooks',
        description:
          'External environments are declared in the profile and driven by lifecycle hooks from the API server — prepare, pause, resume, drain, teardown. Merlin hosts none of them and knows nothing of what runs inside; the owner acts and reports status back.',
      },
      {
        id: 'runtime-tooling',
        label: 'Tooling',
        path: '/runtime/tooling/',
        kind: 'runtime-tooling',
        title: 'Merlin runtime — tooling',
        description:
          'Host state in one SQLite database with one writer, the REST API server over it, and CLI and MCP adapters shaped to each harness.',
      },
    ],
  },
  // Naming rule: proper nouns come from Arthurian lore only (Merlin, Galahad);
  // features and mechanisms use functional labels (Routing policy). Kingsman
  // tailoring names and seam-grid labels are retired.
  {
    id: 'galahad',
    group: 'How work runs',
    label: 'Galahad',
    path: '/galahad/',
    kind: 'galahad',
    title: 'Galahad — Rust agent SDK design',
    description:
      'MVP design for a minimal Rust agent SDK: caller-contract structured output, explicit policy and budget, and Merlin-owned durability and child broker delegation. No Galahad implementation exists yet.',
  },
  {
    id: 'process',
    group: 'How work runs',
    label: 'Development process',
    path: '/process/',
    kind: 'process',
    title: 'Merlin development process',
    description:
      'Design by humans, execution by agents. Humans own the spec chain and quantitative acceptance; workflows run one-shot implementation, review sweeps, and fixes until the tree is clean.',
    children: [
      {
        id: 'process-design',
        label: 'Design',
        path: '/process/design/',
        kind: 'process-design',
        title: 'Merlin development process — design',
        description:
          'Phase I: the high-level spec, the adversarial grill, the milestone and micro split, and the design checkpoint that presents the chain. Design owns the contract.',
      },
      {
        id: 'process-execution',
        label: 'Execution',
        path: '/process/execution/',
        kind: 'process-execution',
        title: 'Merlin development process — execution',
        description:
          'Phase II: grill the spec against main, one-shot the work, converge it with two swarms, inspect the report, and merge. The report is the only input to the next round.',
      },
      {
        id: 'process-gates',
        label: 'Review gates',
        path: '/process/gates/',
        kind: 'process-gates',
        title: 'Merlin development process — review gates',
        description:
          'Both review workflows take the same six angles on a change: architecture, code quality, correctness, security, tests, UX and operations. Every angle reads the review core and passes the scope contract.',
      },
      {
        id: 'process-precommit-review',
        label: 'Precommit review',
        path: '/process/precommit-review/',
        kind: 'process-precommit-review',
        title: 'Merlin development process — precommit review',
        description:
          'precommit-review gates a worktree before commit in at most six rounds: selected gate sweeps, unified verification, out-of-scope removal, dependency-ordered fixes, post-work tests, and a human commit decision.',
      },
      {
        id: 'process-pr-review',
        label: 'Pull request',
        path: '/process/pr-review/',
        kind: 'process-pr-review',
        title: 'Merlin development process — PR review',
        description:
          'pr-review-ensemble shares the six gates, scope, severity, selection policy, depth thresholds, and unify contract with precommit review. It fetches the exact PR revisions, stages one diff, runs one concurrent gate sweep of at most four children, unifies the findings, and writes a deterministic report without touching the tree.',
      },
    ],
  },
  {
    id: 'engine',
    group: 'How work runs',
    label: 'Engine',
    path: '/engine/',
    kind: 'engine',
    title: 'Merlin docs engine',
    description:
      'A language-neutral docs engine: provider bundles, a validated model, claim checks, and renderer conformance.',
    children: [
      {
        id: 'engine-contracts',
        label: 'Contracts',
        path: '/engine/contracts/',
        kind: 'engine-contracts',
        title: 'Merlin docs engine — contracts',
        description: 'The wire contracts every provider and renderer shares.',
      },
      {
        id: 'engine-providers',
        label: 'Providers',
        path: '/engine/providers/',
        kind: 'engine-providers',
        title: 'Merlin docs engine — providers',
        description: 'The provider boundary and the extraction matrix for TypeScript, Python, Go, Rust, and Java.',
      },
      {
        id: 'engine-renderers',
        label: 'Renderers',
        path: '/engine/renderers/',
        kind: 'engine-renderers',
        title: 'Merlin docs engine — renderers',
        description: 'Renderer inputs, the conformance suite, and the limits of unverified renderers.',
      },
      {
        id: 'engine-reference',
        label: 'Repo map',
        path: '/engine/reference/',
        kind: 'engine-reference',
        title: 'Merlin docs engine — reference',
        description: 'Packages, the model envelope, and artifact provenance.',
      },
    ],
  },
  {
    id: 'design-system',
    group: 'Presentation system',
    label: 'Design system',
    path: '/design-system/',
    kind: 'story',
    title: 'Merlin design system',
    description:
      'Designed knobs, one owner per value, and deterministic proof. The problem, the principles, the computed sheet, the component tiers, and the seams that let an agent change it safely.',
    children: [
      {
        id: 'design-system-components',
        label: 'Components',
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
        path: '/design-system/reference/',
        kind: 'reference',
        title: 'Merlin design system — reference',
        description:
          'Every token, axis, guard, and seam in the Merlin design system. Values are imported from the live registries, and every table reads the same object the engine and the tests read.',
        domains: REFERENCE_DOMAINS,
      },
    ],
  },
  {
    id: 'surface',
    group: 'Presentation system',
    label: 'Surface compiler',
    path: '/surface/',
    kind: 'surface-overview',
    title: 'Merlin surface compiler — overview',
    description:
      'Part of the presentation subsystem: an agent writes one typed surface; TypeScript and a Zod catalog prove the shape and graph; the build emits static HTML and a typed React surface for the runtime website and UI from one component tree.',
    children: [
      {
        id: 'surface-architecture',
        label: 'Architecture',
        path: '/surface/architecture/',
        kind: 'surface-architecture',
        title: 'Merlin surface compiler — architecture',
        description:
          'A typed surface lowers to a React tree; live products stop there; static builds continue the same tree to HTML. The static entry imports the same surface module, never a generated copy.',
      },
      {
        id: 'surface-customization',
        label: 'Customization',
        path: '/surface/customization/',
        kind: 'surface-customization',
        title: 'Merlin surface compiler — customization',
        description:
          'Tokens, variants, slots, layouts, motion, states, and content are all customizable through declared keys. Kit, brand, surface, section, and element each own one rung of the merge.',
      },
      {
        id: 'surface-safety',
        label: 'Safe editing',
        path: '/surface/safety/',
        kind: 'surface-safety',
        title: 'Merlin surface compiler — safe editing',
        description:
          'The agent writes typed surface edits against the theme. Deterministic laws run before a human sees a rendered section. The review packet is approver-first at section granularity.',
      },
      {
        id: 'surface-integration',
        label: 'Integration',
        path: '/surface/integration/',
        kind: 'surface-integration',
        title: 'Merlin surface compiler — integration',
        description:
          'The Surface definition and the app component map are the ABI. Live renders the React tree; static prerenders the same pair. The adapter stays replaceable.',
      },
    ],
  },
  {
    id: 'diagrams',
    group: 'Presentation system',
    label: 'Diagrams',
    path: '/diagrams/',
    kind: 'diagrams',
    title: 'Merlin diagrams',
    description:
      'The diagram compiler contract: closed roles, shapes, fields, and limits; build-time ELK layout; typed drawing modules; derived keys, structure lists, and inspector panels.',
  },
];

/* The root documents, in reading order. The generator derives the retired
   hub redirect target from this order: its first entry is the target. */
export { DOCUMENTS };
