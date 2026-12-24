/* The route manifest. Membership is generated into `routes.json` from the IA
   plan, the component contracts, and the section metas. Never edit the JSON;
   run `npm run generate`.

   The runtime probe is the one exception: it is a dev-only route, so its
   presence depends on an env flag that must be read when this module runs, not
   when the manifest is generated. */
import data from './routes.json' with { type: 'json' };

export type RouteKind =
  | 'home'
  | 'docs'
  | 'surface-thesis'
  | 'surface-architecture'
  | 'surface-customization'
  | 'surface-safety'
  | 'surface-integration'
  | 'surface-milestone'
  | 'story'
  | 'catalog'
  | 'catalog-tier'
  | 'catalog-component'
  | 'reference'
  | 'reference-domain'
  | 'brands'
  | 'process'
  | 'process-design'
  | 'process-execution'
  | 'process-gates'
  | 'process-precommit-review'
  | 'process-pr-review'
  | 'batch'
  | 'engine'
  | 'engine-contracts'
  | 'engine-providers'
  | 'engine-renderers'
  | 'engine-reference'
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

export const PROBE: Route = {
  id: 'design-system-probe',
  nav: null,
  path: '/design-system/probe/',
  out: 'design-system/probe/index.html',
  kind: 'probe',
  entry: '/src/pages/design-system-probe/client.tsx',
  styles: ['/src/styles/base.css', '/src/pages/design-system/styles.css'],
  title: 'Merlin design system — runtime probe',
  description: 'Runtime observation of every discovered component.',
  canonical: 'https://agentmerlin.ai/design-system/probe/',
  ssr: false,
};

/* The one composition rule. A dev process rewrites `routes.json` while it runs,
   so a caller that must see the new bytes passes a fresh read here instead of
   using the module-level `routes`. */
export function composeRoutes(manifest: Route[]): Route[] {
  return [
    ...manifest,
    ...(typeof process !== 'undefined' && process.env.MERLIN_PROBE ? [PROBE] : []),
  ];
}

/* JSON imports widen `kind` to `string`; the generated manifest is the contract
   the route types state. */
export const routes: Route[] = composeRoutes(data as Route[]);
