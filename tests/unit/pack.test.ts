/* The pack contract. A pack is data; the token engine, not a component, turns
   it into declarations. These gates prove a second pack swaps the whole look
   through the token layer and that no UI sheet knows a pack by name. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  PACK_AXES,
  applyOverrides,
  defineThemePack,
  defineThemePackFromJson,
  resolvePackConfig,
} from '../../packages/theme/pack.ts';
import { DEFAULT_PACK, PACK_KEYS, getThemePack, requireThemePack } from '../../packages/theme/packs/index.ts';
import blueprint from '../../packages/theme/packs/blueprint.ts';
import golden from '../../packages/theme/packs/golden.ts';
import { computeTheme, generateCSS, resolveComponentOverrides, resolveSemanticOverrides } from '../../packages/theme/tokens.ts';
import type { ThemePack, ThemePackConfig } from '../../packages/theme/pack.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const themeFor = (pack: ThemePack) => computeTheme(resolvePackConfig(pack).config);
const modesOf = (theme: ReturnType<typeof computeTheme>): Array<[string, Record<string, string>]> =>
  [['light', theme.semanticLight], ['dark', theme.semanticDark]];

test('packs: the registry names the default and lists every shipped pack', () => {
  assert.equal(DEFAULT_PACK, 'merlin');
  assert.deepEqual(PACK_KEYS,
    ['merlin', 'blueprint', 'material-3', 'claude', 'chatgpt', 'paper', 'madder', 'field']);
  assert.equal(getThemePack('blueprint'), blueprint);
  assert.equal(getThemePack('nope').id, DEFAULT_PACK, 'an unknown id resolves to the default');
  assert.deepEqual(getThemePack(DEFAULT_PACK).config, {});
});

test('packs: the strict read rejects an unknown id', () => {
  assert.equal(requireThemePack('blueprint'), blueprint);
  assert.throws(() => requireThemePack('nope'), /unknown "nope"/);
});

/* A stored pack is a JSON string. Both forms must cross the same gate, so the
   wire form can never reach the engine with an axis the validator never saw. */
test('packs: a JSON payload goes through the same validator', () => {
  const object = defineThemePackFromJson({ id: 'json', label: 'JSON', config: { primaryHue: 40 } });
  assert.equal(object.id, 'json');
  assert.equal(object.config.primaryHue, 40);
  const string = defineThemePackFromJson('{"id":"json","label":"JSON","config":{"accentHue":200}}');
  assert.equal(string.config.accentHue, 200);
  assert.throws(() => defineThemePackFromJson('{'), /JSON: invalid/);
  assert.throws(() => defineThemePackFromJson('null'), /an object is required/);
  // @ts-expect-error an unknown axis is the malformed input under test
  assert.throws(() => defineThemePackFromJson({ id: 'json', label: 'JSON', config: { colour: 'red' } }), /unknown axis/);
  assert.throws(() => defineThemePackFromJson({ id: 'Bad Id', label: 'JSON' }), /id: invalid/);
});

test('packs: an unknown axis, hue, family, or kit fails at definition time', () => {
  // @ts-expect-error an unknown axis is the malformed input under test
  assert.throws(() => defineThemePack({ id: 'ok', label: 'OK', config: { colour: 'red' } }), /unknown axis/);
  assert.throws(() => defineThemePack({ id: 'Bad Id', label: 'OK' }), /id: invalid/);
  assert.throws(() => defineThemePack({ id: 'ok', label: '' }), /label required/);
  assert.throws(() => defineThemePack({ id: 'ok', label: 'OK', config: { primaryHue: 400 } }), /hue angle/);
  assert.throws(() => defineThemePack({ id: 'ok', label: 'OK', config: { families: { preset: 'nope' } } }), /Unknown type preset/);
  assert.throws(() => defineThemePack({ id: 'ok', label: 'OK', config: { iconKit: 'nope' } }), /unknown kit/);
  // @ts-expect-error an unknown radius style is the malformed input under test
  assert.throws(() => defineThemePack({ id: 'ok', label: 'OK', config: { radius: 'nope' } }), /Unknown radius style/);
  assert.throws(() => defineThemePack({ id: 'ok', label: 'OK', config: { sizing: { base: 0 } } }), /positive number/);
  assert.throws(() => defineThemePack({ id: 'ok', label: 'OK', config: { palette: { primary: { 500: 'red; }' } } } }), /not a CSS colour/);
  assert.throws(() => defineThemePack({ id: 'ok', label: 'OK', config: { layout: { maxWidth: '1px; } body {' } } }), /not a CSS length/);
});

