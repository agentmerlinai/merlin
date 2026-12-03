import { hydrateIslands } from '../../islands/hydrate';

/* The landing is SSR-first. The theme lab is the only island; the story and
   its component previews are static. Hydrating the whole page would ship the
   generated model to the client for no interaction. */
void hydrateIslands();

if (import.meta.env.DEV) {
  void import('./page').then(() => {
    document.documentElement.dataset.devStyles = 'ready';
  });
}
