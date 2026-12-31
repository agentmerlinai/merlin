/* Runtime islands: the wire-gap cost calculator and spawn illustration. */
export const RUNTIME_ISLAND_NAMES = ['runtime-calculator', 'runtime-spawn-illustration'] as const;

export type RuntimeIsland = (typeof RUNTIME_ISLAND_NAMES)[number];
