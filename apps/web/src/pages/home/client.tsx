import { hydrateIslands } from '../../islands/hydrate';

void hydrateIslands();

/* Dev only: the ending card imports @merlin/ui outside the island graph, so
   its CSS Modules need this page import. Build extracts them from the SSR
   graph and drops the branch. */
if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
