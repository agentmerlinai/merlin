/* Batch islands: the live queue calculator on /batch/. */
export const BATCH_ISLAND_NAMES = ['batch-calculator', 'batch-spawn-illustration'] as const;

export type BatchIsland = (typeof BATCH_ISLAND_NAMES)[number];
