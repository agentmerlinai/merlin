/* The browser-safe illustration contract. Illustrations own an expressive
   grammar: hero/support/artifact/accent figures, art-only tones, and layered
   composition layouts. They share only lower primitives (tokens, graphics
   geometry, Shape, Connector, WavyArrow, Icon, typography, and ArtScene). */

export type IllustrationTermDoc = {
  readonly label: string;
  readonly summary: string;
};

export type IllustrationFigureSlot = 'icon' | 'title' | 'meta' | 'badge' | 'action' | 'checks';

/* A figure is active in the scene or retired by it. Retired paints a drawn
   strike and a quiet contour; it never encodes meaning by colour alone. */
export type IllustrationState = 'active' | 'next' | 'retired';
export const ILLUSTRATION_STATES: readonly IllustrationState[] = Object.freeze(['active', 'next', 'retired']);

/* The visual weight a figure carries on the track. Templates declare their
   kind, so a specimen page can be the focal hero without becoming a new kind. */
export type IllustrationFigureKind = 'hero' | 'support' | 'artifact' | 'accent';

export type IllustrationFigureDoc = IllustrationTermDoc & {
  /** How the figure reads in the scene: one focal hero, supporting cast,
   * compact artifacts, and small accents. */
  readonly kind: IllustrationFigureKind;
  readonly slots: readonly IllustrationFigureSlot[];
};

/* A closed figure catalog. A spec names a figure kind and supplies content
   slots; the illustration layer owns the silhouette, scale, and paint. */
export const ILLUSTRATION_FIGURES = Object.freeze({
  hero: Object.freeze({
    kind: 'hero',
    label: 'Hero',
    summary: 'The one focal subject: the largest figure with the strongest ink.',
    slots: Object.freeze(['icon', 'title', 'meta', 'badge'] as const),
  }),
  support: Object.freeze({
    kind: 'support',
    label: 'Support',
    summary: 'A supporting figure beside or behind the focal subject.',
    slots: Object.freeze(['icon', 'title', 'meta', 'badge'] as const),
  }),
  artifact: Object.freeze({
    kind: 'artifact',
    label: 'Artifact',
    summary: 'A compact object, record, or state that crosses the scene.',
    slots: Object.freeze(['icon', 'title', 'meta'] as const),
  }),
  accent: Object.freeze({
    kind: 'accent',
    label: 'Accent',
    summary: 'A small marker or tag that annotates the scene.',
    slots: Object.freeze(['icon', 'title'] as const),
  }),
  page: Object.freeze({
    kind: 'hero',
    label: 'Page',
    summary: 'A rendered page specimen: title, copy, one action, and a verified check list.',
    slots: Object.freeze(['icon', 'title', 'meta', 'badge', 'action', 'checks'] as const),
  }),
  draft: Object.freeze({
    kind: 'artifact',
    label: 'Draft',
    summary: 'A drawn sheet with skeleton lines; retires under a bypass.',
    slots: Object.freeze(['icon', 'title', 'meta', 'badge'] as const),
  }),
} satisfies Record<string, IllustrationFigureDoc>);

export type IllustrationFigureId = keyof typeof ILLUSTRATION_FIGURES;
export const ILLUSTRATION_FIGURE_IDS = Object.keys(ILLUSTRATION_FIGURES) as IllustrationFigureId[];

/* Art-only tones. Diagrams own semantic roles and a derived key; an
   illustration owns a restrained paint set of ink, wash, and one accent. */
export const ILLUSTRATION_TONES = Object.freeze({
  primary: Object.freeze({
    label: 'Primary',
    summary: 'The hero wash reads the primary art wash token.',
  }),
  accent: Object.freeze({
    label: 'Accent',
    summary: 'The bright supporting wash reads the accent art wash token.',
  }),
  tertiary: Object.freeze({
    label: 'Tertiary',
    summary: 'A quiet supporting wash reads the tertiary art wash token.',
  }),
  contrast: Object.freeze({
    label: 'Contrast',
    summary: 'A neutral ink-outlined figure that carries state or a record.',
  }),
} satisfies Record<string, IllustrationTermDoc>);

