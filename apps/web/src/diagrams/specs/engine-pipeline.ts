/* The docs engine pipeline: providers extract facts and source refs, the
   engine validates and merges one model, pages and the impact index project it. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'engine-pipeline',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'sm',
  alt: 'Each provider extracts facts, claims, and source refs from one project. The engine validates each bundle against the schema, rejects duplicate fact owners, and merges one model with provenance. Pages compose the model into L3 surfaces; the impact index maps source refs and facts to authored doctrine topics.',
  nodes: [
    { id: 'provider', title: 'Provider', meta: 'external source', icon: 'plug', role: 'agent' },
    { id: 'bundle', title: 'Bundle', meta: 'protocol 1', icon: 'file-text', role: 'control' },
    { id: 'engine', title: 'Engine', meta: 'validate · merge', icon: 'shield-check', role: 'control' },
    { id: 'model', title: 'Model', meta: 'facts · refs', icon: 'database', role: 'control' },
    { id: 'pages', title: 'Surfaces', meta: 'L3 pages', icon: 'monitor', role: 'control' },
    { id: 'impact', title: 'Impact index', meta: 'code → doctrine', icon: 'git-fork', role: 'control' },
  ],
  edges: [
    { from: 'provider', to: 'bundle' },
    { from: 'bundle', to: 'engine' },
    { from: 'engine', to: 'model' },
    { from: 'model', to: 'pages' },
    { from: 'model', to: 'impact' },
  ],
};

export default spec;
