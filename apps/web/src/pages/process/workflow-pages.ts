import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface, type NestedElement, type SurfaceDefinition } from '@merlin/surface/source';
import { MODEL } from '../../docs/model.ts';
import { sheet, sheetGrid } from './sheets.ts';
import { linkRun, paragraph } from '../../surfaces/inline.ts';

type Icon = SurfaceComponentProps['FeatureGroup']['items'][number]['icon'];

type Run = string | { code: string } | { link: { href: string; text: string } };
type Step = {
  id: string;
  title: string;
  meta?: string;
  body: readonly Run[];
  io?: readonly [string, string];
};
type WorkflowNode = { id: string; href?: string };

type StoryPassage = { title: string; paragraphs: readonly string[] };
type StoryLink = { href: string; text: string; prefix: string };
type RuledItem = { title: string; body: string; icon?: Icon };
type HandoffCopy = { title: string; paragraphs: readonly string[] };

type HeroCopy = { eyebrow?: string; title: string; lead: string };
type SectionCopy = HeroCopy & { icon?: Icon };
type NarrativeCopy = { narrative: readonly StoryPassage[] };

type CloseSimpleCopy = {
  title: string;
  lead: string;
  narrative?: never;
  stepsLabel?: never;
  steps?: never;
  handoff?: never;
  boundaryLabel?: never;
  boundary?: never;
};
type CloseFullCopy = {
  title: string;
  lead: string;
  narrative: readonly StoryPassage[];
  stepsLabel: string;
  steps: readonly RuledItem[];
  handoff: HandoffCopy;
  boundaryLabel: string;
  boundary: readonly RuledItem[];
};
type CloseCopy = CloseSimpleCopy | CloseFullCopy;

type MapCopy = SectionCopy & { footer?: string };
type RoutingCopy = SectionCopy & NarrativeCopy & { linkText: string };
type LedgerCopy = SectionCopy & { code: string; language: string; callout?: { title?: string; text?: string } };
type GuardrailsCopy = SectionCopy & { label: string; items: readonly RuledItem[] };
type HarnessCopy = SectionCopy & NarrativeCopy & { linkText: string };
type InputsCopy = SectionCopy & NarrativeCopy & { label: string; steps: readonly RuledItem[] };
type ExitCopy = SectionCopy &
  NarrativeCopy & {
    label: string;
    verdictLabel: string;
    verdicts: readonly RuledItem[];
    columns: SurfaceComponentProps['Table']['columns'];
    rows: readonly (readonly unknown[])[];
    note: string;
  };
type AnglesCopy = SectionCopy & { label: string };
type SharedCopy = SectionCopy & {
  badge: string;
  coreTitle: string;
  coreLabel: string;
  scopeTitle: string;
  scopeLabel: string;
};

type PageCopy = HeroCopy & {
  id?: string;
  close: CloseCopy;
  map: MapCopy;
  routing?: RoutingCopy;
  ledger?: LedgerCopy;
  guardrails?: GuardrailsCopy;
  harness?: HarnessCopy;
  inputs?: InputsCopy;
  exit?: ExitCopy;
  angles?: AnglesCopy;
  shared?: SharedCopy;
};

type WorkflowDocs = {
  page: PageCopy;
  steps: readonly Step[];
  diagram: { id: string; nodes?: readonly WorkflowNode[] };
};
type GatesDocs = {
  page: PageCopy;
  angles: readonly { id: string; title: string; icon: Icon; body: string }[];
  core: SurfaceComponentProps['DefinitionList']['items'];
  scope: SurfaceComponentProps['DefinitionList']['items'];
};
type WorkflowFacts = {
  precommit: WorkflowDocs;
  prReview: WorkflowDocs;
  reviewGates: GatesDocs;
};

const WORKFLOWS = (MODEL.facts as Record<string, unknown>)['workflows'] as WorkflowFacts | undefined;

function workflows(): WorkflowFacts {
  if (WORKFLOWS === undefined) throw new Error('workflow pages: model has no workflows fact namespace. Run the workflow provider.');
  return WORKFLOWS;
}

const text = (id: string, value: string): NestedElement => ({
  id,
  type: 'Prose',
  props: { blocks: [paragraph(value)] },
  children: [],
});

function hero(page: HeroCopy): NestedElement {
  return {
    id: 'top',
    type: 'PageHeader',
    props: {
      id: 'top',
      level: 1,
      spacing: 'hero',
      eyebrow: page.eyebrow,
      title: page.title,
      lead: page.lead,
    },
    children: [],
  };
}

function close(page: CloseCopy): NestedElement {
  if (page.narrative === undefined) {
    return {
      id: 'close',
      type: 'PageHeader',
      props: {
        id: 'close',
        level: 2,
        spacing: 'close',
        title: page.title,
        lead: page.lead,
      },
      children: [],
    };
  }
  return section('close', page, [
    story('close-story', page),
    ruledGroup('close-steps', page.stepsLabel, page.steps),
    story('close-handoff', { narrative: [page.handoff] }),
    ruledGroup('close-boundary', page.boundaryLabel, page.boundary),
  ]);
}

