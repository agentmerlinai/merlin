/* The semantic type layer. A text style is one composite: a scale rung and a
   voice. A component names a style, never a size plus a face, so the pairing
   that produced an oblique body copy cannot be written.

   Guidance is data, not prose in a doc: every voice and style states what it
   is for and what to use instead. The generator joins this table with the
   component contracts, so an agent reads the rule beside the part it fills. */

export type TypeVoice = 'text' | 'prose' | 'display' | 'code';
export type TypePosture = 'plain' | 'editorial' | 'expressive' | 'technical';

export type TypeStyle = {
  scale: string;
  voice: TypeVoice;
  when: string;
  avoid: string[];
  instead: Record<string, string>;
};

export type TypeStyleResolved = TypeStyle & {
  family: string;
  size: string;
  leading: string;
  weight: number;
  tracking?: string;
  name?: string;
};

export type TypeVoiceInfo = {
  label: string;
  statement: string;
  avoid: string[];
  instead: Record<string, string>;
  specimen: string;
};

export type TypeIntent = {
  style: string;
  when: string;
  appliesTo: string[];
};

export type TypeScaleRole = {
  size: string;
  leading: string;
  weight?: number;
  tracking?: string;
  fluid?: [string, string];
};

export type TypeScaleInput = { roles: Record<string, TypeScaleRole> };

export type TypeStylesInput = {
  scale: TypeScaleInput;
  fonts: Record<string, string>;
};

export type TypeLawInput = {
  posture: TypePosture;
  fonts: Record<string, string>;
  scale: TypeScaleInput;
  slopeOf: (family: string) => 'roman' | 'oblique';
};

/* A voice is the job a face does. The preset supplies the face; the projection
   from voice to face role is fixed here, once, so no component picks a face. */
export const VOICE_FACE: Readonly<Record<TypeVoice, string>> = Object.freeze({
  text: 'body',
  prose: 'prose',
  display: 'heading',
  code: 'code',
});

export const TYPE_VOICES = Object.freeze({
  text: {
    label: 'Reading voice',
    statement: 'Sentences a reader reads in a line: body copy, leads, labels, captions, UI copy.',
    avoid: ['The surface\'s largest statement', 'A copyable literal'],
    instead: { 'largest statement': 'display', literal: 'code' },
    specimen: 'An agent can produce a page in minutes.',
  },
  prose: {
    label: 'Article voice',
    statement: 'Long-form article prose: the main reading voice of a document page.',
    avoid: ['UI copy inside a control', 'A caption or a datum'],
    instead: { 'UI copy': 'text', datum: 'text' },
    specimen: 'The design system already holds the decisions that prevent this.',
  },
  display: {
    label: 'Display voice',
    statement: 'Titles and headings: short, large statements that open a page or a group.',
    avoid: ['Body copy', 'Control labels', 'A second display on one surface'],
    instead: { 'body copy': 'text', 'control label': 'text' },
    specimen: 'Valid output is not your output.',
  },
  code: {
    label: 'Literal voice',
    statement: 'A literal the reader could copy: an identifier, a command, a path, JSON.',
    avoid: ['Prose that mentions code', 'A sentence'],
    instead: { 'prose mention': 'text' },
    specimen: 'surfaces/pricing/plan.json',
  },
} satisfies Record<TypeVoice, TypeVoiceInfo>);

/* One style = one scale rung + one voice. `when` is the only decision an agent
   needs; `instead` makes a wrong choice self-correcting. */
