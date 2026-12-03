export type RouteKind =
  | 'home'
  | 'docs'
  | 'architecture'
  | 'roadmap'
  | 'story'
  | 'catalog'
  | 'catalog-tier'
  | 'catalog-component'
  | 'reference'
  | 'reference-domain'
  | 'brands'
  | 'probe';

export type Route = {
  id: string;
  /* Nav node: one label + the parent route id. `null` keeps the page out. */
  nav: { label: string; parent: string | null } | null;
  path: string;
  out: string;
  kind: RouteKind;
  /* A collection template reads the slug it renders from here. */
  params?: Record<string, string>;
  entry: string;
  styles: string[];
  title: string;
  description: string;
  canonical: string;
  /* The one-line lead the docs hub shows. */
  lead?: string;
  /* A client-only route (the runtime probe) is never prerendered. */
  ssr?: boolean;
};

export const routes: Route[];

/* The dev-only runtime probe route and the one composition rule: a caller that
   rewrote `routes.json` in-process passes a fresh read here. */
export const PROBE: Route;
export function composeRoutes(manifest: Route[]): Route[];
