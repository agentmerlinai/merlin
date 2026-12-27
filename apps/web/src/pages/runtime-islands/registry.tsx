import type { ComponentType } from 'react';
import { CostModelCalculator } from '../runtime-cost-model/calculator';
import { SpawnIllustration } from '../runtime-spawning/SpawnIllustration';
import type { RuntimeIsland } from './names';

/* The one island registry. The server render reads it directly; the client
   loads the same names through `loaders.ts`. */
export type { RuntimeIsland };

export const RUNTIME_ISLANDS = {
  'runtime-calculator': CostModelCalculator,
  'runtime-spawn-illustration': SpawnIllustration,
} as const satisfies Record<RuntimeIsland, ComponentType>;
