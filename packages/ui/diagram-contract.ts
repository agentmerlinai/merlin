/* The browser-safe diagram contract. One owner for the authoring vocabulary,
   the runtime registries the compiler folds into geometry, and the documentation
   facts the docs page renders. The Node-only compiler and the L2 renderer both
   read this module; no page keeps a second list of roles, shapes, or fields. */

import {
  GRAPHICS_CHANNELS,
  type GraphicsChannel,
  type GraphicsRoleConfig,
} from './src/graphics/roles.ts';

export type DiagramTermDoc = {
  readonly label: string;
  readonly summary: string;
};

export type DiagramShapeDoc = DiagramTermDoc & {
  /** The notation role class. `card` is the default process tile; a junction
      carries no tile; every other kind is a notation contour. */
  readonly kind: 'card' | 'notation' | 'junction';
  /** Position in the derived key. Absent for marks that own no key entry. */
  readonly legendOrder?: number;
};

/* The closed vocabularies. Arrays own the accepted values and their TypeScript
   unions; the guide records own the docs the page renders. */
export const DIAGRAM_KIND_IDS = ['flow', 'architecture', 'state'] as const;
export type DiagramKind = (typeof DIAGRAM_KIND_IDS)[number];
export const DIAGRAM_KINDS: Readonly<Record<DiagramKind, DiagramTermDoc>> = Object.freeze({
  flow: Object.freeze({ label: 'Flow', summary: 'A process or a sequence of steps.' }),
  architecture: Object.freeze({ label: 'Architecture', summary: 'A system map of layers, components, and ownership.' }),
  state: Object.freeze({ label: 'State', summary: 'A state machine or a transition graph.' }),
});

export const DIAGRAM_DIRECTION_IDS = ['RIGHT', 'DOWN', 'LEFT', 'UP'] as const;
export type DiagramDirection = (typeof DIAGRAM_DIRECTION_IDS)[number];
export const DIAGRAM_DIRECTIONS: Readonly<Record<DiagramDirection, DiagramTermDoc>> = Object.freeze({
  RIGHT: Object.freeze({ label: 'Right', summary: 'Left-to-right flow; the root default.' }),
  DOWN: Object.freeze({ label: 'Down', summary: 'Top-to-bottom flow; the group default.' }),
  LEFT: Object.freeze({ label: 'Left', summary: 'Right-to-left flow.' }),
  UP: Object.freeze({ label: 'Up', summary: 'Bottom-to-top flow.' }),
});

export const DIAGRAM_NODE_SIZE_IDS = ['sm', 'md', 'lg'] as const;
export type DiagramNodeSize = (typeof DIAGRAM_NODE_SIZE_IDS)[number];
export const DIAGRAM_NODE_SIZES: Readonly<Record<DiagramNodeSize, DiagramTermDoc>> = Object.freeze({
  sm: Object.freeze({ label: 'Small', summary: 'Compact tile for dense maps.' }),
  md: Object.freeze({ label: 'Medium', summary: 'The default tile rung.' }),
  lg: Object.freeze({ label: 'Large', summary: 'Roomy tile for short diagrams.' }),
});

export const DIAGRAM_EMPHASIS_IDS = ['strong', 'quiet'] as const;
export type DiagramEmphasis = (typeof DIAGRAM_EMPHASIS_IDS)[number];
export const DIAGRAM_EMPHASIS: Readonly<Record<DiagramEmphasis, DiagramTermDoc>> = Object.freeze({
  strong: Object.freeze({ label: 'Strong', summary: 'Role container fill with the role edge.' }),
  quiet: Object.freeze({ label: 'Quiet', summary: 'Quiet role fill with a decorative edge; the tile keeps the same panel elevation.' }),
});

export const DIAGRAM_ARROW_IDS = ['end', 'both', 'none'] as const;
export type DiagramArrow = (typeof DIAGRAM_ARROW_IDS)[number];
export const DIAGRAM_ARROWS: Readonly<Record<DiagramArrow, DiagramTermDoc>> = Object.freeze({
  end: Object.freeze({ label: 'End', summary: 'One arrowhead at the target.' }),
  both: Object.freeze({ label: 'Both', summary: 'Arrowheads at both ends.' }),
  none: Object.freeze({ label: 'None', summary: 'A line with no arrowhead.' }),
});

