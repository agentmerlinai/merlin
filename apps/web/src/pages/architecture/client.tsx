import { hydrateIslands } from '../../islands/hydrate';

void hydrateIslands();

/* The document is SSR-only: its section modules are not in the island graph,
   so their CSS Modules would never reach the client in dev. Import the page
   for its styles and mark the document ready. Build reads the same styles from
   the SSR graph, so this branch is dropped. */
if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
