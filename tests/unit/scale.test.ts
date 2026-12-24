import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTheme } from '../../packages/theme/tokens.ts';
import { resolveScale } from '../../packages/theme/scale.ts';
import { typeLaw } from '../../packages/theme/typography.ts';
import { resolveFonts, familySlope, TYPE_PRESETS } from '../../packages/theme/fonts.ts';

test('layout: fluid scales are bounded and zoom-safe', () => {
  const scale = resolveScale();
  const display = scale.roles.display;
  assert.deepEqual(display.fluid, ['1.875rem', '3rem']);
  const css = computeTheme().primitives['--font-size-display'];
  assert.match(css, /clamp\(/);
  assert.match(css, /rem \+/);
  assert.match(css, /vw/);
  assert.throws(() => resolveScale({ roles: { display: { size: '3rem', leading: '1', fluid: ['4rem', '2rem'] } } }), /min must be below max/);
  assert.throws(() => resolveScale({ range: ['90rem', '20rem'] }), /min must be below max/);
  assert.doesNotThrow(() => resolveScale({ range: ['20rem', '80rem'] }));
});

test('layout: fluid endpoints keep the type ladder monotonic', () => {
  const scale = resolveScale();
  for (const preset of Object.keys(TYPE_PRESETS)) {
    const fonts = resolveFonts({ preset });
    const problems = typeLaw({
      posture: TYPE_PRESETS[preset as keyof typeof TYPE_PRESETS].posture,
      fonts,
      scale,
      slopeOf: familySlope,
    });
    assert.deepEqual(problems, [], preset);
  }
});
