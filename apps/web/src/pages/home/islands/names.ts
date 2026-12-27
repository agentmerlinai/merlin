/* Home islands: the hero art, the batch cost-cut figure, the quartermaster
   lockers, and the compatibility wall. */
export const HOME_ISLAND_NAMES = ['mark-orbit', 'cost-cut', 'sealed-lockers', 'compat-wall', 'close-mark'] as const;

export type HomeIsland = (typeof HOME_ISLAND_NAMES)[number];
