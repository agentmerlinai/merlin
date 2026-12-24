/* The illustration compiler. It normalizes a spec against the illustration
   vocabularies, resolves figure defaults, requires one focal hero, validates
   adjacent links, and never derives diagram roles or a legend. A page supplies
   content, never paint or geometry. */

import {
  ILLUSTRATION_FIGURE_IDS,
  ILLUSTRATION_FIGURES,
  ILLUSTRATION_LIMITS,
  ILLUSTRATION_LINK_KINDS,
  ILLUSTRATION_LINK_TONES,
  ILLUSTRATION_LAYOUTS,
  ILLUSTRATION_STATES,
  ILLUSTRATION_TIMELINE_MARK_IDS,
  ILLUSTRATION_TONE_IDS,
  type IllustrationDrawing,
  type IllustrationFigure,
  type IllustrationFigureDoc,
  type IllustrationFigureId,
  type IllustrationLink,
  type IllustrationLinkSpec,
  type IllustrationSpec,
  type IllustrationTimelineMark,
  type IllustrationTimelineMarkKind,
  type IllustrationTimelineMarkSpec,
  type IllustrationTone,
} from './illustration-contract.ts';

const has = (list: readonly string[], value: string): boolean => list.includes(value);

const DEFAULT_TONES: Record<IllustrationFigureId, IllustrationTone> = {
  hero: 'primary',
  support: 'tertiary',
  artifact: 'contrast',
  accent: 'accent',
  page: 'primary',
  draft: 'contrast',
};

const DEFAULT_MARK_TONES: Record<IllustrationTimelineMarkKind, IllustrationTone> = {
  epoch: 'tertiary',
  milestone: 'contrast',
  threshold: 'accent',
  horizon: 'accent',
};

function groupProblems(spec: IllustrationSpec): string[] {
  const problems: string[] = [];
  if (!/^[a-z][a-z0-9-]*$/.test(spec.id)) problems.push('id must be kebab-case');
  if (!has(ILLUSTRATION_LAYOUTS, spec.layout)) problems.push(`layout must be one of ${ILLUSTRATION_LAYOUTS.join(', ')}`);
  if (spec.alt.trim().length === 0) problems.push('alt must be a non-empty accessible name');
  if (spec.figures.length === 0) problems.push('figures must not be empty');
  if (spec.figures.length > ILLUSTRATION_LIMITS.maxFigures) problems.push(`figures exceeds ${String(ILLUSTRATION_LIMITS.maxFigures)}`);
  return problems;
}

function figureProblems(spec: IllustrationSpec): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  let heroes = 0;
  for (const figure of spec.figures) {
    if (!/^[a-z][a-z0-9-]*$/.test(figure.id)) problems.push(`figure id "${figure.id}" must be kebab-case`);
    if (ids.has(figure.id)) problems.push(`duplicate figure id "${figure.id}"`);
    ids.add(figure.id);
    const doc = ILLUSTRATION_FIGURES[figure.figure] as IllustrationFigureDoc | undefined;
    if (!has(ILLUSTRATION_FIGURE_IDS, figure.figure) || doc === undefined) {
      problems.push(`figure "${figure.id}" has unknown template "${figure.figure}"`);
    }
    if (figure.title.trim().length === 0) problems.push(`figure "${figure.id}" needs a title`);
    if (figure.title.length > ILLUSTRATION_LIMITS.maxLabelLength) problems.push(`figure "${figure.id}" title is too long`);
    if (figure.meta !== undefined && figure.meta.length > ILLUSTRATION_LIMITS.maxLabelLength) problems.push(`figure "${figure.id}" meta is too long`);
    if (figure.tone !== undefined && !has(ILLUSTRATION_TONE_IDS, figure.tone)) problems.push(`figure "${figure.id}" has unknown tone "${figure.tone}"`);
    if (figure.state !== undefined && !has(ILLUSTRATION_STATES, figure.state)) problems.push(`figure "${figure.id}" has unknown state "${figure.state}"`);
    if (doc?.kind === 'hero') heroes += 1;
    problems.push(...slotProblems(figure));
  }
  if (heroes !== 1) problems.push(`illustration needs exactly one hero figure, found ${String(heroes)}`);
  return problems;
}

