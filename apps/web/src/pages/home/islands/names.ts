/* Home islands: the hero art, the live use-case examples, and the live-page story. */
export const HOME_ISLAND_NAMES = ['mark-orbit', 'use-cases', 'live-story'] as const;

export type HomeIsland = (typeof HOME_ISLAND_NAMES)[number];
