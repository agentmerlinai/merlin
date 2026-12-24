import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface } from '@merlin/surface/source';

/* The integration surface. A product renders the same Surface definition with
   its component map. A static build prerenders the pair. The page cannot drift
   between the product and the site. */

const STOP_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Concern', 'Live', 'Static'];

const STOP_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Artifact', 'The React component tree', 'HTML, CSS, and islands'],
  ['Source', 'The surface module, embedded', 'The same surface module'],
  ['Props', 'The surface plus the component map', 'The same pair at build time'],
  ['Data', 'Host resolver or API', 'Build-time content'],
  ['Actions', 'Site path through the map', 'The same path, prefixed by the base'],
  ['Theme', 'Host theme', 'Build pack'],
  ['Render', 'SSR or client', 'Prerender and hydrate'],
];

const ABI: SurfaceComponentProps['CodeBlock']['code'] = `type SurfaceBindings = {
  href?: (path: string) => string;
  diagram?: (id: string) => DiagramGeometry | undefined;
  mount?: (island: string) => ReactNode;
};

function Surface(props: {
  definition: SurfaceDefinition;
  components: SurfaceComponents;
}): ReactNode;`;

const PRERENDER: SurfaceComponentProps['CodeBlock']['code'] = `import { renderToString } from 'react-dom/server';
import { Surface } from '@merlin/surface';
import { pricing } from '@acme/site/surfaces/pricing.surface';
import { components } from '@acme/site/surfaces/registry';

const html = renderToString(
  <Surface definition={pricing} components={components} />,
);`;

const EMBED: SurfaceComponentProps['NumberedList']['items'] = [
  'Import the surface definition and the app component map.',
  'Render <Surface definition components> in the route.',
  'For static output, prerender the same pair; hydrate only the islands.',
];

const WHY_ADAPTER: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'The compiler emits the surface and the static page. It does not own the host. The milestone 1 adapter is the Vite SSR path the Merlin site already runs; a TanStack or Next adapter imports the same surface module and the same component map. Swapping the adapter changes the deployment, not the page.',
    ],
  },
];

export const integration = defineNestedSurface({
  id: 'surface-integration',
  primaryAction: '/surface/milestone/',
  frame: 'document',
  root: {
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader',
        props: {
          id: 'top',
          level: 1,
          spacing: 'hero',
          eyebrow: 'Integration',
          title: 'One ABI. Two stop points.',
          lead: 'A product renders a Surface definition with its component map and passes data plus links. A static build prerenders the same pair. The page cannot drift between the product and the site.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-typed', type: 'Badge', props: { label: 'typed props', variant: 'primary' }, children: [] },
              { id: 'badge-same', type: 'Badge', props: { label: 'same component', variant: 'accent' }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'Read the milestone', href: '/surface/milestone/' },
              secondary: { label: 'Read the architecture', href: '/surface/architecture/' },
            },
            children: [],
          },
        ],
      },
      {
        id: 'abi',
        type: 'Section',
        props: { id: 'abi' },
        children: [
          {
            id: 'abi-code',
            type: 'CodeBlock',
            props: { code: ABI, language: 'typescript', title: 'SurfaceBindings' },
            children: [],
          },
          {
            id: 'abi-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The public surface is the definition and the component map. The definition names the tree; the map supplies site paths, diagram geometry, and island hosts. A product can replace its host without touching the page, and the compiler can replace its lowering without breaking the product.',
                  ],
                },
              ],
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'abi-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '01 · The React ABI',
                title: 'The surface is the ABI. The map is the binding.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'stops',
        type: 'Section',
        props: { id: 'stops' },
        children: [
          {
            id: 'stops-figure',
            type: 'Diagram',
            props: {
              id: 'home-pipeline',
              caption: 'The same tree serves both hosts. There is no second page template.',
            },
            children: [],
          },
          {
            id: 'stops-table',
            type: 'Table',
            props: {
              label: 'Live and static differences',
              columns: STOP_COLUMNS,
              rows: STOP_ROWS,
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'stops-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '02 · Two stop points',
                title: 'Live stops at React. Deployment stops at static.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'adapter',
        type: 'Section',
        props: { id: 'adapter' },
        children: [
          {
            id: 'adapter-code',
            type: 'CodeBlock',
            props: { code: PRERENDER, language: 'tsx', title: 'Render a surface' },
            children: [],
          },
          {
            id: 'adapter-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The static entry imports ',
                    { code: '@merlin/surface' },
                    ' and the app registry. It never imports a generated copy or a second renderer. That import boundary is the parity guarantee.',
                  ],
                },
              ],
            },
            children: [],
          },
          {
            id: 'adapter-why',
            type: 'Disclosure',
            props: { label: 'Why the adapter is replaceable', meta: 'one import boundary' },
            children: [
              {
                id: 'adapter-why-prose',
                type: 'Prose',
                props: { blocks: WHY_ADAPTER },
                children: [],
              },
            ],
          },
        ],
        slots: {
          header: [
            {
              id: 'adapter-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '03 · The adapter',
                title: 'The host is replaceable. The page is not.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'embed',
        type: 'Section',
        props: { id: 'embed' },
        children: [
          {
            id: 'embed-list',
            type: 'NumberedList',
            props: { label: 'Embed a surface', items: EMBED },
            children: [],
          },
          {
            id: 'embed-code',
            type: 'CodeBlock',
            props: {
              language: 'tsx',
              code: `// live
<Surface definition={pricing} components={components} />

// static
renderToString(<Surface definition={pricing} components={components} />)`,
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'embed-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '04 · Embed a surface',
                title: 'Three steps, no fork.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'close',
        type: 'PageHeader',
        props: {
          id: 'close',
          level: 2,
          spacing: 'close',
          title: 'The proof is a scope, not a promise.',
          lead: 'The milestone page lists the slices, the first demo, the metrics, and what stays out.',
        },
        children: [],
      },
    ],
  },
});

export default integration;
