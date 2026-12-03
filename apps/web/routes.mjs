/* The route manifest. Membership is generated into `routes.json` from the IA
   plan, the component contracts, and the section metas. Never edit the JSON;
   run `npm run generate`.

   The runtime probe is the one exception: it is a dev-only route, so its
   presence depends on an env flag that must be read when this module runs, not
   when the manifest is generated. */
import data from './routes.json' with { type: 'json' };

export const PROBE = {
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
export function composeRoutes(manifest) {
  return [
    ...manifest,
    ...(typeof process !== 'undefined' && process.env.MERLIN_PROBE ? [PROBE] : []),
  ];
}

export const routes = composeRoutes(data);