export type IllustrationTone = keyof typeof ILLUSTRATION_TONES;
export const ILLUSTRATION_TONE_IDS = Object.keys(ILLUSTRATION_TONES) as IllustrationTone[];

export type IllustrationLayout = 'focus' | 'flow' | 'orbit' | 'layered' | 'story' | 'timeline';
export const ILLUSTRATION_LAYOUTS: readonly IllustrationLayout[] = Object.freeze(['focus', 'flow', 'orbit', 'layered', 'story', 'timeline']);

export const ILLUSTRATION_LINK_KINDS = Object.freeze(['path', 'wave', 'curly', 'bypass'] as const);
export type IllustrationLinkKind = (typeof ILLUSTRATION_LINK_KINDS)[number];

/* Link tones select a single system ink by meaning, never brightness. */
export const ILLUSTRATION_LINK_TONES = Object.freeze(['ink', 'primary', 'accent'] as const);
export type IllustrationLinkTone = (typeof ILLUSTRATION_LINK_TONES)[number];

/* Timeline marks are composition annotations, not figure templates. They own
   time and direction so dates stop hiding inside card badges. */
export const ILLUSTRATION_TIMELINE_MARKS = Object.freeze({
  epoch: Object.freeze({
    label: 'Epoch',
    summary: 'A labeled phase band spanning a consecutive figure range.',
  }),
  milestone: Object.freeze({
    label: 'Milestone',
    summary: 'A dated node on the axis anchored to one figure.',
  }),
  threshold: Object.freeze({
    label: 'Threshold',
    summary: 'A boundary gate between two figures where the built rail becomes next.',
  }),
  horizon: Object.freeze({
    label: 'Horizon',
    summary: 'An open terminal rail after the last figure: the next thing has not become a card yet.',
  }),
} satisfies Record<string, IllustrationTermDoc>);

export type IllustrationTimelineMarkKind = keyof typeof ILLUSTRATION_TIMELINE_MARKS;
export const ILLUSTRATION_TIMELINE_MARK_IDS = Object.keys(ILLUSTRATION_TIMELINE_MARKS) as IllustrationTimelineMarkKind[];

/* Decorative details are a closed semantic vocabulary. Every visible detail
   declares one role and one owner; shapes never carry two meanings across
   layouts, and free-floating ornament is not part of the grammar. */
export const ILLUSTRATION_DETAILS = Object.freeze({
  contour: Object.freeze({
    label: 'Contour',
    summary: 'Template silhouette that declares figure kind and fidelity.',
    owner: 'body',
  }),
  wash: Object.freeze({
    label: 'Wash',
    summary: 'Emphasis layer: hero halo or support grounding wash.',
    owner: 'figure',
  }),
  'focus-ring': Object.freeze({
    label: 'Focus ring',
    summary: 'Focal boundary around the one hero: solid active, dashed provisional.',
    owner: 'hero',
  }),
  badge: Object.freeze({
    label: 'Badge',
    summary: 'Classification or tier label; never a time label when a milestone owns the date.',
    owner: 'badge',
  }),
  'state-dot': Object.freeze({
    label: 'State dot',
    summary: 'Status indicator inside a badge: solid active, hollow provisional.',
    owner: 'badge',
  }),
  placeholder: Object.freeze({
    label: 'Placeholder',
    summary: 'Unbuilt skeleton lines in a draft template.',
    owner: 'draft',
  }),
  proof: Object.freeze({
    label: 'Proof',
    summary: 'Verified check list in the page template.',
    owner: 'page',
  }),
  path: Object.freeze({
    label: 'Path',
    summary: 'Deterministic handoff with direction and optional payload.',
    owner: 'link',
  }),
  wave: Object.freeze({
    label: 'Wave',
    summary: 'Generative or soft handoff with direction and optional payload.',
    owner: 'link',
  }),
  curly: Object.freeze({
    label: 'Curly',
    summary: 'A smooth curly handoff that crosses a boundary on a rounded path.',
    owner: 'link',
  }),
  bypass: Object.freeze({
    label: 'Bypass',
    summary: 'Direct roof-lane route that skips retired figures.',
    owner: 'bypass',
  }),
  milestone: Object.freeze({
    label: 'Milestone',
    summary: 'Circle node for a concrete dated point on the timeline axis.',
    owner: 'milestone',
  }),
  threshold: Object.freeze({
    label: 'Threshold',
    summary: 'Gate bar at the boundary where the built rail becomes future rail.',
    owner: 'threshold',
  }),
  horizon: Object.freeze({
    label: 'Horizon',
    summary: 'Open arrow and diamond after the last figure: the next thing is not a card yet.',
    owner: 'horizon',
  }),
  epoch: Object.freeze({
    label: 'Epoch',
    summary: 'Band grouping a named span of figures.',
    owner: 'epoch',
  }),
  rail: Object.freeze({
    label: 'Rail',
    summary: 'Built axis or base rail that anchors figures.',
    owner: 'axis',
  }),
  'future-rail': Object.freeze({
    label: 'Future rail',
    summary: 'Dashed open portion after the threshold, next figure, or horizon.',
    owner: 'future-axis',
  }),
} satisfies Record<string, IllustrationTermDoc & { readonly owner: string }>);

