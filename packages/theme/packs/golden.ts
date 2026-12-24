/* The test pack. It exists to prove that every axis is reachable from one
   declared bundle: a golden test reads the resolved theme, not this file, so a
   renamed axis fails here before it ships. Not registered: no picker, no report
   row, no docs count. */

import { defineThemePack } from '../pack.ts';

export default defineThemePack({
  id: 'golden',
  label: 'Golden',
  config: {
    primaryHue: 160,
    accentHue: 300,
    roleHues: { neutral: 160, warning: 60, tertiary: 20 },
    chroma: { neutral: 0, primary: 0.5, tertiary: 0.8 },
    palette: { primary: { 500: '#123456' } },
    action: 'primary',
    families: { preset: 'geist', overrides: { heading: 'Newsreader' } },
    weights: { semibold: 650 },
    scale: {
      roles: {
        display: { size: '3rem', leading: '1', weight: 700, fluid: ['2rem', '4rem'] },
        lede: { size: '1.3rem', leading: '1.5', tracking: '-0.01em', fluid: ['1.15rem', '1.4rem'] },
      },
    },
    iconKit: 'pixel',
    radius: {
      scale: { none: '0', sm: '8px', md: '14px', lg: '20px', xl: '28px', full: '9999px' },
      dot: '25%',
      control: 'lg',
      field: 'sm',
    },
    sizing: { base: 5, density: 1.1, typeDensity: 0.9 },
    layout: {
      maxWidth: '1400px',
      gutter: '64px',
      gutterCompact: '24px',
      columns: 4,
      breakpoints: { md: '700px' },
      stackBelow: 'lg',
      gridGap: 'var(--space-gap-lg)',
      responsive: { md: { columns: 8 } },
    },
    measure: { prose: '62ch', lede: '46ch' },
    elevation: {
      levels: {
        1: { shadow: 'none', shadowDark: '0 0 0 1px oklch(0 0 0 / .2)' },
        4: {
          shadow: '0 8px 32px oklch(0 0 0 / .14)',
          shadowDark: '0 8px 32px oklch(0 0 0 / .45)',
          surface: 'var(--surface-3)',
        },
      },
    },
    states: { hover: 0.1, pressed: 0.2 },
    semantic: {
      light: { '--surface-1': '#ffffff' },
      dark: { '--elevation-2': '0 0 0 1px oklch(0 0 0 / .2)' },
    },
    components: { '--control-pad-md': '0.5rem 0.75rem' },
    motion: { durations: { fast: '120ms' }, easing: { standard: 'linear' } },
  },
});
