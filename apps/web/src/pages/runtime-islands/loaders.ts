import type { ComponentType } from 'react';
import type { RuntimeIsland } from './names';

/* The client half of the registry. The loader map is keyed by the server map's
   own union, so adding an island without a chunk fails the type check before a
   blank box can ship. */
export const RUNTIME_LOADERS = {
  'runtime-calculator': async () => ({ default: (await import('../runtime-routing/calculator')).CostModelCalculator }),
  'runtime-spawn-illustration': async () => ({ default: (await import('../runtime-spawning/SpawnIllustration')).SpawnIllustration }),
  'wire-gap-lab': async () => ({ default: (await import('../runtime-routing/wire-gap-lab')).WireGapLab }),
} satisfies Record<RuntimeIsland, () => Promise<{ default: ComponentType }>>;
