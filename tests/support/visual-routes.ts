import { readFileSync } from 'node:fs';
import path from 'node:path';

/* The visual set is the route manifest, not a curated list. A route joins the
   pixel gate by existing, so an allowlist cannot hide a composition change.
   The dev-only probe is the one exception: it has no document to screenshot. */
export interface RouteLike {
  id: string;
  path: string;
  ssr?: boolean;
}

export interface VisualRoute {
  name: string;
  path: string;
}

export function visualRoutes(manifest: readonly RouteLike[]): VisualRoute[] {
  return manifest
    .filter((route) => route.ssr !== false)
    .map((route) => ({ name: route.id, path: route.path }));
}

const manifest = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, '../../apps/web/routes.json'), 'utf8')
) as RouteLike[];

export const VISUAL_ROUTES: VisualRoute[] = visualRoutes(manifest);
