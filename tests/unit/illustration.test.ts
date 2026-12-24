import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DIAGRAM_ROLES, DIAGRAM_SHAPES } from '../../packages/ui/diagram-contract.ts';
import {
  ILLUSTRATION_DETAILS,
  ILLUSTRATION_FIGURES,
  ILLUSTRATION_LAYOUTS,
  ILLUSTRATION_LINK_KINDS,
  ILLUSTRATION_LINK_TONES,
  ILLUSTRATION_TIMELINE_MARK_IDS,
  ILLUSTRATION_TONES,
  type IllustrationSpec,
} from '../../packages/ui/illustration-contract.ts';
import { compileIllustration, illustrationSpecProblems } from '../../packages/ui/illustration.ts';
import { THEME_PACKS } from '../../packages/theme/packs/index.ts';
import { resolvePackConfig } from '../../packages/theme/pack.ts';
import { computeTheme } from '../../packages/theme/tokens.ts';
import { contrastRatio, toOklab } from '../../packages/theme/oklch.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    return /\.tsx$/.test(entry.name) ? [file] : [];
  });
}

const sample: IllustrationSpec = {
  id: 'sample',
  layout: 'focus',
  alt: 'A classifier routes work to a review group and then to a fast model.',
  caption: 'One message, one scene.',
  figures: [
    { id: 'classifier', figure: 'artifact', title: 'Classifier', icon: 'shield-check', tone: 'contrast' },
    { id: 'review', figure: 'hero', title: 'Review group', meta: 'deep judgment', icon: 'users-three', tone: 'primary' },
    { id: 'fast', figure: 'support', title: 'Fast model', meta: 'every turn', icon: 'robot', tone: 'accent' },
  ],
  links: [
    { from: 'classifier', to: 'review', label: 'gates', kind: 'wave', tone: 'accent' },
    { from: 'review', to: 'fast', label: 'record', detail: 'Only typed results cross.', kind: 'path' },
  ],
};

test('illustration: owns an expressive vocabulary separate from diagram roles', () => {
  assert.notEqual(ILLUSTRATION_FIGURES, DIAGRAM_ROLES);
  assert.notEqual(ILLUSTRATION_TONES, DIAGRAM_SHAPES);
  assert.deepEqual(Object.keys(ILLUSTRATION_TONES).sort(), ['accent', 'contrast', 'primary', 'tertiary']);
  assert.ok(ILLUSTRATION_LAYOUTS.includes('focus'));
  assert.ok(ILLUSTRATION_LAYOUTS.includes('story'));
  assert.ok(ILLUSTRATION_LAYOUTS.includes('timeline'));
  assert.deepEqual([...ILLUSTRATION_LINK_KINDS], ['path', 'wave', 'curly', 'bypass']);
  assert.deepEqual([...ILLUSTRATION_LINK_TONES], ['ink', 'primary', 'accent']);
  assert.deepEqual([...ILLUSTRATION_TIMELINE_MARK_IDS], ['epoch', 'milestone', 'threshold', 'horizon']);
  const contract = read('packages/ui/illustration-contract.ts');
  assert.doesNotMatch(contract, /diagram-contract/);
});

test('illustration: figure templates are a closed reusable catalog', () => {
  const ids = Object.keys(ILLUSTRATION_FIGURES);
  assert.deepEqual(ids.sort(), ['accent', 'artifact', 'draft', 'hero', 'page', 'support']);
  for (const [id, doc] of Object.entries(ILLUSTRATION_FIGURES)) {
    assert.ok(['hero', 'support', 'artifact', 'accent'].includes(doc.kind), `${id}: declares a known kind`);
    assert.ok(doc.slots.includes('title'), `${id}: every figure takes a title`);
  }
  assert.equal(ILLUSTRATION_FIGURES.hero.kind, 'hero');
  assert.equal(ILLUSTRATION_FIGURES.page.kind, 'hero');
  assert.equal(ILLUSTRATION_FIGURES.draft.kind, 'artifact');
  assert.deepEqual([...ILLUSTRATION_FIGURES.accent.slots], ['icon', 'title']);
  assert.ok(ILLUSTRATION_FIGURES.hero.slots.includes('badge'));
  assert.ok(ILLUSTRATION_FIGURES.page.slots.includes('action'));
  assert.ok(ILLUSTRATION_FIGURES.page.slots.includes('checks'));
});

