import type { ComponentType } from 'react';
import { MarkOrbit } from '../../../islands/mark-orbit/MarkOrbit';
import { UseCases } from './use-cases/UseCases';
import { LiveStory } from './live-story/LiveStory';
import type { HomeIsland } from './names';

/* The one island registry. The server render reads it directly; the client
   loads the same names through `loaders.ts`. */
export type { HomeIsland };

export const HOME_ISLANDS = {
  'mark-orbit': MarkOrbit,
  'use-cases': UseCases,
  'live-story': LiveStory,
} as const satisfies Record<HomeIsland, ComponentType>;
