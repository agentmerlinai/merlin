import type { SurfaceComponents } from '@merlin/surface';
import { components as base } from '../surfaces/registry';
import { RUNTIME_ISLANDS, type RuntimeIsland } from './runtime-islands/registry';

/* The runtime surface mounts two islands. The server map is the single
   dispatch table; an unknown name fails loudly instead of painting an
   empty box. */
export const runtimeComponents: SurfaceComponents = {
  ...base,
  Mount: ({ props }) => {
    const island = props.island;
    if (!(island in RUNTIME_ISLANDS)) throw new Error(`runtime: no island "${island}"`);
    const Island = RUNTIME_ISLANDS[island as RuntimeIsland];
    return (
      <div data-island={island}>
        <Island />
      </div>
    );
  },
};