test('illustration: the compiler resolves defaults and derives no diagram key', () => {
  const drawing = compileIllustration(sample);
  assert.equal(drawing.figures[0]?.kind, 'artifact');
  assert.equal(drawing.figures[0]?.tone, 'contrast');
  assert.equal(drawing.figures[0]?.state, 'active');
  assert.equal(drawing.figures[1]?.kind, 'hero');
  assert.equal(drawing.figures[1]?.tone, 'primary');
  assert.equal(drawing.figures[2]?.tone, 'accent');
  assert.equal(drawing.links[0]?.kind, 'wave');
  assert.equal(drawing.links[0]?.tone, 'accent');
  assert.equal(drawing.links[1]?.kind, 'path');
  assert.equal(drawing.links[1]?.tone, 'ink');
  assert.equal(drawing.links[1]?.detail, 'Only typed results cross.');
  assert.equal('legend' in drawing, false);
  assert.equal('groups' in drawing, false);
  assert.equal('role' in (drawing.figures[0] ?? {}), false);
  assert.equal('shape' in (drawing.figures[0] ?? {}), false);
  assert.deepEqual(drawing.marks, []);
});

test('illustration: exactly one focal hero is required', () => {
  const noHero = illustrationSpecProblems({
    ...sample,
    figures: sample.figures.filter((figure) => figure.figure !== 'hero'),
  });
  assert.match(noHero.join('\n'), /exactly one hero/);
  const twoHeroes = illustrationSpecProblems({
    ...sample,
    figures: [
      ...sample.figures,
      { id: 'extra', figure: 'hero', title: 'Another hero' },
    ],
  });
  assert.match(twoHeroes.join('\n'), /exactly one hero/);
});

test('illustration: a link must join adjacent figures in scene order', () => {
  const problems = illustrationSpecProblems({
    ...sample,
    figures: [
      { id: 'a', figure: 'hero', title: 'A' },
      { id: 'b', figure: 'support', title: 'B' },
      { id: 'c', figure: 'artifact', title: 'C' },
    ],
    links: [{ from: 'a', to: 'c' }],
  });
  assert.match(problems.join('\n'), /adjacent figures/);
});

test('illustration: a link detail obeys the label limit', () => {
  const problems = illustrationSpecProblems({
    ...sample,
    links: [{ from: 'classifier', to: 'review', detail: 'x'.repeat(65) }],
  });
  assert.match(problems.join('\n'), /detail is too long/);
});

test('illustration: a figure cannot exceed its template slots', () => {
  const problems = illustrationSpecProblems({
    ...sample,
    figures: [
      { id: 'hero', figure: 'hero', title: 'Hero' },
      { id: 'a', figure: 'accent', title: 'Chip', meta: 'not allowed', badge: 'not allowed' },
    ],
    links: [],
  });
  assert.match(problems.join('\n'), /does not take meta/);
  assert.match(problems.join('\n'), /does not take a badge/);
});

test('illustration: shares lower primitives but never diagram notation', () => {
  const scene = read('packages/ui/src/internal/scene.tsx');
  const diagram = read('packages/ui/src/components/Diagram/Diagram.tsx');
  const illustration = read('packages/ui/src/components/Illustration/Illustration.tsx');
  assert.match(illustration, /data-illustration-rail/);
  assert.doesNotMatch(illustration, /function Backdrop/);
  for (const name of ['connectorTone', 'rectStyle', 'u']) {
    assert.match(scene, new RegExp(name));
  }
  assert.doesNotMatch(scene, /SceneTile|SceneKey/);
  assert.match(diagram, /SceneTile/);
  assert.match(diagram, /SceneKey/);
  for (const shared of ['Shape', 'Connector', 'WavyArrow', 'Icon', 'ArtScene']) {
    assert.match(illustration, new RegExp(shared));
  }
  assert.doesNotMatch(illustration, /SceneTile|SceneKey|diagram-contract|diagram-roles|internal\/diagram-scene/);
});

