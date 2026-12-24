/* Material 3 is a tone map, not a solved ramp. This pack therefore declares no
   hue and no chroma: every rung of every ramp carries an exact tone from the
   baseline reference palette (`_md-ref-palette.scss`, v0_192).

   Rung -> tone is bijective over the eleven tones M3 roles actually use:

     50    100   200   300   400   500   600   700   800   900   950
     95     90    80    70    60    50    40    30    20    10     0

   Two consequences: the light `-fg` ink is tone 40 (`primary`), which is M3's
   own on-surface accent, and `-container` is tone 90. The engine reads fixed
   rungs per theme (600/300 for `-fg`, 100/800 for `-container`, 950 for
   `-on-container`), so the handful of tokens whose M3 tone is not the rung's
   tone are pinned in `semantic` below. That is the whole reconciliation.

   `neutral` uses the neutral-variant ramp: M3 puts on-surface-variant, outline
   and outline-variant on NV tones, and this one ramp serves all three. The pure
   N tones are surfaces, and surfaces are pinned.

   M3 defines no success or warning. Leaving them to the solver ships neon
   (#44e994) beside muted tones, so both ramps are generated on the same tone
   ladder at the primary ramp's chroma profile. They are a Merlin extension,
   frozen in `tests/unit/material-palette.test.ts` like every other value here.

   Substitutions: type is the real one, the `roboto` preset carries Roboto and
   Roboto Mono, and the icon kit is Material Symbols itself (outlined, weight
   400). */

import { defineThemePack } from '../pack.ts';

/* The eleven rungs of every Merlin ramp, in order. */
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const ramp = (values: string[]) => Object.fromEntries(STEPS.map((step, i) => [String(step), `#${values[i]}`]));

/* M3 elevation is mode-independent: the key-and-ambient pair is the same in
   light and dark. Naming both fields keeps the axis rule explicit without
   repeating every value twice. */
const m3Elevation = (shadow: string) => ({ shadow, shadowDark: shadow });

