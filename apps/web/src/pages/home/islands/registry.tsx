import type { ComponentType } from 'react';
import { MarkOrbit } from '../../../islands/mark-orbit/MarkOrbit';
import { DEFAULT_WIRE_CALCULATOR_INPUTS, runWireCalculator } from '../../runtime-routing/wire-gap-calculator-model';
import { costCutFor } from './cost-cut/CostCut';
import { DisposableHosts } from './disposable-hosts/DisposableHosts';
import { SealedLockers } from './sealed-lockers/SealedLockers';
import { CompatWall } from './compat-wall/CompatWall';
import { CloseMark } from './close-mark/CloseMark';
import type { HomeIsland } from './names';

/* The one island registry. The server render reads it directly; the client
   loads the same names through `loaders.ts`. */
export type { HomeIsland };

const { liveDefaultCostUsd, totalCostUsd } = runWireCalculator(DEFAULT_WIRE_CALCULATOR_INPUTS).result;

export const HOME_ISLANDS = {
  'mark-orbit': MarkOrbit,
  'cost-cut': costCutFor(liveDefaultCostUsd, totalCostUsd),
  'disposable-hosts': DisposableHosts,
  'sealed-lockers': SealedLockers,
  'compat-wall': CompatWall,
  'close-mark': CloseMark,
} as const satisfies Record<HomeIsland, ComponentType>;