test('packs: a pack is frozen, so one render cannot mutate another reader', () => {
  assert.equal(Object.isFrozen(blueprint), true);
  assert.equal(Object.isFrozen(blueprint.config), true);
  assert.equal(Object.isFrozen(blueprint.config.layout), true);
});

test('packs: resolution keeps provenance for the winning layer', () => {
  const { config, provenance } = resolvePackConfig(blueprint, { sizing: { base: 5 } });
  assert.equal(config.sizing.base, 5);
  assert.equal(config.scale.roles.display.size, '2.75rem', 'untouched pack values survive');
  assert.equal(config.layout.maxWidth, '1280px', 'the computed floor is under the pack');
  assert.equal(provenance['sizing.base'].source, 'user');
  assert.equal(provenance['scale.roles.display.size'].source, 'pack');
  assert.equal(provenance['radius'].source, 'pack');
  assert.equal(provenance['palette.primary.500'].source, 'pack');
});

test('packs: a null user leaf resets to the computed floor, not the pack', () => {
  // @ts-expect-error top-level reset markers are valid runtime input
  const { config, provenance } = resolvePackConfig(blueprint, { radius: null, sizing: null });
  assert.equal(config.radius, 'soft');
  assert.equal(config.sizing.base, 4);
  assert.equal(provenance.radius.source, 'computed');
});

/* The pack contract is data, so clearing one value must be one key — not the
   whole block. Blueprint pins the accent fill and the display rung; a reader who
   wants the engine's own solve back names the leaf and says `null`. */
test('packs: a nested null clears one leaf and keeps its siblings', () => {
  const { config, provenance, resets } = resolvePackConfig(blueprint, {
    // @ts-expect-error a null leaf is the reset marker
    palette: { primary: { 500: null } },
    scale: { roles: { display: { size: null, weight: null } } },
    // @ts-expect-error a null leaf is the reset marker
    roleHues: { neutral: null },
    // @ts-expect-error a null leaf is the reset marker
    layout: { maxWidth: null },
    // @ts-expect-error a null leaf is the reset marker
    families: { overrides: { heading: null } },
  });
  assert.deepEqual(Object.keys(config.palette?.primary ?? {}), [], 'the pinned step is gone, so the ramp is solved');
  assert.equal(config.palette?.accent?.[600], '#b45309', 'the sibling role keeps the pack colour');
  assert.equal(config.scale.roles.display.size, '2.4375rem', 'the cleared size is the floor, not the pack');
  assert.equal(config.scale.roles.display.leading, '1', 'the fields the pack stated survive');
  assert.equal(config.scale.roles.display.weight, 700);
  assert.equal(config.roleHues?.neutral, undefined);
  assert.equal(config.roleHues?.success, 155);
  assert.equal(config.layout.maxWidth, '1400px');
  assert.equal(config.layout.gutter, '40px', 'the pack other layout choices survive');
  assert.deepEqual(config.families?.overrides ?? {}, {}, 'the pack face is unpinned');
  assert.equal(config.families?.preset, 'plex');
  assert.equal(provenance['palette.accent.600'].source, 'pack');
  assert.equal(provenance['scale.roles.display.size'].source, 'computed');
  assert.equal(provenance['scale.roles.display.leading'].source, 'pack');
  assert.equal('palette.primary.500' in provenance, false);
  assert.deepEqual(resets.map((reset) => reset.path).sort(), [
    'families.overrides.heading', 'layout.maxWidth', 'palette.primary.500',
    'roleHues.neutral', 'scale.roles.display.size', 'scale.roles.display.weight',
  ]);
});