export const TYPE_STYLES = Object.freeze({
  display: {
    scale: 'display', voice: 'display',
    when: 'The surface\'s one largest statement. One per page.',
    avoid: ['Section headings', 'Card titles', 'Controls', 'Body copy'],
    instead: { 'section heading': 'heading', 'card title': 'subhead', 'body copy': 'body' },
  },
  title: {
    scale: 'title', voice: 'display',
    when: 'The page or section title directly under a display, or a page-level h2.',
    avoid: ['A card title', 'A second title in one section'],
    instead: { 'card title': 'subhead', subsection: 'heading' },
  },
  heading: {
    scale: 'heading', voice: 'display',
    when: 'Introduces a major section or a group of blocks.',
    avoid: ['The page title', 'A control', 'Body copy'],
    instead: { 'page title': 'display', 'card title': 'subhead' },
  },
  subhead: {
    scale: 'subhead', voice: 'display',
    when: 'Names a card, a panel, or a small group.',
    avoid: ['A page or section heading'],
    instead: { 'section heading': 'heading' },
  },
  lede: {
    scale: 'lede', voice: 'text',
    when: 'Opening copy under a heading; it may run several lines. It fills its slot unless the surface opts into the reading measure.',
    avoid: ['A second paragraph', 'Body copy'],
    instead: { 'second paragraph': 'body' },
  },
  body: {
    scale: 'body', voice: 'text',
    when: 'Continuous prose a reader reads in sentences.',
    avoid: ['A control label', 'A dense table note', 'A literal'],
    instead: { 'control label': 'label', 'dense note': 'note', literal: 'code' },
  },
  prose: {
    scale: 'body', voice: 'prose',
    when: 'Long-form article prose: the document\'s main reading voice.',
    avoid: ['UI copy inside a control', 'A caption', 'A datum'],
    instead: { 'UI copy': 'body', caption: 'caption' },
  },
  note: {
    scale: 'prose', voice: 'text',
    when: 'Dense reference: a table note, a footnote, a secondary line.',
    avoid: ['An argument', 'A lead'],
    instead: { argument: 'body', lead: 'lede' },
  },
  control: {
    scale: 'control', voice: 'text',
    when: 'The label inside a button, an input, or another control.',
    avoid: ['Body copy', 'A heading'],
    instead: { 'body copy': 'body' },
  },
  field: {
    scale: 'field', voice: 'text',
    when: 'The value or placeholder a reader types into a form field.',
    avoid: ['A button label', 'Body copy'],
    instead: { 'button label': 'control', 'body copy': 'body' },
  },
  label: {
    scale: 'label', voice: 'text',
    when: 'A short UI label: a field label, a tag, a navigation item.',
    avoid: ['A sentence', 'A heading'],
    instead: { sentence: 'body' },
  },
  caption: {
    scale: 'caption', voice: 'text',
    when: 'A figure caption, an eyebrow, or a status line.',
    avoid: ['Body copy', 'A control label'],
    instead: { 'body copy': 'body' },
  },
  meta: {
    scale: 'meta', voice: 'text',
    when: 'A machine-ish datum: a table header, an index, a timestamp.',
    avoid: ['A caption that reads as a sentence'],
    instead: { caption: 'caption' },
  },
  code: {
    scale: 'control', voice: 'code',
    when: 'A literal the reader could copy: an identifier, a command, a path.',
    avoid: ['Prose that mentions code', 'A sentence'],
    instead: { 'prose mention': 'body' },
  },
  'code-block': {
    scale: 'code-block', voice: 'code',
    when: 'A multi-line code block read in lines.',
    avoid: ['An inline literal', 'A sentence'],
    instead: { 'inline literal': 'code' },
  },
  time: {
    scale: 'time', voice: 'code',
    when: 'A numeric time readout aligned in columns: a duration, TTL, wait, or clock value in a metric, control, table, or axis.',
    avoid: ['A copyable code literal or identifier', 'A duration inside a sentence'],
    instead: { 'copyable literal': 'code', 'duration in a sentence': 'body' },
  },
} satisfies Record<string, TypeStyle>);

/* The concrete ink a slot may carry. Intent names the content job; the compiler
   maps it to the one style, so an agent never names a font or a size. */
