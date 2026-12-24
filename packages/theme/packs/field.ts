/* Field proves: a high-chroma accent, a tinted neutral, an eight-column grid
   that reflows to four, a round corner preset, and a fluid display role.

   Every colour is the engine's solve for the declared hues and chroma, and the
   type is the editorial pairing rather than a brand's proprietary face, so the
   pack stays a Merlin climate with its own weather. It borrows the Material
   Symbols icon language, not the Material climate. */

import { defineThemePack } from '../pack.ts';

export default defineThemePack({
  id: 'field',
  label: 'Field',
  config: {
    primaryHue: 145,
    accentHue: 45,
    chroma: { primary: 0.5, accent: 0.8, neutral: 0.03 },
    /* A green primary turns the solved tertiary cyan, which is the solved
       success too. Pin the decorative role away from the status pair. */
    roleHues: { tertiary: 320 },
    families: { preset: 'source' },
    iconKit: 'material-symbols',
    weights: { semibold: 650 },
    scale: {
      roles: {
        display: {
          size: '3.5rem', leading: '1', tracking: '-0.03em', weight: 700,
          fluid: ['2.25rem', '4.5rem'],
        },
        title: { size: '2rem', leading: '1.15', weight: 650, fluid: ['1.5rem', '2.5rem'] },
        body: { size: '1rem', leading: '1.65', weight: 400, fluid: ['0.9375rem', '1.0625rem'] },
      },
    },
    radius: 'round',
    sizing: { base: 5, density: 1.06 },
    layout: {
      maxWidth: '1400px',
      columns: 4,
      breakpoints: { md: '720px' },
      responsive: { md: { columns: 8 } },
    },
  },
});
