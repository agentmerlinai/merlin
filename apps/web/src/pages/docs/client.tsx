import { hydrateIslands } from '../../islands/hydrate';

void hydrateIslands();

/* Dev only: the hub's sheet is linked from the head, so the marker only says
   the route is ready for the page harness. */
if (import.meta.env.DEV) document.documentElement.dataset.devStyles = 'ready';
