/* The Material 3 pack must be the reference palette, not a solved ramp. These
   gates freeze the baseline tones from `_md-ref-palette.scss` (v0_192, the
   m3.material.io default) and prove every colour the pack emits is one of them.

   The pack is a template, not a generator: a new hue or a re-solve would show
   up here as a hex that is not a reference tone. That is the whole point — the
   earlier defects were solved values (an amber `--color-accent-fg` on a violet
   brand) hiding behind correct role fills. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { getThemePack } from '../../packages/theme/packs/index.ts';
import { resolvePackConfig } from '../../packages/theme/pack.ts';
import { computeTheme } from '../../packages/theme/tokens.ts';

const theme = computeTheme(resolvePackConfig(getThemePack('material-3')).config);

const REFERENCE = {
  primary: {
    0: '#000000', 10: '#21005D', 20: '#381E72', 30: '#4F378B', 40: '#6750A4',
    50: '#7F67BE', 60: '#9A82DB', 70: '#B69DF8', 80: '#D0BCFF', 90: '#EADDFF',
    95: '#F6EDFF', 99: '#FFFBFE', 100: '#FFFFFF',
  },
  secondary: {
    0: '#000000', 10: '#1D192B', 20: '#332D41', 30: '#4A4458', 40: '#625B71',
    50: '#7A7289', 60: '#958DA5', 70: '#B0A7C0', 80: '#CCC2DC', 90: '#E8DEF8',
    95: '#F6EDFF', 99: '#FFFBFE', 100: '#FFFFFF',
  },
  tertiary: {
    0: '#000000', 10: '#31111D', 20: '#492532', 30: '#633B48', 40: '#7D5260',
    50: '#986977', 60: '#B58392', 70: '#D29DAC', 80: '#EFB8C8', 90: '#FFD8E4',
    95: '#FFECF1', 99: '#FFFBFA', 100: '#FFFFFF',
  },
  error: {
    0: '#000000', 10: '#410E0B', 20: '#601410', 30: '#8C1D18', 40: '#B3261E',
    50: '#DC362E', 60: '#E46962', 70: '#EC928E', 80: '#F2B8B5', 90: '#F9DEDC',
    95: '#FCEEEE', 99: '#FFFBF9', 100: '#FFFFFF',
  },
  /* The neutral ramp carries the surface intermediates as well: M3 names a
     tone per container, not one per ten. */
  neutral: {
    0: '#000000', 4: '#0F0D13', 6: '#141218', 10: '#1D1B20', 12: '#211F26',
    17: '#2B2930', 20: '#322F35', 22: '#36343B', 24: '#3B383E', 30: '#48464C',
    40: '#605D64', 50: '#79767D', 60: '#938F96', 70: '#AEA9B1', 80: '#CAC5CD',
    87: '#DED8E1', 90: '#E6E0E9', 92: '#ECE6F0', 94: '#F3EDF7', 95: '#F5EFF7',
    96: '#F7F2FA', 98: '#FEF7FF', 99: '#FFFBFF', 100: '#FFFFFF',
  },
  'neutral-variant': {
    0: '#000000', 10: '#1D1A22', 20: '#322F37', 30: '#49454F', 40: '#605D66',
    50: '#79747E', 60: '#938F99', 70: '#AEA9B4', 80: '#CAC4D0', 90: '#E7E0EC',
    95: '#F5EEFA', 99: '#FFFBFE', 100: '#FFFFFF',
  },
};

/* M3 defines no success or warning. Both ramps are generated on the M3 tone
   ladder at the primary chroma profile, so they read as tones, not neon.
   Keyed by Merlin rung: rung 950 carries tone 0. */
const EXTENSION = {
  success: {
    50: '#E7F6E7', 100: '#D1EDD1', 200: '#A2DAA3', 300: '#77C57A', 400: '#5BA85F',
    500: '#3F8D44', 600: '#26742E', 700: '#075B17', 800: '#02400D', 900: '#002904',
    950: '#000000',
  },
  warning: {
    50: '#FDEFDF', 100: '#F9DFC2', 200: '#F1BE84', 300: '#E39F48', 400: '#C68326',
    500: '#A56B11', 600: '#87560B', 700: '#684105', 800: '#4A2D01', 900: '#301A00',
    950: '#000000',
  },
};

