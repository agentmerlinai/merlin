/* The fourth abstract docs motif: one dashed band holds three stacked chips, so
   the docs preview shows containment beside flow, branch, and notation shapes. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'home-docs-band',
  kind: 'architecture',
  direction: 'DOWN',
  size: 'sm',
  alt: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt.',
  groups: [
    { id: 'band', title: 'Dolor sit', direction: 'DOWN', dashed: true },
  ],
  nodes: [
    { id: 'first', parent: 'band', title: 'Lorem ipsum', icon: 'folder-simple', role: 'human' },
    { id: 'second', parent: 'band', title: 'Dolor sit', icon: 'file-text', role: 'agent' },
    { id: 'third', parent: 'band', title: 'Amet elit', icon: 'file-text', role: 'human' },
  ],
  edges: [
    { from: 'first', to: 'second' },
    { from: 'second', to: 'third' },
  ],
};

export default spec;
