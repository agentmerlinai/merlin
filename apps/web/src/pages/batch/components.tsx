import type { SurfaceComponents } from '@merlin/surface';
import { components as base } from '../../surfaces/registry';
import { BATCH_ISLANDS, type BatchIsland } from './islands/registry';

/* Batch is the only surface that mounts this island. The server map is the
   single dispatch table; an unknown name fails loudly instead of painting an
   empty box. */
export const batchComponents: SurfaceComponents = {
  ...base,
  Mount: ({ props }) => {
    const island = props.island;
    if (!(island in BATCH_ISLANDS)) throw new Error(`batch: no island "${island}"`);
    const Island = BATCH_ISLANDS[island as BatchIsland];
    return (
      <div data-island={island}>
        <Island />
      </div>
    );
  },
};
