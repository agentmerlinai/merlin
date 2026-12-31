/* The runtime document's section lists. One array per page feeds
   the search index, so a label cannot point at a section the page does not
   render. Ids match the Section ids in each runtime-<slug> surface. Root
   labels repeat the child labels; the shell rail drops them as duplicates. */

export type RuntimeSectionMeta = { id: string; label: string };

export const RUNTIME_OVERVIEW_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'freeze-and-resume', label: 'Freeze, resume' },
  { id: 'durability', label: 'Durability' },
  { id: 'isolation', label: 'Isolation' },
  { id: 'routing', label: 'Routing & cost' },
  { id: 'queueing', label: 'Queueing' },
  { id: 'spawning', label: 'Spawning' },
  { id: 'lifecycle-hooks', label: 'Lifecycle hooks' },
  { id: 'tooling', label: 'Tooling' },
];

export const RUNTIME_FREEZE_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'cycle', label: 'The cycle' },
  { id: 'benefits', label: 'Why it matters' },
  { id: 'snapshot', label: 'The snapshot' },
  { id: 'next', label: 'Next: isolation' },
];

export const RUNTIME_DURABILITY_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'halves', label: 'Two halves' },
  { id: 'boundary', label: 'The inference boundary' },
  { id: 'crash', label: 'Host crash' },
  { id: 'compare', label: 'Comparison' },
  { id: 'tiers', label: 'Inherited durability' },
  { id: 'interruptible', label: 'Interruptible hosts' },
  { id: 'limits', label: 'Guarantees and limits' },
  { id: 'next', label: 'Next: isolation' },
];

export const RUNTIME_ISOLATION_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'sealed-room', label: 'The boundary' },
  { id: 'networking', label: 'Networking' },
  { id: 'sealed-snapshot', label: 'What freezes' },
  { id: 'secrets', label: 'Credentials' },
  { id: 'backends', label: 'Backends' },
];

export const RUNTIME_SPAWNING_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'spawning', label: 'The spawner' },
  { id: 'external', label: 'External environments' },
];

export const RUNTIME_LIFECYCLE_HOOKS_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'decision', label: 'External environments' },
  { id: 'contract', label: 'The hook contract' },
  { id: 'states', label: 'Prepare, pause, resume' },
  { id: 'drain', label: 'Drain and teardown' },
  { id: 'failure', label: 'Where it breaks' },
];

export const RUNTIME_QUEUEING_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'queue', label: 'The queue' },
  { id: 'scale', label: 'Scale' },
  { id: 'clocks', label: 'Clocks' },
];

export const RUNTIME_ROUTING_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'calculator', label: 'The calculator' },
  { id: 'same-agent', label: 'Why Batch traps routers' },
  { id: 'routing', label: 'How a decision works' },
  { id: 'gap-model', label: 'Predicting idle gaps' },
  { id: 'candidates', label: 'Pricing the options' },
  { id: 'rollout-hysteresis', label: 'Rollout and switch gate' },
  { id: 'cache-warming', label: 'Opt-in cache warming' },
  { id: 'lab', label: 'Interactive lab' },
  { id: 'cost-results', label: 'Results and limits' },
];

export const RUNTIME_TOOLING_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'state', label: 'State' },
  { id: 'surfaces', label: 'Surfaces' },
  { id: 'shaping', label: 'In your harness' },
];