export default defineThemePack({
  id: 'material-3',
  label: 'Material 3',
  config: {
    palette: {
      primary: {
        ...ramp(['F6EDFF', 'EADDFF', 'D0BCFF', 'B69DF8', '9A82DB', '7F67BE', '6750A4', '4F378B', '381E72', '21005D', '000000']),
        'cta-light': '#6750A4', 'cta-dark': '#D0BCFF',
      },
      /* M3's secondary has no axis home; `accent` carries it. */
      accent: {
        ...ramp(['F6EDFF', 'E8DEF8', 'CCC2DC', 'B0A7C0', '958DA5', '7A7289', '625B71', '4A4458', '332D41', '1D192B', '000000']),
        'cta-light': '#625B71', 'cta-dark': '#CCC2DC',
      },
      tertiary: {
        ...ramp(['FFECF1', 'FFD8E4', 'EFB8C8', 'D29DAC', 'B58392', '986977', '7D5260', '633B48', '492532', '31111D', '000000']),
        'cta-light': '#7D5260', 'cta-dark': '#EFB8C8',
      },
      error: {
        ...ramp(['FCEEEE', 'F9DEDC', 'F2B8B5', 'EC928E', 'E46962', 'DC362E', 'B3261E', '8C1D18', '601410', '410E0B', '000000']),
        'cta-light': '#B3261E', 'cta-dark': '#F2B8B5',
      },
      /* Merlin extension: no M3 reference. Generated on the M3 tone ladder at
         the primary chroma profile, so they read tonal, not neon. */
      success: {
        ...ramp(['E7F6E7', 'D1EDD1', 'A2DAA3', '77C57A', '5BA85F', '3F8D44', '26742E', '075B17', '02400D', '002904', '000000']),
        'cta-light': '#26742E', 'cta-dark': '#A2DAA3',
      },
      warning: {
        ...ramp(['FDEFDF', 'F9DFC2', 'F1BE84', 'E39F48', 'C68326', 'A56B11', '87560B', '684105', '4A2D01', '301A00', '000000']),
        'cta-light': '#87560B', 'cta-dark': '#F1BE84',
      },
      neutral: {
        ...ramp(['F5EEFA', 'E7E0EC', 'CAC4D0', 'AEA9B4', '938F99', '79747E', '605D66', '49454F', '322F37', '1D1A22', '000000']),
        /* Unused as a CTA, but a solved value would break the reference gate. */
        'cta-light': '#49454F', 'cta-dark': '#CAC4D0',
      },
    },
    families: { preset: 'roboto' },
    iconKit: 'material-symbols',
    /* M3 has no semibold rung: its emphasis step is 500. */
    weights: { regular: 400, medium: 500, semibold: 500, bold: 700 },
    /* M3's fifteen roles, expressed through the seven the kit reads. No M3-only
       name is added: a second name for one size is drift, and no component
       reads one. */
    scale: {
      roles: {
        display: { size: '3.5625rem', leading: '1.123', tracking: '-0.015625rem', weight: 400, fluid: ['2.5rem', '3.5625rem'] },
        title: { size: '1.75rem', leading: '1.286', tracking: '0', weight: 400, fluid: ['1.5rem', '1.75rem'] },
        heading: { size: '1.5rem', leading: '1.333', tracking: '0', weight: 400, fluid: ['1.35rem', '1.5rem'] },
        lede: { size: '1.375rem', leading: '1.273', tracking: '0', weight: 400, fluid: ['1.2rem', '1.375rem'] },
        body: { size: '1rem', leading: '1.5', tracking: '0.03125rem', weight: 400, fluid: ['0.9375rem', '1rem'] },
        control: { size: '0.875rem', leading: '1.429', tracking: '0.00625rem', weight: 500 },
        label: { size: '0.75rem', leading: '1.333', tracking: '0.03125rem', weight: 500 },
        caption: { size: '0.75rem', leading: '1.333', tracking: '0.025rem', weight: 400 },
        meta: { size: '0.6875rem', leading: '1.455', tracking: '0.03125rem', weight: 500 },
      },
    },
    /* M3 shape scale: extra-small 4, small 8, medium 12, large 16, full. The
       28 (dialogs, sheets) has no consumer in this kit. */
    radius: {
      scale: { none: '0', sm: '4px', md: '8px', lg: '12px', xl: '16px', full: '9999px' },
      control: 'full',
      field: 'sm',
    },
    components: {
      /* 40 dp button, 32 dp chip. */
      '--control-pad-md': '0.625rem 1.5rem',
      '--control-pad-sm': '0.375rem 1rem',
      '--control-pad-lg': '0.875rem 1.5rem',
      '--control-gap': '0.5rem',
    },
    /* M3's five levels: a key plus an ambient shadow. Depth is also tonal, so
       each level names the container it lifts to. */
    elevation: {
      levels: {
        1: { ...m3Elevation('0 1px 2px oklch(0 0 0 / .3), 0 1px 3px 1px oklch(0 0 0 / .15)'), surface: 'var(--surface-2)' },
        2: { ...m3Elevation('0 1px 2px oklch(0 0 0 / .3), 0 2px 6px 2px oklch(0 0 0 / .15)'), surface: 'var(--surface-3)' },
        3: { ...m3Elevation('0 1px 3px oklch(0 0 0 / .3), 0 4px 8px 3px oklch(0 0 0 / .15)'), surface: 'var(--surface-4)' },
        4: { ...m3Elevation('0 2px 3px oklch(0 0 0 / .3), 0 6px 10px 4px oklch(0 0 0 / .15)'), surface: 'var(--surface-5)' },
        5: { ...m3Elevation('0 4px 4px oklch(0 0 0 / .3), 0 8px 12px 6px oklch(0 0 0 / .15)'), surface: 'var(--surface-5)' },
      },
    },
    /* Interaction states and easing are the engine defaults, and M3 is where
       they came from: a copy here would be a second source of truth. The
       durations are M3's own and are longer at every step. */
    motion: {
      durations: { instant: '100ms', fast: '200ms', base: '300ms', slow: '500ms' },
    },
    semantic: {
      light: {
        /* Pure N tones; the engine reads surface rungs that are N or NV. */
        '--surface-1': '#FEF7FF', '--surface-2': '#F7F2FA', '--surface-3': '#F3EDF7',
        '--surface-4': '#ECE6F0', '--surface-5': '#E6E0E9',
        '--text-primary': '#1D1B20', '--text-secondary': '#49454F',
        /* M3 has no muted role: neutral-variant tone 40 is the lowest tone
           that still clears AA on both light surfaces. */
        '--text-muted': '#605D66',
        '--border-muted': '#CAC4D0', '--border-default': '#79747E', '--border-strong': '#49454F',
        '--bg-inverse': '#322F35', '--text-inverse': '#F5EFF7',
        '--scrim': 'oklch(0 0 0 / .32)',
        /* Ramp 950 is tone 0; M3's container ink is tone 10. */
        '--on-primary-container': '#21005D', '--on-accent-container': '#1D192B',
        '--on-tertiary-container': '#31111D', '--on-error-container': '#410E0B',
        '--on-success-container': '#002904', '--on-warning-container': '#301A00',
        /* Ramp 950 is tone 0; M3's outline ink is tone 10. */
        '--brand-outline': '#21005D',
      },
      dark: {
        '--surface-1': '#141218', '--surface-2': '#1D1B20', '--surface-3': '#211F26',
        '--surface-4': '#2B2930', '--surface-5': '#36343B',
        '--text-primary': '#E6E0E9', '--text-secondary': '#CAC4D0', '--text-muted': '#938F99',
        '--border-muted': '#49454F', '--border-default': '#938F99', '--border-strong': '#CAC4D0',
        '--bg-inverse': '#E6E0E9', '--text-inverse': '#322F35',
        /* Tone 80 fills take a tone-10 ink, not black. */
        '--on-primary': '#381E72', '--on-accent': '#332D41', '--on-tertiary': '#492532',
        '--on-error': '#601410', '--on-success': '#002904', '--on-warning': '#301A00',
        /* Dark `-fg` reads rung 300 (tone 70); M3 uses tone 80. */
        '--color-primary-fg': '#D0BCFF', '--color-accent-fg': '#CCC2DC',
        '--color-tertiary-fg': '#EFB8C8', '--color-error-fg': '#F2B8B5',
        '--color-success-fg': '#A2DAA3', '--color-warning-fg': '#F1BE84',
        /* Dark containers and subtle wells are tone 30; rungs 800/950 are
           tones 20/0. */
        '--color-primary-container': '#4F378B', '--color-accent-container': '#4A4458',
        '--color-tertiary-container': '#633B48', '--color-error-container': '#8C1D18',
        '--color-success-container': '#075B17', '--color-warning-container': '#684105',
        '--color-primary-subtle': '#4F378B', '--color-accent-subtle': '#4A4458',
        '--color-tertiary-subtle': '#633B48', '--color-error-subtle': '#8C1D18',
        '--color-success-subtle': '#075B17', '--color-warning-subtle': '#684105',
        '--surface-tint': '#D0BCFF', '--focus-ring': '#D0BCFF',
        '--brand-outline': '#21005D',
      },
    },
  },
});
