import type { ComponentType } from 'react';
import type { BatchIsland } from './names';

/* The client half of the registry. The loader map is keyed by the server map's
   own union, so adding an island without a chunk fails the type check before a
   blank box can ship. */
export const BATCH_LOADERS = {
  'batch-calculator': async () => ({ default: (await import('../calculator')).BatchCalculator }),
  'batch-spawn-illustration': async () => ({ default: (await import('../SpawnIllustration')).SpawnIllustration }),
} satisfies Record<BatchIsland, () => Promise<{ default: ComponentType }>>;
