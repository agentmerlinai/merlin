/* Runtime islands: the routing policy workbench and spawn illustration. */
export const RUNTIME_ISLAND_NAMES = ['runtime-calculator', 'runtime-pr-review', 'runtime-ttl-roles', 'runtime-spawn-illustration'] as const;

export type RuntimeIsland = (typeof RUNTIME_ISLAND_NAMES)[number];