export const DIAGRAM_EDGE_TONE_IDS = ['neutral', 'accent', 'muted', 'primary'] as const;
export type DiagramEdgeTone = (typeof DIAGRAM_EDGE_TONE_IDS)[number];
export const DIAGRAM_EDGE_TONES: Readonly<Record<DiagramEdgeTone, DiagramTermDoc>> = Object.freeze({
  neutral: Object.freeze({ label: 'Neutral', summary: 'The default line family.' }),
  accent: Object.freeze({ label: 'Accent', summary: 'The accent line family.' }),
  muted: Object.freeze({ label: 'Muted', summary: 'A quiet secondary line.' }),
  primary: Object.freeze({ label: 'Primary', summary: 'The primary line family.' }),
});

/* The edge channel is the non-colour carrier of a relation. It is separate
   from a node role's channel because a relation names a transfer between
   owners, not who owns the work. */
export const DIAGRAM_EDGE_CHANNEL_IDS = ['solid', 'dashed', 'wavy'] as const;
export type DiagramEdgeChannel = (typeof DIAGRAM_EDGE_CHANNEL_IDS)[number];
export const DIAGRAM_EDGE_CHANNELS: Readonly<Record<DiagramEdgeChannel, DiagramTermDoc>> = Object.freeze({
  solid: Object.freeze({ label: 'Direct transfer', summary: 'A direct, deterministic relation.' }),
  dashed: Object.freeze({ label: 'Provisional transfer', summary: 'A provisional, indirect, or unattended relation.' }),
  wavy: Object.freeze({ label: 'Flexible transfer', summary: 'A non-prescribed, adaptive transfer; one source adapts into several outcomes.' }),
});

export const DIAGRAM_REPEAT_MODE_IDS = ['parallel', 'sequential'] as const;
export type DiagramRepeatMode = (typeof DIAGRAM_REPEAT_MODE_IDS)[number];
export const DIAGRAM_REPEAT_MODES: Readonly<Record<DiagramRepeatMode, DiagramTermDoc>> = Object.freeze({
  parallel: Object.freeze({ label: 'Parallel multi-instance', summary: 'Concurrent children fan out between a fork and a join.' }),
  sequential: Object.freeze({ label: 'Sequential multi-instance', summary: 'One unit runs after another in order.' }),
});

export const DIAGRAM_CHANNEL_IDS = GRAPHICS_CHANNELS;
export type DiagramChannel = GraphicsChannel;
export const DIAGRAM_CHANNELS: Readonly<Record<DiagramChannel, DiagramTermDoc>> = Object.freeze({
  solid: Object.freeze({ label: 'Solid', summary: 'The default continuous carrier.' }),
  dashed: Object.freeze({ label: 'Dashed', summary: 'A broken carrier for agent-owned work.' }),
  dotted: Object.freeze({ label: 'Dotted', summary: 'A dotted carrier for model classifiers.' }),
});

export type DiagramRoleConfig = GraphicsRoleConfig & {
  readonly label: string;
  readonly summary: string;
  readonly emphasis: DiagramEmphasis;
};

/* The single source of diagram meaning. The renderer maps the role id to one
   CSS class; the compiler folds the same record into geometry and the text
   equivalent. A role owns its label, docs summary, channel, and weight. */
export const DIAGRAM_ROLES = Object.freeze({
  neutral: Object.freeze({
    label: 'Neutral',
    summary: 'No ownership claim. Paints the plain panel with no role tint or key entry.',
    channel: 'solid',
    emphasis: 'strong',
  }),
  /* Deterministic control-plane work owned by code, never a model call. */
  control: Object.freeze({
    label: 'Deterministic control plane',
    summary: 'Deterministic control-plane work owned by code, with no model call.',
    channel: 'solid',
    emphasis: 'strong',
  }),
  human: Object.freeze({
    label: 'Human work',
    summary: 'A human-owned step, input, or gate.',
    channel: 'solid',
    emphasis: 'quiet',
  }),
  agent: Object.freeze({
    label: 'Agent work',
    summary: 'Agent-owned or automated work.',
    channel: 'dashed',
    emphasis: 'strong',
  }),
  product: Object.freeze({
    label: 'Product system',
    summary: 'A product or system object; paints the deck field with the primary keyline.',
    channel: 'solid',
    emphasis: 'strong',
  }),
  /* A classifier is a model call, not an agent session: it shares the agent
     accent family and keeps a dotted channel to stay distinct. */
  classifier: Object.freeze({
    label: 'Model classifier',
    summary: 'A model call that is not an agent session; shares the accent family with a dotted channel.',
    channel: 'dotted',
    emphasis: 'strong',
  }),
} satisfies Record<string, DiagramRoleConfig>);
export type DiagramRole = keyof typeof DIAGRAM_ROLES;
export const DIAGRAM_ROLE_IDS = Object.keys(DIAGRAM_ROLES) as DiagramRole[];

