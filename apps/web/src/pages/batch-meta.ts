export type BatchSectionMeta = { id: string; label: string };

export const BATCH_SECTIONS: BatchSectionMeta[] = [
  { id: 'cost-gap', label: 'The wait' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'queue', label: 'The queue' },
  { id: 'routing', label: 'Trap, price, freeze' },
  { id: 'cost-results', label: 'Your workload' },
  { id: 'boundaries', label: 'Boundaries' },
];
