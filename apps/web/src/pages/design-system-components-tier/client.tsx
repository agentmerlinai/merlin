import { hydrateIslands } from '../../islands/hydrate';

/* Tier pages are SSR-first. Only the shared theme island hydrates. */
void hydrateIslands();

if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