function checksProblems(figure: IllustrationSpec['figures'][number], doc: IllustrationFigureDoc): string[] {
  const problems: string[] = [];
  const slots: readonly string[] = doc.slots;
  if (figure.action !== undefined) {
    if (!slots.includes('action')) problems.push(`figure "${figure.id}" does not take an action`);
    else if (figure.action.trim().length === 0) problems.push(`figure "${figure.id}" action needs a label`);
    else if (figure.action.length > ILLUSTRATION_LIMITS.maxLabelLength) problems.push(`figure "${figure.id}" action is too long`);
  }
  if (figure.checks !== undefined) {
    if (!slots.includes('checks')) problems.push(`figure "${figure.id}" does not take checks`);
    else if (figure.checks.length > ILLUSTRATION_LIMITS.maxChecks) problems.push(`figure "${figure.id}" exceeds ${String(ILLUSTRATION_LIMITS.maxChecks)} checks`);
    else if (figure.checks.some((check) => check.trim().length === 0 || check.length > ILLUSTRATION_LIMITS.maxLabelLength)) {
      problems.push(`figure "${figure.id}" checks must be non-empty and within ${String(ILLUSTRATION_LIMITS.maxLabelLength)} characters`);
    }
  }
  return problems;
}

function slotProblems(figure: IllustrationSpec['figures'][number]): string[] {
  const problems: string[] = [];
  const doc = ILLUSTRATION_FIGURES[figure.figure] as IllustrationFigureDoc | undefined;
  if (doc === undefined) return problems;
  const slots: readonly string[] = doc.slots;
  if (figure.icon !== undefined && !slots.includes('icon')) problems.push(`figure "${figure.id}" does not take an icon`);
  if (figure.meta !== undefined && !slots.includes('meta')) problems.push(`figure "${figure.id}" does not take meta`);
  if (figure.badge !== undefined && !slots.includes('badge')) problems.push(`figure "${figure.id}" does not take a badge`);
  problems.push(...checksProblems(figure, doc));
  return problems;
}

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

function sharesWord(left: string, right: string): boolean {
  const rightWords = new Set(words(right));
  return words(left).some((word) => rightWords.has(word));
}

function timelineProblems(spec: IllustrationSpec): string[] {
  if (spec.layout !== 'timeline') return [];
  const problems: string[] = [];
  for (const figure of spec.figures) {
    if (figure.action !== undefined) problems.push(`timeline figure "${figure.id}" does not take an action`);
    if (figure.checks !== undefined && figure.checks.length > 0) problems.push(`timeline figure "${figure.id}" does not take checks`);
  }
  for (const link of spec.links ?? []) {
    const id = link.id ?? `${link.from}->${link.to}`;
    problems.push(link.kind === 'bypass' ? `timeline layout does not take bypass link "${id}"` : `timeline layout does not take link "${id}"`);
  }
  const marks = spec.marks ?? [];
  const seenLabels = new Map<string, string>();
  for (const mark of marks) {
    const key = mark.label.trim().toLowerCase();
    if (seenLabels.has(key)) problems.push(`mark "${mark.id}" repeats label "${mark.label}"`);
    else seenLabels.set(key, mark.id);
  }
  const milestonesByFigure = new Map<string, IllustrationTimelineMarkSpec & { kind: 'milestone' }>();
  for (const mark of marks) {
    if (mark.kind === 'milestone') milestonesByFigure.set(mark.figure, mark);
  }
  for (const figure of spec.figures) {
    if (figure.badge === undefined) continue;
    const milestone = milestonesByFigure.get(figure.id);
    if (milestone === undefined) continue;
    const duplicate = sharesWord(figure.badge, milestone.label)
      || (milestone.detail !== undefined && sharesWord(figure.badge, milestone.detail));
    if (duplicate) problems.push(`figure "${figure.id}" badge duplicates milestone "${milestone.id}"`);
  }
  return problems;
}

function markLabelProblems(mark: IllustrationTimelineMarkSpec): string[] {
  const problems: string[] = [];
  if (!/^[a-z][a-z0-9-]*$/.test(mark.id)) problems.push(`mark id "${mark.id}" must be kebab-case`);
  if (mark.label.trim().length === 0) problems.push(`mark "${mark.id}" needs a label`);
  if (mark.label.length > ILLUSTRATION_LIMITS.maxLabelLength) problems.push(`mark "${mark.id}" label is too long`);
  if (mark.detail !== undefined && mark.detail.length > ILLUSTRATION_LIMITS.maxLabelLength) problems.push(`mark "${mark.id}" detail is too long`);
  if (mark.tone !== undefined && !has(ILLUSTRATION_TONE_IDS, mark.tone)) problems.push(`mark "${mark.id}" has unknown tone "${mark.tone}"`);
  return problems;
}

