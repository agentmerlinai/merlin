import type { ComponentType } from 'react';
import { PrReviewWalkthrough } from '../runtime-routing/pr-review';
import { TtlRolesPanel } from '../runtime-routing/ttl-roles';
import { RoutingPolicyCalculator } from '../runtime-routing/calculator';
import { SpawnIllustration } from '../runtime-spawning/SpawnIllustration';
import type { RuntimeIsland } from './names';

/* The one island registry. The server render reads it directly; the client
   loads the same names through `loaders.ts`. */
export type { RuntimeIsland };

export const RUNTIME_ISLANDS = {
  'runtime-calculator': RoutingPolicyCalculator,
  'runtime-pr-review': PrReviewWalkthrough,
  'runtime-ttl-roles': TtlRolesPanel,
  'runtime-spawn-illustration': SpawnIllustration,
} as const satisfies Record<RuntimeIsland, ComponentType>;
