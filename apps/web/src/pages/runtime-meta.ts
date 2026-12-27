/* The runtime document's section lists. One array per page feeds
   the search index, so a label cannot point at a section the page does not
   render. Ids match the Section ids in each runtime-<slug> surface. Root
   labels repeat the child labels; the shell rail drops them as duplicates. */

export type RuntimeSectionMeta = { id: string; label: string };

export const RUNTIME_OVERVIEW_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'isolation', label: 'Isolation' },
  { id: 'freeze-and-resume', label: 'Freeze, resume' },
  { id: 'routing', label: 'Routing' },
  { id: 'cost-model', label: 'Cost model' },
  { id: 'queueing', label: 'Queueing' },
  { id: 'tooling', label: 'Tooling' },
  { id: 'spawning', label: 'Spawning' },
  { id: 'lifecycle-hooks', label: 'Lifecycle hooks' },
];

export const RUNTIME_FREEZE_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'snapshot', label: 'The decision' },
  { id: 'resume', label: 'Resume' },
  { id: 'failure', label: 'Where it breaks' },
];

export const RUNTIME_ISOLATION_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'sealed-room', label: 'The boundary' },
  { id: 'secrets', label: 'Credentials' },
  { id: 'backends', label: 'Backends' },
];

export const RUNTIME_SPAWNING_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'spawning', label: 'The spawner' },
  { id: 'external', label: 'External environments' },
];

export const RUNTIME_LIFECYCLE_HOOKS_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'decision', label: 'The decision' },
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
  { id: 'routing', label: 'The route' },
];

export const RUNTIME_COST_MODEL_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'cost-results', label: 'Your workload' },
];

export const RUNTIME_TOOLING_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'state', label: 'State' },
  { id: 'surfaces', label: 'Surfaces' },
  { id: 'shaping', label: 'In your harness' },
];