/* Shape ids own notation meaning; the theme owns only the rung reshape each
   contour applies. Object order is the declaration order for ids; legendOrder
   sets the key order. */
export const DIAGRAM_SHAPES = Object.freeze({
  card: Object.freeze({
    kind: 'card',
    label: 'Process',
    summary: 'A process step. The default tile; it holds a title, meta line, and items.',
  }),
  stadium: Object.freeze({
    kind: 'notation',
    label: 'Start / end',
    summary: 'A terminal that starts or ends the flow.',
    legendOrder: 1,
  }),
  ellipse: Object.freeze({
    kind: 'notation',
    label: 'Connector',
    summary: 'A connector that joins branches or steps.',
    legendOrder: 2,
  }),
  diamond: Object.freeze({
    kind: 'notation',
    label: 'Decision',
    summary: 'A decision. It needs at least two exits, and every exit carries its condition.',
    legendOrder: 3,
  }),
  hexagon: Object.freeze({
    kind: 'notation',
    label: 'Preparation',
    summary: 'A preparation step that sets up the work.',
    legendOrder: 4,
  }),
  fork: Object.freeze({
    kind: 'junction',
    label: 'Fork junction',
    summary: 'A control junction where a trunk splits into concurrent branches.',
  }),
  join: Object.freeze({
    kind: 'junction',
    label: 'Join junction',
    summary: 'A control junction where concurrent branches merge again.',
  }),
} satisfies Record<string, DiagramShapeDoc>);
export type DiagramNodeShape = keyof typeof DIAGRAM_SHAPES;
export const DIAGRAM_SHAPE_IDS = Object.keys(DIAGRAM_SHAPES) as DiagramNodeShape[];
export type DiagramLegendShape = Exclude<DiagramNodeShape, 'card' | 'fork' | 'join'>;

export const LEGEND_SHAPE_ORDER: readonly DiagramLegendShape[] = (Object.entries(DIAGRAM_SHAPES) as [DiagramLegendShape, DiagramShapeDoc][])
  .filter(([, doc]) => doc.kind === 'notation' && doc.legendOrder !== undefined)
  .sort((a, b) => (a[1].legendOrder ?? 0) - (b[1].legendOrder ?? 0))
  .map(([shape]) => shape);

export const LEGEND_SHAPE_LABELS: Readonly<Record<DiagramLegendShape, string>> = Object.freeze(
  Object.fromEntries(LEGEND_SHAPE_ORDER.map((shape) => [shape, DIAGRAM_SHAPES[shape].label])) as Record<DiagramLegendShape, string>,
);

export const REPEAT_LABELS: Readonly<Record<DiagramRepeatMode, string>> = Object.freeze(
  Object.fromEntries(DIAGRAM_REPEAT_MODE_IDS.map((mode) => [mode, DIAGRAM_REPEAT_MODES[mode].label])) as Record<DiagramRepeatMode, string>,
);

export const BAND_LABEL = 'Runs unattended';

/* Field docs are also the validator's key table: validation derives its
   allowed-field sets from these records, so a new field cannot reach the
   compiler without a page description. */
export type DiagramVocabulary =
  | 'kind'
  | 'direction'
  | 'size'
  | 'role'
  | 'shape'
  | 'edgeTone'
  | 'edgeChannel'
  | 'arrow'
  | 'repeatMode';

export type DiagramFieldDoc = {
  readonly summary: string;
  readonly vocabulary?: DiagramVocabulary;
  readonly default?: string;
};

export type DiagramRepeat = {
  readonly mode: DiagramRepeatMode;
  readonly of: string;
  readonly limit?: number;
};

export type DiagramNodeSpec = {
  id: string;
  /** The parent group. Edges may not cross a group boundary. */
  parent?: string;
  title: string;
  meta?: string;
  items?: string[];
  /** A canonical registry name. The icon is decorative. It always
      sits before the title; a contour uses a smaller glyph. */
  icon?: string;
  href?: string;
  /** A stop point names the node; the compiler draws its marker and caption. */
  stop?: string;
  /** The semantic role. A `product` node paints the deck field with the
      primary keyline, so the drawing shows where the product enters; the role
      owns its key entry and weight. */
  role?: DiagramRole;
  shape?: DiagramNodeShape;
  /** Repeated work. Parallel repeats fan out; sequential repeats run in order. */
  repeat?: DiagramRepeat;
};

