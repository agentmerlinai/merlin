import { hydrateIslands } from '../../islands/hydrate';

/* Component pages are SSR-first; the specimen is a static render. */
void hydrateIslands();

if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
