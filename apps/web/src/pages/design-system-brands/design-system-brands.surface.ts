/* eslint-disable @typescript-eslint/no-deprecated -- `link` is a catalog run key; the rule mistakes it for String.prototype.link. */
import { defineNestedSurface } from '@merlin/surface/source';
import { AXIS_SPEC } from '@merlin/theme/axis-spec';
import { PACK_KEYS } from '@merlin/theme/packs';
import { paragraph } from '../../surfaces/inline.ts';

/* Brands from one engine. The surface names each pack id; the registry resolves
   the pack, computes the theme, and hands the card its light and dark scopes. */

const brandCard = (id: string) => ({
  id: `brand-${id}`,
  type: 'BrandCard' as const,
  props: { pack: id },
  children: [],
});

export const brands = defineNestedSurface({
  id: 'design-system-brands',
  primaryAction: '/design-system/',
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
          title: `${String(PACK_KEYS.length)} brands, one engine.`,
          lead: 'Established systems and brands built on this one. Each card is the live engine output for that pack: surfaces, role colours, the type scale, corners, depth, and the components under it.',
        },
        children: [
          {
            id: 'top-note',
            type: 'Prose',
            props: {
              blocks: [paragraph(`A pack declares axes; the engine computes the rest. Each card names how many of the ${String(AXIS_SPEC.length)} axes that pack sets. Faces and icons a brand does not license are substituted, and each pack names its substitution in its header.`)],
            },
            children: [],
          },
          {
            id: 'top-back',
            type: 'Prose',
            props: {
              blocks: [{
                kind: 'p',
                runs: [{ link: { href: '/design-system/', text: '← Back to the story' } }],
              }],
            },
            children: [],
          },
        ],
      },
      {
        id: 'brands',
        type: 'BrandGrid',
        props: { id: 'brands' },
        children: PACK_KEYS.map((id) => brandCard(id) as never),
      },
    ],
  },
});

export default brands;
