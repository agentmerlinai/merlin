import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { css, chromeCss, pageSheets, parseRules } from '../support/css-source.ts';
import { rules, rule, decl, countDefs, tokenValue } from '../support/design-contract.ts';

/* One declaration out of an already-located body, for bands `rule()` cannot
   own alone (two folds, one token). Same split-on-semicolon read as `decl`. */
const prop = (body: string, name: string): string => body.match(new RegExp(`(?<![\\w-])${name}:\\s*([^;]+);`))![1].trim().replace(/\s+/g, ' ');

/* A whole-pixel token as a number, so a fold proves it thins the base. */
const px = (value: string): number => Number(value.match(/^([\d.]+)px$/)![1]);

/* The top-level html rule that owns the chrome tokens. The folds below only
   override them inside their media, so the base stays one rule. */
const chromeBase = rules.find((r) => r.selector === 'html' && r.at.length === 0 && r.body.includes('--nav-h'));
const pageBase = rules.find((r) => r.selector === 'html' && r.at.length === 0 && r.body.includes('--panel:'));
assert.ok(chromeBase, 'the chrome base rule is locatable');
assert.ok(pageBase, 'the page base rule is locatable');

test('css: no raw hex colours in any page stylesheet', () => {
  for (const [name, source] of [['site', css], ['chrome', chromeCss], ...pageSheets]) {
    const hex = [...source.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([value]) => value);
    assert.deepEqual(hex, [], `${name}: raw hex colours: ${hex.join(', ')}`);
  }
});

test('css: the UA tap flash is off', () => {
  /* The system paints every pressed state — the chip moves, a button fills.
     The UA's cyan tap flash is a second, foreign surface, and it takes the
     shape of the hit box: the head's 44px target is a square under a pill, so
     the flash reads as a teal rectangle with sharp corners. */
  const base = parseRules(css).find((r) => r.selector === 'html' && r.at.length === 0
    && r.body.includes('color-scheme'));
  assert.ok(base, 'the base html rule is locatable');
  assert.match(base.body, /-webkit-tap-highlight-color:\s*transparent/,
    'the UA paints no tap flash over the system\'s own states');
});

/* Art geometry is one unit: `--page-u` is a quarter of the base step, so it is
   1px at the default density and scales with it. A raw px in a declaration is a
   value the density cannot reach; a token definition is the one place the
   number may live. */
test('css: page sheets name no raw length outside a token definition', () => {
  const declaration = /(?:^|(?<=[;{]))\s*([a-zA-Z][\w-]*)\s*:\s*([^;{}]+);/gm;
  const offenders = [];
  for (const [name, source] of [['site', css], ['chrome', chromeCss], ...pageSheets]) {
    const body = source.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of body.matchAll(declaration)) {
      const [, property, value] = match;
      if (property.startsWith('--')) continue;
      if (/(?<![\w.-])-?\d*\.?\d+px/.test(value)) offenders.push(`${name}: ${property}: ${value.trim()}`);
    }
  }
  assert.deepEqual(offenders, [], `raw lengths:\n${offenders.slice(0, 20).join('\n')}`);
});

/* A page sheet owns layout only. A light is a theme gesture: on a page box it
   ends at the box edge and reads as a stain under every flat, monochrome, or
   editorial pack. Decoration has one owner: the theme layer, not a page. */
