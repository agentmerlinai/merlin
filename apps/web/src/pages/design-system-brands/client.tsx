import { hydrateIslands } from '../../islands/hydrate';

void hydrateIslands();

/* The brands page is SSR-only: its cards are static engine output. Import the
   page in dev so its styles reach the client, and mark the document ready. */
if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