export const TYPE_INTENTS = Object.freeze({
  lead: { style: 'lede', when: 'Opening copy under a heading; it may run several lines. It fills its slot unless the surface opts into the reading measure.', appliesTo: ['prose', 'text'] },
  body: { style: 'body', when: 'Continuous prose read in sentences.', appliesTo: ['prose', 'text'] },
  note: { style: 'note', when: 'Dense reference or a secondary line.', appliesTo: ['prose'] },
  label: { style: 'label', when: 'A short UI label inside a control.', appliesTo: ['text'] },
  caption: { style: 'caption', when: 'A figure caption, eyebrow, or status line.', appliesTo: ['prose', 'text'] },
  code: { style: 'code', when: 'A literal the reader could copy.', appliesTo: ['prose', 'text'] },
} satisfies Record<string, TypeIntent>);

export const TEXT_STYLE_KEYS: readonly string[] = Object.freeze(Object.keys(TYPE_STYLES));

export const TYPE_POSTURES = Object.freeze({
  plain: 'One reading family. Hierarchy comes from size and weight.',
  editorial: 'A reading family plus a display family; the code face is separate.',
  expressive: 'A brand display voice over a text voice, with a separate code face.',
  technical: 'A monospace reading voice; prose stays roman and the code face may match it.',
} satisfies Record<TypePosture, string>);

/* The CSS surface a component reads. A style is one `font` shorthand, so the
   scale rung and the face cannot be chosen apart. Tracking travels beside it
   because CSS has no letter-spacing slot in the shorthand. */
export function typeCssVars(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, { scale, voice }] of Object.entries(TYPE_STYLES)) {
    vars[`--text-${name}`] = `var(--font-weight-${scale}) var(--font-metrics-${scale}) var(--font-${VOICE_FACE[voice]})`;
    vars[`--text-${name}-tracking`] = `var(--font-tracking-${scale})`;
  }
  return vars;
}

function rungOf(scale: TypeScaleInput, role: string): TypeScaleRole {
  const rung = scale.roles[role];
  if (!rung) throw new Error(`typography: scale role "${role}" is missing`);
  return rung;
}

function familyOf(fonts: Record<string, string>, role: string): string {
  const family = fonts[role];
  if (family === undefined) throw new Error(`typography: font role "${role}" is missing`);
  return family;
}

/* The resolved table the docs and the rendered oracle read. Values are copied,
   never restated: the scale and the font registry stay the only owners. */
export function resolveTypeStyles({ scale, fonts }: TypeStylesInput): Record<string, TypeStyleResolved> {
  return Object.fromEntries(TEXT_STYLE_KEYS.map((name) => {
    const style = (TYPE_STYLES as Record<string, (typeof TYPE_STYLES)[keyof typeof TYPE_STYLES] | undefined>)[name];
    if (!style) throw new Error(`typography: unknown style "${name}"`);
    const { scale: scaleRole, voice } = style;
    const rung = rungOf(scale, scaleRole);
    return [name, {
      ...style,
      scale: scaleRole,
      voice,
      family: familyOf(fonts, VOICE_FACE[voice]),
      size: rung.size,
      leading: rung.leading,
      weight: rung.weight ?? 400,
      ...(rung.tracking === undefined ? {} : { tracking: rung.tracking }),
    }];
  }));
}

const px = (value: string): number => {
  const raw = value;
  /* Static roles read one length; legacy clamp sizes read the lower bound.
     Fluid roles are compared at both endpoints by endsOf(). */
  const first = raw.startsWith('clamp(') ? raw.slice(6).split(',')[0]?.trim() ?? raw : raw;
  const n = parseFloat(first);
  if (!Number.isFinite(n)) return NaN;
  return first.includes('rem') ? n * 16 : n;
};

/* A fluid role has two bounds; compare both ends so the ladder cannot invert
   on a phone or at a wide viewport. */
const endsOf = (role: TypeScaleRole | undefined): [number, number] => {
  if (!role) return [NaN, NaN];
  if (role.fluid) return [px(role.fluid[0]), px(role.fluid[1])];
  const value = px(role.size);
  return [value, value];
};

