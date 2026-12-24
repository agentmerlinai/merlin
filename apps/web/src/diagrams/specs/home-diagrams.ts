/* The homepage diagram proof: one authored spec crosses a build band and
   branches into the two outputs the hero names, docs and slides. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'home-diagrams',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'md',
  alt: 'A human-owned diagram spec enters an unattended build band, passes validation and layout, and branches to a docs page and a slide painted by the product system.',
  caption: 'One typed spec is validated, laid out by ELK at build time, and painted statically on a docs page and a slide.',
  groups: [
    { id: 'author', title: 'Author', direction: 'RIGHT' },
    { id: 'build', title: 'Build', meta: 'unattended', direction: 'RIGHT', dashed: true },
    { id: 'publish', title: 'Publish', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'spec', parent: 'author', title: 'Diagram spec', meta: 'topology · roles', icon: 'pencil-simple', role: 'human' },
    { id: 'validate', parent: 'build', title: 'Validate', meta: 'closed contract', icon: 'shield-check', role: 'control' },
    { id: 'layout', parent: 'build', title: 'ELK layout', meta: 'build-time', icon: 'frame-corners', role: 'control' },
    { id: 'docs', parent: 'publish', title: 'Docs page', meta: 'static geometry', icon: 'file-text', role: 'product' },
    { id: 'slide', parent: 'publish', title: 'Slide', meta: 'same roles · tokens', icon: 'monitor', role: 'product' },
  ],
  edges: [
    { from: 'spec', to: 'validate' },
    { from: 'validate', to: 'layout' },
    { from: 'layout', to: 'docs' },
    { from: 'layout', to: 'slide' },
  ],
};

export default spec;