test('css: page sheets paint no background gradient', () => {
  const offenders = [];
  for (const [name, source] of pageSheets) {
    for (const { selector, body } of parseRules(source)) {
      /* The art layer is the one page-owned field: its gradient is the
         drawing, not a page surface tint. */
      if (/\[data-art\]/.test(selector)) continue;
      for (const part of body.split(';')) {
        const i = part.indexOf(':');
        if (i === -1) continue;
        const property = part.slice(0, i).trim();
        const value = part.slice(i + 1);
        if (!/^background(-image)?$/.test(property)) continue;
        if (/gradient\(/i.test(value)) offenders.push(`${name}: ${selector} { ${property} }`);
      }
    }
  }
  assert.deepEqual(offenders, [], `a page sheet paints a gradient:\n${offenders.join('\n')}`);
});

test('css: !important is reserved for stopping motion', () => {
  /* One place may outrank a normal declaration: a reader who asked for less
     motion. */
  const allowed = new Set([
    'transition-duration: 0.01ms !important',
    'transition-delay: 0s !important',
    'animation: none !important',
  ]);
  /* Comments mention the keyword; only real declarations count. */
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const important = [...plain.matchAll(/[^;{}]*!important/g)].map(([line]) => line.trim());
  const unexpected = important.filter((decl) => !allowed.has(decl));
  assert.deepEqual(unexpected, [], `unexpected !important rules: ${unexpected.join(' | ')}`);
});

test('shell: chrome height has one source', () => {
  /* One page is one frame. The chrome height is owned once at the top level;
     the folds below only override it inside their media, so a short window
     can never let a panel show under the nav. */
  assert.ok(chromeBase, 'the chrome tokens are locatable');
  assert.equal(prop(chromeBase.body, '--chrome-h'), 'var(--nav-h)',
    'the panel offset reads the alias, never a second number');
  assert.equal(prop(pageBase.body, '--panel'), '100svh', 'a panel is a page');
  assert.equal(prop(chromeBase.body, '--panel-pad-top'),
    'calc(var(--chrome-h) + max(var(--panel-gap), calc(var(--chrome-edge) + var(--zone-h) + var(--chrome-clearance))))',
    'a section starts below the chrome and clears the head chip and its shadows');
  assert.equal(prop(chromeBase.body, '--chrome-clearance'), 'var(--space-6)',
    'the panel clears both shadows that meet above the story');
  const nav = rules.find((r) => r.selector === '.nav-inner' && r.at.length === 0);
  assert.ok(nav, 'the nav row is locatable');
  assert.equal(prop(nav.body, 'height'), 'var(--nav-h)', 'the nav draws the one height');
  /* The chrome is one height on every route: a page that adds a row to it makes
     the homepage read as a double-height bar. */
  assert.doesNotMatch(css, /\[data-page[^\]]*\]\s*\{[^}]*--(?:chrome|nav|zone)-h/,
    'no page may add to the chrome height');
  assert.equal(decl('.section', 'height'), 'var(--panel)', 'a section is exactly one panel');
  assert.doesNotMatch(rule('.section').body, /min-height/, 'a grown section would trap its own tail');
});

test('story: the running head has one style owner', () => {
  /* The head is shell chrome, not a page recipe: the vanilla island emits the
     class names and chrome.css is their only owner. A page that reopens one
     forks the recipe, which is how the chip drifted into the card frame before. */
  const body = (source: string): string => parseRules(source).map((r) => r.selector).join('\n');
  for (const name of ['pager-trigger', 'pager-chip', 'pager-contents', 'pager-row', 'pager-spine', 'story-bar']) {
    assert.match(body(chromeCss), new RegExp(`\\.${name}\\b`), `chrome owns .${name}`);
    for (const [page, source] of [['site', css], ...pageSheets]) {
      assert.doesNotMatch(body(source), new RegExp(`\\.${name}\\b`), `${page} styles .${name}`);
    }
  }
  const chromeTokens = /--(?:nav-h|chrome-h|chrome-edge|head-line|head-air|zone-inset|chip-air|chip-h|chip-radius|chip-pad-inline|chip-top|zone-h|panel-air|pager-target|chrome-clearance|panel-pad-top)\s*:/;
  for (const [page, source] of [['site', css], ...pageSheets]) {
    assert.doesNotMatch(source, chromeTokens, `${page} declares a chrome token`);
  }
});