test('illustration: the scene grid owns layout and reads graphics units', () => {
  const sheet = read('packages/ui/src/components/Illustration/Illustration.module.css');
  const component = read('packages/ui/src/components/Illustration/Illustration.tsx');
  assert.match(sheet, /grid-template-columns: var\(--illustration-columns\)/);
  assert.match(sheet, /grid-template-rows: subgrid/);
  assert.doesNotMatch(sheet, /\btransform\s*:/);
  assert.doesNotMatch(sheet, /rotate\(|translate[XY]?\(|skew\(/);
  assert.doesNotMatch(sheet, /--icon-size-/);
  assert.doesNotMatch(sheet, /\dpx\b/);
  assert.doesNotMatch(component, /preserveAspectRatio="none"/);
  assert.match(sheet, /--illustration-icon-hero: calc\(22 \* var\(--graphics-unit\)\)/);
  assert.match(sheet, /--illustration-link-lane: minmax\(.+fr\)/, 'link lanes grow with the scene');
  for (const marker of [
    'data-art-body', 'data-art-badge', 'data-art-link-mark', 'data-art-link-copy',
    'data-art-glyph', 'data-art-wash', 'data-art-detail', 'data-art-text', 'data-illustration-track',
  ]) {
    assert.match(component, new RegExp(marker));
  }
});

test('illustration: figure titles stay below page headings and keep internal rank', () => {
  const sheet = read('packages/ui/src/components/Illustration/Illustration.module.css');
  const titleRules = [...sheet.matchAll(/[^{}]*\.kind-[a-z]+ \.title[^{}]*\{[^}]*\}/g)].map((match) => match[0]);
  assert.ok(titleRules.length >= 3, 'figure kind title rules exist');
  for (const rule of titleRules) {
    assert.doesNotMatch(rule, /--text-(display|title|heading)\b/, 'a figure title never reads a page-heading role');
  }
  const tokenOf = (selector: string): string => {
    const rule = titleRules.find((entry) => entry.includes(selector));
    const token = rule?.match(/var\(--text-([a-z-]+)\)/)?.[1];
    assert.ok(token, `${selector} reads a type role`);
    return token;
  };
  assert.equal(tokenOf('.kind-hero .title'), 'subhead');
  assert.equal(tokenOf('.kind-support .title'), 'label');
  assert.equal(tokenOf('.kind-artifact .title'), 'caption');
});

test('illustration: page art scenes use kit primitives, not page-owned SVG', () => {
  const legacy = path.join(ROOT, 'apps/web/src/pages/process/GroundingIllustration.tsx');
  const pages = walk(path.join(ROOT, 'apps/web/src/pages'));
  const targets = pages.filter((file) => {
    if (file === legacy) return false;
    const source = readFileSync(file, 'utf8');
    return /\bArtScene\b/.test(source) || /Illustration\.tsx$/.test(file);
  });
  assert.ok(
    targets.some((file) => file.endsWith('/process/HarnessIllustration.tsx')),
    'the guard scans every page illustration, including the harness scene',
  );
  for (const file of targets) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(
      source,
      /<(?:svg|path|rect|circle|ellipse|line)\b/,
      `${path.relative(ROOT, file)} draws page-owned SVG instead of composing kit primitives`,
    );
  }
  const routing = read('apps/web/src/pages/process/RoutingIllustration.tsx');
  assert.match(routing, /compileIllustration/);
  assert.match(routing, /detail: handoff\.note/);
  assert.doesNotMatch(routing, /label: 'state'/);
  /* The ChunkHound grounding figure keeps its one-off partner styling and is
     the single documented legacy exemption from the kit-primitive scene rule. */
  const grounding = read('apps/web/src/pages/process/GroundingIllustration.tsx');
  assert.match(grounding, /ChunkHound|GROUNDING_STATIONS/);
});

test('illustration: a bypass must skip only retired figures', () => {
  const base: IllustrationSpec = {
    ...sample,
    figures: [
      { id: 'agent', figure: 'support', title: 'Agent' },
      { id: 'mockup', figure: 'draft', title: 'Mockup', state: 'retired' },
      { id: 'live', figure: 'page', title: 'Live page' },
    ],
    links: [
      { from: 'agent', to: 'mockup' },
      { from: 'mockup', to: 'live' },
      { from: 'agent', to: 'live', kind: 'bypass' },
    ],
  };
  assert.deepEqual(illustrationSpecProblems(base), []);
  const compiled = compileIllustration(base);
  assert.equal(compiled.figures[1]?.state, 'retired');
  assert.equal(compiled.figures[2]?.kind, 'hero');
  assert.equal(compiled.links[2]?.kind, 'bypass');
  assert.equal(compiled.links[2]?.state, 'active');
  const activeSkipped = illustrationSpecProblems({
    ...base,
    figures: base.figures.map((figure) => ({ ...figure, state: 'active' as const })),
  });
  assert.match(activeSkipped.join('\n'), /skips active figure "mockup"/);
  const tooShort = illustrationSpecProblems({
    ...base,
    figures: [
      { id: 'agent', figure: 'support', title: 'Agent' },
      { id: 'live', figure: 'page', title: 'Live page' },
    ],
    links: [{ from: 'agent', to: 'live', kind: 'bypass' }],
  });
  assert.match(tooShort.join('\n'), /must skip at least one figure/);
});



test('illustration: shared bypass endpoints keep one tone', () => {
  const spec: IllustrationSpec = {
    ...sample,
    figures: [
      { id: 'agent', figure: 'support', title: 'Agent' },
      { id: 'mockup', figure: 'draft', title: 'Mockup', state: 'retired' },
      { id: 'live', figure: 'page', title: 'Live page' },
    ],
    links: [
      { from: 'agent', to: 'live', kind: 'bypass', tone: 'ink' },
      { from: 'agent', to: 'live', kind: 'bypass', tone: 'accent' },
    ],
  };
  const problems = illustrationSpecProblems(spec).join('\n');
  assert.match(problems, /conflicting tones/);
  assert.match(problems, /figure "agent"/);
});

test('illustration: the bypass accent ink holds contrast on every pack', () => {
  for (const pack of Object.values(THEME_PACKS)) {
    const theme = computeTheme(resolvePackConfig(pack).config);
    for (const [mode, semantic] of [['light', theme.semanticLight], ['dark', theme.semanticDark]] as const) {
      assert.equal(semantic['--art-ink-accent'], semantic['--color-accent-fg'], `${pack.id} ${mode}: bypass ink is the accent ink`);
      for (const surface of ['--surface-1', '--surface-2']) {
        const ratio = contrastRatio(semantic['--art-ink-accent'] ?? '', semantic[surface] ?? '');
        assert.ok(ratio >= 4.5, `${pack.id} ${mode}: bypass accent ink holds 4.5:1 against ${surface}`);
      }
    }
  }
});

test('illustration: page slots and states obey their limits', () => {
  const problems = illustrationSpecProblems({
    ...sample,
    figures: [
      { id: 'hero', figure: 'hero', title: 'Hero', action: 'nope', checks: ['nope'] },
      {
        id: 'page',
        figure: 'page',
        title: 'Page',
        checks: ['a', 'b', 'c', 'd', 'e'],
        state: 'stale' as never,
      },
    ],
    links: [],
  });
  const text = problems.join('\n');
  assert.match(text, /does not take an action/);
  assert.match(text, /does not take checks/);
  assert.match(text, /exceeds 4 checks/);
  assert.match(text, /unknown state "stale"/);
});


const timelineSample: IllustrationSpec = {
  id: 'timeline-sample',
  layout: 'timeline',
  alt: 'A classifier milestone and a review hero lead to the next fast model and an open horizon.',
  figures: [
    { id: 'classifier', figure: 'artifact', title: 'Classifier', tone: 'contrast' },
    { id: 'review', figure: 'hero', title: 'Review', tone: 'primary' },
    { id: 'fast', figure: 'support', title: 'Fast model', badge: 'Next', state: 'next', tone: 'accent' },
  ],
  marks: [
    { id: 'built', kind: 'epoch', from: 'classifier', to: 'review', label: 'Built' },
    { id: 'm-classifier', kind: 'milestone', figure: 'classifier', label: '2025' },
    { id: 'cutover', kind: 'threshold', before: 'review', after: 'fast', label: 'Next' },
    { id: 'horizon', kind: 'horizon', after: 'fast', label: 'What’s next' },
  ],
};

test('illustration: timeline marks resolve defaults and keep scene order', () => {
  assert.deepEqual(illustrationSpecProblems(timelineSample), []);
  const drawing = compileIllustration(timelineSample);
  assert.equal(drawing.layout, 'timeline');
  assert.equal(drawing.marks.length, 4);
  assert.equal(drawing.marks[0]?.tone, 'tertiary');
  assert.equal(drawing.marks[1]?.tone, 'contrast');
  assert.equal(drawing.marks[2]?.tone, 'accent');
  assert.equal(drawing.marks[3]?.tone, 'accent');
});

test('illustration: timeline marks stay inside the timeline grammar', () => {
  const flowMarks = illustrationSpecProblems({ ...timelineSample, layout: 'flow' });
  assert.match(flowMarks.join('\n'), /marks require timeline layout/);

  const tooFarEpoch = illustrationSpecProblems({
    ...timelineSample,
    marks: [{ id: 'era', kind: 'epoch', from: 'classifier', to: 'classifier', label: 'One' }],
  });
  assert.match(tooFarEpoch.join('\n'), /span at least one forward figure/);

  const farThreshold = illustrationSpecProblems({
    ...timelineSample,
    marks: [{ id: 'cutover', kind: 'threshold', before: 'classifier', after: 'fast', label: 'Next' }],
  });
  assert.match(farThreshold.join('\n'), /must join adjacent figures/);

  const earlyHorizon = illustrationSpecProblems({
    ...timelineSample,
    marks: [{ id: 'horizon', kind: 'horizon', after: 'review', label: 'Next' }],
  });
  assert.match(earlyHorizon.join('\n'), /must follow the last figure/);

  const unlabeledNext = illustrationSpecProblems({
    ...timelineSample,
    figures: timelineSample.figures.map((figure) => figure.id === 'fast' ? { ...figure, badge: undefined } : figure),
    marks: [],
  });
  assert.match(unlabeledNext.join('\n'), /next state needs a badge or milestone label/);

  const bypass = illustrationSpecProblems({
    ...timelineSample,
    links: [{ from: 'classifier', to: 'fast', kind: 'bypass' }],
  });
  assert.match(bypass.join('\n'), /timeline layout does not take bypass/);
});

test('illustration: decorative details are a closed semantic vocabulary', () => {
  const roles = Object.keys(ILLUSTRATION_DETAILS).sort();
  assert.deepEqual(roles, [
    'badge', 'bypass', 'contour', 'curly', 'epoch', 'focus-ring', 'future-rail',
    'horizon', 'milestone', 'path', 'placeholder', 'proof', 'rail',
    'state-dot', 'threshold', 'wash', 'wave',
  ]);
  for (const [role, doc] of Object.entries(ILLUSTRATION_DETAILS)) {
    assert.ok(doc.summary.length > 0, `${role}: declares a semantic meaning`);
    assert.ok(doc.owner.length > 0, `${role}: declares one owner`);
  }
  const component = read('packages/ui/src/components/Illustration/Illustration.tsx');
  const sheet = read('packages/ui/src/components/Illustration/Illustration.module.css');
  assert.doesNotMatch(component, /data-art-ornament|FigureOrnaments/);
  assert.doesNotMatch(sheet, /\.ornament/);
  for (const role of roles) {
    assert.ok(component.includes(`data-art-detail="${role}"`) || component.includes(`'${role}'`), `${role}: is rendered from the closed catalog`);
  }
  const literals = [...component.matchAll(/data-art-detail="([a-z-]+)"/g)].map((match) => match[1] ?? '');
  for (const role of literals) {
    assert.ok(role in ILLUSTRATION_DETAILS, `rendered detail "${role}" is declared in the catalog`);
  }
});

/* A wash must move the plate toward its source ink in OKLab. An OKLCH hue
   arc through the complementary side (the dark accent bug) points the delta
   away from the ink and fails this projection. */
const WASH_SOURCE: Record<string, string> = {
  '--art-wash-primary': '--brand-body',
  '--art-wash-primary-halo': '--brand-body',
  '--art-wash-accent': '--brand-accent',
  '--art-wash-tertiary': '--brand-emboss',
  '--art-wash-next': '--brand-accent',
};

function assertsWashFollowsInk(semantic: Record<string, string>, label: string): void {
  const surface = toOklab(semantic['--surface-2'] ?? '');
  assert.ok(surface, `${label}: missing --surface-2`);
  for (const [token, inkToken] of Object.entries(WASH_SOURCE)) {
    const wash = toOklab(semantic[token] ?? '');
    const ink = toOklab(semantic[inkToken] ?? '');
    assert.ok(wash, `${label}: ${token} is not a tone`);
    assert.ok(ink, `${label}: ${inkToken} is not a tone`);
    const towardInk = [ink[1] - surface[1], ink[2] - surface[2]] as const;
    const step = [wash[1] - surface[1], wash[2] - surface[2]] as const;
    const projection = towardInk[0] * step[0] + towardInk[1] * step[1];
    assert.ok(projection > 0, `${label}: ${token} leans away from ${inkToken}`);
  }
}

test('illustration: every pack wash leans toward its source ink in both themes', () => {
  for (const pack of Object.values(THEME_PACKS)) {
    const theme = computeTheme(resolvePackConfig(pack).config);
    assertsWashFollowsInk(theme.semanticLight, `${pack.id} light`);
    assertsWashFollowsInk(theme.semanticDark, `${pack.id} dark`);
  }
});

test('illustration: wash tokens follow reader overrides', () => {
  const base = computeTheme();
  const overridden = computeTheme({ semantic: { dark: { '--surface-2': '#101014', '--brand-accent': '#fecb16' } } });
  assert.equal(overridden.semanticDark['--surface-2'], '#101014');
  assert.notEqual(overridden.semanticDark['--art-wash-accent'], base.semanticDark['--art-wash-accent']);
  assertsWashFollowsInk(overridden.semanticDark, 'override dark');
});

test('illustration: washes read engine tokens, never local colour math', () => {
  const sheet = read('packages/ui/src/components/Illustration/Illustration.module.css');
  assert.doesNotMatch(sheet, /color-mix\(in oklch, var\(--brand-/, 'illustration sheet mixes brand ink locally');
  for (const token of ['--art-wash-primary', '--art-wash-primary-halo', '--art-wash-accent', '--art-wash-tertiary', '--art-wash-next']) {
    assert.match(sheet, new RegExp(`var\\(${token}\\)`), `${token} is read by the illustration sheet`);
  }
  const support = /[^{}]*\.kind-support \.washFill[^{}]*\{[^}]*\}/.exec(sheet)?.[0] ?? '';
  assert.ok(support.length > 0, 'support wash rule exists');
  assert.doesNotMatch(support, /background\s*:/, 'support halo takes its tone wash, not a hard-coded accent');
});

test('illustration: timeline rejects unsupported slots, links, and duplicate time labels', () => {
  const action = illustrationSpecProblems({
    ...timelineSample,
    figures: timelineSample.figures.map((figure) => figure.id === 'review' ? { ...figure, action: 'Go' } : figure),
  });
  assert.match(action.join('\n'), /timeline figure "review" does not take an action/);

  const checks = illustrationSpecProblems({
    ...timelineSample,
    figures: timelineSample.figures.map((figure) => figure.id === 'review' ? { ...figure, checks: ['Proof'] } : figure),
  });
  assert.match(checks.join('\n'), /timeline figure "review" does not take checks/);

  const link = illustrationSpecProblems({
    ...timelineSample,
    links: [{ from: 'classifier', to: 'review' }],
  });
  assert.match(link.join('\n'), /timeline layout does not take link/);

  const duplicateBadge = illustrationSpecProblems({
    ...timelineSample,
    figures: timelineSample.figures.map((figure) => figure.id === 'classifier' ? { ...figure, badge: '2025 · live' } : figure),
  });
  assert.match(duplicateBadge.join('\n'), /badge duplicates milestone/);

  const marks = timelineSample.marks ?? [];
  const duplicateMark = illustrationSpecProblems({
    ...timelineSample,
    marks: [
      ...marks.slice(0, 2),
      { id: 'm-review', kind: 'milestone', figure: 'review', label: '2025' },
      ...marks.slice(2),
    ],
  });
  assert.match(duplicateMark.join('\n'), /repeats label "2025"/);
});