export type DiagramGroupSpec = {
  id: string;
  parent?: string;
  title?: string;
  meta?: string;
  /** The flow inside the group. Defaults to DOWN. */
  direction?: DiagramDirection;
  /** A dashed band marks work no human drives: agents own the lane. A band is
      a container, so it owns no role tint; the dash is its channel. */
  dashed?: boolean;
  /** The rung its children share. A node never picks its own width. */
  size?: DiagramNodeSize;
  /** Repeated container: the band repeats as one unit, not its children. */
  repeat?: DiagramRepeat;
};

export type DiagramEdgeSpec = {
  id?: string;
  from: string;
  to: string;
  arrow?: DiagramArrow;
  /** The semantic carrier of the relation. Solid is a direct transfer; wavy
      marks a flexible transfer where one source adapts into several outcomes. */
  channel?: DiagramEdgeChannel;
  tone?: DiagramEdgeTone;
  /** The condition a branch carries. Every exit from a decision names one. */
  label?: string;
  /** A return tie: it closes a cycle and joins two sibling bands. The source
      is the last tile of its band, so the wire leaves an edge and never crosses
      a tile. ELK routes the tie as a parent-level edge between band ports. */
  loop?: boolean;
  /** Compiler-only tie used to serialize peers in a narrow reading. Never
      painted and never spoken; the compiler strips it from the geometry. */
  layoutOnly?: boolean;
  /** The full condition read by the text equivalent when `label` is the
      abbreviated form a narrow reading paints. */
  spoken?: string;
};

export type DiagramSpec = {
  id: string;
  kind: DiagramKind;
  direction?: DiagramDirection;
  /** The default rung. Peers share one width, so a node cannot break its row. */
  size?: DiagramNodeSize;
  alt: string;
  caption?: string;
  groups?: DiagramGroupSpec[];
  nodes: DiagramNodeSpec[];
  edges: DiagramEdgeSpec[];
};

export const DIAGRAM_FIELDS = Object.freeze({
  spec: {
    id: { summary: 'Stable kebab-case id; it must match the spec file name.' },
    kind: { summary: 'The diagram family.', vocabulary: 'kind' },
    direction: { summary: 'The authored flow direction at the root.', vocabulary: 'direction', default: 'RIGHT' },
    size: { summary: 'The default node rung; a group may override it for its children.', vocabulary: 'size', default: 'md' },
    alt: { summary: 'The text equivalent carried by the drawing.' },
    caption: { summary: 'An optional caption painted under the drawing.' },
    groups: { summary: 'Named bands that group nodes and nest up to the depth limit.' },
    nodes: { summary: 'The tiles and junctions in the drawing.' },
    edges: { summary: 'The relations between nodes or groups.' },
  } satisfies Record<keyof DiagramSpec, DiagramFieldDoc>,
  node: {
    id: { summary: 'Unique kebab-case id within the drawing.' },
    parent: { summary: 'The parent group that owns the node.' },
    title: { summary: 'The node label; a shape node holds only a title.' },
    meta: { summary: 'A second line inside a card.' },
    items: { summary: 'Short item rows inside a card.' },
    icon: { summary: 'A canonical icon name; decorative and placed before the title.' },
    href: { summary: 'A route or anchor that makes the whole tile one link.' },
    stop: { summary: 'A stop caption under the node.' },
    role: { summary: 'The semantic ownership role.', vocabulary: 'role', default: 'neutral' },
    shape: { summary: 'The notation role.', vocabulary: 'shape', default: 'card' },
    repeat: { summary: 'Repeated work; parallel fans out, sequential runs in order.' },
  } satisfies Record<keyof DiagramNodeSpec, DiagramFieldDoc>,
  group: {
    id: { summary: 'Unique kebab-case id within the drawing.' },
    parent: { summary: 'An enclosing group; groups may nest.' },
    title: { summary: 'The band title; a group needs a title or a meta line.' },
    meta: { summary: 'The band meta line.' },
    direction: { summary: 'The flow direction inside the group.', vocabulary: 'direction', default: 'DOWN' },
    dashed: { summary: 'Marks an unattended lane; the band owns only the dash channel.' },
    size: { summary: 'The rung its children inherit.', vocabulary: 'size' },
    repeat: { summary: 'A repeated band; the band repeats as one unit.' },
  } satisfies Record<keyof DiagramGroupSpec, DiagramFieldDoc>,
  edge: {
    id: { summary: 'Optional stable edge id; a unique id is derived when omitted.' },
    from: { summary: 'The source node or group id.' },
    to: { summary: 'The target node or group id.' },
    arrow: { summary: 'Where the arrowheads sit.', vocabulary: 'arrow', default: 'end' },
    channel: { summary: 'The semantic carrier of the relation; wavy marks a flexible transfer.', vocabulary: 'edgeChannel', default: 'solid' },
    tone: { summary: 'The line family for the route itself, never node meaning.', vocabulary: 'edgeTone', default: 'neutral' },
    label: { summary: 'The condition a branch carries; required on every decision exit.' },
    loop: { summary: 'A return tie that closes a cycle; local or between sibling bands.' },
    layoutOnly: { summary: 'Compiler-only serialization tie; never painted or spoken.' },
    spoken: { summary: 'Full condition spoken when label is an abbreviation.' },
  } satisfies Record<keyof DiagramEdgeSpec, DiagramFieldDoc>,
  repeat: {
    mode: { summary: 'Whether units run concurrently or in sequence.', vocabulary: 'repeatMode' },
    of: { summary: 'The unit that repeats.' },
    limit: { summary: 'Optional positive cap on the number of units.' },
  } satisfies Record<keyof DiagramRepeat, DiagramFieldDoc>,
});