test('story: the head line sizes its own slice', () => {
  /* The chip is one box. Its height is the line plus air plus the hairline; the
     inset carries the chip's own overhang plus the head air, so no second
     number can drift from the type or from the fold. */
  assert.equal(countDefs('head-line'), 1, 'one source for the head line box');
  assert.equal(countDefs('chip-air'), 1, 'one source for the chip air');
  assert.equal(countDefs('head-air'), 1, 'one source for the air above the head');
  assert.equal(countDefs('panel-air'), 1, 'one source for the air below the head');
  assert.equal(prop(chromeBase.body, '--head-line'),
    'calc(var(--font-size-caption) * var(--font-leading-caption))',
    'the caption role owns the line box');
  assert.equal(prop(chromeBase.body, '--chip-air'), 'var(--space-0_5)',
    'the chip air reads the space scale');
  assert.equal(prop(chromeBase.body, '--chip-h'),
    'calc(var(--head-line) + 2 * (var(--chip-air) + var(--border-width)))',
    'the height is the line plus air plus the hairline outside it');
  assert.equal(prop(chromeBase.body, '--chip-radius'),
    'min(var(--radius-full), calc(var(--chip-h) / 2))',
    'a pill is half its own height');
  assert.equal(prop(chromeBase.body, '--chip-pad-inline'),
    'max(var(--space-2), calc(var(--chip-radius) - var(--border-width)))',
    'the inline pad clears the radius, and a squared pack keeps the space step');
  const zone = prop(chromeBase.body, '--zone-h');
  assert.match(zone, /var\(--zone-inset\)/, 'the slice reads the inset');
  assert.match(zone, /var\(--head-line\)/, 'the slice reads the line box it holds');
  assert.match(zone, /var\(--chip-air\)/, 'the slice reads the chip air');
  assert.match(zone, /var\(--border-width\)/, 'the slice includes the hairline the chip adds');
  assert.equal(prop(chromeBase.body, '--head-air'), 'var(--space-1)',
    'the air above the head is a space step, and it equals two chip airs');
  /* The inset is the air plus the chip's overhang: the chip's top lands one
     head air below the edge, so the fold cannot eat the gap. */
  assert.equal(prop(chromeBase.body, '--zone-inset'),
    'calc(var(--head-air) + var(--chip-air) + var(--border-width))',
    'the inset carries the overhang plus the air');
  assert.equal(prop(chromeBase.body, '--panel-air'), 'var(--space-2)',
    'the list keeps one space step below the chip');
  /* The panel inset restates no chip arithmetic: the slice is the chip's own
     bottom, and the panel starts one clearance under it. */
  assert.equal(prop(chromeBase.body, '--panel-pad-top'),
    'calc(var(--chrome-h) + max(var(--panel-gap), calc(var(--chrome-edge) + var(--zone-h) + var(--chrome-clearance))))',
    'the panel reads the slice, never a second copy of the chip');
  /* The inset is a scale rung, never a number: the scale owns the step, and the
     short fold does not retune it. The target is a floor, never a box: it may
     grow down into the page air, never back up across the edge. */
  assert.equal(countDefs('zone-inset'), 1, 'one source for the head inset');
  assert.ok(px(tokenValue('space-1')) > 0, 'the air step resolves through the scale');
  assert.ok(px(prop(chromeBase.body, '--pager-target')) >= 44, 'the target floor keeps pointer clearance');
  assert.equal(countDefs('pager-target'), 2, 'the base floor plus the short fold that lowers it');
  assert.equal(decl('.story-bar', 'position'), 'absolute');
  assert.match(decl('.story-bar', 'inset'), /var\(--chrome-edge\)/,
    'the caption hangs below the edge, so it adds no height');
  assert.equal(decl('.story-bar', 'height'), 'var(--zone-h)', 'the slice sizes a caption, not a row');
  assert.equal(decl('.story-bar', 'pointer-events'), 'none', 'the strip cannot swallow clicks meant for the page');
  assert.equal(decl('.story-bar', 'isolation'), 'isolate',
    'the chip\'s layer stays inside the strip, above the page and below the rail');
  assert.equal(decl('.story-bar-inner', 'align-items'), 'flex-start',
    'the head hangs from the edge, so its box can only grow downward');
  assert.equal(decl('.story-bar-inner', 'padding-block-start'), 'var(--zone-inset)', 'the inset owns the line');
  /* Two boxes, two jobs: the trigger is the 44px target and spends no surface;
     the chip is the one box that paints and holds the label. */
  assert.equal(decl('.pager-trigger', 'align-items'), 'flex-start',
    'the chip sits at the target top; the target grows down');
  assert.equal(decl('.pager-trigger', 'pointer-events'), 'auto', 'the head is the only input in the strip');
  assert.equal(decl('.pager-trigger', 'padding'), '0', 'the target spends no inline pad of its own');
  assert.equal(decl('.pager-trigger', 'margin-block-start'), 'var(--chip-top)',
    'the trigger hangs from the line so the chip owns the top');
  assert.equal(decl('.pager-chip', 'align-items'), 'center', 'the chip centres its own content');
  assert.equal(decl('.pager-chip', 'padding'), 'var(--chip-air) var(--chip-pad-inline)',
    'the air and the inline step are the chip\'s, and the hairline sits outside them');
  assert.equal(decl('.pager-chip', 'border'), 'var(--border-width) solid var(--border-muted)',
    'the same hairline as the list it opens');
  assert.equal(decl('.pager-chip', 'border-radius'), 'var(--chip-radius)');
  assert.equal(decl('.pager-chip', 'background'), 'var(--surface-2)',
    'the one panel token, not a tint');
  assert.equal(decl('.pager-chip', 'box-shadow'), 'var(--elevation-1)',
    'a chip this small takes the near rung, not the card blur');
  assert.equal(decl('.pager-chip', 'gap'), 'var(--space-1_5)', 'the chevron gap is the DS step');
  const headFont = decl('.pager-trigger', 'font');
  assert.equal(headFont, 'var(--text-caption)', 'the head reads one composite style');
  assert.equal(decl('.pager-trigger', 'letter-spacing'), 'var(--text-caption-tracking)',
    'the head reads the style tracking');
  assert.doesNotMatch(rule('.pager-trigger').body, /(?:^|[;\s])line-height:/,
    'the role metrics own the line box, not a second leading');
  assert.doesNotMatch(rule('.pager-trigger').body, /(?:^|[;\s])font-size:/,
    'the head has no second size tier');
  assert.equal(decl('.pager-trigger', 'min-height'), 'var(--pager-target)', 'the target floor is a token');
  /* The band holds no static label: one above the moving mark reads as a tab
     that is not a tab, so the zone rides the running head instead. */
  assert.doesNotMatch(css, /\.story-bar-label/);
  /* One ink tone on the surface: the zone no longer dips below the name. */
  assert.doesNotMatch(css, /\.pager-(?:zone|sep)[^{]*\{[^}]*color:/,
    'the zone and its separator ride the head\'s own tone');
  /* The rail states the total, so the mark is a step and not a stalled fill. */
  assert.equal(decl('.pager-spine', 'display'), 'flex');
  assert.equal(decl('.pager-spine', 'gap'), 'var(--pager-gap)');
  assert.equal(decl('.pager-spine-slot', 'flex'), '1');
  assert.match(rule('.pager-spine-slot').body, /var\(--border-strong\)/,
    'the track is one notch above the chrome edge in both themes');
  /* One token owns the gap and the pitch: a second value is how the mark and
     its slot drift apart. */
  assert.equal(countDefs('pager-gap'), 1, 'one source for the rail gap');
  assert.match(decl('.pager-spine-fill', 'width'), /var\(--pager-gap\)/);
  assert.match(decl('.pager-spine-fill', 'width'), /var\(--pager-segments\)/);
  assert.match(decl('.pager-spine-fill', 'translate'), /var\(--pager-step/);
  assert.match(decl('.pager-spine-fill', 'translate'), /var\(--pager-gap\)/);
});

test('story: the open panel is a card at every fold', () => {
  /* The phone pose is the same panel, not a second composition language. A
     full-bleed slab with a square top edge floats in the page: it is neither a
     popover nor a sheet attached to the chrome. The card follows the page
     column and rounds every corner, so the chip above it reads as its trigger. */
  const phone = parseRules(chromeCss).filter((r) => r.selector === '.pager-contents'
    && r.at.some((a) => a.includes('max-width: 720px')));
  assert.equal(phone.length, 1, 'one phone panel rule');
  const body = phone[0].body;
  assert.equal(prop(body, 'border-radius'), 'var(--radius-md)',
    'a floating panel rounds every corner');
  assert.equal(prop(body, 'inset-inline'), 'calc(var(--layout-gutter-compact) / 2)',
    'the card edge follows the page column, not the viewport edge');
});

test('story: the head is a surface, not a filter', () => {
  /* The label wears the design system's own panel, radius and lift. Two scrims
     were rejected first — a tinted band over the page field, and blur alone,
     which leaves the label unseparated. So no head rule may filter, and the
     surface lives on the element that holds the label. */
  assert.doesNotMatch(css, /\.story-bar::before/, 'the strip paints no scrim of its own');
  assert.doesNotMatch(chromeCss, /\.pager-(?:trigger|chip)::(?:before|after)/,
    'the head paints its surface on one real box');
  for (const sel of ['.story-bar', '.story-bar-inner', '.pager-trigger', '.pager-chip']) {
    assert.doesNotMatch(rule(sel).body, /backdrop-filter|mask-image/, `${sel} adds no filter`);
  }
});

test('story: the chip fits the air under the ink', () => {
  /* The air is the page's chip rung: the surface hugs the caption line by the
     same pad as every other chip, and the hairline sits outside that pad, so
     the ink keeps the whole air. */
  assert.doesNotMatch(rule('.pager-chip').body, /--chip-air\s*:/,
    'the chip reads the root air, never a local literal');
  assert.equal(decl('.pager-trigger-num', 'font'), 'inherit',
    'the head numeral rides the head line');
  assert.doesNotMatch(rule('.pager-chip').body, /(?:^|[;\s])height:/,
    'the pad and the hairline size the box; a fixed height would repeat the sum');
  assert.doesNotMatch(rule('.pager-trigger').body, /(?:^|[;\s])gap:/,
    'the target has no content of its own to space');
  assert.doesNotMatch(rule('.pager-trigger svg').body, /margin-block-start|align-self/,
    'the chip centres the chevron; no descender offset can drift with the leading');
});

test('story: the ring rides the chip', () => {
  /* Three poses, three deltas: hover darkens the neutral hairline, open borrows
     the current-row accent, press moves the box one hairline. The values are
     read off the rules, never the source lines. */
  assert.equal(decl('.pager-trigger:hover .pager-chip', 'border-color'),
    'var(--border-strong)', 'hover darkens the neutral hairline, not the shadow');
  assert.equal(decl('.pager-trigger[aria-expanded="true"] .pager-chip', 'border-color'),
    'var(--color-primary-fg)', 'open borrows the current-row accent');
  assert.equal(decl('.pager-trigger:active .pager-chip', 'transform'),
    'translateY(var(--border-width))', 'press moves the box one hairline');
  /* The DS ring rides the shape it belongs to, never the target box the page
     cannot see: the trigger box drops its outline and the chip draws the ring. */
  assert.equal(decl('.pager-trigger:focus-visible', 'outline'), 'none');
  assert.equal(decl('.pager-trigger:focus-visible .pager-chip', 'outline'), 'var(--focus-ring-width) solid var(--focus-ring)',
    'the DS ring rides the shape it belongs to');
  assert.equal(decl('.pager-trigger:focus-visible .pager-chip', 'outline-offset'), 'var(--focus-ring-offset)');
});

test('story: the short fold lowers the chrome, not the head air', () => {
  /* The fold retunes the chrome row and the target floor. The head air is the
     relation between the rail and the chip: thinning it is how the chip
     touched the rail, so the fold never declares it. A thinner type would move
     the line; only the row and the target may give. */
  const folds = rules.filter((r) => ['html', ':root'].includes(r.selector)
    && r.at.some((a) => a.includes('max-height: 700px')) && r.body.includes('--pager-target'));
  assert.equal(folds.length, 1, 'the short fold is locatable');
  const fold = folds[0].body;
  assert.ok(px(prop(fold, '--nav-h')) < px(prop(chromeBase.body, '--nav-h')), 'the fold lowers the chrome');
  assert.doesNotMatch(fold, /--(?:zone-inset|head-air|panel-air)\s*:/,
    'the fold never thins the air that separates the rail from the chip');
  assert.ok(px(prop(fold, '--pager-target')) < px(prop(chromeBase.body, '--pager-target')),
    'the fold lowers the target floor');
  assert.doesNotMatch(css, /\.pager-trigger \{ min-height: 24px; \}/,
    'the trigger reads the floor token, never a second number');
});

test('brand: the studio chips are the kit button, not a second recipe', () => {
  /* One button recipe serves the kit and the lab. The pack, preset, icon-kit
     and corner chips therefore own no pill of their own: the kit button
     supplies their fill, ink, border, corner and label size, while these
     rules keep only the group layout and the child composition (swatch pair,
     glyph, corner sample). */
  assert.equal(rules.filter((r) => r.selector === '.choice').length, 0, 'the lab declares no chip recipe');
  for (const layout of ['.presets', '.kit-choices', '.swatch-pair', '.choice-glyph', '.choice-radius']) {
    assert.ok(rules.some((r) => r.selector === layout), `${layout}: the lab layout survives`);
  }
  const controls = fs.readFileSync('apps/web/src/islands/theme-lab/ThemeControls.tsx', 'utf8');
  assert.doesNotMatch(controls, /className="choice"/, 'the lab markup opens no chip class');
});

test('brand: the studio labels size from the type scale, not the page unit', () => {
  /* The lab is the token tape's reader: its labels must follow the typography
     axis, so a pack that retunes the scale moves them. The chip groups carry
     layout only; the kit button owns the chip label size. */
  const LABELS = ['.kit-name', '.tape-name', '.typeface-name'];
  let sized = 0;
  for (const { selector, body } of rules) {
    if (!LABELS.includes(selector)) continue;
    const size = body.split(';').map((part) => part.trim()).find((part) => part.startsWith('font-size:'));
    if (!size) continue;
    sized += 1;
    assert.match(size, /var\(--font-size-[a-z]+\)/, `${selector}: reads a type role`);
    assert.doesNotMatch(size, /--page-u/, `${selector}: leaves the page unit`);
  }
  assert.equal(sized, LABELS.length, 'every lab label declares its own size');
  /* The slider's label and value parts live in the kit sheet, not the page.
     Both read one composite style, so the lab owns no second scale. */
  const sliderCss = parseRules(fs.readFileSync('packages/ui/src/components/Slider/Slider.module.css', 'utf8'));
  const sliderParts = { '.label': 'var(--text-label)', '.value': 'var(--text-code)' };
  for (const [selector, expected] of Object.entries(sliderParts)) {
    const rule = sliderCss.find((entry) => entry.selector === selector);
    assert.ok(rule, `slider ${selector} part exists`);
    assert.equal(prop(rule.body, 'font'), expected, `${selector} reads one composite style`);
  }
  for (const group of ['.presets', '.kit-choices']) {
    const bodies = rules.filter((r) => r.selector === group);
    assert.ok(bodies.length > 0, `${group}: the chip group is locatable`);
    for (const { at, body } of bodies) {
      assert.doesNotMatch(body, /font-size:/, `${group} ${at.join(' ')}: the kit owns the chip label size`);
    }
  }
  const button = parseRules(fs.readFileSync('packages/ui/src/components/Button/Button.module.css', 'utf8'));
  const small = button.find((r) => r.selector === '.sm');
  assert.ok(small, 'the kit button declares a small size');
  assert.equal(prop(small.body, 'font'), 'var(--text-label)', 'the small chip reads one composite style');
});

test('brand: a pressed kit button reads as selected through one state rule', () => {
  /* The toggle state is shared, not per-variant, so any chip that sets
     aria-pressed takes the primary fill/ink/border trio. The trio is spelled
     as longhands: `motion.delta` lets a state paint only what the resting rule
     transitions. */
  const button = parseRules(fs.readFileSync('packages/ui/src/components/Button/Button.module.css', 'utf8'));
  const pressed = button.filter((r) => r.selector === '.root[aria-pressed="true"]');
  assert.equal(pressed.length, 1, 'one state rule owns the pressed toggle');
  assert.equal(prop(pressed[0].body, 'background-color'), 'var(--color-primary-subtle)', 'the pressed chip takes the subtle fill');
  assert.equal(prop(pressed[0].body, 'color'), 'var(--color-primary-fg)', 'the pressed chip takes the primary ink');
  assert.equal(prop(pressed[0].body, 'border-color'), 'var(--color-primary-fg)', 'the pressed chip takes the primary border');
});
