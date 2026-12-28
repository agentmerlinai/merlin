/* The router's decision surface, per agent. The host sees more than
   inference calls: cache writes, reads and expiry pass through it too, so
   warmth is measured traffic per agent. Hard bounds filter first; context
   length, measured warmth and the input:output ratio then price that
   agent; only a clear, sustained saving freezes that agent's VM for batch,
   at its own turn boundary. One agent's traffic never moves another. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-routing',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'The host sees every trapped call plus the full cache traffic per agent: writes that store a prefix, reads that hit it, and expiry as warmth decays. Hard bounds — declared policy or auto, deadline, provider limits — filter the paths first. Each agent is priced on its own measurements: context length favours batch as input grows, measured warmth favours live when prefixes stay warm on the live path, tool time against the cache TTL decides whether warmth survives to the next turn (a long test suite outlives it), and an output-heavy ratio favours batch. Live wins or ties keep that agent live now; a clear, sustained saving freezes only that agent at its own turn boundary, with any synchronously-waiting parent. Siblings and async branches stay live.',
  caption: 'Long input, cold cache and output-heavy favour batch; measured warmth and fast tool turns favour live. Hard bounds filter first — a clear saving or the agent stays live.',
  nodes: [
    { id: 'sees', title: 'Host sees it all', meta: 'calls + cache traffic', icon: 'database', role: 'control' },
    { id: 'bounds', title: 'Hard bounds', meta: 'policy · deadline', icon: 'shield-check', role: 'control' },
    { id: 'context', title: 'Context length', meta: 'long input → batch', icon: 'file-text', role: 'control' },
    { id: 'warmth', title: 'Measured warmth', meta: 'warm on live → live', icon: 'magnifying-glass', role: 'control' },
    { id: 'time', title: 'Tool time vs TTL', meta: 'long suite → expires', icon: 'clock-countdown', role: 'control' },
    { id: 'ratio', title: 'I : O ratio', meta: 'output-heavy → batch', icon: 'arrows-horizontal', role: 'control' },
    { id: 'choose', title: 'Batch cheaper?', shape: 'diamond', icon: 'git-fork', role: 'control' },
    { id: 'live', title: 'Send live now', meta: 'warm cache wins', icon: 'lightning', role: 'product' },
    { id: 'wait', title: 'Freeze & batch', meta: 'this agent only', icon: 'hard-drive', role: 'control' },
  ],
  edges: [
    { from: 'sees', to: 'bounds' },
    { from: 'bounds', to: 'context' },
    { from: 'context', to: 'warmth' },
    { from: 'warmth', to: 'time' },
    { from: 'time', to: 'ratio' },
    { from: 'ratio', to: 'choose' },
    { from: 'choose', to: 'live', label: 'live wins or tied' },
    { from: 'choose', to: 'wait', label: 'batch — clear saving' },
  ],
};

export default spec;
