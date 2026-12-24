/* Paper proves: a low-chroma climate read as stock and ink, a reading rhythm
   built from one scale (long body leading, modest display), a humanist face
   with a mono caption, an airy space base, and a measured page.

   Every colour here is the engine's own solve for the declared hue and
   chroma: the bronze action fill, the warm neutrals, and the surfaces all
   follow from the climate. Nothing is pinned, so the pack moves with the
   engine instead of approximating another brand's palette. */

import { defineThemePack } from '../pack.ts';

export default defineThemePack({
  id: 'paper',
  label: 'Paper',
  config: {
    primaryHue: 70,
    accentHue: 255,
    chroma: { primary: 0.5, accent: 0.45, neutral: 0.02 },
    /* The climate solves a lime tertiary beside a lime success. Pin the
       decorative role so the status pair stays readable at a glance. */
    roleHues: { tertiary: 320 },
    /* Atkinson carries body and headings; the mono caption keeps the print
       register without borrowing a serif that belongs to another brand. */
    families: { preset: 'hyperlegible' },
    sizing: { base: 4.5, density: 1.06 },
    scale: {
      roles: {
        display: { size: '2.5rem', leading: '1.05', weight: 600, fluid: ['1.875rem', '2.75rem'] },
        title: { size: '1.875rem', leading: '1.15', weight: 600, fluid: ['1.5rem', '2rem'] },
        heading: { size: '1.5rem', leading: '1.3', weight: 600, fluid: ['1.35rem', '1.625rem'] },
        lede: { size: '1.25rem', leading: '1.65', weight: 400, fluid: ['1.125rem', '1.375rem'] },
        body: { size: '1.0625rem', leading: '1.75', weight: 400, fluid: ['1rem', '1.125rem'] },
        control: { size: '0.875rem', leading: '1.5', weight: 500 },
        label: { size: '0.8125rem', leading: '1.5', weight: 500 },
        meta: { size: '0.6875rem', leading: '1.4', weight: 500 },
      },
    },
    layout: { maxWidth: '1080px', gutter: '40px', gutterCompact: '24px' },
  },
});
