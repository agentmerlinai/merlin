import type { ComponentType } from 'react';
import type { HomeIsland } from './names';

/* The client half of the registry. The loader map is keyed by the server map's
   own union, so adding an island without a chunk fails the type check before a
   blank box can ship. */
export const HOME_LOADERS = {
  'mark-orbit': async () => ({ default: (await import('../../../islands/mark-orbit/MarkOrbit')).MarkOrbit }),
  'use-cases': async () => ({ default: (await import('./use-cases/UseCases')).UseCases }),
  'live-story': async () => ({ default: (await import('./live-story/LiveStory')).LiveStory }),
} satisfies Record<HomeIsland, () => Promise<{ default: ComponentType }>>;
