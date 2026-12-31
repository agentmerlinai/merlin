import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-routing',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'Oxford keeps the model fixed. It estimates output size and duration from the medians of the last 32 completed turns, with fallbacks of 512 output tokens and 15 seconds. It prices each route and cache write TTL on a separate copy of the cache. Oxford uses the gap distribution to simulate pauses and forecasts appends, edits and compactions, and whether a user or tool triggers the next request. Held-out tests fit these forecasts on the other dataset. Every option faces the same deterministic paths over a fixed number of turns. Each path repeats its option, updates cache entries and falls back to Live if the remaining session wait budget rules out that option. Each future cost counts in proportion to the chance the branch survives to that turn. Oxford picks the lowest expected provider cost within budget, breaking ties by shorter queue wait. It uses the winning pool for this request only and decides again on the next request.',
  caption: 'Each option faces the same future requests but builds its own cache. The shorter queue wins a cost tie. Pool-switch penalties and margins are off by default and never appear on the provider bill.',
  nodes: [
    { id: 'wire', title: 'Fixed model', meta: 'Route + write TTL', icon: 'lightning', role: 'product' },
    { id: 'feat', title: 'Forecast turns', meta: 'Gaps, growth, triggers', icon: 'database', role: 'control' },
    { id: 'pools', title: 'Price each option', meta: 'Separate cache copies', icon: 'hard-drive', role: 'control' },
    { id: 'path', title: 'Repeat option', meta: 'Branch survival weight', icon: 'clock-countdown', role: 'control' },
    { id: 'gate', title: 'Lowest cost?', shape: 'diamond', icon: 'git-fork', role: 'control' },
    { id: 'stay', title: 'Keep pool', meta: 'This turn only', icon: 'shield-check', role: 'product' },
    { id: 'move', title: 'Switch pool', meta: 'This turn only', icon: 'arrows-horizontal', role: 'product' },
  ],
  edges: [
    { from: 'wire', to: 'feat' },
    { from: 'feat', to: 'pools' },
    { from: 'pools', to: 'path' },
    { from: 'path', to: 'gate', label: 'within wait budget' },
    { from: 'gate', to: 'stay', label: 'same pool' },
    { from: 'gate', to: 'move', label: 'other pool' },
  ],
};

export default spec;
