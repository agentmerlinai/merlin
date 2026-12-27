/* The posture law is the machine-checked side of the type model. Every preset
   must resolve under its declared posture, and the guard must reject the three
   regressions the model exists to make unrepresentable: an oblique reading
   face, a mono reading voice without the technical posture, and a broken
   scale ladder. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE_PRESETS, familySlope, resolveFonts } from '../../packages/theme/fonts.ts';
import type { TypePresetKey } from '../../packages/theme/fonts.ts';
import { resolveScale } from '../../packages/theme/scale.ts';
import { typeLaw } from '../../packages/theme/typography.ts';

const SCALE = resolveScale();

function problemsFor(preset: TypePresetKey, fonts = resolveFonts({ preset }), scale = SCALE) {
  return typeLaw({
    posture: TYPE_PRESETS[preset as keyof typeof TYPE_PRESETS].posture,
    fonts,
    scale,
    slopeOf: familySlope,
  });
}

test('type posture: every preset resolves and holds the type law', () => {
  for (const preset of Object.keys(TYPE_PRESETS)) {
    assert.deepEqual(problemsFor(preset), [], preset);
  }
});

test('type posture: an oblique prose face fails', () => {
  const fonts = { ...resolveFonts({ preset: 'source' }), prose: 'ObliqueProbe' };
  const problems = typeLaw({
    posture: 'editorial',
    fonts,
    scale: SCALE,
    slopeOf: (family) => family === 'ObliqueProbe' ? 'oblique' : 'roman',
  });
  assert.match(problems.join('\n'), /voice\.prose: ObliqueProbe is not a roman face/);
});

test('type posture: a mono reading voice in an editorial posture fails', () => {
  const fonts = { ...resolveFonts({ preset: 'source' }), body: 'Source Code Pro' };
  assert.match(problemsFor('source', fonts).join('\n'), /declare posture "technical"/);
});

test('type posture: a non-monotonic ladder fails', () => {
  const scale = resolveScale();
  scale.roles.heading = { ...scale.roles.heading, size: '2rem', fluid: ['2rem', '2rem'] };
  assert.match(problemsFor('source', undefined, scale).join('\n'), /scale: title must be larger than heading/);
});
