/* The L3 vocabulary. One Zod-first catalog is the single source of truth:
   `z.infer` produces the TypeScript types an author writes against, and
   `z.toJSONSchema` produces the agent contract. Each entry names its L2 owner,
   the props it accepts, and the slots a page must fill. No entry accepts a
   class, a style, or a React node. The root is the frame; the frame owns the
   page edge. */

import { z } from 'zod';
import { ICON_NAMES, MARK_NAMES } from '@merlin/theme/kits';
import type { ContractDocs, Relation } from '@merlin/ui/contract';
import { DIAGRAM_CHANNEL_IDS, DIAGRAM_ROLE_IDS } from '@merlin/ui/diagram-contract';

const BADGE_VARIANTS = ['primary', 'accent', 'error', 'warning', 'success', 'plate'] as const;
const BUTTON_VARIANTS = ['action', 'outline', 'ghost', 'danger'] as const;
const CALLOUT_VARIANTS = ['note', 'tip', 'warning', 'danger'] as const;
const STEP_STATUSES = ['done', 'active', 'pending'] as const;
const SURFACES = ['panel', 'well', 'plate'] as const;
const TITLE_SIZES = ['sm', 'md', 'lg', 'xl'] as const;
const TITLE_LEVELS = ['h2', 'h3', 'h4'] as const;
const MEASURE_ROLES = ['reading'] as const;

const text = (max = 240) => z.string().min(1).max(max);
const code = text(12000);
const href = () => z.string().min(1).max(2048);
const tokenName = () => z.string().regex(/^--[a-z0-9][a-z0-9-]*$/, 'a declared token name');
const badgeVariant = () => z.enum(BADGE_VARIANTS);
const iconName = z.enum(ICON_NAMES as [string, ...string[]]);
/* A CTA icon names a kit glyph or a fixed partner mark; both resolve through Icon. */
const ctaIconName = z.enum([...ICON_NAMES, ...MARK_NAMES] as [string, ...string[]]);

export const badgeSpec = z.strictObject({
  label: text(80),
  variant: badgeVariant().optional(),
  dot: z.boolean().optional(),
  /* A leading glyph; the badge owns its size and ink. */
  icon: iconName.optional(),
});

const cta = z.strictObject({
  label: text(80),
  href: href(),
  icon: ctaIconName.optional(),
});

const timeVariantField = () =>
  z.enum(['inline', 'readout']).optional().describe("'inline' inherits surrounding text; 'readout' uses the time readout style.");
const timeUnitField = () =>
  z.enum(['ms', 's', 'min', 'h']).optional().describe('Pinned unit; omit for automatic unit selection by magnitude.');
const timeDigitsField = () =>
  z.number().int().min(0).max(2).optional().describe('Fractional digits 0-2 for a pinned unit.');
const timeUnitDisplayField = () =>
  z.enum(['symbol', 'none']).optional().describe("'symbol' prints units; 'none' leaves units to the column header.");
const timeSpanVisual = () => ({
  variant: timeVariantField(),
  unit: timeUnitField(),
  digits: timeDigitsField(),
  unitDisplay: timeUnitDisplayField(),
});

/* Inline/cell time value: mirrors ui TimeInput plus visual fields. Duration
   and delta carry seconds; instant carries an ISO date or date-time. */
export const timeSpec = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('duration'),
    seconds: z.number().nonnegative().describe('Span length in seconds (>= 0).'),
    ...timeSpanVisual(),
  }),
  z.strictObject({
    kind: z.literal('delta'),
    seconds: z.number().describe('Signed difference in seconds.'),
    ...timeSpanVisual(),
  }),
  z.strictObject({
    kind: z.literal('instant'),
    iso: z.string().min(10).max(40).regex(/^(?:\d{4}-\d{2}-\d{2}|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))$/, 'ISO date or date-time with Z/offset').describe('ISO date (YYYY-MM-DD) or date-time with Z/offset.'),
    variant: timeVariantField(),
  }),
]);

const run = z.union([
  text(4000),
  z.strictObject({ code: text(400) }),
  /* Inline math is a run, not an element: compact TeX the compiler converts
     at generate time, keyed by the exact source string. Display equations
     stay Math elements; a run only ever flows inside prose. */
  z.strictObject({ math: text(400) }),
  z.strictObject({ time: timeSpec }),
  z.strictObject({ link: z.strictObject({ href: href(), text: text(400) }) }),
]);

