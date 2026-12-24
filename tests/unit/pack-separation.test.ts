/* Every pack owes the same relationship floor: the pairs the kit composes as
   one meaning axis must stay perceptually apart. Contrast proves a reader can
   see one tone; separation proves a reader can tell two tones apart.

   An exception is a named pair with the brand reason. There are three today,
   and each names a pack whose primary and accent are one hue by design. A
   stale key fails, so an exemption cannot outlive the pack it excused. The
   drawing does not depend on the pair: a diagram role also carries a channel. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { THEME_PACKS } from '../../packages/theme/packs/index.ts';
import { resolvePackConfig } from '../../packages/theme/pack.ts';
import { computeTheme, MIN_DISTINCTION, SEPARATION_PAIRS, separationReport } from '../../packages/theme/tokens.ts';
import { deltaEOk, oklchToHex } from '../../packages/theme/oklch.ts';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');

const exception = (pack: string, theme: string, a: string, b: string): string => `${pack}:${theme}:${a}:${b}`;

const EXCEPTIONS: Readonly<Record<string, string>> = Object.freeze({
  /* One hue by brand: the accent is the brand hue and the primary ramp is
     derived from it, so the two containers are one tone. Claude keeps the
     action on the ink and the accent on the mark. */
  [exception('claude', 'light', '--color-primary-container', '--color-accent-container')]: 'single-hue brand; accent is the brand hue',
  [exception('claude', 'dark', '--color-primary-container', '--color-accent-container')]: 'single-hue brand; accent is the brand hue',
  /* Fully achromatic: every ramp solves to the same grey at a given lightness,
     so both role families coincide. The action is inverted ink. */
  [exception('chatgpt', 'light', '--color-primary-container', '--color-accent-container')]: 'achromatic brand; every role solves to grey',
  [exception('chatgpt', 'dark', '--color-primary-container', '--color-accent-container')]: 'achromatic brand; every role solves to grey',
  [exception('chatgpt', 'light', '--color-primary-fg', '--color-accent-fg')]: 'achromatic brand; every role solves to grey',
  [exception('chatgpt', 'dark', '--color-primary-fg', '--color-accent-fg')]: 'achromatic brand; every role solves to grey',
  /* Material 3 derives secondary from primary, so light tone 100 of the two
     ramps is one tint. The dark ramp separates them. */
  [exception('material-3', 'light', '--color-primary-container', '--color-accent-container')]: 'M3 secondary derives from primary',
});

test('packs: the composed role pairs stay perceptually apart', () => {
  const used = new Set<string>();
  for (const pack of Object.values(THEME_PACKS)) {
    const theme = computeTheme(resolvePackConfig(pack).config);
    const { shortfalls, unmeasured } = theme.separation;

    /* An unreadable value is a hole in the gate, not an excused shortfall. */
    assert.deepEqual(unmeasured, [], `${pack.id}: a declared pair must resolve to a colour`);

    for (const shortfall of shortfalls) {
      const key = exception(pack.id, shortfall.theme, shortfall.a, shortfall.b);
      used.add(key);
      assert.ok(
        EXCEPTIONS[key] !== undefined,
        `${pack.id} ${shortfall.theme}: ${shortfall.a} and ${shortfall.b} differ by ${shortfall.deltaE}, below ${MIN_DISTINCTION}`,
      );
    }
  }

  const stale = Object.keys(EXCEPTIONS).filter((key) => !used.has(key));
  assert.deepEqual(stale, [], 'an exception must name a real, still-failing pair');
});

test('packs: separation reads every mode and reports both distance and lightness', () => {
  for (const pack of Object.values(THEME_PACKS)) {
    const report = separationReport(computeTheme(resolvePackConfig(pack).config));
    assert.equal(report.readings.length, SEPARATION_PAIRS.length * 2, `${pack.id}: one reading per pair per mode`);
    assert.deepEqual([...new Set(report.readings.map((entry) => entry.theme))].sort(), ['dark', 'light'],
      `${pack.id}: both modes are read`);
    for (const reading of report.readings) {
      assert.ok(reading.deltaE >= 0 && reading.deltaL >= 0, `${pack.id}: a distance is never negative`);
      assert.equal(reading.min, MIN_DISTINCTION);
    }
    assert.equal(report.ok, report.shortfalls.length === 0 && report.unmeasured.length === 0);
  }
});

