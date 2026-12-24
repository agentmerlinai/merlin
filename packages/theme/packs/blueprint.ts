/* Blueprint is the second reference pack. It exists to prove the contract:
   a different hue climate, palette, typeface, corner style, spacing base, and
   layout swaps through the token layer alone. No `@merlin/ui` sheet changes. */

import { defineThemePack } from '../pack.ts';

export default defineThemePack({
  id: 'blueprint',
  label: 'Blueprint',
  config: {
    primaryHue: 210,
    accentHue: 25,
    roleHues: { neutral: 210, success: 155 },
    palette: {
      primary: { 500: '#2f5d8a' },
      accent: { 600: '#b45309' },
    },
    families: { preset: 'plex', overrides: { heading: 'Newsreader' } },
    iconKit: 'lucide',
    radius: 'sharp',
    /* The space step names stay the default set: semantic tokens point at
       `--space-8`, so a pack may scale the base, never rename a step. */
    sizing: { base: 4.5 },
    scale: {
      roles: {
        display: { size: '2.75rem', leading: '1', weight: 700, fluid: ['2rem', '3rem'] },
        body: { size: '1rem', leading: '1.65', weight: 400, fluid: ['0.9375rem', '1.0625rem'] },
      },
    },
    elevation: {
      levels: { 3: { shadow: '0 6px 24px oklch(0 0 0 / .12)', shadowDark: '0 6px 24px oklch(0 0 0 / .45)' } },
    },
    states: { hover: 0.1 },
    layout: {
      maxWidth: '1280px',
      gutter: '40px',
      gutterCompact: '28px',
      columns: 4,
      breakpoints: { lg: '900px' },
      responsive: { lg: { columns: 8 } },
    },
  },
});
