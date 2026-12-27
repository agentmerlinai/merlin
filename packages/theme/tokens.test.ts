import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  CONTRAST_PAIRS, applyTheme, computeTheme, generateCSS, paintThemeSheet,
} from './tokens.ts';
import type { PaletteScale, PaletteShade, Theme, ThemeInput } from './tokens.ts';
import { RADIUS_KEYS, RADIUS_STYLES, radiusVars } from './kits.ts';
import type { RadiusKey, RadiusStyle } from './kits.ts';
import { REQUIRED_ROLES, resolveScale } from './scale.ts';
import { computeOptimalShade, maxGamutChroma, contrastRatio, oklchToHex } from './oklch.ts';
import { typeLaw } from './typography.ts';
import { resolveFonts, familySlope, TYPE_PRESETS } from './fonts.ts';
import type { OptimalShade } from './oklch.ts';

function paletteOf(palettes: Theme['palettes'], role: string): PaletteScale {
  const value = palettes[role];
  assert.ok(value, `palette ${role}`);
  return value;
}

function shadeOf(scale: PaletteScale, name: number): PaletteShade {
  const value = scale.find((shade) => shade.name === name);
  assert.ok(value, `shade ${name}`);
  return value;
}

function optimal(hue: number, bg: string): OptimalShade {
  const value = computeOptimalShade(hue, bg);
  assert.ok(value);
  return value;
}

describe('computeTheme()', () => {
  it('does not throw for default args', () => {
    assert.doesNotThrow(() => computeTheme());
  });

  it('rejects null reset markers in direct input', () => {
    for (const input of [
      { action: null },
      { roleHues: { error: null } },
      { palette: { primary: { 500: null } } },
    ]) assert.throws(() => computeTheme(input as unknown as ThemeInput));
  });

  it('does not throw for boundary hues', () => {
    assert.doesNotThrow(() => computeTheme({ primaryHue: 0, accentHue: 0 }));
    assert.doesNotThrow(() => computeTheme({ primaryHue: 360, accentHue: 360 }));
  });

  it('returns every resolved axis and token layer', () => {
    const result = computeTheme();
    for (const layer of ['palettes', 'primitives', 'semanticLight', 'semanticDark',
      'spacingSemantic', 'componentSemantic', 'layoutSemantic', 'measureSemantic']) {
      assert.ok(layer in result, layer);
    }
    for (const axis of ['scale', 'weights', 'chroma', 'elevation', 'states']) {
      assert.ok(axis in result, axis);
    }
    /* Rhythm was never an axis a theme could name: the scale carries leading
       and tracking per role. A `rhythm` key would be a second vocabulary. */
    assert.equal('rhythm' in result, false, 'no rhythm tier');
  });

  it('primary palette has exactly 11 steps (50–950)', () => {
    const { palettes } = computeTheme();
    const steps = paletteOf(palettes, 'primary').filter(s => !s.isCTA);
    assert.equal(steps.length, 11);
  });

  it('semanticDark differs from semanticLight', () => {
    const { semanticLight, semanticDark } = computeTheme();
    const differs = Object.keys(semanticLight).some(k => semanticLight[k] !== semanticDark[k]);
    assert.ok(differs, 'semanticDark and semanticLight must not be identical');
  });

  it('is deterministic', () => {
    const args = { primaryHue: 200, accentHue: 45 };
    const a = computeTheme(args);
    const b = computeTheme(args);
    assert.deepEqual(a.semanticLight, b.semanticLight);
    assert.deepEqual(a.semanticDark, b.semanticDark);
    assert.deepEqual(a.primitives, b.primitives);
  });

  it('accent vibrancy: key shades use ≥95% of hue gamut (bell-center regression)', () => {
    // H90: gamut peaks at L≈0.86 → shade-200 was ~79% with fixed bell at L=0.6
    const { palettes: p90 } = computeTheme({ accentHue: 90 });
    const s200 = shadeOf(paletteOf(p90, 'accent'), 200);
    const g200 = maxGamutChroma(s200.L, s200.hue);
    assert.ok(s200.C / g200 >= 0.95,
      `accent H90/200: ${(s200.C/g200*100).toFixed(1)}% gamut — expected ≥95%`);

    // H90 shade-400 (existing check, keep it)
    const s400 = shadeOf(paletteOf(p90, 'accent'), 400);
    const g400 = maxGamutChroma(s400.L, s400.hue);
    assert.ok(s400.C / g400 >= 0.95,
      `accent H90/400: ${(s400.C/g400*100).toFixed(1)}% gamut — expected ≥95%`);

    // H280: gamut peaks at L≈0.49 → shade-600 still checked (was already passing)
    const { palettes: p280 } = computeTheme({ accentHue: 280 });
    const s600 = shadeOf(paletteOf(p280, 'accent'), 600);
    const g600 = maxGamutChroma(s600.L, s600.hue);
    assert.ok(s600.C / g600 >= 0.95,
      `accent H280/600: ${(s600.C/g600*100).toFixed(1)}% gamut — expected ≥95%`);
  });

  it('no scale shade exceeds its hue gamut boundary', () => {
    const { palettes } = computeTheme();
    for (const [role, scale] of Object.entries(palettes)) {
      for (const s of scale) {
        if (s.isCTA) continue;
        const gamut = maxGamutChroma(s.L, s.hue);
        assert.ok(s.C <= gamut + 0.001,
          `${role}/${s.name}: C=${s.C.toFixed(4)} exceeds gamut=${gamut.toFixed(4)}`);
      }
    }
  });
});

