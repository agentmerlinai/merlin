/* The homepage pipeline. One chain lowers a typed surface to a React tree,
   then to a static page. The React tree and the static page are the two stop
   points, so each node carries the stop caption; the compiler owns the marker
   and its route. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'home-pipeline',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'lg',
  alt: 'A typed surface flows to a React tree, then to static HTML. Live products stop at the React tree; deployment stops at static.',
  caption: 'Live products render the React tree. Static builds prerender the same tree to HTML.',
  nodes: [
    {
      id: 'surface',
      title: 'Typed surface',
      meta: 'root · sections · catalog',
      icon: 'file-text',
    },
    {
      id: 'react',
      title: 'React tree',
      meta: 'typed components',
      icon: 'puzzle-piece',
      role: 'product',
      stop: 'live stops here',
    },
    {
      id: 'static',
      title: 'Static page',
      meta: 'HTML · CSS · islands',
      icon: 'monitor',
      stop: 'deploy stops here',
    },
  ],
  edges: [
    { id: 'surface-react', from: 'surface', to: 'react' },
    { id: 'react-static', from: 'react', to: 'static' },
  ],
};

export default spec;
