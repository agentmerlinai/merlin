import type { ComponentType } from 'react';
import { MarkOrbit } from '../../../islands/mark-orbit/MarkOrbit';
import { COST_CUT_INPUT } from '../../../data/claude-code-scenario';
import { costCutFor } from './cost-cut/CostCut';
import { DisposableHosts } from './disposable-hosts/DisposableHosts';
import { SealedLockers } from './sealed-lockers/SealedLockers';
import { CompatWall } from './compat-wall/CompatWall';
import { CloseMark } from './close-mark/CloseMark';
import type { HomeIsland } from './names';

/* The one island registry. The server render reads it directly; the client
   loads the same names through `loaders.ts`. */
export type { HomeIsland };

export const HOME_ISLANDS = {
  'mark-orbit': MarkOrbit,
  'cost-cut': costCutFor(COST_CUT_INPUT),
  'disposable-hosts': DisposableHosts,
  'sealed-lockers': SealedLockers,
  'compat-wall': CompatWall,
  'close-mark': CloseMark,
} as const satisfies Record<HomeIsland, ComponentType>;