test('packs: a quiet fill clears its surfaces and never repeats the other highlight', () => {
  for (const pack of Object.values(THEME_PACKS)) {
    const theme = computeTheme(resolvePackConfig(pack).config);
    const modes = [['light', theme.semanticLight], ['dark', theme.semanticDark]] as const;
    for (const [mode, semantic] of modes) {
      const primaryContainer = semantic['--color-primary-container'];
      const accentContainer = semantic['--color-accent-container'];
      const quietPrimary = semantic['--color-primary-quiet'];
      const quietAccent = semantic['--color-accent-quiet'];
      if (primaryContainer === undefined || accentContainer === undefined
        || quietPrimary === undefined || quietAccent === undefined) {
        assert.fail(`${pack.id} ${mode}: the role fills are not declared`);
      }
      /* Composition, not provenance: a quiet tile is content, so its fill must
         be seen against the band it sits in. */
      for (const [name, quiet] of [['primary', quietPrimary], ['accent', quietAccent]] as const) {
        const distance = deltaEOk(quiet, semantic['--surface-1']);
        assert.ok(distance !== null && distance >= MIN_DISTINCTION,
          `${pack.id} ${mode}: quiet ${name} is ${String(distance)} from the band`);
      }
      /* A pack that spends its hue on the loud tone must not repeat it on the
         quiet tile of the other role. */
      assert.ok((deltaEOk(quietPrimary, accentContainer) ?? 0) >= MIN_DISTINCTION,
        `${pack.id} ${mode}: the quiet primary repeats the loud accent`);
      assert.ok((deltaEOk(quietAccent, primaryContainer) ?? 0) >= MIN_DISTINCTION,
        `${pack.id} ${mode}: the quiet accent repeats the loud primary`);
    }
  }
});

test('weight: a band is a container and a quiet fill clears it', () => {
  /* The rendered contract is the Playwright witness; this gate keeps the two
     source seams it depends on honest when no browser runs. */
  const shape = readFileSync(join(ROOT, 'packages/ui/src/components/Shape/Shape.module.css'), 'utf8');
  assert.match(shape, /\.container\s*{[^}]*fill:\s*var\(--surface-1\)/, 'a band fills with the page step');
  assert.match(shape, /\.container\s*{[^}]*stroke:\s*var\(--border-default\)/, 'a band wears the neutral outline');
  const diagram = readFileSync(join(ROOT, 'packages/ui/src/internal/scene.module.css'), 'utf8');
  const diagramSheet = readFileSync(join(ROOT, 'packages/ui/src/components/Diagram/Diagram.module.css'), 'utf8');
  assert.match(diagram, /\.quiet\s*{[^}]*--panel-fill:\s*var\(--quiet-fill/, 'a quiet tile owns its fill');
  assert.match(diagram, /\.quiet\s*{[^}]*--panel-border:\s*var\(--border-muted\)/, 'a quiet solid edge is decorative');
  /* A notation shape is a tile: it reads the same panel variables and the
     cast of the panel rung, so a shape and a card cannot drift apart. */
  const surface = /\.shapeNode\s+\.shapeSurface\s*{([^}]*)}/.exec(diagram)?.[1] ?? '';
  assert.match(surface, /fill:\s*var\(--panel-fill/, 'a shape node owns the panel fill');
  assert.match(surface, /stroke:\s*var\(--panel-border/, 'a shape node owns the panel edge');
  assert.match(surface, /filter:\s*var\(--elevation-3-cast/, 'a shape node wears the panel cast');
  assert.match(diagram, /\[data-diagram-presentation='abstract'\] \.shapeNode \.shapeSurface\s*\{[^}]*filter:\s*none/, 'an abstract shape node drops the panel cast');
  assert.match(diagramSheet, /\.layer\s*{[^}]*overflow:\s*visible/, 'the SVG does not crop the cast');
  for (const pack of Object.values(THEME_PACKS)) {
    const theme = computeTheme(resolvePackConfig(pack).config);
    for (const [mode, semantic] of [['light', theme.semanticLight], ['dark', theme.semanticDark]] as const) {
      for (const role of ['primary', 'accent']) {
        const quiet = semantic[`--color-${role}-quiet`];
        const band = semantic['--surface-1'];
        assert.ok(quiet !== undefined && band !== undefined, `${pack.id} ${mode}: ${role} composition is declared`);
        assert.ok((deltaEOk(quiet, band) ?? 0) >= MIN_DISTINCTION,
          `${pack.id} ${mode}: quiet ${role} is the band`);
      }
    }
  }
});

test('separation: a pinned oklch() value is read in the same space as a hex', () => {
  const hex = oklchToHex(0.5, 0.05, 200);
  const distance = deltaEOk(hex, 'oklch(0.5 0.05 200)');
  assert.ok(distance !== null && distance < 0.005, `oklch(0.5 0.05 200) and ${hex} are one tone (got ${String(distance)})`);
  assert.equal(deltaEOk(hex, 'not-a-colour'), null, 'an unreadable value is never a zero distance');
});

/* The pair list and the diagram sheet are two homes for one promise: the roles
   the kit composes as a tone pair. Adding a pair without painting it, or
   painting a role the contract does not measure, must fail here. */
test('separation: every declared fill is painted by a semantic role class', () => {
  const css = readFileSync(join(ROOT, 'packages/ui/src/components/Diagram/Diagram.module.css'), 'utf8')
    + readFileSync(join(ROOT, 'packages/ui/src/internal/diagram-roles.module.css'), 'utf8');
  const fills = SEPARATION_PAIRS.map((pair) => pair.a).filter((token) => token.endsWith('-container'));
  assert.ok(fills.length > 0, 'the contract declares a fill pair');
  for (const token of fills) {
    assert.ok(css.includes(`var(${token})`), `${token} is declared but no role class paints it`);
  }
});