test('packs: a reset still names a real key in every block', () => {
  const make = (config: unknown) => defineThemePack({ id: 'reset', label: 'Reset', config: config as ThemePackConfig });
  assert.throws(() => make({ chroma: { acident: null } }), /chroma: unknown role "acident"/);
  assert.throws(() => make({ weights: { black: null } }), /weights: unknown key "black"/);
  assert.throws(() => make({ states: { drag: null } }), /states: unknown key "drag"/);
  assert.throws(() => make({ sizing: { gap: null } }), /sizing: unknown key "gap"/);
  assert.throws(() => make({ layout: { measure: null } }), /layout: unknown key "measure"/);
  assert.throws(() => make({ roleHues: { brand: null } }), /roleHues: unknown role "brand"/);
  assert.throws(() => make({ palette: { brand: null } }), /palette: unknown role "brand"/);
  assert.throws(() => make({ palette: { primary: { 450: null } } }), /palette.primary: unknown step "450"/);
  assert.throws(() => make({ scale: { roles: { 'Bad Role': null } } }), /scale: unknown role/);
  assert.throws(() => make({ scale: { roles: { display: { kerning: null } } } }), /scale.display: unknown field "kerning"/);
  assert.throws(() => make({ elevation: { levels: { 10: null } } }), /elevation.levels: unknown level "10"/);
  assert.throws(() => make({ elevation: { levels: { 1: { glow: null } } } }), /unknown field "glow"/);
  assert.throws(() => make({ motion: { durations: { later: null } } }), /motion.durations: unknown key "later"/);
  assert.throws(() => make({ semantic: { light: { '--surface-99': null } } }), /semantic.light: unknown token/);
  assert.throws(() => make({ components: { '--nope': null } }), /components: unknown token "--nope"/);
  assert.throws(() => make({ families: { overrides: { display: null } } }), /families.overrides: unknown role "display"/);
});

test('packs: a pack may declare a reset, and it reads as the floor', () => {
  const pack = defineThemePack({
    id: 'cleared',
    label: 'Cleared',
    // @ts-expect-error null resets a leaf, a block, or an axis at runtime
    config: { chroma: { accent: null }, states: { hover: null }, radius: null },
  });
  const { config } = resolvePackConfig(pack);
  assert.equal(config.chroma.accent, 0.95);
  assert.equal(config.states.hover, 0.08);
  assert.equal(config.radius, 'soft');
});

/* The floor is solved for AA. A reset returns a leaf to it, so a reader who
   unpins a value always lands on a pair that passes, never on the pack's risk. */
test('packs: a reset lands on the accessible floor', () => {
  const risky = defineThemePack({
    id: 'risky', label: 'Risky',
    config: { semantic: { light: { '--text-primary': '#9a9a9a' } } },
  });
  assert.equal(computeTheme(resolvePackConfig(risky).config).contrast.ok, false);
  // @ts-expect-error a null leaf is the reset marker
  const { config } = resolvePackConfig(risky, { semantic: { light: { '--text-primary': null } } });
  assert.equal(computeTheme(config).contrast.ok, true);
});

/* The reference pack moves every axis. Values are read from the resolved
   theme, not from the pack file, so this gate survives a pack rewrite. */
test('packs: blueprint swaps hue, palette, face, corners, spacing, and layout', () => {
  const merlin = computeTheme();
  const blueprintTheme = themeFor(blueprint);
  assert.notEqual(blueprintTheme.semanticLight['--color-primary'], merlin.semanticLight['--color-primary']);
  assert.equal(blueprintTheme.primitives['--color-primary-500'], '#2f5d8a');
  assert.match(blueprintTheme.primitives['--font-body'], /^'IBM Plex Sans',/);
  assert.match(blueprintTheme.primitives['--font-heading'], /^'Newsreader',/);
  assert.equal(blueprintTheme.primitives['--radius-md'], '2px');
  assert.match(blueprintTheme.primitives['--space-1'], /^calc\(4\.5px /);
  assert.equal(blueprintTheme.layoutSemantic['--layout-max'], '1280px');
  assert.equal(blueprintTheme.layoutSemantic['--breakpoint-lg'], '900px');
});

test('packs: the generated sheet carries the pack values without a UI edit', () => {
  const css = generateCSS(resolvePackConfig(blueprint).config);
  assert.match(css, /--layout-max: 1280px;/);
  assert.match(css, /--radius-md: 2px;/);
  assert.match(css, /'IBM Plex Sans'/);
  assert.match(css, /--color-primary-500: #2f5d8a;/);
});

test('packs: no UI file names a pack or imports the pack boundary', () => {
  const dir = join(ROOT, 'packages/ui/src');
  const files: string[] = [];
  const walk = (path: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const next = join(path, entry.name);
      if (entry.isDirectory()) walk(next);
      else files.push(next);
    }
  };
  walk(dir);
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /@merlin\/theme\/pack|theme\/packs|blueprint/, file);
  }
});

