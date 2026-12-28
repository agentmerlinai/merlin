import { Diagram } from '@merlin/ui';
import showcaseFlow from '../../../diagrams/generated/showcase-flow';
import showcaseShapes from '../../../diagrams/generated/showcase-shapes';

export const diagramShowcase = {
  id: 'diagram',
  title: 'Diagram',
  description:
    'A graph the compiler laid out. The spec names topology and labels; ELK owns the coordinates; the kit paints every node and route with its own components. A node icon is a canonical glyph and stays decorative; the title carries the meaning. A node role comes from one semantic registry; a non-default shape names a notation role. The compiler derives the key and the text equivalent from the same marks, so meaning does not change per page. A drawing carries one or more compiled readings: the authored flow, distinct perpendicular geometries, wrapped ungrouped flows, and folded linear band chains. The slot paints the narrowest in portrait and the widest it can hold in landscape. The slot decides, never the page.',
  render: () => (
    <div className="ds-stack">
      <Diagram diagram={showcaseFlow} focusEnhancer={<div data-island="diagram-focus" />} />
      <Diagram
        focusEnhancer={<div data-island="diagram-focus" />}
        diagram={showcaseShapes}
        caption="Every notation role in one flow. A decision forks with labelled exits; the contour carries the role."
      />
      <Diagram
        diagram={showcaseShapes}
        presentation="abstract"
        caption="Abstract presentation keeps the compiled topology, shapes, roles, and channels, drops drawing text, icons, key, group frames, and cast, and paints an unframed motif aligned to the start."
      />
    </div>
  ),
};
