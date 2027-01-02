/* Design rules that bind more than one file. This module is the only home for
   a rule's statement and its bound. Three consumers read it: the generated
   `design-system.json` `rules` block, the reference page, and the page tests.
   Every other file names a rule id and never restates it. */

import { ICON_CANVAS, ICON_OPTICAL_KEYLINE, ICON_ROLES, ICON_ROLE_NAMES } from './kits.ts';

export type SpacingRole = {
  role: string;
  property: string;
  tokens: string;
};

export type DesignRule = {
  statement: string;
  bound?: string;
  roles?: SpacingRole[];
  floor?: number;
  /* The live gate that fails when the rule breaks: a test name in
     `tests/e2e/pages-*.test.ts` or a stylelint rule id in `.stylelintrc.mjs`.
     `review` marks a rule no mechanical gate can decide. */
  gate: string | string[];
};

/* The property picks the role; the role picks the token family; only the step
   remains a choice. That keeps `gap` from borrowing an inset by accident. */
export const DESIGN_RULES = {
  'spacing.roles': {
    gate: 'merlin/page-spacing',
    statement:
      'The property picks the role. Padding is inset. A gap between siblings on one line is inline. A gap between stacked blocks is stack. A seam is the air either side of a band line: the frame gap and the following band\'s leading inset read one seam step, so the line is centred.',
    roles: [
      { role: 'inset', property: 'padding', tokens: '--space-inset-*' },
      { role: 'inline', property: 'gap on one line', tokens: '--space-inline-*' },
      { role: 'stack', property: 'gap between blocks', tokens: '--space-stack-*' },
      { role: 'seam', property: 'air either side of a band line', tokens: '--space-seam-*' },
    ],
  },
  'spacing.proximity': {
    gate: 'review',
    statement:
      'A gap between two roles clears the floor multiple of the tighter inset. If no step clears it, the roles take separate lines.',
    floor: 2,
    bound: 'At least 2× the tighter inset.',
  },
  /* The proximity rule grades gaps by CSS property, so it cannot see the
     distance between a control and the panel it opens. This rule names that
     relation: the control belongs to the panel, never to a column. */
  'disclosure.anchor': {
    gate: 'review',
    statement:
      'A disclosure control belongs to the panel it opens. It sits at the panel\'s first line, on the panel\'s left edge, and the panel follows it immediately. A control in a distant cell is not a disclosure.',
    bound: 'Same left edge; one line between the control and the panel.',
  },
  /* The page grid owns placement; headings, band objects, and page content
     fill the slot. A surface may opt a reading block into the one reading cap
     on the measure axis, never a grid span, and a page sheet never writes a
     `ch` width. A boxed tile group fills the band. A text-bearing band group
     subdivides the band into measured columns; one record never stretches
     across an unmeasured band. */
  'composition.frame': {
    gate: ['geometry: one wrap, one grid, and one measure on the frame routes', 'merlin/composition-law'],
    statement:
      'One page grid owns the tracks. A frame places slots by column span; a nested frame inherits tracks by subgrid and never opens a second column grid. Headings, band objects, and page content fill their slot. A surface may opt a lead, prose block, or list into the one `reading` cap on the measure axis in `ch`, applied on the element that paints the text; no span carries a text width. A component fills its slot; band objects fill the section. A text-bearing band group subdivides the band into measured columns; one record never stretches across an unmeasured band.',
    bound: 'One .wrap; gap is --grid-gap; no grid-template-columns in a page sheet or layout role; nested frame tracks are subgrid; opted-in reading text shares --measure-reading; a paired field ledger column stays within its column.',
  },
  /* A figure's copy belongs to the figure it explains. One inset owner on
     the frame pads the drawing and the copy column to the same content edge,
     so a sibling note cannot drift off the composition. */
  'composition.figure-copy': {
    gate: 'law: every figure copy stays in its scene content box',
    statement:
      'Copy attached to a figure stays inside the figure content box. Legend, footer, and caption never outdent past the drawing edge; a copy column that fills the drawing measure starts on the content edge.',
    bound:
      'Every visible [data-art-copy] slot stays within its [data-art] content box horizontally (canvas rect + border + computed padding, ±1px) at every route and guarded viewport; a full-measure copy column shares the content edge.',
  },
  /* A fluid role is a bounded curve, not a viewport-sized font or an
     unbounded vw value. The rem term keeps browser zoom and user font size
     authoritative; the endpoints keep the ladder legible at both ends. */
  'layout.fluid': {
    gate: 'layout: fluid scales are bounded and zoom-safe',
    statement:
      'A fluid length is bounded between two declared endpoints and keeps a rem term. Viewport rungs come from the layout axis; a component responds to its own container measure.',
    bound: 'clamp(min, rem + vw, max); min < max; component queries use container units; window rungs come from generated layout utilities.',
  },
  'composition.stack': {
    gate: 'layouts: a stack rung is a declared breakpoint key',
    statement:
      'A composition stacks at a declared breakpoint key. The generated sheet owns the length and the child span.',
    bound: 'stackBelow and the stack utility name a --breakpoint-* key.',
  },
  /* Two spacing models coexist. A gap container owns inter-item space and its
     items carry no block margins. A collapse container owns block rhythm; its
     child margins collapse and `flow-root` contains the first and last. */
  'composition.spacing-model': {
    gate: [
      'rhythm: model, clearance, boundary, and the model seam',
      'merlin/spacing-model',
    ],
    statement:
      'A layout declares gap or collapse. Gap spaces items with gap; items carry no block margins. Collapse spaces items with block margins that collapse; flow-root contains them and it declares no gap.',
    bound: 'Gap: display flex or grid, gap reads a stack or grid role, item block margins = 0. Collapse: display flow-root, no gap, adjacent gap = collapsed margins.',
  },
  /* The frame clears the chrome once. A header inside it starts at its
     content, so the two owners cannot add their clearance together. */
  'composition.clearance': {
    gate: 'rhythm: model, clearance, boundary, and the model seam',
    statement:
      'A frame owns the clearance above its content. A header inside it starts at its content; it does not clear the chrome again.',
    bound: 'A frame-owned header has no block-start padding; the frame row gap is the only space above it.',
  },
  /* A frame spaces by relationship, not by one blanket gap. Two bands share a
     seam because a line separates them; the trail and the page content share
     a stack step because no line does. */
  'composition.spacing-relationship': {
    gate: ['rhythm: model, clearance, boundary, and the model seam', 'leading: shell trail meets page content at a stack step'],
    statement:
      'A frame spaces its slots by relationship. Slots separated by a band line read the seam step; slots with no line between them read a stack step. One blanket gap across different relationships is a defect.',
    bound:
      'DocumentFrame trail-to-flow gap = --space-trail-gap and the flow band gap = --space-seam-lg; a gap before a child with a leading border reads the seam. The rendered trail ink sits at its box edge (±2px); a header adds no leading inset.',
  },
  /* Overlap is declared, not discovered in review. A box names a role; the
     role table owns paint order and the permitted intersections. A raw z-index
     or a fixed page element is a second, invisible layout. */
  'overlap.role': {
    gate: ['law: roles do not overlap an undeclared role', 'merlin/layer-token'],
    statement:
      'A layout slot and a component name a layer role. The role table owns paint order and the allowed intersections; a page may not invent a position or a z-index.',
    bound:
      'art < flow < chrome < floating < transient. Same role is denied; floating may intersect flow only; chrome never intersects flow at rest; transient is top layer.',
  },
  /* A grid cell is a promise about the painted box, not only about the box the
     grid measured. Text and a wide child can leave a zero-width track while
     the track itself stays inside its column. */
  'layout.containment': {
    gate: 'law: roles do not overlap an undeclared role',
    statement:
      'A flow slot contains its painted descendants. A child may not leave the slot its layout allocated.',
    bound:
      'The union of the slot box and its in-flow, unclipped descendants stays inside the slot box (±1px). Positioned overlays and clipped scrollports are excluded.',
  },
  /* A diagram inspector is a reading rail, not a clipped postcard. The rail
     gives its note-voice copy the reading measure, and a docked panel that
     fits its viewport keeps the whole explanation visible without a trapped
     scroll. */
  'layout.reading-measure': {
    gate: [
      'law: every route holds the type, panel, and chrome law at every viewport',
    ],
    statement:
      'Text keeps a legible measure inside the box its layout gives it. A diagram inspector body uses the note voice and shares the reading measure; its rail is a bounded support pane beside a primary drawing, never a clipped postcard or an unbounded track.',
    bound:
      'A visible inspector body keeps at least 30ch of line length; beside the drawing the rail is no wider than the drawing, stays between the 30ch floor and min(--measure-reading, drawing measure), and the pair is capped and centred; a sticky inspector has scrollHeight <= clientHeight + 1px at every guarded viewport.',
  },
  /* A fixed head may pass over the page; it may not pass over the thing the
     reader is operating. The platform reserve is the contract. */
  'chrome.focus': {
    gate: 'law: roles do not overlap an undeclared role',
    statement:
      'A sticky or fixed head never hides a focused target. The scroll container reserves the head height before the browser scrolls a target into view.',
    bound:
      'scroll-padding-top >= the rendered head height on every route; focus and anchor targets land below the head.',
  },
  /* A floating action is allowed to cover content only inside the air the shell
     reserved for it. Without the reserve, the cover is an accident. */
  'floating.inset': {
    gate: 'law: roles do not overlap an undeclared role',
    statement:
      'A floating box keeps its declared inset from every viewport edge and never covers another target at rest. The content region reserves the same inset.',
    bound:
      'The box fits inside the viewport minus the inset; the shell pads or scroll-pads the content by the inset.',
  },
  /* A visual unit shows at most two painted surfaces: the outer frame and one
     inner artifact. A third border or a lifted panel inside a frame reads as a
     picture inside a picture and hides which box is the unit. */
  'composition.surface': {
    gate: [
      'law: every route holds the type, panel, and chrome law at every viewport',
      'surface: the kit guard throws on a nested painted surface',
      'merlin/surface-stack',
    ],
    statement:
      'A visual unit paints at most two surfaces. The card is the outer frame; the content inside it is the only inner frame. Hierarchy below that comes from fill step, type, and space — never a new border, radius, or shadow.',
    bound:
      'Painted surface depth <= 2; panel paints only at depth 1; a role never repeats inside itself; a page sheet copies no surface role class and paints no box-shadow.',
  },
  /* A painted frame keeps its content inside its perimeter. Zero clearance is
     not a spacing choice; a shared edge is declared by surface="none" or a
     seam. The probe reads painted border and outline edges, not a selector. */
  'composition.inset': {
    gate: [
      'law: every route holds the type, panel, and chrome law at every viewport',
    ],
    statement:
      'A painted frame keeps its rendered content clear of its painted perimeter. An edge-sharing child declares `surface="none"`; a seam belongs to the frame.',
    bound:
      'Visible text, media, and chart marks clear every painted border and outline edge (>0px, ±1px tolerance) inside any frame on every route and guarded viewport.',
  },
  /* A boundary belongs to the painted edge, not to the box that declares it.
     The row-gap case is the visible one; a child that reaches its
     container's edge is the same defect seen from inside. */
  'composition.boundary': {
    gate: ['law: one physical edge paints one line', 'law: every route holds the type, panel, and chrome law at every viewport', 'merlin/perimeter'],
    statement:
      'One boundary paints one line. A band paints its leading edge; the following band does not paint the same edge. A child that fills or overflows its container adds no stroke to an edge the container already paints.',
    bound:
      'Adjacent bands paint one edge: when two stacked bands touch, the following band paints no stroke on the shared edge. A descendant that reaches its container\'s inner border edge on all four sides (±0.5px) paints none of the container\'s sides.',
  },
  /* The air around a line has one value. The line belongs to the following
     band, so the air above it is the frame's seam gap and the air below it is
     that band's leading inset. Two owners, one step: a band never adds
     trailing air of its own, or the line drifts off centre. */
  'composition.seam': {
    gate: 'seam: one token, equal air on both sides',
    statement:
      'A seam is one token. The air above a band line is the frame gap; the air below it is the band\'s leading inset; both read the seam step. A band adds no trailing air.',
    bound: 'Air above the line = the band\'s leading inset = --space-seam-*; the band\'s trailing inset = 0.',
  },
  /* Motion is data, but data alone never demanded use: the kit shipped an
     instant disclosure and the page copied it. This rule makes the reveal part
     of the contract. A native disclosure keeps the platform's own toggle. */
  'motion.reveal': {
    gate: 'review',
    statement:
      'A scripted reveal transitions with the motion axis and stops under reduced motion. A display flip with no transition is a motion bug. A native disclosure keeps the platform\'s toggle.',
    bound: '--motion-fast or --motion-base, --ease-standard or --ease-entrance; reduced motion snaps.',
  },
  /* A pose is not a motion. Two poses can each be right while the trip between
     them paints some properties instantly: the reader sees a line, a fill, or
     an ink land before the thing it describes. The bound makes the gap
     mechanical: name the property in the resting rule's transition, or
     declare it instant in the motion axis. */
  'motion.delta': {
    gate: 'motion: every state delta rides the timeline',
    statement:
      'A state change paints one delta on one timeline. A state selector changes what its resting rule transitions, and nothing else. A property that changes without a transition is a snap the reader sees.',
    bound:
      'Every property a state rule changes sits in its resting rule\'s transition list, or in `motion.instant`. `all` is not a transition list.',
  },
  /* A representation change is not a move. A box that keeps its content may
     morph its geometry; text lands or crosses; neither may scale. The morph
     ends on the measured home box, so the settle hands over one picture. */
  'motion.morph': {
    gate: 'review',
    statement:
      'A box that keeps its content morphs; text lands or crosses. No scale on text. One clock; the fragment stays in its clip; the last frame is the home box, or opacity 0 before the home paints. Reduced motion snaps.',
    bound:
      'A morph animates left/top/width/height to the measured home box and holds no text; a dissolve holds its peak slot and fades before the home paints; no keyframe contains scale on a text part.',
  },
  /* The ink rule binds the engine, the kit, and every page: the class table
     and the one gate both read it. It is stated here because a new sheet and a
     new component must answer the same question. */
  'color.ink-roles': {
    gate: [
      'ink: every sheet paints text with an ink token',
      'ink: a role fill reads only the ink the engine pairs with it',
    ],
    statement:
      'Every foreground mark comes from an ink or illustration role. `color`, `fill`, `stroke`, `border-color`, and `--_color` in art and mark selectors resolve to `--text-*`, `--on-*`, `--code-*`, `--color-<role>-fg`, or `--brand-*` / `--art-*`. A role fill carries only its paired ink. A fill fills, a surface backs, a line draws; none is a mark. A local `--art-ink` resolves to ink or illustration, never a fill.',
    bound:
      'Every shipped sheet: `color`, `fill`, `stroke`, `border-color`, and `--_color` in art/contrast-mark scopes resolve to ink or illustration, including inside `color-mix`; so does a local `--art-ink`. A role fill reads only its paired ink. A non-ink token fails except a named carve-out (knockout glyph, art carrier).',
  },
  /* The weight axis is a composition, not a value: a tile is read against the
     surface behind it. A legal pair of tokens can still collapse, so the pair
     is declared and measured. Containers own no role carrier. */
  'weight.emphasis': {
    gate: 'weight: a band is a container and a quiet fill clears it',
    statement:
      'Weight is a composition. Every node is a raised panel and wears the same panel elevation; a strong node paints the role container with a role edge, a quiet node paints the role quiet fill with a decorative edge. A container never wears a role fill, a role edge, or elevation. A boundary passes when at least one carrier is perceivable: the fill step against the band, a 3:1 edge, or the panel cast.',
    bound:
      'Every tile resolves to the panel role and its elevation. Quiet fill vs band >= 0.02 OKLab. A loud edge and a dashed quiet edge hold 3:1 on their fill. A band stroke is the neutral outline.',
  },
  /* A perimeter is a role, not a raw token picked at the call site. The two
     functional roles keep WCAG 1.4.11 meaningful; the decorative one may sit
     below it only when a fill or shadow carries the boundary. */
  'edge.roles': {
    gate: [
      'weight: a band is a container and a quiet fill clears it',
      'contrast: the default theme holds the text and non-text contrast floors',
    ],
    statement:
      'A boundary resolves to one edge role: divider (decorative), outline (functional, 3:1), or role edge (the channel carrier). A container reads divider or outline; a node may read a role edge. A decorative edge is legal only when another carrier keeps the boundary visible.',
    bound:
      'A functional edge holds 3:1 against its own fill. A container edge never resolves to a role fill or role edge.',
  },
  /* The collapse is a box that must reach zero. Padding sits outside the content
     box, so a clipped zero-height track still keeps its padding as a gap; the
     inset belongs to the child inside the track. */
  'spacing.collapse': {
    gate: 'motion: the box a track clips owns no block inset',
    statement:
      'A box a track clips owns no block inset. The track collapses to zero; the inset belongs to the child inside it.',
    bound: 'No block padding, border, or margin on the clipping box; its closed outer size is zero.',
  },

  /* One surface, one box. A pseudo can decorate; it cannot hold the label it
     describes, so a painted pseudo forces the content into a second box and
     every relation between the two becomes a hand-tuned number. */
  'shape.surface': {
    gate: ['law: a surface is one box that centres its own content', 'merlin/surface-role'],
    statement:
      'A painted surface is an element that holds its own content. A surface centres its content on the box that paints, never on a target or a sibling box.',
    bound: 'No painted pseudo-element box. Content centre = surface centre ±0.5px.',
  },
  /* The pill's two numbers are one relation. A radius of half the height and
     an inline pad smaller than that radius puts the cap over the label; a pad
     derived from the radius cannot drift from it. */
  'shape.chip': {
    gate: 'law: a surface is one box that centres its own content',
    statement:
      'A chip is one box. Its block pad is air, its hairline sits outside that pad, its inline pad clears the cap radius, and its icon centres on the caption line.',
    bound: 'Inline pad + hairline >= min(radius-full, height/2). Ink air symmetric ±1px. Icon centre = cap centre ±1px.',
  },
  /* A heading icon is a prefix of the first line, not an ornament centred on
     the whole heading block. The glyph scales with the title role, so a wrap
     never drops it between lines or shrinks it to a bullet. */
  'heading.prefix': {
    gate: [
      'law: every route holds the type, panel, and chrome law at every viewport',
    ],
    statement:
      'A decorative icon prefixes the first title line and scales with the title role. Its normalized canvas is sized from cap height, so every kit keeps its optical size and a wrap never drops the icon between lines.',
    bound:
      `Icon box is ${(ICON_OPTICAL_KEYLINE / ICON_CANVAS.activeFraction).toFixed(2)}× the heading cap height; painted glyph height matches its kit metric; glyph centre sits inside the first line box ±1.5px.`,
  },
  /* Weight is a rendering role, not a glyph property. The placing layer owns
     the role; the glyph keeps one art set. */
  'icon.roles': {
    gate: 'icons: roles resolve one fill token and one scope rule',
    statement:
      'An icon role picks the weight. Chrome glyphs label controls, badges, navigation, and diagram nodes and read regular; art glyphs belong to an illustration, an art scene, or a focal plate and read duotone. A page names a glyph, never a weight: the placing layer declares the role scope and one art set carries the fill layer the role turns on.',
    bound:
      `Roles: ${ICON_ROLE_NAMES.join(', ')}. Chrome fill ${ICON_ROLES.chrome.fill}, art fill ${ICON_ROLES.art.fill}; art glyphs render at or above ${ICON_ROLES.art.minSize}px. One fill path per glyph, controlled by --icon-fill-opacity.`,
  },
  /* A state the DOM exposes must exist in paint. A hover rule copied onto
     `[aria-expanded]` is a state the reader cannot see; an attribute with no
     rule is worse. The gate reads the rendered surface, not the selector list. */
  'state.surface': {
    gate: 'law: every exposed state paints a distinct surface',
    statement:
      'Every state the DOM exposes paints a distinct surface. An attribute without a distinct visual is a silent state.',
    bound:
      'The surface owner\'s computed style differs pairwise between the off and on poses; an icon-only delta does not count.',
  },
  /* A drawn node is a fixed box. A label can fit the spec and still leave the
     box after wrapping; the overlap law skips art, so this needs its own
     reading of the painted text. */
  'diagram.text-fits': {
    gate: 'law: every route holds the type, panel, and chrome law at every viewport',
    statement:
      'A diagram node holds its own text. A title and meta line stay single-line, and every title, meta line, or item sits inside the node content box the layout gave it.',
    bound: 'Title and meta paint on one line; painted text sits inside the node content box ±1px at every guarded viewport.',
  },
  /* A diagram is compiled on its own lattice. The page owns the slot; the
     compiler owns coordinates and readings; the renderer never magnifies. */
  'diagram.grid': {
    gate: ['diagram: geometry reads the declared lattice', 'law: every route holds the type, panel, and chrome law at every viewport'],
    statement:
      'A diagram is a compiled drawing on the diagram lattice, not page layout. A spec names topology, labels, and rungs; the compiler owns coordinates and fitted readings; the renderer paints the compiled bounds at the diagram unit and never magnifies.',
    bound:
      'Every node, group, stop, and label sits inside the compiled bounds. Readings keep distinct width thresholds; the narrowest fits the smallest supported slot, no reading exceeds the reachable width, and a foldable band chain yields a reachable folded reading. Boxes use declared rungs and paddings; gaps, ports, routes, and clearances read the grid constants. The painted canvas equals bounds × --graphics-unit. Text fits its node.',
  },
  /* A chart is readable when its marks separate and its encoding survives a
     greyscale print or color-vision deficiency. The palette and geometry come
     from the same graphics source as diagrams and illustrations. */
  'chart.marks': {
    gate: [
      'chart: the series registry is closed and every series has a non-color channel',
      'chart: the default theme holds chart mode values',
      'chart: the categorical palette is dedicated and pairwise separated',
      'graphics: diagrams, charts, and legends share one geometry and role source',
    ],
    statement:
      'A chart reads one closed series registry and one dedicated categorical palette: seven chromatic inks anchored to the brand hue clear of the resolved status windows, plus one neutral ink. Series never alias UI role or text inks. Every series holds 3:1 against the chart surface, every pair clears the chart separation floor, and every series carries a pattern, marker, and line channel. Separators use the chart surface token and connectors use --chart-connector. Chart, diagram, and illustration geometry derive from one graphics source.',
    bound:
      'Series 1..8 resolve from the chart solver in both modes; each series holds 3:1 against --surface-2, every pair clears 0.04 OKLab ΔE, and every series has a unique pattern, marker, and line style. --chart-connector holds 3:1 against --surface-2. A separator uses --chart-separator. Shapes, connectors, and charts read --graphics-* tokens; no raw dash literal survives.',
  },
  'chart.encoding': {
    gate: 'chart: the series legend is real text and pattern swatches are decorative',
    statement:
      'A chart never encodes meaning by color alone. Marks carry a pattern or marker. Meaning reads from a real-text legend, or from direct in-situ labels paired with an accessible name or footer that enumerates the same values, and the figure names the values it plots.',
    bound:
      'Every chart mark carries a pattern overlay and maps through the series registry. A chart passes its series list to the accessible legend, or labels every mark directly in situ and enumerates the same values in its accessible name or footer. No chart paints an aria-hidden legend recipe; the 3:1 series floor in chart.marks still holds.',
  },
  /* A chart is lawful when its encoding is right, but a tick can still paint
     past the plot it labels. This law binds the painted geometry the static
     chart rules cannot see; the probe reads boxes, declared domain values,
     and computed styles, never the inline styles of the code under test. */
  'chart.geometry': {
    gate: [
      'law: every chart keeps its geometry',
      'chart: the series registry is closed and every series has a non-color channel',
      'chart-scale: signed bar extents anchor at zero and keep minimum marks',
    ],
    statement:
      'A chart plot fills its slot at --graphics-chart-plot-block on one scale. Ticks sit flush and even, never overlapping; gridlines share the scale. Categories centre on marks. A signed column chart anchors every column on the zero axis: positive values grow up, negative values grow down below the zero axis, and a zero delta paints a thin tick on the zero line. Labels stay in bounds, attached, and clear; rising labels sit above their column and falling labels sit below it. Thin non-zero bands keep a thin corner and visible fill; non-tick marks share one ring. Copy stays in the canvas content box.',
    bound:
      'Reads chart plot/orientation/domain-min/domain-max, ticks, gridlines, marks, band from/to, fills, categories, value labels. Scale/centres ±1px; overlap >0.5px fails; label gap --graphics-gap-tight..--graphics-chart-label-band; marks in plot/track; a positive column bottom sits on the zero axis and covers its value (min-mark expansion outward), a negative column top sits on the zero axis and reaches its value, a zero tick is thinner than --graphics-chart-min-mark, centred on the axis at column width; thin bands radius<=h/4+0.5px, fill>=min(pitch,h/2)-0.5px; one ring; copy in canvas box ±1px.',
  },
  /* Art owns its internal composition, so the page overlap law skips it. That
     exemption is not lawless: every marked content part stays inside the scene
     canvas and clear of every marked focal occluder, in still and moving poses. */
  'art.scene': {
    gate: 'law: every art scene keeps its parts inside and clear',
    statement:
      'A drawn scene is a bounded figure. Illustrations compose shared kit primitives and compiled figure templates rather than page-owned art recipes. A declared part stays inside the scene and clear of every declared occluder, at rest, under reduced motion, and through its motion. Visible art marks use ink or illustration tokens and hold 3:1 against their backdrop.',
    bound:
      'Every [data-art-part] box stays inside its [data-art] scene box (±1px) and does not intersect any [data-art-occluder] box (>0.5px). Same checks hold at reduced motion and sampled animation phases, at every guarded viewport. The scene carries a non-empty accessible name. Visible art marks resolve to ink or illustration (never a fill) and hold 3:1 against backdrop.',
  },
  /* A visible control is not a reachable control. `pointer-events` inherits,
     and a top-layer popover keeps its DOM ancestors: a click-through strip can
     paint a menu above the page while every row passes the click through. */
  /* An illustration is a composition grid, not free-floating art. Every cell
     owns its lane; the page overlap law skips art, so this law checks the
     illustration's own parts, axis, grid, icons, links, and washes. */
  'illustration.composition': {
    gate: 'law: every illustration keeps its grid, lanes, and axis',
    statement:
      'An illustration composes figures, links, marks, badges, washes, and copy in one deterministic grid. Cells share lanes and one axis; icons follow the graphics unit; washes stay in their cell; content has no transform. Figure titles stay below page headings; link copy holds two lines. Bypass links own the roof lane with no stretched mark. Timeline marks own their lanes. Details declare one closed role and owner; no shape carries two meanings and no ornament exists.',
    bound:
      'Every part, link, mark, badge, wash, detail, bridge stays in its scene and cell. Cells never intersect (>0.5px). Flow bodies and link marks share one centreline (±0.6px); timeline milestones share the axis; bypass links own the roof lane. Badges clear bodies. Spacing fits 4u. Content has no transform. Text stays in its owner; titles keep hero > support > artifact below the page heading; link copy holds two lines. Icons meet minimums, fit medallions with 2u air, and centre. Link scales match boxes. Washes never stretch or cross cells. Details name a known owned role; no ornament; one hero ring.',
  },
  'interaction.reachable': {
    gate: 'law: every interactive target is reachable',
    statement:
      'A control is reachable only when the browser\'s hit test returns it in every state. A click-through layer opts in each interactive region it owns.',
    bound:
      'elementFromPoint at the surface centre and edge midpoints returns the control or a descendant, in rest and open states, at every guarded viewport. Tests drive real pointer input.',
  },
} satisfies Record<string, DesignRule>;
