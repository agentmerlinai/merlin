/* Diagram geometry is one scale: the unitless u. One u is one pixel at the
   default reading scale and follows the type scale, so a drawing keeps its
   proportions when the reader grows the text. ELK receives these numbers; the
   component sheets receive the same numbers through generated tokens. Density
   stays out of the drawing: the geometry follows the reading size, not the
   control spacing. A wider slot chooses a compiled layout, never magnification. */

import { GRAPHICS } from './graphics.ts';

export type DiagramNodeSize = 'sm' | 'md' | 'lg';

/* One wire gap. The handoff lane and the loop lane are one step apart, and the
   loop reserve is that step, so the outer lane mirrors the handoff lane. */
const EDGE_GAP = 10;

export const DIAGRAM = Object.freeze({
  /* The drawing unit. Body text is 1rem at the default type scale; dividing by
     16 makes one u one pixel there and lets every length follow the scale. */
  unit: GRAPHICS.unit,
  node: Object.freeze({
    sm: Object.freeze({ width: 144, height: 60 }),
    md: Object.freeze({ width: 184, height: 68 }),
    lg: Object.freeze({ width: 232, height: 80 }),
  }),
  /* A shape is a notation role, so its box follows the role rather than the
     rung rectangle: a diamond needs a square for its label, a closed shape
     needs equal axes to stay round, and a hexagon trades width for its two
     slanted ends. The rung still sets the reading size; the rule only
     reshapes that rung. */
  shape: Object.freeze({
    ellipse: Object.freeze({ axis: 'height' as const, scale: 1.5 }),
    diamond: Object.freeze({ axis: 'height' as const, scale: 1.7 }),
    hexagon: Object.freeze({ axis: 'width' as const, scale: 1.25 }),
  }),
  /* A node glyph is part of the drawing, not the control density: it grows
     with the reader's type scale like every other length. 20 u is the ceiling
     the md box holds beside a one-line title and a meta line. A contour narrows
     the interior the label box may occupy, so its glyph sits one step under the
     card's. */
  icon: 20,
  shapeIcon: 16,
  gap: Object.freeze({ layer: 40, node: 16, edgeNode: 12, edgeEdge: EDGE_GAP }),
  /* One connector marker owns its painted footprint and the air around it.
     The compiler uses the same numbers to space ports and clear routes. */
  connector: Object.freeze({ marker: 8, viewBox: 10, refX: 9, refY: 5, clearance: 4 }),
  /* A wavy edge is a flexible transfer. The wave stays inside the edge air:
     amplitude caps at 5u and shrinks on short runs; the wavelength sets cycles
     per segment; the taper flattens both ends so an arrowhead keeps its
     direction. */
  wave: Object.freeze({ amplitude: 5, wavelength: 36, amplitudeRatio: 0.14, taper: 0.16, samples: 12 }),
  group: Object.freeze({ pad: 16, label: 28, band: 60, labelOffset: 8, radius: 12 }),
  /* A stop drops from a node's foot to a caption. Derived, never declared. */
  stop: Object.freeze({ gap: 32, height: 20, arrow: 4 }),
  root: Object.freeze({ pad: 16 }),
  /* A raised tile casts downward. The frame reserves this inside its
     scrollport so the cast is never cropped at the drawing's bottom edge; the
     shadow is a fixed CSS cast, so the gutter is fixed too, not a drawing
     unit. */
  shadow: Object.freeze({ gutter: GRAPHICS.shadow.gutter }),
  /* Node internals. They are part of the drawing scale, not the page rhythm.
     The gap leaves room for an icon-led heading plus caption inside the sm box. */
  pad: Object.freeze({ node: 10, gap: 3 }),
  /* A self return tie turns on the node's open side. The offset leaves room
     for the loop and its arrowhead without touching the node box. */
  loop: Object.freeze({ offset: 24, height: 16 }),
  /* The derived key is page text under the drawing. Its marks repeat the role
     recipe at one compact size without borrowing control rhythm. */
  key: Object.freeze({ gap: 16, item: 8, markWidth: 16, markHeight: 12 }),
  /* A wrapped reading folds a linear flow into rows without changing node
     boxes or the type scale. ELK's aspect-ratio target chooses the row count;
     a wide target keeps two rows for six md cards. */
  /* Slot laws, derived from the layout axis: supported viewports start at
     768px; the smallest slot there is the document-main span at the lg
     breakpoint (wrap 812px, span 10/12 ≈ 637px at one unit ≈ 1px), so a
     narrowest reading over ~630u cannot fit a supported slot and must be
     recompiled narrower. Below 768px the diagram scrollport is exempt.
     The widest slot is the 1400px layout max; at the 17px font cap one unit
     is 1.0625px, so any reading over ~1317u can never paint in any slot. */
  reading: Object.freeze({ wrapAspects: Object.freeze([3, 1.6]), foldAspects: Object.freeze([1, 0.6]), fitWidthU: 630, reachableWidthU: 1317 }),
  /* Abstract presentation is a styling layer, not a layout rung: it scales the
     compiled drawing uniformly and drops the tile text and cast. The factor is
     small enough for a motif inside dense previews, while the drawing keeps its
     real topology, role channels, and route attachments. */
  presentation: Object.freeze({
    abstract: Object.freeze({ scale: 0.35 }),
  }),
} satisfies {
  unit: string;
  node: Record<DiagramNodeSize, { width: number; height: number }>;
  shape: Record<'ellipse' | 'diamond' | 'hexagon', { axis: 'width' | 'height'; scale: number }>;
  icon: number;
  shapeIcon: number;
  gap: { layer: number; node: number; edgeNode: number; edgeEdge: number };
  connector: { marker: number; viewBox: number; refX: number; refY: number; clearance: number };
  wave: { amplitude: number; wavelength: number; amplitudeRatio: number; taper: number; samples: number };
  group: { pad: number; label: number; band: number; labelOffset: number; radius: number };
  stop: { gap: number; height: number; arrow: number };
  root: { pad: number };
  shadow: { gutter: number };
  pad: { node: number; gap: number };
  loop: { offset: number; height: number };
  key: { gap: number; item: number; markWidth: number; markHeight: number };
  reading: { wrapAspects: readonly number[]; foldAspects: readonly number[]; fitWidthU: number; reachableWidthU: number };
  presentation: { abstract: { scale: number } };
});

const u = (value: number) => `calc(${value} * var(--graphics-unit))`;

export function diagramVars(): Record<string, string> {
  return {
    '--diagram-icon': u(DIAGRAM.icon),
    '--diagram-shape-icon': u(DIAGRAM.shapeIcon),
    /* The art edge to the band's own text: the inset the frame copy column
       (legend, footer, caption) reuses so it starts on the band's first node. */
    '--diagram-band-inset': u(DIAGRAM.root.pad + DIAGRAM.group.pad),
    '--diagram-node-pad': u(DIAGRAM.pad.node),
    '--diagram-node-gap': u(DIAGRAM.pad.gap),
    '--diagram-group-pad': u(DIAGRAM.group.pad),
    '--diagram-label-offset': u(DIAGRAM.group.labelOffset),
    '--diagram-shadow-gutter': `${DIAGRAM.shadow.gutter}px`,
    '--diagram-key-gap': u(DIAGRAM.key.gap),
    '--diagram-key-item-gap': u(DIAGRAM.key.item),
    '--diagram-key-mark-width': u(DIAGRAM.key.markWidth),
    '--diagram-key-mark-height': u(DIAGRAM.key.markHeight),
    '--diagram-abstract-scale': String(DIAGRAM.presentation.abstract.scale),
  };
}