test('overrides: only a safe custom property and value reach the root', () => {
  const calls = new Map<string, string>();
  const root = { style: { setProperty: (name: string, value: string): void => { calls.set(name, value); } } };
  const applied = applyOverrides(root, {
    '--panel-fill': 'var(--surface-2)',
    '--control-height-md': 'calc(2rem * var(--density))',
    'background': 'red',
    '--bad name': 'red',
    '--evil': 'red; } body { display: none',
    '--loud': 'red !important',
    '--url': 'url(https://example.test/x.png)',
    '--empty': '  ',
  });
  assert.deepEqual(applied, ['--panel-fill', '--control-height-md']);
  assert.equal(calls.size, 2);
  assert.throws(() => applyOverrides(null, {}), /root element/);
});

/* Every axis, one pack. The golden fixture declares all nineteen axes and the
   test reads the resolved theme, so a renamed axis or a lost override fails
   here instead of shipping as a dead config key. */
test('packs: the golden pack reaches every axis', () => {
  const { config } = resolvePackConfig(golden);
  assert.deepEqual(Object.keys(config).sort(), [...PACK_AXES].sort(),
    'the fixture covers the whole axis registry');
  const theme = computeTheme(config);
  assert.equal(theme.layout.columns, 4, 'layout');
  assert.equal(theme.layout.responsive['md']?.columns, 8, 'responsive layout');
  assert.equal(theme.layout.stackBelow, 'lg');
  assert.equal(theme.measure.prose, '62ch', 'measure');
  assert.equal(theme.semanticLight['--surface-1'], '#ffffff', 'semantic');
  assert.equal(theme.componentSemantic['--control-pad-md'], '0.5rem 0.75rem', 'components');
  assert.equal(theme.scale.roles.lede.tracking, '-0.01em', 'scale');
  assert.deepEqual(theme.scale.roles.display.fluid, ['2rem', '4rem'], 'fluid scale');
  assert.equal(theme.weights.semibold, 650, 'weights');
  assert.equal(theme.chroma.neutral, 0, 'chroma');
  assert.equal(theme.states.pressed, 0.2, 'states');
  assert.equal(theme.elevation.levels['4'].surface, 'var(--surface-3)', 'elevation');
  assert.equal(theme.semanticDark['--elevation-2'], '0 0 0 1px oklch(0 0 0 / .2)', 'dark semantic');
  assert.equal(theme.primitives['--font-size-display'],
    'calc(clamp(2rem, calc(1.4286rem + 2.8571vw), 4rem) * var(--type-density, 1))', 'one scale');
  assert.equal(theme.primitives['--motion-fast'], '120ms', 'motion');
  assert.equal(theme.primitives['--ease-standard'], 'linear');
  assert.equal(theme.primitives['--color-primary-500'], '#123456', 'palette');
  assert.equal(theme.primitives['--radius-md'], '14px', 'radius');
  assert.match(theme.primitives['--font-heading'], /^'Newsreader',/, 'families');
  assert.equal(theme.primitives['--space-1'], 'calc(5px * var(--density, 1))', 'sizing');
  assert.equal(config.roleHues?.warning, 60);
  assert.equal(config.iconKit, 'pixel');
});

/* Both packs wear Material's own icon language; the kit is a pack declaration,
   never an engine default, so Merlin keeps Phosphor. */
test('packs: Material 3 and Field declare the Material Symbols kit', () => {
  for (const id of ['material-3', 'field']) {
    assert.equal(getThemePack(id).config.iconKit, 'material-symbols', id);
  }
});

/* Each layer validates alone, but only the merged config paints. A breakpoint
   the pack added and the reader cleared, while the pack's stackBelow still
   names it, is valid on both sides and broken together: the merged config must
   fail at the boundary, never at the sheet. */
test('packs: the merged config validates cross-field, not each layer alone', () => {
  const pack = defineThemePack({
    id: 'wide', label: 'Wide',
    config: { layout: { breakpoints: { huge: '1200px' }, stackBelow: 'huge' } },
  });
  assert.throws(
    // @ts-expect-error a null leaf is the reset marker
    () => resolvePackConfig(pack, { layout: { breakpoints: { huge: null } } }),
    /stackBelow: unknown breakpoint/,
  );
  assert.doesNotThrow(() => resolvePackConfig(pack), 'the pack alone still paints');
});

