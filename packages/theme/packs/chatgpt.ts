/* ChatGPT proves: a fully achromatic brand (every chroma at zero), a declared
   eleven-step neutral ramp so nothing tints the greys, low state opacities,
   near-flat elevation, and a wide product shell with airy controls.

   The container is the app shell, not the reading measure: the product is a
   wide window with a centred column inside it, so the pack keeps the page wide
   and lets each page choose its own measure.

   Substitution: the brand sans is proprietary and not bundled; Geist carries
   the roles. */

import { defineThemePack } from '../pack.ts';

export default defineThemePack({
  id: 'chatgpt',
  label: 'ChatGPT',
  config: {
    roleHues: { neutral: 0 },
    chroma: { neutral: 0, primary: 0, accent: 0, tertiary: 0 },
    palette: {
      /* The primary button is inverted ink, never a brand colour. */
      primary: { 'cta-light': '#0d0d0d', 'cta-dark': '#ededed' },
      neutral: {
        50: '#ffffff', 100: '#f9f9f9', 200: '#ececec', 300: '#d9d9d9', 400: '#b4b4b4',
        500: '#8f8f8f', 600: '#6e6e6e', 700: '#4f4f4f', 800: '#333333', 900: '#1f1f1f',
        950: '#0d0d0d',
      },
    },
    /* The page ink is the action. The accent stays decorative grey. */
    action: 'primary',
    families: { preset: 'geist' },
    /* UI text is 16px in the product, not a 13px caption: the control role is
       the reader's default size and the buttons follow it. */
    scale: {
      roles: {
        body: { size: '1rem', leading: '1.6', weight: 400, fluid: ['0.9375rem', '1rem'] },
        control: { size: '0.9375rem', leading: '1.4', weight: 500 },
      },
    },
    radius: {
      scale: { sm: '4px', md: '8px', lg: '12px', xl: '16px', full: '9999px' },
      dot: '50%',
      /* OpenAI spends pills on controls and small radii on surfaces. */
      control: 'full',
    },
    sizing: { base: 4.5 },
    components: { '--control-pad-md': '0.625rem 1rem' },
    elevation: {
      levels: {
        1: { shadow: '0 1px 2px oklch(0 0 0 / .04)', shadowDark: '0 1px 2px oklch(0 0 0 / .20)' },
        2: { shadow: '0 2px 6px oklch(0 0 0 / .05)', shadowDark: '0 2px 6px oklch(0 0 0 / .25)' },
        3: { shadow: '0 4px 12px oklch(0 0 0 / .05)', shadowDark: '0 4px 12px oklch(0 0 0 / .20)' },
      },
    },
    states: { hover: 0.05, pressed: 0.1 },
    layout: { maxWidth: '1320px' },
    /* The engine tints its light surface with the brand hue. This brand has no
       hue, so the surface is stated: the app's own greys. */
    semantic: { light: { '--surface-2': '#f9f9f9' } },
  },
});
