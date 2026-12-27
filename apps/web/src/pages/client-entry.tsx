import { hydrateIslands } from '../islands/hydrate';

/* One thin client entry for every route whose page needs no special client
   behavior. It runs on every route document: hydrates the islands SSR handed
   over painted, then lets the dev-only branch resolve the page that owns this
   route and paint its CSS modules. */
void hydrateIslands();

/* Dev only. Page modules import @merlin/ui outside the island graph, so their
   CSS modules need this import to be injected. The glob makes every route's
   page statically known; the branch compiles out of the build. */
const pageModules = import.meta.glob('./*/page.tsx');

/* A collection route names its item; the page module is per kind. */
const KIND_PAGE: Readonly<Record<string, string>> = {
  'surface-overview': 'surface-overview',
  story: 'design-system',
  catalog: 'design-system-components',
  'catalog-tier': 'design-system-components-tier',
  'catalog-component': 'design-system-component',
  'reference-domain': 'design-system-reference-domain',
  engine: 'engine',
  'engine-contracts': 'engine',
  'engine-providers': 'engine',
  'engine-renderers': 'engine',
  'engine-reference': 'engine',
};

if (import.meta.env.DEV) {
  const pageId = document.documentElement.dataset.page ?? '';
  const kind = document.documentElement.dataset.kind ?? '';
  const page = KIND_PAGE[kind] ?? pageId;
  /* The glob is runtime data: a kind can name a page with no module. */
  const load: ((typeof pageModules)[string]) | undefined = pageModules[`./${page}/page.tsx`];
  /* A redirect route renders no page module; the stub refresh does the work. */
  if (kind !== 'redirect') {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the glob is runtime data.
    if (!load) throw new Error(`client-entry: no page module for "${page}" (${kind || pageId})`);
    void load().then(async () => {
      await document.fonts.ready;
      document.documentElement.dataset.devStyles = 'ready';
    });
  }
}
