import { hydrateIslands } from '../../islands/hydrate';

/* The roadmap uses the shared table disclosure. Everything else is static. */
void hydrateIslands();

if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
