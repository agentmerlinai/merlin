import { hydrateIslands } from '../../islands/hydrate';

void hydrateIslands();

/* Dev only: the page imports @merlin/ui outside the island graph, so its CSS
   Modules need this page import. Build extracts them from the SSR graph and
   drops the branch. */
if (import.meta.env.DEV) {
  void import('./page').then(async () => {
    /* Vite injects module CSS after the page module resolves. Wait for a
       module-owned paint before the dev laws read a box. */
    const end = performance.now() + 5000;
    while (performance.now() < end) {
      const stage = document.querySelector('[data-layout="Hero"]');
      if (stage && getComputedStyle(stage).display === 'grid') break;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await document.fonts.ready;
    document.documentElement.dataset.devStyles = 'ready';
  });
}