const luminance = (hex: string) => {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
};

/* Every ink family is calibrated for the surface it sits on. This gate keeps
   a role from being reused on a surface where its contrast falls under AA.
   The pair list is the engine's: one source, no local copy. */describe('foreground tokens hold AA on their paired surfaces', () => {
  const { semanticLight, semanticDark } = computeTheme();
  const pairs = CONTRAST_PAIRS.filter(({ min = 4.5 }) => min === 4.5);
  const modes: Array<[string, Record<string, string>]> = [['light', semanticLight], ['dark', semanticDark]];
  for (const [theme, semantic] of modes) {
    it(`${theme}: ink pairs reach 4.5:1`, () => {
      for (const { fg, bg, min } of pairs) {
        const floor = min ?? 4.5;
        const ratio = contrastRatio(semantic[fg] ?? '', semantic[bg] ?? '');
        assert.ok(ratio >= floor, `${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
      }
    });
  }
});

/* WCAG 2.2 SC 1.4.11: a focus ring, a control boundary, and a role-tinted
   container's edge are parts of the interface, not decoration. Each holds 3:1
   against what it marks, so a keyboard ring never disappears on a raised
   panel and a dashed tone edge never vanishes inside its own fill. */
describe('non-text tokens hold 3:1 on the surfaces they mark', () => {
  const { semanticLight, semanticDark } = computeTheme();
  const pairs = CONTRAST_PAIRS.filter(({ min }) => min === 3);
  const modes: Array<[string, Record<string, string>]> = [['light', semanticLight], ['dark', semanticDark]];
  for (const [theme, semantic] of modes) {
    it(`${theme}: non-text edges reach 3:1`, () => {
      for (const { fg, bg, min } of pairs) {
        const ratio = contrastRatio(semantic[fg] ?? '', semantic[bg] ?? '');
        assert.ok(ratio >= (min ?? 3), `${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
      }
    });
  }
});

describe('brand ink roles', () => {
  for (const primaryHue of [280, 235, 135, 12]) {
    it(`keeps the contour darkest at hue ${primaryHue}`, () => {
      const { semanticLight, semanticDark } = computeTheme({ primaryHue, accentHue: 90 });
      const modes: Array<[string, Record<string, string>]> = [['light', semanticLight], ['dark', semanticDark]];
  for (const [theme, semantic] of modes) {
        const outline = luminance(semantic['--brand-outline'] ?? '');
        const shadow = luminance(semantic['--brand-shadow'] ?? '');
        const body = luminance(semantic['--brand-body'] ?? '');
        const emboss = luminance(semantic['--brand-emboss'] ?? '');
        assert.ok(outline < shadow, `${theme}: contour must be darker than shadow`);
        assert.ok(shadow < body, `${theme}: shadow must be darker than body`);
        assert.ok(body < emboss, `${theme}: emboss must read above the body`);
        assert.ok((emboss + 0.05) / (body + 0.05) >= 1.8,
          `${theme}: emboss/body contrast is too low`);
        assert.match(semantic['--brand-accent'] ?? '', /^#[0-9a-f]{6}$/, `${theme}: accent is a colour`);
      }
    });
  }
});

describe('radius styles', () => {
  it('defaults to the soft scale', () => {
    const { primitives } = computeTheme();
    for (const key of RADIUS_KEYS) {
      assert.equal(primitives[`--radius-${key}`], RADIUS_STYLES.soft.scale[key], key);
    }
  });

  it('gives every style one distinct marker shape', () => {
    assert.deepEqual(
      Object.values(RADIUS_STYLES).map((preset) => preset.dot),
      ['50%', '0', '25%'],
      'circle, sharp square, rounded square'
    );
    for (const [style, preset] of Object.entries(RADIUS_STYLES)) {
      assert.equal(computeTheme({ radius: style as RadiusStyle }).primitives['--radius-dot'], preset.dot, style);
    }
  });

  it('keeps every style complete and nested panel > well > plate', () => {
    for (const [style, preset] of Object.entries(RADIUS_STYLES)) {
      assert.deepEqual(Object.keys(preset.scale).sort(), [...RADIUS_KEYS].sort(), `${style}: keys`);
      const px = (key: RadiusKey) => Number.parseFloat(preset.scale[key]);
      assert.ok(px('xl') > px('lg'), `${style}: xl must exceed lg`);
      assert.ok(px('lg') > px('md'), `${style}: lg must exceed md`);
      assert.ok(px('md') >= px('sm'), `${style}: md must not undercut sm`);
    }
  });

  it('writes the chosen scale into generated CSS', () => {
    const css = generateCSS({ radius: 'round' });
    assert.match(css, /--radius-xl: 28px;/);
    assert.match(css, /--radius-full: 9999px;/);
    assert.match(css, /--radius-dot: 25%;/);
  });

  it('fails loudly on an unknown style', () => {
    assert.throws(() => computeTheme({ radius: 'nope' } as unknown as ThemeInput), /Unknown radius style/);
  });

  it('lets a control and a field pick their own rung', () => {
    const { componentSemantic } = computeTheme({ radius: { control: 'full', field: 'sm' } });
    assert.equal(componentSemantic['--control-radius'], 'var(--radius-full)');
    assert.equal(componentSemantic['--field-radius'], 'var(--radius-sm)');
  });

  it('defaults every part to the md rung', () => {
    const { componentSemantic } = computeTheme({ radius: { scale: { md: '10px' } } });
    assert.equal(componentSemantic['--control-radius'], 'var(--radius-md)');
    assert.equal(componentSemantic['--field-radius'], 'var(--radius-md)');
  });

  it('rejects a part that is not a rung and an unknown radius key', () => {
    assert.throws(() => computeTheme({ radius: { control: '9999px' } } as unknown as ThemeInput), /radius\.control/);
    assert.throws(() => computeTheme({ radius: { scale: { '2xl': '40px' } } } as unknown as ThemeInput), /unknown step/);
  });
});

describe('oklch.ts', () => {
  it('maxGamutChroma returns value in [0, 0.4]', () => {
    const c = maxGamutChroma(0.6, 280);
    assert.ok(c >= 0 && c <= 0.4);
  });

  it('computeOptimalShade returns non-null for any hue against white bg', () => {
    const result = optimal(90, '#ffffff');
    assert.ok(result.hex.startsWith('#'));
  });

  it('computeOptimalShade result passes WCAG AA with its text color', () => {
    const result = optimal(90, '#ffffff');
    const cr = contrastRatio(result.hex, result.textColor);
    assert.ok(cr >= 4.5, `contrast ${cr.toFixed(2)} below 4.5:1`);
  });

  it('dark-mode lifts low-L-peak hues (violet) to be lighter than light-mode', () => {
    // Violet peaks at L≈0.50, below the dark-surface floor (bgL+0.18≈0.54).
    // Light mode finds the true peak; dark mode is forced to a lighter shade.
    const { palettes } = computeTheme({ accentHue: 280 });
    const accent = paletteOf(palettes, 'accent');
    const light = accent.ctaLight;
    const dark  = accent.ctaDark;
    assert.ok(dark.L > light.L,
      `dark L=${dark.L.toFixed(2)} should exceed light L=${light.L.toFixed(2)} for violet`);
    assert.notEqual(light.hex, dark.hex, 'light and dark must produce different shades for violet');
  });

  it('oklchToHex produces valid hex for in-gamut values', () => {
    const hex = oklchToHex(0.6, 0.1, 280);
    assert.match(hex, /^#[0-9a-f]{6}$/);
  });
});

describe('generated file sync-check', () => {
  const __dir = dirname(fileURLToPath(import.meta.url));

  it('properties.css initial-values match default theme semanticLight', () => {
    const onDisk = readFileSync(join(__dir, 'properties.css'), 'utf8');
    const { semanticLight } = computeTheme();
    const declared = [...onDisk.matchAll(/^@property (--[a-z0-9-]+) \{ syntax: '<color>'; inherits: true; initial-value: (.+); \}$/gm)];
    assert.ok(declared.length > 0, 'the sheet declares typed semantic tokens');
    for (const [, key, value] of declared) {
      assert.equal(value, semanticLight[key ?? ''],
        `properties.css stale: ${key} — run npm run generate`);
    }
  });

});


describe('explicit overrides', () => {
  it('replaces one palette step and keeps the rest computed', () => {
    const base = computeTheme();
    const { primitives } = computeTheme({ palette: { primary: { 500: '#123456' } } });
    assert.equal(primitives['--color-primary-500'], '#123456');
    assert.equal(primitives['--color-primary-400'], base.primitives['--color-primary-400']);
  });

  it('replaces the CTA pair through the cta key', () => {
    const { primitives, semanticLight } = computeTheme({ palette: { primary: { cta: '#654321' } } });
    assert.equal(primitives['--color-primary-cta-light'], '#654321');
    assert.equal(semanticLight['--color-primary'], '#654321');
  });

  it('accepts non-hex CSS colours without inventing a contrast result', () => {
    const { primitives, contrast } = computeTheme({ palette: { primary: { 500: 'oklch(0.6 0.2 280)' } } });
    assert.equal(primitives['--color-primary-500'], 'oklch(0.6 0.2 280)');
    assert.equal(contrast.ok, true);
  });

  it('rejects an unknown role, step, or hostile value', () => {
    assert.throws(() => computeTheme({ palette: { nope: { 500: '#ffffff' } } } as unknown as ThemeInput), /unknown role/);
    assert.throws(() => computeTheme({ palette: { primary: { 1234: '#ffffff' } } }), /unknown step/);
    assert.throws(() => computeTheme({ palette: { primary: { 500: 'red;}body{}' } } }), /not a CSS colour/);
  });

  it('moves one semantic role hue without touching the brand pair', () => {
    const base = computeTheme();
    const { primitives } = computeTheme({ roleHues: { error: 20 } });
    assert.notEqual(primitives['--color-error-500'], base.primitives['--color-error-500']);
    assert.equal(primitives['--color-primary-500'], base.primitives['--color-primary-500']);
  });

  it('reports low contrast instead of rejecting it', () => {
    /* An explicit fill re-solves its own ink, so the pair that can still break
       is the semantic override: it is the escape hatch and stays advisory. */
    const { contrast } = computeTheme({ semantic: { light: { '--color-primary': '#ffffff' } } });
    assert.equal(contrast.ok, false);
    assert.ok(contrast.violations.some((violation) => violation.fg === '--on-primary'));
  });

  it('rejects a CTA fill that is not a hex, because its ink is solved from it', () => {
    assert.throws(
      () => computeTheme({ palette: { primary: { cta: 'var(--color-accent-cta-light)' } } }),
      /CTA fill must be a 6-digit hex/,
    );
  });

  it('accepts a partial numeric radius scale and enforces nesting', () => {
    const vars = radiusVars({ scale: { md: '10px', lg: '14px' } });
    assert.equal(vars['--radius-md'], '10px');
    assert.equal(vars['--radius-lg'], '14px');
    assert.equal(vars['--radius-sm'], '4px');
    assert.throws(() => radiusVars({ scale: { md: '20px', lg: '4px' } }), /must grow/);
  });

  it('gives components no second type tier: the one scale owns every size', () => {
    const { componentSemantic, primitives } = computeTheme();
    const typeKeys = Object.keys(componentSemantic).filter((key) => /(font|title|note|step|meta)/.test(key));
    assert.deepEqual(typeKeys, [], 'a component type size belongs in the scale, not a component token');
    for (const role of REQUIRED_ROLES) {
      assert.ok(`--font-size-${role}` in primitives, `${role}: missing from the scale`);
    }
  });

  it('accepts a sizing override and clamps density', () => {
    const { primitives, sizing } = computeTheme({
      sizing: { base: 5, density: 9 },
    });
    assert.equal(primitives['--space-4'], 'calc(20px * var(--density, 1))');
    assert.equal(sizing.density, 1.2);
  });

  it('rejects a broken sizing scale', () => {
    assert.throws(() => computeTheme({ sizing: { steps: [8, 4] } }), /strictly increasing/);
    assert.throws(() => computeTheme({ sizing: { typeRatio: 3 } } as unknown as ThemeInput), /unknown key/);
  });
});

/* The live sheet has one writer. `applyTheme` computes then paints, so a config
   that cannot resolve leaves the page exactly as it was. */
describe('sheet painting', () => {
  function withPage<T>(run: () => T): T {
    const nodes = new Map<string, { id: string; textContent: string }>();
    globalThis.document = {
      documentElement: { setAttribute() {} },
      getElementById: (id: string) => nodes.get(id) ?? null,
      createElement: () => ({ id: 'merlin-primitives', textContent: '' }),
      head: { appendChild(node: { id: string; textContent: string }) { nodes.set(node.id, node); } },
    } as unknown as Document;
    try { return run(); } finally { Reflect.deleteProperty(globalThis, 'document'); }
  }

  it('writes the sheet once and returns it', () => {
    withPage(() => {
      const css = applyTheme({ primaryHue: 210 });
      assert.equal(css, generateCSS({ primaryHue: 210 }), 'applyTheme is generateCSS plus one paint');
      assert.equal(document.getElementById('merlin-primitives')?.textContent, css);
      assert.equal(paintThemeSheet(css), css, 'a pre-resolved sheet paints the same node');
    });
  });

  it('leaves the painted sheet untouched when a config cannot resolve', () => {
    withPage(() => {
      const css = applyTheme({ primaryHue: 210 });
      assert.throws(() => applyTheme({ states: { hover: 2 } }), /states.hover: expected a number/);
      assert.equal(document.getElementById('merlin-primitives')?.textContent, css, 'no partial write');
    });
  });
});


/* Merged from scale.test.ts; names stay exact because rules.ts gates resolve by test name. */
test('layout: fluid scales are bounded and zoom-safe', () => {
  const scale = resolveScale();
  const display = scale.roles['display'];
  assert.ok(display, 'the display role resolves');
  assert.deepEqual(display.fluid, ['1.875rem', '3rem']);
  const css = computeTheme().primitives['--font-size-display'] ?? '';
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
