/* The docs gallery inventory. Every diagram on the diagrams page is named once
   here with the vocabulary and features it demonstrates. Coverage derives from
   the specs, so the page and its guards read the same set. */
import type {
  DiagramArrow,
  DiagramChannel,
  DiagramEdgeChannel,
  DiagramEdgeTone,
  DiagramKind,
  DiagramNodeShape,
  DiagramRepeatMode,
  DiagramRole,
  DiagramSpec,
} from '@merlin/ui/diagram-contract';
import {
  DIAGRAM_ARROW_IDS,
  DIAGRAM_CHANNEL_IDS,
  DIAGRAM_EDGE_CHANNEL_IDS,
  DIAGRAM_EDGE_TONE_IDS,
  DIAGRAM_KIND_IDS,
  DIAGRAM_REPEAT_MODE_IDS,
  DIAGRAM_ROLE_IDS,
  DIAGRAM_ROLES,
  DIAGRAM_SHAPE_IDS,
} from '@merlin/ui/diagram-contract';
import docPipeline from '../../diagrams/specs/doc-pipeline.ts';
import docRoles from '../../diagrams/specs/doc-roles.ts';
import docBands from '../../diagrams/specs/doc-bands.ts';
import docRepeats from '../../diagrams/specs/doc-repeats.ts';
import docFlows from '../../diagrams/specs/doc-flows.ts';
import docStates from '../../diagrams/specs/doc-states.ts';
import docInspector from '../../diagrams/specs/doc-inspector.ts';
import docMotif from '../../diagrams/specs/doc-motif.ts';

export type DiagramFeature =
  | 'hierarchy'
  | 'rung-inheritance'
  | 'dashed-band'
  | 'roles'
  | 'channels'
  | 'emphasis'
  | 'notation-shapes'
  | 'decision-exits'
  | 'parallel-repeat'
  | 'sequential-repeat'
  | 'stops'
  | 'loop-tie'
  | 'handoff'
  | 'fork-join'
  | 'labelled-edges'
  | 'readings'
  | 'abstract'
  | 'inspector'
  | 'footer';

export const DIAGRAM_FEATURE_IDS: readonly DiagramFeature[] = [
  'hierarchy',
  'rung-inheritance',
  'dashed-band',
  'roles',
  'channels',
  'emphasis',
  'notation-shapes',
  'decision-exits',
  'parallel-repeat',
  'sequential-repeat',
  'stops',
  'loop-tie',
  'handoff',
  'fork-join',
  'labelled-edges',
  'readings',
  'abstract',
  'inspector',
  'footer',
];

type GalleryEntry = {
  readonly id: string;
  readonly spec: DiagramSpec;
  readonly title: string;
  readonly lead: string;
  readonly features: readonly DiagramFeature[];
};

export const DIAGRAM_GALLERY = [
  {
    id: 'doc-pipeline',
    spec: docPipeline,
    title: 'Compiled pipeline',
    lead: 'Validation, layout, and artifact emission run at build time.',
    features: ['roles', 'readings'],
  },
  {
    id: 'doc-roles',
    spec: docRoles,
    title: 'Semantic roles',
    lead: 'One record owns each role label, channel, and weight.',
    features: ['roles', 'channels', 'emphasis'],
  },
  {
    id: 'doc-bands',
    spec: docBands,
    title: 'Nested bands',
    lead: 'Hierarchy, inherited rungs, an unattended lane, and a handoff.',
    features: ['hierarchy', 'rung-inheritance', 'dashed-band', 'handoff', 'readings'],
  },
  {
    id: 'doc-repeats',
    spec: docRepeats,
    title: 'Repeats and junctions',
    lead: 'Parallel and sequential repeats, fork and join junctions, and a stop.',
    features: ['notation-shapes', 'parallel-repeat', 'sequential-repeat', 'stops', 'fork-join', 'readings'],
  },
  {
    id: 'doc-flows',
    spec: docFlows,
    title: 'Edges and shapes',
    lead: 'Tone, channel, a wavy flexible transfer, arrow, labelled exits, and every flow contour.',
    features: ['notation-shapes', 'decision-exits', 'labelled-edges', 'readings'],
  },
  {
    id: 'doc-states',
    spec: docStates,
    title: 'State and loops',
    lead: 'A state graph with labelled decision exits and return ties.',
    features: ['decision-exits', 'loop-tie', 'labelled-edges', 'readings'],
  },
  {
    id: 'doc-inspector',
    spec: docInspector,
    title: 'Inspector and footer',
    lead: 'Linked tiles open panels that repeat the node identity.',
    features: ['inspector', 'footer', 'readings'],
  },
  {
    id: 'doc-motif',
    spec: docMotif,
    title: 'Abstract motif',
    lead: 'Abstract presentation scales the same compiled geometry.',
    features: ['abstract'],
  },
] as const satisfies readonly GalleryEntry[];