function markProblems(spec: IllustrationSpec): string[] {
  const marks = spec.marks ?? [];
  const problems: string[] = [];
  if (marks.length > ILLUSTRATION_LIMITS.maxMarks) problems.push(`marks exceeds ${String(ILLUSTRATION_LIMITS.maxMarks)}`);
  if (spec.layout !== 'timeline' && marks.length > 0) problems.push('marks require timeline layout');
  const ids = new Set<string>();
  const figureIndex = (id: string): number => spec.figures.findIndex((figure) => figure.id === id);
  const seenMilestones = new Set<string>();
  const seenThresholds = new Set<string>();
  const seenEpochs: Array<{ from: number; to: number; id: string }> = [];
  let horizons = 0;
  for (const mark of marks) {
    problems.push(...markLabelProblems(mark));
    if (ids.has(mark.id)) problems.push(`duplicate mark id "${mark.id}"`);
    ids.add(mark.id);
    if (!has(ILLUSTRATION_TIMELINE_MARK_IDS, mark.kind)) {
      problems.push(`mark "${mark.id}" has unknown kind "${String((mark as { kind?: unknown }).kind)}"`);
      continue;
    }
    if (mark.kind === 'epoch') {
      const from = figureIndex(mark.from);
      const to = figureIndex(mark.to);
      if (from < 0) problems.push(`epoch "${mark.id}" has unknown start figure "${mark.from}"`);
      if (to < 0) problems.push(`epoch "${mark.id}" has unknown end figure "${mark.to}"`);
      if (from >= 0 && to >= 0) {
        if (to <= from) problems.push(`epoch "${mark.id}" must span at least one forward figure`);
        seenEpochs.push({ from, to, id: mark.id });
      }
    }
    if (mark.kind === 'milestone') {
      const index = figureIndex(mark.figure);
      if (index < 0) problems.push(`milestone "${mark.id}" has unknown figure "${mark.figure}"`);
      else if (seenMilestones.has(mark.figure)) problems.push(`figure "${mark.figure}" has more than one milestone`);
      else seenMilestones.add(mark.figure);
    }
    if (mark.kind === 'threshold') {
      const before = figureIndex(mark.before);
      const after = figureIndex(mark.after);
      if (before < 0) problems.push(`threshold "${mark.id}" has unknown source figure "${mark.before}"`);
      if (after < 0) problems.push(`threshold "${mark.id}" has unknown target figure "${mark.after}"`);
      if (before >= 0 && after >= 0) {
        if (after !== before + 1) problems.push(`threshold "${mark.id}" must join adjacent figures`);
        const key = `${mark.before}->${mark.after}`;
        if (seenThresholds.has(key)) problems.push(`threshold "${mark.id}" duplicates boundary ${mark.before}->${mark.after}`);
        seenThresholds.add(key);
      }
    }
    if (mark.kind === 'horizon') {
      const after = figureIndex(mark.after);
      if (after < 0) problems.push(`horizon "${mark.id}" has unknown figure "${mark.after}"`);
      else if (after !== spec.figures.length - 1) problems.push(`horizon "${mark.id}" must follow the last figure`);
      horizons += 1;
      if (spec.links?.some((link) => link.from === mark.after)) problems.push(`horizon "${mark.id}" has an outgoing link`);
    }
  }
  if (horizons > 1) problems.push('timeline takes at most one horizon');
  const ordered = [...seenEpochs].sort((a, b) => a.from - b.from);
  for (let i = 1; i < ordered.length; i += 1) {
    const previous = ordered[i - 1];
    const current = ordered[i];
    if (previous && current && current.from <= previous.to) {
      problems.push(`epoch "${current.id}" overlaps epoch "${previous.id}"`);
    }
  }
  for (const figure of spec.figures) {
    if (figure.state === 'next' && !figure.badge && !seenMilestones.has(figure.id)) {
      problems.push(`figure "${figure.id}" next state needs a badge or milestone label`);
    }
  }
  return problems;
}

