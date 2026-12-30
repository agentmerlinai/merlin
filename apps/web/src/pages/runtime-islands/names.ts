/* Runtime islands: the cost-model calculator, wire-gap Decision-A lab, and spawn illustration. */
export const RUNTIME_ISLAND_NAMES = ['runtime-calculator', 'runtime-spawn-illustration', 'wire-gap-lab'] as const;

export type RuntimeIsland = (typeof RUNTIME_ISLAND_NAMES)[number];
