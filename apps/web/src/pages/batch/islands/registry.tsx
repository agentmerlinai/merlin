import type { ComponentType } from 'react';
import { BatchCalculator } from '../calculator';
import { SpawnIllustration } from '../SpawnIllustration';
import type { BatchIsland } from './names';

/* The one island registry. The server render reads it directly; the client
   loads the same names through `loaders.ts`. */
export type { BatchIsland };

export const BATCH_ISLANDS = {
  'batch-calculator': BatchCalculator,
  'batch-spawn-illustration': SpawnIllustration,
} as const satisfies Record<BatchIsland, ComponentType>;
