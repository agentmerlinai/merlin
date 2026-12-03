/* Madder proves: a monospace-first preset held in a dye-rose climate, a sharp
   corner preset, a six-column grid, a small space base with tight density,
   explicit weights, and a hairline elevation world where level 1 casts no
   shadow.

   Every colour is the engine's solve for the declared hues and chroma; the
   brand earns its look from the climate, not from pinned fills. */

import { defineThemePack } from '../pack.js';

export default defineThemePack({
  id: 'madder',
  label: 'Madder',
  config: {
    primaryHue: 330,
    accentHue: 175,
    chroma: { primary: 0.55, accent: 0.5, neutral: 0.03 },
    families: { preset: 'monaspace' },
    weights: { regular: 400, medium: 450, semibold: 650, bold: 750 },
    scale: {
      roles: {
        display: { size: '2.25rem', leading: '1.1', weight: 650 },
        title: { size: '1.75rem', leading: '1.2', weight: 650 },
        body: { size: '0.9375rem', leading: '1.55', weight: 400 },
      },
    },
    iconKit: 'pixel',
    radius: 'sharp',
    sizing: { base: 3.5, density: 0.92 },
    layout: { columns: 6, maxWidth: '1120px' },
    /* A hairline is the depth: no blur, one ring. */
    elevation: {
      levels: {
        1: { shadow: 'none', shadowDark: '0 0 0 1px oklch(0 0 0 / .3)' },
        2: { shadow: '0 0 0 1px oklch(0 0 0 / .12)' },
        3: { shadow: '0 0 0 1px oklch(0 0 0 / .2), 0 2px 6px oklch(0 0 0 / .08)' },
      },
    },
    states: { hover: 0.12 },
  },
});