/* A null reset can un-state a leaf only the pack added. The merged config is
   revalidated, so a cleared elevation rung fails with its own field reason
   instead of reaching the sheet without a shadow. */
test('packs: a null reset on a pack-added optional leaf validates merged', () => {
  const pack = defineThemePack({
    id: 'deep', label: 'Deep',
    config: {
      elevation: {
        levels: {
          4: { shadow: '0 8px 24px oklch(0 0 0 / .12)', shadowDark: '0 8px 24px oklch(0 0 0 / .45)' },
        },
      },
    },
  });
  const kept = resolvePackConfig(pack);
  assert.equal(kept.config.elevation.levels['4'].shadow, '0 8px 24px oklch(0 0 0 / .12)');
  assert.throws(
    () => resolvePackConfig(pack, { elevation: { levels: { 4: { shadow: null } } } }),
    /shadow/,
  );
});

/* A pack may change the light cast or the dark one, never only half of it.
   Inheriting the floor's dark shadow would swap the brand's language when the
   mode changes, which no resolver can see after the merge. */
test('packs: a stated shadow carries its own dark cast', () => {
  const make = (config: unknown) =>
    defineThemePack({ id: 'cast', label: 'Cast', config: config as ThemePackConfig });
  assert.throws(
    () => make({ elevation: { levels: { 3: { shadow: '0 1px 2px oklch(0 0 0 / .1)' } } } }),
    /dark pair/,
  );
  const flat = make({
    elevation: { levels: { 3: { shadow: 'none', shadowDark: 'none' } } },
  });
  assert.equal(themeFor(flat).semanticDark['--elevation-3'], 'none', 'a flat dark cast is legal');
  for (const id of PACK_KEYS) {
    const theme = themeFor(getThemePack(id));
    const level = theme.elevation.levels['3'];
    assert.ok(level, `${id}: level 3`);
    assert.equal(theme.semanticDark['--elevation-3'], level.shadowDark ?? level.shadow,
      `${id}: the dark cast is the level's own`);
  }
});

test('packs: an unknown token or a malformed block fails at definition time', () => {
  const make = (config: unknown) => defineThemePack({ id: 'probe', label: 'Probe', config: config as ThemePackConfig });
  assert.throws(() => make({ semantic: { light: { '--nope': '#fff' } } }), /unknown token/);
  assert.throws(() => make({ semantic: { midnight: {} } }), /unknown theme/);
  assert.throws(() => make({ components: { '--nope': '1px' } }), /unknown token/);
  assert.throws(() => make({ weights: { black: 900 } }), /unknown key/);
  assert.throws(() => make({ scale: { roles: { body: { size: '1rem', leading: '1.5rem' } } } }), /line-height/);
  assert.throws(() => make({ states: { hover: 2 } }), /0–1/);
  assert.throws(() => make({ motion: { durations: { fast: 'soon' } } }), /duration/);
  assert.throws(() => make({ motion: { easing: { standard: 'springy' } } }), /easing/);
  assert.throws(() => make({ semantic: { light: { '--surface-1': 'red; } body {' } } }), /safe CSS value/);
});

/* The computed floor is solved for AA. An explicit override is the reader's
   choice: it may break the ratio, and the report names it without throwing. */
test('packs: an explicit override may break contrast without being rejected', () => {
  const pack = defineThemePack({
    id: 'risky',
    label: 'Risky',
    config: { semantic: { light: { '--text-primary': '#ffffff' } } },
  });
  const theme = computeTheme(resolvePackConfig(pack).config);
  assert.equal(theme.semanticLight['--text-primary'], '#ffffff');
  assert.equal(theme.contrast.ok, false, 'the report names the pair');
  assert.equal(computeTheme().contrast.ok, true, 'the computed floor still passes AA');
});

/* A role's tint family is derived from its ramp. When a pack moves the action
   fill onto the page ink, that derivation is a guess: the hue the ramp was
   built from is the accent, not the action. The shipped defect: `--color-primary`
   #141413 with `--color-primary-fg` #9a4d33 and `--color-primary-subtle` #fff2ee,
   so every secondary control painted clay on pink. An ink fill owns a neutral
   family; a chromatic fill keeps its ramp. */
