/* Claude: cream paper, ink type, one clay accent.

   The identity is not the hue — it is the contrast between near-black ink and
   warm paper, a light serif display face at editorial scale, a 15px UI grid,
   and a single clay mark used as accent. So the pack declares the axes that
   carry those: a near-achromatic neutral ramp at the brand's hue, an ink
   action fill (clay is the accent, not the button), the brand's fluid type
   ladder at weight 500, and its 90rem page.

   Substitution: the brand faces are proprietary; Geist carries the sans roles
   and Newsreader the serif display role. Prose stays sans — the brand's body
   copy is sans, and a serif prose role would invent a voice it does not have. */

import { defineThemePack } from '../pack.ts';

export default defineThemePack({
  id: 'claude',
  label: 'Claude',
  config: {
    primaryHue: 39,
    accentHue: 39,
    /* Clay is h 39; the paper ramp is h 95–107 at C .005–.014, far below the
       engine's default neutral chroma. Tertiary/success reuse the brand's
       lavender and sage, muted, instead of the engine's saturated defaults.
       Warning keeps its hue but drops to sand: the brand has no signal yellow. */
    roleHues: { neutral: 97, tertiary: 288, success: 172, error: 25 },
    chroma: {
      primary: 0.55, accent: 0.55, tertiary: 0.18, success: 0.1, error: 0.45,
      warning: 0.3, neutral: 0.008,
    },
    palette: {
      /* The ramp and every badge stay clay; only the action fill is ink. */
      primary: { 500: '#d97757', 'cta-light': '#141413', 'cta-dark': '#faf9f5' },
      accent: { cta: '#d97757' },
    },
    /* Clay is the accent, not the button: the reader clicks the page ink. */
    action: 'primary',
    families: { preset: 'geist', overrides: { heading: 'Newsreader', caption: 'Geist' } },
    /* Button reads `semibold`; the brand's CTA is 500. */
    weights: { semibold: 500 },
    /* The brand ladder: display-1, headline-2, headline-3, body-large-1,
       body-3/2, caption, micro. Fluid ends are the brand's clamps verbatim;
       tracking is normal, so it is stated rather than derived. */
    scale: {
      roles: {
        display: {
          size: '3.5rem',
          fluid: ['2.625rem', '4.5rem'],
          leading: '1.1',
          weight: 500,
          tracking: '0',
        },
        title: {
          size: '2.25rem',
          fluid: ['1.875rem', '2.75rem'],
          leading: '1.2',
          weight: 500,
          tracking: '0',
        },
        heading: {
          size: '2rem',
          fluid: ['1.75rem', '2.25rem'],
          leading: '1.3',
          weight: 500,
          tracking: '0',
        },
        lede: {
          size: '1.4rem',
          fluid: ['1.375rem', '1.5rem'],
          leading: '1.6',
          weight: 400,
          tracking: '0',
        },
        subhead: { size: '1.5rem', leading: '1.4', weight: 500, tracking: '0' },
        body: { size: '0.9375rem', leading: '1.6', weight: 400, tracking: '0', fluid: ['0.9375rem', '1rem'] },
        control: { size: '0.9375rem', leading: '1', weight: 500, tracking: '0' },
        label: { size: '0.75rem', leading: '1.6', weight: 500, tracking: '0' },
        caption: { size: '0.75rem', leading: '1.6', weight: 500, tracking: '0' },
        meta: { size: '0.625rem', leading: '1.6', weight: 500, tracking: '0' },
      },
    },
    /* 6/8 are the brand's control and field radii; xl is its panel radius.
       The 16px rung is the cost of a six-rung scale. */
    radius: {
      scale: { sm: '6px', md: '8px', lg: '12px', xl: '24px', full: '9999px' },
      dot: '50%',
    },
    /* The brand's own section rhythm reaches 8rem and 12rem. */
    sizing: { base: 4, steps: [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 48] },
    layout: { maxWidth: '1440px', gutter: '64px', gutterCompact: '32px' },
    /* Brand shadows: a soft cast, never a hard edge. Dark keeps the geometry
       and deepens the alpha; the cast stays one layer, never a key plus halo. */
    elevation: {
      levels: {
        1: { shadow: '0 2px 8px rgb(0 0 0 / .04)', shadowDark: '0 2px 8px rgb(0 0 0 / .24)' },
        2: { shadow: '0 4px 20px rgb(0 0 0 / .04)', shadowDark: '0 4px 20px rgb(0 0 0 / .28)' },
        3: { shadow: '0 4px 16px rgb(0 0 0 / .10)', shadowDark: '0 4px 16px rgb(0 0 0 / .40)' },
      },
    },
    /* Ink and the white card surface are brand values, not ramp steps: the
       engine's neutral-900 sits two lightness steps above the brand ink, and
       `--surface-2` would inherit the primary hue as a pink cast. */
    semantic: {
      light: {
        '--surface-1': '#faf9f5',
        '--surface-2': '#ffffff',
        '--surface-3': '#f0eee6',
        '--text-primary': '#141413',
        '--text-secondary': '#5e5d59',
        /* The action fill is the page ink, so its tint family is neutral too:
           a clay-600 ink step or a clay-50 panel would be a hue the brand does
           not have. Clay survives on `--color-accent`. */
        '--color-primary-fg': '#5e5d59',
        '--color-primary-subtle': '#f0eee6',
        '--on-primary': '#faf9f5',
        '--border-muted': '#e8e6dc',
        /* WCAG 2.2 SC 1.4.11: this border is a field's only boundary, so it
           holds 3:1 on both paper and white. */
        '--border-default': '#8f8d84',
        '--border-strong': '#6b6a64',
      },
      dark: {
        '--surface-1': '#141413',
        '--surface-2': '#262624',
        '--surface-3': '#30302e',
        '--text-primary': '#faf9f5',
        '--color-primary-fg': '#b7b7b6',
        '--color-primary-subtle': '#30302e',
        '--on-primary': '#141413',
        '--border-muted': '#4d4c48',
        '--border-default': '#7a7873',
      },
    },
  },
});