export type IllustrationDetailRole = keyof typeof ILLUSTRATION_DETAILS;
export const ILLUSTRATION_DETAIL_IDS = Object.keys(ILLUSTRATION_DETAILS) as IllustrationDetailRole[];

export const ILLUSTRATION_LIMITS = Object.freeze({
  maxFigures: 24,
  maxLinks: 24,
  maxMarks: 12,
  maxLabelLength: 64,
  maxChecks: 4,
});

export type IllustrationFigureSpec = {
  id: string;
  figure: IllustrationFigureId;
  title: string;
  meta?: string;
  icon?: string;
  badge?: string;
  action?: string;
  checks?: string[];
  tone?: IllustrationTone;
  state?: IllustrationState;
};

export type IllustrationLinkSpec = {
  id?: string;
  from: string;
  to: string;
  kind?: IllustrationLinkKind;
  tone?: IllustrationLinkTone;
  label?: string;
  /** Optional handoff or rule shown under the link label. */
  detail?: string;
  state?: IllustrationState;
};

type IllustrationTimelineMarkBase = {
  id: string;
  label: string;
  detail?: string;
  tone?: IllustrationTone;
};

export type IllustrationTimelineMarkSpec =
  | (IllustrationTimelineMarkBase & { kind: 'epoch'; from: string; to: string })
  | (IllustrationTimelineMarkBase & { kind: 'milestone'; figure: string })
  | (IllustrationTimelineMarkBase & { kind: 'threshold'; before: string; after: string })
  | (IllustrationTimelineMarkBase & { kind: 'horizon'; after: string });

export type IllustrationSpec = {
  id: string;
  layout: IllustrationLayout;
  alt: string;
  caption?: string;
  figures: IllustrationFigureSpec[];
  links?: IllustrationLinkSpec[];
  marks?: IllustrationTimelineMarkSpec[];
};

/* Compiled output. The compiler resolves defaults and validates one focal
   hero and paint-ready adjacent links. A trailing artifact with no outgoing
   link anchors the scene as a base rail. There is no derived key. */
export type IllustrationFigure = IllustrationFigureSpec & {
  kind: IllustrationFigureDoc['kind'];
  tone: IllustrationTone;
  state: IllustrationState;
};

export type IllustrationLink = IllustrationLinkSpec &
  Required<Pick<IllustrationLinkSpec, 'id' | 'kind' | 'tone'>> & { state: IllustrationState };

export type IllustrationTimelineMark = IllustrationTimelineMarkSpec & { tone: IllustrationTone };

export type IllustrationDrawing = {
  id: string;
  layout: IllustrationLayout;
  alt: string;
  caption?: string;
  figures: IllustrationFigure[];
  links: IllustrationLink[];
  marks: IllustrationTimelineMark[];
};

export const ILLUSTRATION_VOCABULARIES = Object.freeze({
  figure: ILLUSTRATION_FIGURE_IDS,
  tone: ILLUSTRATION_TONE_IDS,
  layout: ILLUSTRATION_LAYOUTS,
  link: ILLUSTRATION_LINK_KINDS,
  state: ILLUSTRATION_STATES,
  mark: ILLUSTRATION_TIMELINE_MARK_IDS,
  detail: ILLUSTRATION_DETAIL_IDS,
});