const MEMBERS = new Set(
  [...Object.values(REFERENCE), ...Object.values(EXTENSION)]
    .flatMap((palette) => Object.values(palette))
    .map((hex) => hex.toUpperCase()),
);
const HEX = /^#[0-9a-f]{6}$/i;

/* Illustration washes are OKLab blends of two reference tones, not palette
   steps of their own. Every other colour the pack emits must be a tone. */
const hexValues = (map: Record<string, string>): Array<[string, string]> => Object.entries(map)
  .filter(([token, value]) => HEX.test(value) && !token.startsWith('--art-wash-'))
  .map(([token, value]) => [token, value.toUpperCase()]);

test('material-3: every colour value is a reference tone', () => {
  const tokens = [
    ...hexValues(theme.primitives),
    ...hexValues(theme.semanticLight),
    ...hexValues(theme.semanticDark),
  ];
  const stray = tokens.filter(([, value]) => !MEMBERS.has(value));
  assert.deepEqual(stray, [], 'a colour outside the M3 reference palette means the ramp was solved');
});

test('material-3: role inks are the M3 role tones', () => {
  const tone = (ramp: keyof typeof REFERENCE, step: number): string =>
    (REFERENCE[ramp] as Record<number, string>)[step];
  assert.equal(theme.semanticLight['--color-primary'], tone('primary', 40), 'light fill');
  assert.equal(theme.semanticLight['--color-primary-fg'], tone('primary', 40), 'light ink');
  assert.equal(theme.semanticLight['--color-accent-fg'], tone('secondary', 40), 'the second role is M3 secondary');
  assert.equal(theme.semanticLight['--color-primary-subtle'], tone('primary', 95));
  assert.equal(theme.semanticLight['--color-primary-container'], tone('primary', 90));
  assert.equal(theme.semanticLight['--on-primary-container'], tone('primary', 10));
  assert.equal(theme.semanticLight['--text-primary'], tone('neutral', 10));
  assert.equal(theme.semanticLight['--text-secondary'], tone('neutral-variant', 30));
  assert.equal(theme.semanticLight['--border-muted'], tone('neutral-variant', 80));

  assert.equal(theme.semanticDark['--color-primary'], tone('primary', 80), 'dark fill');
  assert.equal(theme.semanticDark['--color-primary-fg'], tone('primary', 80), 'dark ink');
  assert.equal(theme.semanticDark['--on-primary'], tone('primary', 20), 'dark ink on a tone-80 fill');
  assert.equal(theme.semanticDark['--color-primary-container'], tone('primary', 30));
  assert.equal(theme.semanticDark['--surface-1'], tone('neutral', 6));
  assert.equal(theme.semanticDark['--surface-5'], tone('neutral', 22));
  /* The baseline scheme prints #E6E1E5 for on-surface; tone 90 is #E6E0E9.
     Staying on the tone keeps the pack provably palette-only. */
  assert.equal(theme.semanticDark['--text-primary'], tone('neutral', 90));
});

test('material-3: the extension ramps stay frozen', () => {
  for (const [role, tones] of Object.entries(EXTENSION)) {
    const emitted = Object.fromEntries(
      theme.palettes[role].map((shade) => [String(shade.name), shade.hex.toUpperCase()]),
    );
    for (const [step, hex] of Object.entries(tones)) {
      assert.equal(emitted[step], hex, `${role}-${step}`);
    }
  }
});

test('material-3: shape is the M3 scale, one token per consumer', () => {
  assert.equal(theme.componentSemantic['--control-radius'], 'var(--radius-full)', 'buttons are stadiums');
  assert.equal(theme.componentSemantic['--field-radius'], 'var(--radius-sm)', 'text fields are 4 dp');
  assert.equal(theme.primitives['--radius-lg'], '12px', 'cards');
});

test('material-3: motion is M3 duration, M3 curve', () => {
  assert.deepEqual(theme.motion.durations,
    { instant: '100ms', fast: '200ms', base: '300ms', slow: '500ms', drift: '20s', orbit: '36s' });
  assert.equal(theme.motion.easing.standard, 'cubic-bezier(0.2, 0, 0, 1)');
  assert.equal(theme.states.hover, 0.08, 'the M3 state layer the engine defaults to');
});
