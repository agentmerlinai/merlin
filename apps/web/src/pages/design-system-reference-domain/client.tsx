import { hydrateIslands } from '../../islands/hydrate';

/* Reference pages are SSR-only: their blocks hold no live components. Import
   the page in dev so its styles reach the client. */
void hydrateIslands();

if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
