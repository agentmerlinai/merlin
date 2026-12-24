/* The compiled pipeline. A spec crosses validation, layout, and artifact
   emission; the browser receives typed drawings and never runs ELK. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'doc-pipeline',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'md',
  alt: 'A diagram spec reaches a validator, an ELK layout pass, and a generated typed artifact module.',
  caption: 'One spec crosses validation, layout, and emission. Pages import the result, never the engine.',
  nodes: [
    { id: 'spec', title: 'Spec', meta: 'topology · labels', icon: 'file-text', role: 'human' },
    { id: 'validate', title: 'Validate', meta: 'closed fields', icon: 'shield-check', role: 'control' },
    { id: 'layout', title: 'Lay out', meta: 'ELK · readings', icon: 'frame-corners', role: 'control' },
    { id: 'emit', title: 'Artifacts', meta: 'typed modules', icon: 'git-branch', role: 'product' },
  ],
  edges: [
    { from: 'spec', to: 'validate' },
    { from: 'validate', to: 'layout' },
    { from: 'layout', to: 'emit' },
  ],
};

export default spec;
