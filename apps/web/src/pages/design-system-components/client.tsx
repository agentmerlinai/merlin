import { hydrateIslands } from '../../islands/hydrate';

void hydrateIslands();

/* The catalog is SSR-first. Only the shared theme island hydrates. */
if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