export const GALLERY_IDS: readonly string[] = DIAGRAM_GALLERY.map((entry) => entry.id);

const specs: readonly DiagramSpec[] = DIAGRAM_GALLERY.map((entry) => entry.spec);
const roles = new Set<DiagramRole>(
  specs.flatMap((spec) => spec.nodes.map((node) => node.role ?? 'neutral')),
);
const shapes = new Set<DiagramNodeShape>(
  specs.flatMap((spec) => spec.nodes.map((node) => node.shape ?? 'card')),
);
const repeats = new Set<DiagramRepeatMode>(
  specs.flatMap((spec) => [
    ...spec.nodes.flatMap((node) => (node.repeat === undefined ? [] : [node.repeat.mode])),
    ...(spec.groups ?? []).flatMap((group) => (group.repeat === undefined ? [] : [group.repeat.mode])),
  ]),
);
const kinds = new Set<DiagramKind>(specs.map((spec) => spec.kind));
const tones = new Set<DiagramEdgeTone>(
  specs.flatMap((spec) => spec.edges.map((edge) => edge.tone ?? 'neutral')),
);
const arrows = new Set<DiagramArrow>(
  specs.flatMap((spec) => spec.edges.map((edge) => edge.arrow ?? 'end')),
);
const channels = new Set<DiagramChannel>(
  [...roles].map((role) => DIAGRAM_ROLES[role].channel),
);
const edgeChannels = new Set<DiagramEdgeChannel>(
  specs.flatMap((spec) => spec.edges.map((edge) => edge.channel ?? 'solid')),
);
const features = new Set<DiagramFeature>(
  DIAGRAM_GALLERY.flatMap((entry) => entry.features),
);

const covered = <T extends string>(required: readonly T[], used: ReadonlySet<T>): readonly T[] =>
  required.filter((value) => !used.has(value));

export const GALLERY_COVERAGE = Object.freeze({
  ids: GALLERY_IDS,
  roles: [...roles].sort(),
  shapes: [...shapes].sort(),
  repeats: [...repeats].sort(),
  kinds: [...kinds].sort(),
  tones: [...tones].sort(),
  arrows: [...arrows].sort(),
  channels: [...channels].sort(),
  edgeChannels: [...edgeChannels].sort(),
  features: [...features],
  missing: Object.freeze({
    roles: covered(DIAGRAM_ROLE_IDS, roles),
    shapes: covered(DIAGRAM_SHAPE_IDS, shapes),
    repeats: covered(DIAGRAM_REPEAT_MODE_IDS, repeats),
    kinds: covered(DIAGRAM_KIND_IDS, kinds),
    tones: covered(DIAGRAM_EDGE_TONE_IDS, tones),
    arrows: covered(DIAGRAM_ARROW_IDS, arrows),
    channels: covered(DIAGRAM_CHANNEL_IDS, channels),
    edgeChannels: covered(DIAGRAM_EDGE_CHANNEL_IDS, edgeChannels),
    features: covered(DIAGRAM_FEATURE_IDS, features),
  }),
});
