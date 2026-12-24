/* The cast is the depth ladder's SVG form. One owner: the shadow. These gates
   prove the derivation keeps the shadow's offset, blur, and colour, drops what
   a `drop-shadow` cannot express, and never invents a cast for an elevation
   that paints a hairline. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { castOf, DEFAULT_ELEVATION } from './elevation.ts';
import { computeTheme } from './tokens.ts';

test('elevation: a cast is the shadow as a drop-shadow', () => {
  assert.equal(
    castOf('0 4px 16px oklch(0 0 0 / .10), 0 2px 4px oklch(0 0 0 / .04)'),
    'drop-shadow(0 4px 16px oklch(0 0 0 / .10)) drop-shadow(0 2px 4px oklch(0 0 0 / .04))',
  );
  /* A comma inside a colour is not a layer boundary. */
  assert.equal(
    castOf('0 1px 2px rgba(0, 0, 0, .2)'),
    'drop-shadow(0 1px 2px rgba(0, 0, 0, .2))',
  );
});

test('elevation: a rung with no visible outer layer casts nothing', () => {
  assert.equal(castOf('none'), undefined);
  assert.equal(castOf('inset 0 2px 4px oklch(0 0 0 / .2)'), undefined);
  assert.equal(castOf('0 0 0 1px oklch(0 0 0 / .2)'), undefined, 'a ring paints no cast');
});

test('elevation: a spread is dropped and the cast keeps the rest', () => {
  assert.equal(
    castOf('0 2px 6px 2px oklch(0 0 0 / .2)'),
    'drop-shadow(0 2px 6px oklch(0 0 0 / .2))',
  );
});

test('elevation: every emitted rung carries its own cast', () => {
  const theme = computeTheme();
  for (const [name, level] of Object.entries(DEFAULT_ELEVATION.levels)) {
    assert.equal(theme.semanticLight[`--elevation-${name}-cast`], castOf(level.shadow), `light ${name}`);
    assert.equal(theme.semanticDark[`--elevation-${name}-cast`], castOf(level.shadowDark ?? level.shadow), `dark ${name}`);
  }
});

test('elevation: a shadow override moves its cast', () => {
  const shadow = '0 1px 2px oklch(0 0 0 / .2)';
  const theme = computeTheme({ semantic: { light: { '--elevation-3': shadow } } });
  assert.equal(theme.semanticLight['--elevation-3'], shadow);
  assert.equal(theme.semanticLight['--elevation-3-cast'], castOf(shadow));
});