/* The ladder the reader scans. Micro UI rungs have their own floors, so the
   ratio bound only holds where hierarchy is read as size. */
const LADDER = ['display', 'title', 'heading', 'subhead', 'body'];

const FLOORS: Record<string, number> = { body: 14, prose: 14, meta: 10 };

function monotonicProblems(scale: TypeScaleInput): string[] {
  const problems: string[] = [];
  for (let i = 1; i < LADDER.length; i += 1) {
    const lower = LADDER[i - 1];
    const upper = LADDER[i];
    if (!lower || !upper) continue;
    const [upMin, upMax] = endsOf(rungOf(scale, lower));
    const [downMin, downMax] = endsOf(rungOf(scale, upper));
    if (!(upMin > downMin && upMax > downMax)) {
      problems.push(`scale: ${lower} must be larger than ${upper}`);
      continue;
    }
    /* A display may jump far above a title: that is a hero, not a rung. The
       reading ladder below it keeps the steps close enough to scan. */
    if (lower === 'display') continue;
    for (const ratio of [upMin / downMin, upMax / downMax]) {
      if (!(ratio > 1.05 && ratio < 1.7)) {
        problems.push(`scale: ${lower} / ${upper} is ${ratio.toFixed(2)}; expected 1.05–1.7`);
        break;
      }
    }
  }
  return problems;
}

function floorProblems(scale: TypeScaleInput): string[] {
  return Object.entries(FLOORS)
    .filter(([role, floor]) => endsOf(rungOf(scale, role))[0] < floor)
    .map(([role, floor]) => `scale.${role}: ${rungOf(scale, role).size} is below ${floor}px`);
}

function trackingProblems(scale: TypeScaleInput): string[] {
  const problems: string[] = [];
  for (const role of ['display', 'title', 'heading']) {
    if (parseFloat(scale.roles[role]?.tracking ?? '0') > 0) {
      problems.push(`scale.${role}: display tracking must be <= 0`);
    }
  }
  return problems;
}

/* Posture invariants. The design intent is declared, so the guard can be strict
   without forcing one look: a plain brand may use one family, an editorial one
   must show contrast, and a technical one may keep mono for reading. */
export function typeLaw({ posture, fonts, scale, slopeOf }: TypeLawInput): string[] {
  const problems: string[] = [];
  const faces = {
    text: familyOf(fonts, VOICE_FACE.text),
    prose: familyOf(fonts, VOICE_FACE.prose),
    display: familyOf(fonts, VOICE_FACE.display),
    code: familyOf(fonts, VOICE_FACE.code),
  };
  const reading = [faces.text, faces.prose, faces.display];
  const families = new Set(reading);

  for (const voice of ['text', 'prose'] as const) {
    if (slopeOf(faces[voice]) !== 'roman') {
      problems.push(`voice.${voice}: ${faces[voice]} is not a roman face`);
    }
  }
  if (slopeOf(faces.code) !== 'roman') {
    problems.push(`voice.code: ${faces.code} is not a roman monospace face`);
  }
  if (families.size > 3) problems.push(`voices: ${families.size} reading families; expected <= 3`);
  if (posture !== 'technical' && reading.some((face) => face === faces.code)) {
    problems.push('voices: a reading voice uses the code face; declare posture "technical"');
  }
  if (posture === 'plain' && families.size !== 1) {
    problems.push('posture "plain" uses more than one reading family');
  }
  if (posture !== 'plain' && families.size < 2) {
    problems.push(`posture "${posture}" needs at least two reading families`);
  }
  if ((posture === 'editorial' || posture === 'expressive') && faces.display === faces.text
    && faces.prose === faces.text) {
    problems.push(`posture "${posture}" needs a display or prose family distinct from text`);
  }
  return [...problems, ...monotonicProblems(scale), ...floorProblems(scale), ...trackingProblems(scale)];
}
