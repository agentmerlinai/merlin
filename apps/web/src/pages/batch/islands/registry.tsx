import type { ComponentType } from 'react';
import { BatchCalculator } from '../calculator';
import type { BatchIsland } from './names';

/* The one island registry. The server render reads it directly; the client
   loads the same names through `loaders.ts`. */
export type { BatchIsland };

export const BATCH_ISLANDS = {
  'batch-calculator': BatchCalculator,
} as const satisfies Record<BatchIsland, ComponentType>;
