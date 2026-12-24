/* Steps that open inspector panels. The page binds each node to its panel by
   id; the panel repeats the tile identity and the page authors only the
   explanation. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'doc-inspector',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'md',
  alt: 'Source, compile, and render steps link to their inspector panels. The source is human-owned, compile is deterministic control plane, and render is agent work.',
  caption: 'Each linked tile opens a panel that repeats its identity and carries only page copy.',
  nodes: [
    { id: 'source', title: 'Source', meta: 'human intent', icon: 'pencil-simple', role: 'human' },
    { id: 'compile', title: 'Compile', meta: 'closed catalog', icon: 'frame-corners', role: 'control' },
    { id: 'render', title: 'Render', meta: 'typed drawing', icon: 'paint-brush', role: 'agent' },
  ],
  edges: [
    { from: 'source', to: 'compile' },
    { from: 'compile', to: 'render' },
  ],
};

export default spec;
