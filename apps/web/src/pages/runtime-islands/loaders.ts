import type { ComponentType } from 'react';
import type { RuntimeIsland } from './names';

/* The client half of the registry. The loader map is keyed by the server map's
   own union, so adding an island without a chunk fails the type check before a
   blank box can ship. */
export const RUNTIME_LOADERS = {
  'runtime-calculator': async () => ({ default: (await import('../runtime-routing/calculator')).RoutingPolicyCalculator }),
  'runtime-pr-review': async () => ({ default: (await import('../runtime-routing/pr-review')).PrReviewWalkthrough }),
  'runtime-ttl-roles': async () => ({ default: (await import('../runtime-routing/ttl-roles')).TtlRolesPanel }),
  'runtime-spawn-illustration': async () => ({ default: (await import('../runtime-spawning/SpawnIllustration')).SpawnIllustration }),
} satisfies Record<RuntimeIsland, () => Promise<{ default: ComponentType }>>;