test('packs: an ink action fill owns a neutral tint family', () => {
  for (const id of PACK_KEYS) {
    const theme = themeFor(getThemePack(id));
    for (const [name, semantic] of modesOf(theme)) {
      if (semantic['--color-primary'] !== semantic['--text-primary']) continue;
      assert.equal(semantic['--color-primary-fg'], semantic['--text-secondary'],
        `${id} ${name}: an ink fill must ink with the neutral secondary text, not the brand hue`);
      assert.equal(semantic['--color-primary-subtle'], semantic['--surface-3'],
        `${id} ${name}: an ink fill must tint with the raised neutral surface, not the brand hue`);
      /* The action family inherits the same rule: a fill that equals the page
         ink owns the neutral tint family, not the ramp's. */
      if (semantic['--color-action'] === semantic['--text-primary']) {
        assert.equal(semantic['--color-action-fg'], semantic['--text-secondary'],
          `${id} ${name}: an ink action must ink with the neutral secondary text`);
        assert.equal(semantic['--color-action-subtle'], semantic['--surface-3'],
          `${id} ${name}: an ink action must tint with the raised neutral surface`);
      }
    }
  }
});

/* The action family is one name for the fill a page reads. A pack chooses the
   source role once; every page follows without naming a hue. */
test('packs: the action family is the declared role family', () => {
  for (const id of PACK_KEYS) {
    const pack = getThemePack(id);
    const action = resolvePackConfig(pack).config.action ?? 'accent';
    const theme = themeFor(pack);
    for (const [name, semantic] of modesOf(theme)) {
      for (const suffix of ['', '-fg', '-subtle', '-container']) {
        assert.equal(semantic[`--color-action${suffix}`], semantic[`--color-${action}${suffix}`],
          `${id} ${name}: --color-action${suffix} must read ${action}`);
      }
      assert.equal(semantic['--on-action'], semantic[`--on-${action}`], `${id} ${name}: --on-action`);
      assert.equal(semantic['--on-action-container'], semantic[`--on-${action}-container`],
        `${id} ${name}: --on-action-container`);
    }
  }
});

/* The shipped defect: a zero-chroma accent solves to a mid-grey CTA, so a grey
   button reads disabled. The engine never invents that fill: the pack must
   route the action to a role that carries one, or pin the CTA itself. */
test('packs: an achromatic action must be declared, not synthesised', () => {
  assert.throws(
    () => defineThemePack({ id: 'grey', label: 'Grey', config: { chroma: { accent: 0 } } }),
    /zero chroma and no declared CTA/,
  );
  assert.throws(
    () => defineThemePack({ id: 'grey', label: 'Grey', config: { action: 'primary', chroma: { primary: 0 } } }),
    /zero chroma and no declared CTA/,
  );
  assert.throws(
    () => resolvePackConfig(getThemePack('chatgpt'), { action: 'accent' }),
    /zero chroma and no declared CTA/,
    'the guard reads the merged config, not the pack alone',
  );
  const declared = defineThemePack({
    id: 'grey', label: 'Grey',
    config: { chroma: { accent: 0 }, palette: { accent: { cta: '#808080' } } },
  });
  assert.equal(computeTheme(declared.config).semanticLight['--color-action'], '#808080',
    'an explicit CTA is the escape hatch');
});

/* Shape is a rung on the scale, never a raw length: a pack that spends 9999px
   on a control must spend the `full` rung, so the scale has one owner. */
const RADIUS_RUNG = /^var\(--radius-(none|sm|md|lg|xl|full)\)$/;

test('packs: a control and a field spend a declared radius rung', () => {
  for (const id of PACK_KEYS) {
    const theme = themeFor(getThemePack(id));
    for (const token of ['--control-radius', '--field-radius']) {
      assert.match(theme.componentSemantic[token], RADIUS_RUNG, `${id}: ${token}`);
    }
  }
  assert.throws(
    () => resolveComponentOverrides({ '--control-radius': '8px' }),
    /derived from radius\.control/,
    'a raw control radius would be a second shape source',
  );
});

test('packs: the derived families are not pack data', () => {
  assert.throws(
    () => resolveSemanticOverrides({ light: { '--color-action': '#000000' } }),
    /derived from the action axis/,
  );
  assert.throws(
    () => resolveSemanticOverrides({ dark: { '--on-action': '#ffffff' } }),
    /derived from the action axis/,
  );
});
