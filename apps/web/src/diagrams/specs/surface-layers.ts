/* The design space. Each rung is a nested band that declares the keys its
   level may set; the innermost tile names the section scope. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'surface-layers',
  kind: 'architecture',
  direction: 'DOWN',
  size: 'sm',
  alt: 'Nested rows for kit, pack, surface, section, and element. Each rung declares the keys it may set.',
  caption: 'The space is total inside the declared keys; the authoring loop is the only way out.',
  groups: [
    { id: 'kit', title: 'Kit', meta: 'components · variants · archetypes', direction: 'DOWN' },
    { id: 'pack', parent: 'kit', title: 'Pack', meta: 'every theme axis', direction: 'DOWN' },
    { id: 'surface', parent: 'pack', title: 'Surface', meta: 'layout · density · motion', direction: 'DOWN' },
  ],
  nodes: [
    { id: 'section', parent: 'surface', title: 'Section', meta: 'variant · slots' },
  ],
  edges: [],
};

export default spec;