function linkProblems(spec: IllustrationSpec): string[] {
  const links = spec.links ?? [];
  const problems: string[] = [];
  const normalSources = new Set<string>();
  const bypassEndpoints = new Map<string, { tone: string; id: string }>();
  if (links.length > ILLUSTRATION_LIMITS.maxLinks) problems.push(`links exceeds ${String(ILLUSTRATION_LIMITS.maxLinks)}`);
  for (const link of links) {
    const id = link.id ?? `${link.from}->${link.to}`;
    const fromIndex = spec.figures.findIndex((figure) => figure.id === link.from);
    const toIndex = spec.figures.findIndex((figure) => figure.id === link.to);
    if (fromIndex < 0) problems.push(`link "${id}" has unknown source "${link.from}"`);
    if (toIndex < 0) problems.push(`link "${id}" has unknown target "${link.to}"`);
    if (link.kind !== undefined && !has(ILLUSTRATION_LINK_KINDS, link.kind)) problems.push(`link "${id}" has unknown kind "${link.kind}"`);
    if (link.tone !== undefined && !has(ILLUSTRATION_LINK_TONES, link.tone)) problems.push(`link "${id}" has unknown tone "${link.tone}"`);
    if (link.state !== undefined && !has(ILLUSTRATION_STATES, link.state)) problems.push(`link "${id}" has unknown state "${link.state}"`);
    if (link.label !== undefined && link.label.length > ILLUSTRATION_LIMITS.maxLabelLength) problems.push(`link "${id}" label is too long`);
    if (link.detail !== undefined && link.detail.length > ILLUSTRATION_LIMITS.maxLabelLength) problems.push(`link "${id}" detail is too long`);
    if (fromIndex < 0 || toIndex < 0) continue;
    if (link.kind === 'bypass') {
      if (link.state === 'retired') problems.push(`bypass link "${id}" cannot be retired`);
      if (toIndex - fromIndex < 2) problems.push(`bypass link "${id}" must skip at least one figure`);
      for (const skipped of spec.figures.slice(fromIndex + 1, toIndex)) {
        if (skipped.state !== 'retired') problems.push(`bypass link "${id}" skips active figure "${skipped.id}"`);
      }
      const tone = link.tone ?? 'ink';
      for (const endpoint of [link.from, link.to]) {
        const prior = bypassEndpoints.get(endpoint);
        if (prior && prior.tone !== tone) problems.push(`bypass links "${prior.id}" and "${id}" give figure "${endpoint}" conflicting tones`);
        else if (!prior) bypassEndpoints.set(endpoint, { tone, id });
      }
      continue;
    }
    if (toIndex !== fromIndex + 1) problems.push(`link "${id}" must join adjacent figures in scene order`);
    if (normalSources.has(link.from)) problems.push(`figure "${link.from}" has more than one direct link`);
    normalSources.add(link.from);
  }
  return problems;
}

export function illustrationSpecProblems(spec: IllustrationSpec): string[] {
  return [...groupProblems(spec), ...figureProblems(spec), ...linkProblems(spec), ...markProblems(spec), ...timelineProblems(spec)];
}

function compileFigure(figure: IllustrationSpec['figures'][number]): IllustrationFigure {
  const doc = ILLUSTRATION_FIGURES[figure.figure];
  const tone = figure.tone ?? DEFAULT_TONES[figure.figure];
  return {
    ...figure,
    kind: doc.kind,
    tone,
    state: figure.state ?? 'active',
  };
}

function compileLink(link: IllustrationLinkSpec, index: number): IllustrationLink {
  return {
    ...link,
    id: link.id ?? `${link.from}-${link.to}-${String(index)}`,
    kind: link.kind ?? 'path',
    tone: link.tone ?? 'ink',
    state: link.state ?? 'active',
  };
}

function compileMark(mark: IllustrationTimelineMarkSpec): IllustrationTimelineMark {
  return {
    ...mark,
    tone: mark.tone ?? DEFAULT_MARK_TONES[mark.kind],
  };
}

export function compileIllustration(spec: IllustrationSpec): IllustrationDrawing {
  const problems = illustrationSpecProblems(spec);
  if (problems.length > 0) throw new Error(`illustration ${spec.id}: ${problems.join('; ')}`);
  const figures = spec.figures.map(compileFigure);
  const links = (spec.links ?? []).map(compileLink);
  const marks = (spec.marks ?? []).map(compileMark);
  return {
    id: spec.id,
    layout: spec.layout,
    alt: spec.alt,
    ...(spec.caption === undefined ? {} : { caption: spec.caption }),
    figures,
    links,
    marks,
  };
}

export type { IllustrationFigureId };
export { ILLUSTRATION_FIGURES };