/* Plain text fast path, runs when a span must carry code, math, or a link.
   One shape for every prose-bearing field so the renderer binds it once. */
const textOrRuns = (max: number) => z.union([text(max), z.array(run).min(1)]);

const block = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('p'), runs: z.array(run) }),
  z.strictObject({ kind: z.literal('h3'), text: text(400) }),
  z.strictObject({ kind: z.literal('ul'), items: z.array(z.array(run)) }),
  z.strictObject({ kind: z.literal('ol'), items: z.array(z.array(run)) }),
  z.strictObject({ kind: z.literal('quote'), runs: z.array(run) }),
]);

/* A feature body is plain text by default; runs carry inline links/code
   when a claim must point somewhere. Both render inside the one <p>. */
const feature = z.strictObject({ title: text(120), body: textOrRuns(600), icon: iconName.optional() });

const step = z.strictObject({
  status: z.enum(STEP_STATUSES),
  label: text(200),
  meta: text(80).optional(),
});

const level = z.union([z.literal(1), z.literal(2), z.literal(3)]);

/* A table cell is a closed union. The cell cannot carry markup; the kit owns
   the recipe for text, code, runs, links, status, badge, and a token swatch. */
export const tableCell = z.union([
  text(600),
  z.strictObject({ text: text(600) }),
  z.strictObject({ code: text(400) }),
  z.strictObject({ time: timeSpec }),
  z.strictObject({ runs: z.array(run).min(1) }),
  z.strictObject({ link: z.strictObject({ href: href(), text: text(400) }) }),
  z.strictObject({ status: badgeSpec }),
  z.strictObject({ badge: badgeSpec }),
  z.strictObject({ token: z.strictObject({ code: text(80), swatch: tokenName() }) }),
]);

const linkItem = z.strictObject({ label: text(120), href: href(), note: text(300).optional() });
/* A detail is data as often as prose: a seam list grows with the contract and
   must not force the contract into private names to fit a layout. The optional
   glyph names the field; it never labels the order of the rows. */
const definitionItem = z.strictObject({ term: textOrRuns(160), detail: textOrRuns(1600), icon: iconName.optional() });
/* One panel per entry; target nodes are compiled ids, so a page never carries
   an HTML anchor or a second copy of node identity. */
const detailEntry = z.strictObject({
  key: text(80),
  nodes: z.array(text(80)).min(1).max(24),
  blocks: z.array(block).min(1),
  fields: z.array(definitionItem).optional(),
});
const railItem = z.strictObject({ title: text(160), body: text(800).optional() });

/* `l2` is the one binding to the component library. `kind` separates a layout
   from a component from a composition that assembles several L2 parts.
   `scope: design-system` marks a component that may appear only on a
   design-system route. */