export const DIAGRAM_LIMITS = Object.freeze({
  maxNodes: 200,
  maxGroups: 40,
  maxGroupDepth: 4,
  maxEdgeLabelLength: 32,
});

export const DIAGRAM_VOCABULARIES = Object.freeze({
  kind: DIAGRAM_KIND_IDS,
  direction: DIAGRAM_DIRECTION_IDS,
  size: DIAGRAM_NODE_SIZE_IDS,
  role: DIAGRAM_ROLE_IDS,
  shape: DIAGRAM_SHAPE_IDS,
  edgeTone: DIAGRAM_EDGE_TONE_IDS,
  edgeChannel: DIAGRAM_EDGE_CHANNEL_IDS,
  arrow: DIAGRAM_ARROW_IDS,
  repeatMode: DIAGRAM_REPEAT_MODE_IDS,
});

export type DiagramRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type DiagramNode = DiagramNodeSpec &
  DiagramRect & {
    size: DiagramNodeSize;
    shape: DiagramNodeShape;
    /* Resolved from the role registry. One owner: the role sets the channel
       and weight, so the tile and the key always agree. */
    role: DiagramRole;
    channel: DiagramChannel;
    emphasis: DiagramEmphasis;
    depth: number;
    /* The derived orthogonal spine of a fork or join junction. */
    spine?: [number, number][];
  };

export type DiagramGroup = DiagramGroupSpec &
  DiagramRect & {
    depth: number;
  };

export type DiagramEdge = Omit<DiagramEdgeSpec, 'tone' | 'channel'> &
  Required<Pick<DiagramEdgeSpec, 'id' | 'arrow'>> & {
    channel: DiagramEdgeChannel;
    tone: DiagramEdgeTone;
    points: [number, number][];
    label?: string;
    /** The painted label rectangle. The compiler owns the box, so the renderer
        never measures text and a label can be tested against every obstacle. */
    labelBox?: DiagramRect;
  };

export type DiagramStop = {
  id: string;
  of: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  points: [number, number][];
};

export type DiagramLegendEntry =
  | {
      mark: 'role';
      role: Exclude<DiagramRole, 'neutral'>;
      channel: DiagramChannel;
      emphasis: DiagramEmphasis;
      label: string;
    }
  | { mark: 'shape'; shape: DiagramLegendShape; label: string }
  | { mark: 'band'; label: string }
  | { mark: 'edge'; channel: DiagramEdgeChannel; label: string };

export type DiagramGeometry = {
  id: string;
  kind: DiagramKind;
  direction: DiagramDirection;
  bounds: { width: number; height: number };
  groups: DiagramGroup[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  stops: DiagramStop[];
  text: {
    alt: string;
    caption?: string;
    legend?: DiagramLegendEntry[];
    structure: string[];
  };
};

/* One drawing has one or more compiled readings: the authored orientation and
   any perpendicular geometry that is structurally distinct. Readings are sorted
   narrowest first; a page never picks. The renderer paints the widest reading
   the slot can hold, or the narrowest in portrait. */
export type DiagramDrawing = {
  readings: readonly [DiagramGeometry, ...DiagramGeometry[]];
};

export type DiagramOptions = {
  root?: string;
  specDir: string;
  outDir: string;
};
