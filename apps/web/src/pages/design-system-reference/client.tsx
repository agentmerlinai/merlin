import { hydrateIslands } from '../../islands/hydrate';

void hydrateIslands();

/* The reference is SSR-only: its blocks hold no live components. Import the
   page in dev so its styles reach the client, and mark the document ready. */
if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