function header(id: string, copy: SectionCopy, level: 2 | 3 = 2): NestedElement {
  return {
    id: `${id}-header`,
    type: 'Header',
    props: {
      level,
      eyebrow: copy.eyebrow,
      ...(copy.icon === undefined ? {} : { icon: copy.icon }),
      title: copy.title,
      lead: copy.lead,
    },
    children: [],
  };
}

function section(
  id: string,
  copy: SectionCopy,
  children: readonly NestedElement[],
  layout?: 'hero',
  extraHeader: readonly NestedElement[] = [],
): NestedElement {
  const head = header(id, copy);
  const stack: NestedElement = {
    id: `${id}-header-stack`,
    type: 'Stack',
    props: {},
    children: [head, ...extraHeader],
  };
  const headerSlot: readonly NestedElement[] = extraHeader.length === 0 ? [head] : [stack];
  return {
    id,
    type: 'Section',
    props: { id, ...(layout === undefined ? {} : { layout }) },
    children: [...children],
    slots: { header: headerSlot },
  };
}

function callout(id: string, copy: { title?: string; text?: string } | undefined): NestedElement[] {
  if (copy === undefined) return [];
  return [{
    id: `${id}-callout`,
    type: 'Callout',
    props: {
      variant: 'note',
      ...(copy.title === undefined ? {} : { title: copy.title }),
      blocks: [{ kind: 'p', runs: [String(copy.text)] }],
    },
    children: [],
  }];
}

function detailsFor(docs: WorkflowDocs): NonNullable<SurfaceComponentProps['Diagram']['details']> {
  const nodes = docs.diagram.nodes ?? [];
  return docs.steps.map((step) => {
    const targets = nodes.filter((node) => node.href === `#${step.id}`).map((node) => node.id);
    if (targets.length === 0) throw new Error(`workflow: step "${step.id}" has no diagram node`);
    return {
      key: step.id,
      nodes: targets,
      blocks: [{ kind: 'p', runs: [...step.body] as never }],
      ...(step.io === undefined
        ? {}
        : { fields: [{ term: 'In', detail: step.io[0] }, { term: 'Out', detail: step.io[1] }] }),
    };
  });
}

function mapSection(docs: WorkflowDocs): NestedElement {
  const map = docs.page.map;
  const diagramId = docs.diagram.id;
  const diagram: NestedElement = {
    id: 'map-diagram',
    type: 'Diagram',
    props: { id: diagramId, details: detailsFor(docs) },
    children: [],
    slots: map.footer === undefined
      ? {}
      : { footer: [text('map-note', map.footer)] },
  };
  return section('map', map, [
    {
      id: 'map-wide',
      type: 'Wide',
      props: {},
      children: [diagram],
    },
  ]);
}

function storyBlocks(copy: NarrativeCopy, link?: StoryLink): SurfaceComponentProps['Prose']['blocks'] {
  const blocks: SurfaceComponentProps['Prose']['blocks'] = [];
  for (const { title, paragraphs } of copy.narrative) {
    blocks.push({ kind: 'h3', text: title });
    for (const value of paragraphs) blocks.push(paragraph(value));
  }
  if (link !== undefined) {
    blocks.push({ kind: 'p', runs: [link.prefix, linkRun(link.href, link.text), '.'] });
  }
  return blocks;
}

function story(id: string, copy: NarrativeCopy, link?: StoryLink): NestedElement {
  return {
    id,
    type: 'Prose',
    props: { blocks: storyBlocks(copy, link) },
    children: [],
  };
}

function gatesStoryLink(copy: { linkText: string }): StoryLink {
  return {
    href: '/process/gates/',
    text: copy.linkText,
    prefix: 'See the shared review rules on the ',
  };
}

function routingSection(routing: RoutingCopy): NestedElement {
  return section('routing', routing, [
    {
      id: 'routing-wide',
      type: 'Wide',
      props: {},
      children: [{ id: 'routing-figure', type: 'Mount', props: { island: 'routing-illustration' }, children: [] }],
    },
    story('routing-story', routing, gatesStoryLink(routing)),
  ]);
}

function ledgerSection(ledger: LedgerCopy): NestedElement {
  return section('ledger', ledger, [
    {
      id: 'ledger-code',
      type: 'CodeBlock',
      props: { code: ledger.code, language: ledger.language },
      children: [],
    },
  ], 'hero', callout('ledger', ledger.callout));
}

function ruledGroup(id: string, label: string, items: readonly RuledItem[]): NestedElement {
  return {
    id,
    type: 'FeatureGroup',
    props: {
      label,
      columns: items.length === 2 ? 2 : items.length >= 4 ? 4 : 3,
      presentation: 'ruled',
      items: items.map((item) => ({
        title: item.title,
        body: item.body,
        ...(item.icon === undefined ? {} : { icon: item.icon }),
      })),
    },
    children: [],
  };
}

