/* The router's decision surface, per trapped call. The host sees more than
   inference calls: cache writes, reads and expiry pass through it too, so
   warmth is measured traffic. Hard bounds filter first; context length,
   measured warmth and the input:output ratio then price the survivors;
   only a clear saving freezes the VM for batch. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-routing',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'The host sees every trapped call plus the full cache traffic: writes that store a prefix, reads that hit it, and expiry as warmth decays. Hard bounds — declared policy or auto, deadline, provider limits — filter the roads first. Context length favours batch as input grows, measured warmth favours live when the prefix is warm on the live road, and an output-heavy ratio favours batch. The decision sends live wins or ties live now, and a clear saving freezes the VM for batch.',
  caption: 'Long input and output-heavy favour batch; measured warmth favours live. Hard bounds filter first — a clear saving or it stays live.',
  nodes: [
    { id: 'sees', title: 'Host sees it all', meta: 'calls + cache traffic', icon: 'database', role: 'control' },
    { id: 'bounds', title: 'Hard bounds', meta: 'policy · deadline', icon: 'shield-check', role: 'control' },
    { id: 'context', title: 'Context length', meta: 'long input → batch', icon: 'file-text', role: 'control' },
    { id: 'warmth', title: 'Measured warmth', meta: 'warm on live → live', icon: 'magnifying-glass', role: 'control' },
    { id: 'ratio', title: 'I : O ratio', meta: 'output-heavy → batch', icon: 'arrows-horizontal', role: 'control' },
    { id: 'choose', title: 'Batch cheaper?', shape: 'diamond', icon: 'git-fork', role: 'control' },
    { id: 'live', title: 'Send live now', meta: 'warm cache wins', icon: 'lightning', role: 'product' },
    { id: 'wait', title: 'Freeze & batch', meta: 'cold cache wins', icon: 'hard-drive', role: 'control' },
  ],
  edges: [
    { from: 'sees', to: 'bounds' },
    { from: 'bounds', to: 'context' },
    { from: 'context', to: 'warmth' },
    { from: 'warmth', to: 'ratio' },
    { from: 'ratio', to: 'choose' },
    { from: 'choose', to: 'live', label: 'live wins or tied' },
    { from: 'choose', to: 'wait', label: 'batch — clear saving' },
  ],
};

export default spec;
