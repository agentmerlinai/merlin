import type { ComponentType } from 'react';
import type { HomeIsland } from './names';

/* The client half of the registry. The loader map is keyed by the server map's
   own union, so adding an island without a chunk fails the type check before a
   blank box can ship. */
export const HOME_LOADERS = {
  'mark-orbit': async () => ({ default: (await import('../../../islands/mark-orbit/MarkOrbit')).MarkOrbit }),
  'cost-cut': async () => {
    const { costCutFor } = await import('./cost-cut/CostCut');
    /* Rebuild the exact server inputs from SSR data-* values so hydration
       matches byte for byte; no pricing model enters the home bundle. */
    const costs = document.querySelector<HTMLElement>('.cost-cut')?.dataset;
    return { default: costCutFor({
      baselineLabel: costs?.baselineLabel ?? '', policyLabel: costs?.policyLabel ?? '',
      baselineUsd: Number(costs?.baselineUsd), policyUsd: Number(costs?.policyUsd),
      note: costs?.note ?? '',
    }) };
  },
  'disposable-hosts': async () => ({ default: (await import('./disposable-hosts/DisposableHosts')).DisposableHosts }),
  'sealed-lockers': async () => ({ default: (await import('./sealed-lockers/SealedLockers')).SealedLockers }),
  'compat-wall': async () => ({ default: (await import('./compat-wall/CompatWall')).CompatWall }),
  'close-mark': async () => ({ default: (await import('./close-mark/CloseMark')).CloseMark }),
} satisfies Record<HomeIsland, () => Promise<{ default: ComponentType }>>;
