import { COMPONENT_STYLES } from '@merlin/ui/styles/components';
import { Fragment, createElement, useEffect, type ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HOME_LOADERS } from '../pages/home/islands/loaders';
import { RUNTIME_LOADERS } from '../pages/runtime-islands/loaders';
import { ThemeToggle } from './theme-toggle/ThemeToggle';
import { initCodeBlocks } from './code-block/controller';

/* Keep the generated stylesheet module in the client graph. */
document.documentElement.dataset.uiStyles = Object.keys(COMPONENT_STYLES).length > 0 ? 'ready' : 'missing';

const reactIslands = {
  theme: ThemeToggle,
} as const;

/* The flag means behaviour is live. React commits hydration asynchronously,
   so a flag written right after hydrateRoot() can beat the listeners a test is
   about to trigger. The wrapper effect runs after its subtree's effects. */
function IslandReady({ onReady, children }: { onReady: () => void; children?: ReactNode }): ReactNode {
  useEffect(() => { onReady(); }, [onReady]);
  return createElement(Fragment, null, children);
}

/* React islands hydrate. The search index is global chrome: the top-nav
   trigger exists on every route, so every page can open the docs palette.
   Islands isolate faults: one failed import or init marks only its own
   root and never blocks the roots after it. */
export async function hydrateIslands(): Promise<void> {
  try {
    initCodeBlocks();
  } catch (error) {
    console.error('code blocks failed to wire', error);
  }
  const roots = [...document.querySelectorAll<HTMLElement>('[data-island]')];
  if (roots.length === 0) {
    document.documentElement.dataset.islands = 'ready';
    return;
  }
  let remaining = roots.length;
  const ready = (): void => {
    remaining -= 1;
    if (remaining === 0) document.documentElement.dataset.islands = 'ready';
  };
  const once = (): (() => void) => {
    let called = false;
    return () => {
      if (called) return;
      called = true;
      ready();
    };
  };
  const mount = (root: HTMLElement, node: ReactNode): void => {
    hydrateRoot(root, createElement(IslandReady, { onReady: once() }, node));
  };
  /* A failed root is inert: its server markup stays readable but cannot
     masquerade as a live control. It settles the ready count like a
     success, so one dead island never holds the whole page hostage. */
  const failIsland = (root: HTMLElement, error: unknown): void => {
    console.error(`island "${root.dataset.island ?? ''}" failed to hydrate`, error);
    root.dataset.islandState = 'failed';
    root.inert = true;
    ready();
  };
  for (const root of roots) {
    try {
      const name = root.dataset.island ?? '';
      if (name === 'search') {
        const { Search } = await import('./search/Search');
        mount(root, createElement(Search));
        continue;
      }
      /* The docs tree is already painted by the server. This island keeps the
         native popover's state and focus contract; it renders no React tree. */
      if (name === 'docs-nav') {
        const { initDocsNav } = await import('./docs-nav/controller');
        initDocsNav(root);
        ready();
        continue;
      }
      /* The header menu mirrors the docs sheet: server markup is the panel,
         and this chunk adds the disclosure state and focus contract. */
      if (name === 'nav-menu') {
        const { initNavMenu } = await import('./nav-menu/controller');
        initNavMenu(root);
        ready();
        continue;
      }
      /* The tabs specimen is docs-only, so its chunk stays off every other page. */
      if (name === 'tabs-demo') {
        const { TabsDemo } = await import('./tabs-demo/TabsDemo');
        mount(root, createElement(TabsDemo));
        continue;
      }
      /* Diagram focus renders nothing: the drawing is server copy, and this
         chunk only wires hover/focus dimming. Pages without a diagram never
         fetch it. */
      if (name === 'diagram-focus') {
        const { initDiagramFocus } = await import('./diagram-focus/controller');
        initDiagramFocus(root);
        ready();
        continue;
      }
      /* A detail set renders nothing: the panels are server copy, and this chunk
         only wires the switch. Pages without one never fetch it. */
      if (name === 'detail-set') {
        const { DetailSet } = await import('./detail-set/DetailSet');
        mount(root, createElement(DetailSet, { root }));
        continue;
      }
      if (name in HOME_LOADERS) {
        const mod = await HOME_LOADERS[name as keyof typeof HOME_LOADERS]();
        mount(root, createElement(mod.default));
        continue;
      }
      /* The calculator is runtime-only, so its chunk stays off every other page. */
      if (name in RUNTIME_LOADERS) {
        const mod = await RUNTIME_LOADERS[name as keyof typeof RUNTIME_LOADERS]();
        mount(root, createElement(mod.default));
        continue;
      }
      const Component = (reactIslands as Record<string, (typeof reactIslands)[keyof typeof reactIslands] | undefined>)[name];
      if (!Component) {
        console.error(`Unknown island "${name}"`);
        ready();
        continue;
      }
      mount(root, createElement(Component));
    } catch (error) {
      failIsland(root, error);
    }
  }
}
