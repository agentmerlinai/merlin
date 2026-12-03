import { COMPONENT_STYLES } from '@merlin/ui/styles/components';
import { createElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { KitBench } from './kit/KitBench';
import { ThemeLab } from './theme-lab/ThemeLab';
import { ThemeToggle } from './theme-toggle/ThemeToggle';

/* Keep the generated stylesheet module in the client graph. */
document.documentElement.dataset.uiStyles = COMPONENT_STYLES ? 'ready' : 'missing';

const reactIslands = {
  kit: KitBench,
  theme: ThemeToggle,
  lab: ThemeLab,
} as const;

/* React islands hydrate; the hero owns two scripts. Their order is a contract:
   the clock parks every scene at its first frame before the seam controller
   measures the boxes, so the morph reads the pose the seam expects. */
export async function hydrateIslands(): Promise<void> {
  for (const root of document.querySelectorAll<HTMLElement>('[data-island]')) {
    const name = root.dataset.island as keyof typeof reactIslands | 'hero' | 'pager' | 'search';
    if (name === 'hero') {
      const [{ initClocks }, { initHeroStory }] = await Promise.all([
        import('./hero-story/clocks'),
        import('./hero-story/controller'),
      ]);
      initClocks(root);
      initHeroStory(root);
      continue;
    }
    if (name === 'pager') {
      const { initPager } = await import('./pager/controller');
      initPager(root);
      continue;
    }
    /* The search index is only fetched where the trigger exists, so the home
       page never downloads the documentation map. */
    if (name === 'search') {
      const { Search } = await import('./search/Search');
      hydrateRoot(root, createElement(Search));
      continue;
    }
    const Component = reactIslands[name as keyof typeof reactIslands];
    if (!Component) {
      console.error(`Unknown island "${name}"`);
      continue;
    }
    hydrateRoot(root, createElement(Component));
  }
  /* One flag for every page: behaviour is live. Measurements and clicks must
     not race the dynamic island imports. */
  document.documentElement.dataset.islands = 'ready';
}
