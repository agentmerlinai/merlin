import type { SurfaceComponents } from '@merlin/surface';
import { components as base } from '../../surfaces/registry';
import { HOME_ISLANDS, type HomeIsland } from './islands/registry';

/* The home is the only surface that mounts these islands. The server map is
   the single dispatch table; an unknown name fails loudly instead of painting
   an empty box. */
export const homeComponents: SurfaceComponents = {
  ...base,
  Mount: ({ props }) => {
    const island = props.island;
    if (!(island in HOME_ISLANDS)) throw new Error(`home: no island "${island}"`);
    const Island = HOME_ISLANDS[island as HomeIsland];
    return (
      <div data-island={island}>
        <Island />
      </div>
    );
  },
};