export const SURFACE_COMPONENTS = Object.freeze({
  PageFrame: {
    l2: 'PageFrame',
    kind: 'layout',
    scope: 'page',
    description: 'The page container and its one grid. The root of every surface.',
    props: z.strictObject({}),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Hero: {
    l2: 'Hero',
    kind: 'layout',
    scope: 'page',
    description: 'A landing opening: a copy region beside one piece of evidence.',
    props: z.strictObject({
      id: text(80).optional(),
      emphasis: z.enum(['copy', 'visual']).optional(),
    }),
    slots: ['copy', 'visual'],
    requiredSlots: ['copy', 'visual'],
  },
  Section: {
    l2: 'Section',
    kind: 'layout',
    scope: 'page',
    description: 'One band: the header and body fill the band, or pair as copy and evidence in the hero pose.',
    props: z.strictObject({
      id: text(80),
      layout: z.enum(['hero']).optional(),
    }),
    slots: ['header', 'default'],
    requiredSlots: ['header', 'default'],
  },
  PageHeader: {
    l2: 'PageHeader',
    kind: 'layout',
    scope: 'page',
    description: 'A page opening, or a prose-only closing statement on a document page.',
    props: z.strictObject({
      id: text(80).optional(),
      level: level.optional(),
      eyebrow: text(120).optional(),
      title: text(240),
      lead: text(600).optional(),
      measure: z.enum(MEASURE_ROLES).optional(),
      spacing: z.enum(['hero', 'close']).optional(),
    }),
    slots: ['default', 'aside'],
    requiredSlots: [],
  },
  Wide: {
    l2: 'Wide',
    kind: 'layout',
    scope: 'page',
    description: 'A child that takes the whole section slot.',
    props: z.strictObject({}),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Split: {
    l2: 'Split',
    kind: 'layout',
    scope: 'page',
    description: 'Two equal content regions inside a slot.',
    props: z.strictObject({}),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Stack: {
    l2: 'Stack',
    kind: 'layout',
    scope: 'page',
    description: 'One block-flow rhythm inside a slot.',
    props: z.strictObject({}),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Cluster: {
    l2: 'Cluster',
    kind: 'layout',
    scope: 'page',
    description: 'An inline group for badges or short actions.',
    props: z.strictObject({ gap: z.enum(['tight', 'normal']).optional() }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Grid: {
    l2: 'Grid',
    kind: 'layout',
    scope: 'page',
    description: 'A fluid content group inside a slot.',
    props: z.strictObject({
      id: text(80).optional(),
      columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Bento: {
    l2: 'Bento',
    kind: 'layout',
    scope: 'page',
    description: 'An asymmetric content group inside a section slot.',
    props: z.strictObject({
      id: text(80).optional(),
      label: text(120),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  BentoCell: {
    l2: 'BentoCell',
    kind: 'layout',
    scope: 'page',
    description: 'One cell in a bento; its size names a column share.',
    props: z.strictObject({
      size: z.enum(['quarter', 'third', 'half', 'two-thirds', 'full']).optional(),
      tall: z.boolean().optional(),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Story: {
    l2: 'Story',
    kind: 'layout',
    scope: 'page',
    description: 'A sticky visual beside the steps that explain it.',
    props: z.strictObject({
      id: text(80).optional(),
      label: text(120),
    }),
    slots: ['visual', 'steps'],
    requiredSlots: ['visual', 'steps'],
  },
  Header: {
    l2: 'Header',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      level,
      eyebrow: text(120).optional(),
      icon: iconName.optional(),
      title: text(240),
      lead: text(600).optional(),
      measure: z.enum(MEASURE_ROLES).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  Badge: {
    l2: 'Badge',
    kind: 'component',
    scope: 'page',
    props: badgeSpec,
    slots: [],
    requiredSlots: [],
  },
  Surface: {
    l2: 'Surface',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      surface: z.enum(SURFACES).optional(),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  CTAGroup: {
    l2: 'CTAGroup',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      primary: cta,
      secondary: cta.optional(),
      align: z.enum(['start', 'end']).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  ButtonLink: {
    l2: 'Button',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      label: text(80),
      href: href(),
      variant: z.enum(BUTTON_VARIANTS).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  FeatureGroup: {
    l2: 'FeatureGroup',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      label: text(120),
      items: z.array(feature).min(2).max(6),
      columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
      presentation: z.enum(['plain', 'ruled']).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  TokenRow: {
    l2: 'TokenRow',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      label: text(120),
      items: z.array(z.strictObject({ token: tokenName(), label: text(80) })).min(1).max(8),
    }),
    slots: [],
    requiredSlots: [],
  },
  Table: {
    l2: 'Table',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      label: text(120),
      columns: z.array(z.union([text(120), z.strictObject({ label: text(120), align: z.enum(['start', 'end']).optional() })])).min(2).max(6),
      rows: z.array(z.array(tableCell)).min(1),
      size: z.enum(['sm', 'md']).optional(),
      surface: z.enum(['well', 'none']).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  Prose: {
    l2: 'Prose',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      blocks: z.array(block).min(1),
      variant: z.enum(['prose', 'note']).optional(),
      measure: z.enum(MEASURE_ROLES).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  Callout: {
    l2: 'Callout',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      variant: z.enum(CALLOUT_VARIANTS).optional(),
      title: text(160).optional(),
      blocks: z.array(block).min(1),
    }),
    slots: [],
    requiredSlots: [],
  },
  CodeBlock: {
    l2: 'CodeBlock',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      code,
      language: text(40),
      title: text(120).optional(),
      lineNumbers: z.boolean().optional(),
      wrap: z.boolean().optional(),
      surface: z.enum(['well', 'none']).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  /* TeX is data, never markup: the compiler converts it at generate time and
     the generated artifact carries the markup keyed by this exact string. */
  Math: {
    l2: 'Math',
    kind: 'component',
    scope: 'page',
    description: 'A typeset equation. Author compact TeX; the compiler renders it and assistive tech reads the MathML.',
    props: z.strictObject({
      tex: code,
      display: z.boolean().optional(),
      label: text(240).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  Diagram: {
    l2: 'Diagram',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      id: text(80),
      caption: text(240).optional(),
      presentation: z.enum(['standard', 'abstract']).optional(),
      inspectorAlign: z.enum(['flow', 'bands']).optional(),
      details: z.array(detailEntry).min(1).max(48).optional(),
    }),
    slots: ['footer', 'inspector'],
    requiredSlots: [],
  },
  ArtScene: {
    l2: 'ArtScene',
    kind: 'component',
    scope: 'page',
    description: 'A bounded art figure whose marked parts clear its focal occluders.',
    props: z.strictObject({
      label: text(240),
      caption: text(240).optional(),
      align: z.enum(['start', 'center']).optional(),
      fit: z.boolean().optional(),
      framed: z.boolean().optional(),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  AgentRun: {
    l2: 'AgentCard',
    kind: 'composition',
    scope: 'page',
    description: 'One agent run: a titled card with a status, a note, and ordered steps.',
    props: z.strictObject({
      title: text(120),
      status: badgeSpec,
      note: text(600),
      steps: z.array(step).min(1).max(6),
    }),
    slots: [],
    requiredSlots: [],
  },
  Card: {
    l2: 'Card',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      id: text(80).optional(),
      title: text(160),
      eyebrow: text(120).optional(),
      surface: z.enum(SURFACES).optional(),
      titleSize: z.enum(TITLE_SIZES).optional(),
      titleAs: z.enum(TITLE_LEVELS).optional(),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  CardLink: {
    l2: 'Card',
    kind: 'composition',
    scope: 'page',
    description: 'A card that is one navigation target.',
    props: z.strictObject({
      id: text(80).optional(),
      title: text(160),
      eyebrow: text(120).optional(),
      icon: iconName.optional(),
      href: href(),
      note: text(300).optional(),
      surface: z.enum(SURFACES).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  LinkList: {
    l2: 'Stack',
    kind: 'composition',
    scope: 'page',
    description: 'A named list of navigation links.',
    props: z.strictObject({ label: text(120), links: z.array(linkItem).min(1).max(12) }),
    slots: [],
    requiredSlots: [],
  },
  NumberedList: {
    l2: 'NumberedList',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      label: text(120),
      items: z.array(textOrRuns(800)).min(1).max(12),
      start: z.number().int().min(0).optional(),
      mark: z.number().int().min(1).max(12).optional(),
      measure: z.enum(MEASURE_ROLES).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  DefinitionList: {
    l2: 'DefinitionList',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      label: text(120).optional(),
      items: z.array(definitionItem).min(1),
      variant: z.enum(['term', 'metric', 'field']).optional(),
      rule: z.enum(['none', 'top', 'both']).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  Disclosure: {
    l2: 'Disclosure',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      label: text(200),
      meta: text(160).optional(),
      defaultOpen: z.boolean().optional(),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  RailList: {
    l2: 'Rail',
    kind: 'component',
    scope: 'page',
    props: z.strictObject({
      label: text(120),
      items: z.array(railItem).min(1).max(12),
      size: z.enum(['sm', 'md', 'lg']).optional(),
    }),
    slots: [],
    requiredSlots: [],
  },
  Inspector: {
    l2: 'Inspector',
    kind: 'composition',
    scope: 'page',
    description: 'One diagram inspector: a panel tied to a node or a compact note band, both using the note voice for body copy.',
    props: z.strictObject({
      variant: z.enum(['panel', 'note']).optional(),
      title: text(160).optional(),
      meta: text(160).optional(),
      icon: iconName.optional(),
      role: z.enum(DIAGRAM_ROLE_IDS).optional(),
      channel: z.enum(DIAGRAM_CHANNEL_IDS).optional(),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Mount: {
    l2: 'Mount',
    kind: 'composition',
    scope: 'page',
    description: 'An in-content React island host.',
    props: z.strictObject({ island: text(80) }),
    slots: [],
    requiredSlots: [],
  },
  DocBlock: {
    l2: 'Section',
    kind: 'layout',
    scope: 'design-system',
    description: 'A titled block inside a design-system reference page.',
    props: z.strictObject({
      id: text(80),
      title: text(160),
      variant: z.enum(['component', 'reference']).optional(),
    }),
    slots: ['default'],
    requiredSlots: ['default'],
  },
  Specimen: {
    l2: 'Card',
    kind: 'composition',
    scope: 'design-system',
    description: 'A registered design-system sample, resolved by id.',
    props: z.strictObject({ id: text(80), frame: z.enum(['demo', 'bare']).optional() }),
    slots: [],
    requiredSlots: [],
  },
} as const);

export type BadgeSpec = z.infer<typeof badgeSpec>;
export type BadgeVariant = (typeof BADGE_VARIANTS)[number];
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];
export type StepStatus = (typeof STEP_STATUSES)[number];
export type Cta = z.infer<typeof cta>;
export type FeatureSpec = z.infer<typeof feature>;
export type AgentStep = z.infer<typeof step>;
export type TableCell = z.infer<typeof tableCell>;
export type TimeSpec = z.infer<typeof timeSpec>;

export type SurfaceComponentName = keyof typeof SURFACE_COMPONENTS;
export type SurfaceComponentProps = {
  [K in SurfaceComponentName]: z.infer<(typeof SURFACE_COMPONENTS)[K]['props']>;
};
type SlotOf<K extends SurfaceComponentName> = (typeof SURFACE_COMPONENTS)[K]['slots'][number];

export type SurfaceElement = {
  [K in SurfaceComponentName]: {
    readonly type: K;
    readonly props: SurfaceComponentProps[K];
    readonly children?: readonly string[];
    readonly slots?: Partial<Record<SlotOf<K>, readonly string[]>>;
  };
}[SurfaceComponentName] & { readonly hook?: string };

export type SurfaceSource = {
  readonly root: string;
  readonly elements: Record<string, SurfaceElement>;
};

export type SurfaceComponentDefinition = {
  readonly l2: string;
  readonly kind: 'layout' | 'component' | 'composition';
  readonly scope: 'page' | 'design-system';
  /* A layout or composition states its own purpose. A component does not: its
     contract owns the guidance, and the catalog joins it at publish time. */
  readonly description?: string;
  readonly props: z.ZodType;
  readonly slots: readonly string[];
  readonly requiredSlots: readonly string[];
};

/* The authored selection contract, keyed by L2 name. Joining it from the
   component contract keeps one owner for when a structure applies. */
export type ComponentGuidance = Pick<ContractDocs, 'when' | 'instead'> & { readonly relation?: Relation };
export type GuidanceByL2 = Readonly<Record<string, ComponentGuidance>>;

export type SurfaceCatalogData = {
  readonly version: number;
  readonly components: Record<
    SurfaceComponentName,
    Omit<SurfaceComponentDefinition, 'props'> & {
      readonly props: unknown;
      readonly instead?: string;
      readonly relation?: Relation;
    }
  >;
};

export const SURFACE_RULES = Object.freeze([
  'Choose a structure by the relation between its rows: chain (each row consumes the previous), order (one reading order), parallel (equal claims), neutral (no claim). A connector or an ordinal asserts that relation.',
  'A surface root is PageFrame. Page-level content is a direct child of PageFrame.',
  'Use Section for each content band. Every Section needs one Header in its header slot and one body in its default slot.',
  'One Header level 1 per page. Section headers use level 2.',
  'Use named slots exactly as declared. Use children for the default slot; never use slots.default.',
  'Never pass className, style, raw colours, spacing lengths, or React nodes.',
  'Reference a Diagram by id from the published diagram list, never by geometry.',
  'Links are root-relative site paths or absolute URLs.',
  'A page frame declares and links one primary action. A document frame declares one only when its hero carries that door.',
  'A document frame takes its reading order from the shell pager and never re-renders navigation. Its closing band carries no links.',
  'Use time runs and cells ({ time: { kind, ... } }) for durations, deltas, and dates, never code runs or hand strings like "5m". For numeric time columns use { label, align: "end" } with the unit named in the header (and unitDisplay: "none" cells when appropriate).',
]);

function elementSchema(name: SurfaceComponentName, definition: SurfaceComponentDefinition) {
  const named = definition.slots.filter((slot) => slot !== 'default');
  return z.strictObject({
    type: z.literal(name),
    props: definition.props,
    /* A page-sheet anchor. It defaults to the element id at render time, so a
       page css keys off its own element ids (`[data-surface-el]`) instead of
       component internals. */
    hook: text(80).optional(),
    children: z.array(z.string()).optional(),
    slots: z.strictObject(Object.fromEntries(named.map((slot) => [slot, z.array(z.string()).optional()]))).optional(),
  });
}

/* Runtime parse. TypeScript proves an authored surface through
   `satisfies SurfaceSource`; this parse proves a JSON surface, and it keeps
   the cross-element laws below honest when a file bypasses `tsc`. */
export const SURFACE_SOURCE = z.strictObject({
  root: z.string().min(1),
  elements: z.record(
    z.string().min(1),
    z.union(
      (Object.entries(SURFACE_COMPONENTS) as [SurfaceComponentName, SurfaceComponentDefinition][]).map(
        ([name, definition]) => elementSchema(name, definition),
      ),
    ),
  ),
});

const withoutSchema = (schema: Record<string, unknown>) => {
  const copy = { ...schema };
  delete copy['$schema'];
  return copy;
};

function elementJsonSchema(name: SurfaceComponentName, definition: SurfaceComponentDefinition) {
  const named = definition.slots.filter((slot) => slot !== 'default');
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      type: { const: name },
      props: withoutSchema(z.toJSONSchema(definition.props, { io: 'input' })),
      hook: { type: 'string' },
      children: { type: 'array', items: { type: 'string' } },
      slots: {
        type: 'object',
        additionalProperties: false,
        properties: Object.fromEntries(named.map((slot) => [slot, { type: 'array', items: { type: 'string' } }])),
      },
    },
    required: ['type', 'props'],
  };
}

export function catalogJsonSchema() {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Merlin surface source',
    type: 'object',
    additionalProperties: false,
    properties: {
      root: { type: 'string' },
      elements: {
        type: 'object',
        minProperties: 1,
        additionalProperties: {
          oneOf: (Object.entries(SURFACE_COMPONENTS) as [SurfaceComponentName, SurfaceComponentDefinition][]).map(
            ([name, definition]) => elementJsonSchema(name, definition),
          ),
        },
      },
    },
    required: ['root', 'elements'],
  };
}

export function surfaceComponentData(guidance: GuidanceByL2) {
  return Object.fromEntries(
    (Object.entries(SURFACE_COMPONENTS) as [SurfaceComponentName, SurfaceComponentDefinition][]).map(
      ([name, definition]) => {
        const { l2, kind, scope, description, slots, requiredSlots, props } = definition;
        const docs = publishedGuidance(name, definition, guidance);
        return [
          name,
          {
            l2,
            kind,
            scope,
            description: docs?.when ?? description,
            ...(docs?.instead === undefined ? {} : { instead: docs.instead }),
            ...(docs?.relation === undefined ? {} : { relation: docs.relation }),
            slots,
            requiredSlots,
            props: withoutSchema(z.toJSONSchema(props, { io: 'input' })),
          },
        ];
      },
    ),
  );
}

/* A component without a contract entry has no usable guidance; the build fails
   rather than publishing a description nobody wrote for selection. */
function publishedGuidance(
  name: SurfaceComponentName,
  definition: SurfaceComponentDefinition,
  guidance: GuidanceByL2,
): ComponentGuidance | undefined {
  if (definition.kind !== 'component') return undefined;
  const found = guidance[definition.l2];
  if (!found) throw new Error(`surface: ${name} has no contract guidance for ${definition.l2}`);
  return found;
}

function selectionLine(
  name: SurfaceComponentName,
  definition: SurfaceComponentDefinition,
  guidance: GuidanceByL2,
): string {
  const { description, props, slots } = definition;
  const docs = publishedGuidance(name, definition, guidance);
  const propNames = Object.keys((props as z.ZodObject).shape);
  const summary = docs
    ? [docs.when, docs.instead ? `If not: ${docs.instead}` : '', docs.relation ? `Relation: ${docs.relation}.` : ''].filter(Boolean).join(' ')
    : description ?? '';
  return `- ${name}: ${summary} Props: ${propNames.length ? propNames.join(', ') : 'none'}. Slots: ${slots.join(', ') || 'none'}.`;
}

export function surfacePrompt(guidance: GuidanceByL2) {
  const components = (Object.entries(SURFACE_COMPONENTS) as [SurfaceComponentName, SurfaceComponentDefinition][])
    .map(([name, definition]) => selectionLine(name, definition, guidance))
    .join('\n');
  return [
    'Write one JSON surface source. The source has a root id and an elements map.',
    'Every element names a catalog type and the props that type declares. TypeScript rejects an unknown type, an unknown prop, a raw node, a class, or a style.',
    '',
    components,
    '',
    ...SURFACE_RULES.map((rule) => `- ${rule}`),
  ].join('\n');
}