function guardrailsSection(guardrails: GuardrailsCopy): NestedElement {
  return section('guardrails', guardrails, [
    ruledGroup('guardrails-list', guardrails.label, guardrails.items),
  ]);
}

export function precommitSurface(): SurfaceDefinition {
  const docs = workflows().precommit;
  const page = docs.page;
  const routing = page.routing as RoutingCopy;
  const ledger = page.ledger as LedgerCopy;
  const guardrails = page.guardrails as GuardrailsCopy;
  return defineNestedSurface({
    id: 'process-precommit-review',
    frame: 'document',
    root: {
      id: 'page',
      type: 'PageFrame',
      props: {},
      children: [
        hero(page),
        mapSection(docs),
        ledgerSection(ledger),
        routingSection(routing),
        guardrailsSection(guardrails),
        close(page.close),
      ],
    },
  });
}

function harnessSection(harness: HarnessCopy): NestedElement {
  return section('harness', harness, [
    {
      id: 'harness-wide',
      type: 'Wide',
      props: {},
      children: [{ id: 'harness-figure', type: 'Mount', props: { island: 'harness-illustration' }, children: [] }],
    },
    story('harness-story', harness, gatesStoryLink(harness)),
  ]);
}

function inputsSection(inputs: InputsCopy): NestedElement {
  return section('inputs', inputs, [
    ruledGroup('inputs-band', inputs.label, inputs.steps),
    story('inputs-story', inputs),
  ]);
}

type TableCell = SurfaceComponentProps['Table']['rows'][number][number];

function exitCell(value: unknown): TableCell {
  const textValue = String(value);
  return /^[a-z0-9-]+$/.test(textValue) ? { code: textValue } : textValue;
}

function exitSection(exit: ExitCopy): NestedElement {
  const rows = exit.rows.map((row) => row.map(exitCell));
  return section('exit', exit, [
    story('exit-story', exit),
    ruledGroup('exit-verdicts', exit.verdictLabel, exit.verdicts),
    {
      id: 'exit-table',
      type: 'Table',
      props: {
        label: exit.label,
        columns: exit.columns,
        rows,
      },
      children: [],
    },
    text('exit-note', exit.note),
  ]);
}

export function prReviewSurface(): SurfaceDefinition {
  const docs = workflows().prReview;
  const page = docs.page;
  const harness = page.harness as HarnessCopy;
  const inputs = page.inputs as InputsCopy;
  const exit = page.exit as ExitCopy;
  return defineNestedSurface({
    id: 'process-pr-review',
    frame: 'document',
    root: {
      id: 'page',
      type: 'PageFrame',
      props: {},
      children: [
        hero(page),
        mapSection(docs),
        harnessSection(harness),
        inputsSection(inputs),
        exitSection(exit),
        close(page.close),
      ],
    },
  });
}

export function gatesSurface(): SurfaceDefinition {
  const docs = workflows().reviewGates;
  const page = docs.page;
  const angles = page.angles as AnglesCopy;
  const shared = page.shared as SharedCopy;
  return defineNestedSurface({
    id: 'process-gates',
    frame: 'document',
    root: {
      id: 'page',
      type: 'PageFrame',
      props: {},
      children: [
        {
          id: 'top',
          type: 'PageHeader',
          props: {
            id: 'top',
            level: 1,
            spacing: 'hero',
            eyebrow: page.eyebrow,
            title: page.title,
            lead: page.lead,
          },
          children: [],
        },
        section('angles', angles, [
          {
            id: 'angles-list',
            type: 'FeatureGroup',
            props: {
              label: angles.label,
              columns: 3,
              presentation: 'ruled',
              items: docs.angles.map((angle) => ({
                title: angle.title,
                icon: angle.icon,
                body: angle.body,
              })),
            },
            children: [],
          },
        ]),
        section('shared', shared, [
          {
            id: 'shared-band',
            type: 'Surface',
            props: { surface: 'plate' },
            children: [
              {
                id: 'shared-stack',
                type: 'Stack',
                props: {},
                children: [
                  {
                    id: 'shared-marker',
                    type: 'Cluster',
                    props: { gap: 'tight' },
                    children: [
                      {
                        id: 'shared-marker-badge',
                        type: 'Badge',
                        props: { variant: 'primary', icon: 'git-fork', label: shared.badge },
                        children: [],
                      },
                    ],
                  },
                  sheetGrid('shared-sheets', [
                    sheet('core', shared.coreTitle, { label: 'all reviews', icon: 'arrow-clockwise' }, shared.coreLabel, docs.core),
                    sheet('scope', shared.scopeTitle, { label: 'every diff', icon: 'git-branch' }, shared.scopeLabel, docs.scope),
                  ]),
                ],
              },
            ],
          },
        ]),
      ],
    },
  });
}
