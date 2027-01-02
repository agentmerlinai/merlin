import { Component, type ReactNode, useEffect } from 'react';
import { MERLIN } from '../../docs/model';

/* The probe observes rendered components. It never registers them: the set is
   the model's discovered surface, and the module map is a Vite glob. Errors are
   recorded per component so one broken specimen cannot hide the rest. */

type Prop = { name: string; type: string; optional: boolean };
type Part = {
  name: string;
  props: Prop[];
  variants: Record<string, string[]>;
  defaults: Record<string, unknown>;
  required: string[];
  inherits: string[];
};
type ComponentModel = {
  name: string;
  props: Prop[];
  variants: Record<string, string[]>;
  defaults: Record<string, unknown>;
  required: string[];
  inherits: string[];
  parts: Part[];
};

declare global {
  interface Window {
    __MERLIN_PROBE__?: { components: Record<string, Observation> };
  }
}

type Observation = {
  renders: number;
  variants: string[];
  parts: string[];
  roles: string[];
  errors: string[];
};

const components = MERLIN.components as unknown as ComponentModel[];
const modules: Record<string, Record<string, unknown> | undefined> = {};
for (const [path, entry] of Object.entries(
  import.meta.glob<Record<string, unknown>>('../../../../../packages/ui/src/components/*/*.tsx', { eager: true }),
)) {
  /* Key by file base name, not folder: a folder can hold several components
     (Rail/RailList), and the last file must not shadow the first. */
  const baseName = path.match(/components\/([^/]+)\/([^/]+)\.tsx$/)?.[2];
  if (baseName) modules[baseName] = entry;
}

import { PROBE_DRAWING } from './specimens/illustration-fixture';
import homePipeline from '../../diagrams/generated/home-pipeline';
import reviewPipeline from '../../diagrams/generated/review-pipeline';

const specimens: Record<string, { default: () => ReactNode } | undefined> =
  import.meta.glob<{ default: () => ReactNode }>('./specimens/*.specimen.tsx', { eager: true });

/* Type-derived placeholders cannot compose structured required props (arrays,
   custom contracts). Fixtures supply the minimal valid values so every
   instance and part renders real DOM instead of tripping a component guard.
   Keyed by component or part name. */
const FIXTURES: Record<string, Record<string, unknown>> = {
  Tabs: {
    items: [
      { id: 'one', label: 'One' },
      { id: 'two', label: 'Two' },
    ],
  },
  ChartLegend: {
    items: [
      { label: 'Alpha', value: '1', series: 1 },
      { label: 'Beta', series: 2 },
    ],
  },
  ChartBarMark: {
    series: 1,
    share: 0.6,
  },
  ChartBars: {
    rows: [
      { id: 'alpha', label: 'Alpha', value: 2, display: '2', series: 1 },
      { id: 'beta', label: 'Beta', value: 4, display: '4', series: 2 },
      { id: 'gamma', label: 'Gamma', value: 6, display: '6', series: 3 },
    ],
    domainMax: 6,
  },
  ChartColumns: {
    steps: [
      { id: 'start', label: 'Start', kind: 'total', value: 8, display: '8' },
      { id: 'first', label: 'First', kind: 'delta', value: -3, display: '-3' },
      { id: 'second', label: 'Second', kind: 'delta', value: 2, display: '2' },
      { id: 'end', label: 'End', kind: 'total', value: 8, display: '8' },
    ],
    domain: { min: -5, max: 10 },
  },
  /* seconds only (no unit) so kind/unit variants inherit a valid span; kind
     and unitDisplay=none pin their required companions in VARIANT_FIXTURES. */
  Time: {
    seconds: 95,
  },
  CTAGroup: {
    primary: { label: 'Primary action', href: '#' },
  },
  Diagram: {
    diagram: homePipeline,
    inspector: 'Inspector content',
  },
  Illustration: {
    drawing: PROBE_DRAWING,
  },
  ArtFigure: {
    figure: PROBE_DRAWING.figures[0],
  },
  ArtLink: {
    link: PROBE_DRAWING.links[0],
  },
  ArtBypass: {
    link: { ...PROBE_DRAWING.links[0], kind: 'bypass' },
    startColumn: 1,
    endColumn: 3,
  },
};

/* Some variants are mutually exclusive on the same prop (Diagram's abstract
   presentation forbids an inspector, while `bands` alignment requires one with
   a matching count). Per-variant overrides let each instance stay valid. */
const VARIANT_FIXTURES: Record<string, Record<string, unknown>> = {
  'Time:kind=delta': { seconds: -95 },
  'Time:kind=instant': { iso: '2026-12-23', seconds: undefined },
  'Time:unitDisplay=none': { unit: 'min' },
  'Diagram:presentation=abstract': {
    inspector: undefined,
    nodeContent: undefined,
  },
  'Diagram:inspectorAlign=bands': {
    // review-pipeline's first reading is drawn with seven stacked band groups;
    // one inspector note per band.
    diagram: reviewPipeline,
    inspector: Array.from({ length: 7 }, (_, index) => (
      <p key={index}>Band {String(index + 1)}</p>
    )),
  },
};

/* Chart parts carry no variant groups, so VARIANT_FIXTURES (top-level
   instances only) cannot reach them. Extremes render as extra part
   instances over the FIXTURES props: a 0.5%-of-domain delta paints the
   thin-band case, and a band whose top equals domainMax paints the
   tick/label-at-max case. Closing totals reconcile start + deltas and no
   band exceeds domainMax, per chart-scale / assertWithinDomain. */
const PART_EXTREME_FIXTURES: Record<string, Record<string, Record<string, unknown>>> = {
  ChartBarMark: {
    'tiny-share': { series: 1, share: 0.005 },
    'full-share': { series: 2, share: 1 },
  },
  ChartBars: {
    'tiny-and-full': {
      rows: [
        { id: 'tiny', label: 'Tiny', value: 0.05, display: '0.05', series: 1 },
        { id: 'full', label: 'Full', value: 10, display: '10', series: 2 },
      ],
      domainMax: 10,
    },
  },
  ChartColumns: {
    'tiny-delta': {
      steps: [
        { id: 'start', label: 'Start', kind: 'total', value: 40, display: '40' },
        { id: 'tiny', label: 'Tiny', kind: 'delta', value: -0.5, display: '-0.5' },
        { id: 'end', label: 'End', kind: 'total', value: 39.5, display: '39.5' },
      ],
      domain: { min: -20, max: 40 },
    },
    'zero-delta': {
      steps: [
        { id: 'start', label: 'Start', kind: 'total', value: 8, display: '8' },
        { id: 'flat', label: 'Flat', kind: 'delta', value: 0, display: '$0.00' },
        { id: 'end', label: 'End', kind: 'total', value: 8, display: '8' },
      ],
      domain: { min: 0, max: 8 },
    },
    'max-domain': {
      steps: [
        { id: 'start', label: 'Start', kind: 'total', value: 4, display: '4' },
        { id: 'rise', label: 'Rise', kind: 'delta', value: 4, display: '4' },
        { id: 'end', label: 'End', kind: 'total', value: 8, display: '8' },
      ],
      domain: { min: 0, max: 8 },
    },
    'active-step': {
      steps: [
        { id: 'start', label: 'Start', kind: 'total', value: 8, display: '8' },
        { id: 'drop', label: 'Drop', kind: 'delta', value: -2, display: '-2' },
        { id: 'recover', label: 'Recover', kind: 'delta', value: 2, display: '+2', active: true },
        { id: 'end', label: 'End', kind: 'total', value: 8, display: '8' },
      ],
      domain: { min: -5, max: 10 },
    },
  },
};

const errors: Record<string, string[]> = {};
const record = (name: string, message: string) => {
  (errors[name] ??= []).push(message);
};

const ROLES: Record<string, string | undefined> = {
  a: 'link',
  button: 'button',
  input: 'textbox',
  table: 'table',
  ol: 'list',
  ul: 'list',
  dl: 'list',
  li: 'list',
  dt: 'list',
  dd: 'list',
  details: 'group',
  summary: 'button',
};

const roleOf = (element: Element) => {
  const explicit = element.getAttribute('role');
  if (explicit) return explicit;
  if (element instanceof HTMLInputElement && element.type === 'range') return 'slider';
  return ROLES[element.tagName.toLowerCase()] ?? 'generic';
};

const isComponent = (value: unknown) =>
  typeof value === 'function' || (typeof value === 'object' && value !== null && '$$typeof' in value);

/* Type-derived placeholders keep the matrix generic. A required shape the
   analyzer cannot fill is reported, and the component needs a specimen. */
function valueFor(prop: Prop, variants: Record<string, string[] | undefined>): { ok: boolean; value?: unknown } {
  const choices = variants[prop.name];
  if (choices?.length) return { ok: true, value: choices[0] };
  if (prop.type.endsWith('[]')) return { ok: true, value: [] };
  if (prop.type.includes('ReactNode') || prop.name === 'children') return { ok: true, value: 'Content' };
  if (prop.type === 'string') return { ok: true, value: prop.name === 'label' ? 'Label' : 'Text' };
  if (prop.type === 'number') return { ok: true, value: 1 };
  if (prop.type === 'boolean') return { ok: true, value: false };
  if (prop.type.includes('=>')) return { ok: true, value: () => {} };
  return { ok: false };
}

/* A void element cannot take children. The inherited base tells the probe
   which components own a child slot, so `Input` stays empty. */
const acceptsChildren = (model: ComponentModel | Part) =>
  model.props.some((prop) => prop.name === 'children') ||
  model.inherits.some((base) => base.includes('HTMLAttributes') && !/Input|Textarea|Img/.test(base));

function propsFor(model: ComponentModel | Part, overrides: Record<string, unknown>, owner: string) {
  const fixture = FIXTURES[model.name] ?? {};
  const props: Record<string, unknown> = { ...(acceptsChildren(model) ? { children: 'Content' } : {}), ...model.defaults, ...fixture, ...overrides };
  if (model.props.some((prop) => prop.name === 'label') && props.label === undefined) props.label = 'Label';
  /* NestedList owns a `role="list"` root, so its probe children must be list
     items; plain text would trip axe's aria-required-children. */
  if (model.name === 'NestedList' && props.children === 'Content') {
    const NestedItem = modules['NestedList']?.['NestedItem'];
    if (NestedItem) {
      const Item = NestedItem as (props: Record<string, unknown>) => ReactNode;
      props.children = [Item({ key: 'a', children: 'First' }), Item({ key: 'b', children: 'Second' })];
    }
  }
  for (const prop of model.props) {
    if (prop.optional || prop.name in props) continue;
    const value = valueFor(prop, model.variants);
    if (!value.ok) {
      record(owner, `uncomposable required prop "${prop.name}: ${prop.type}"`);
      return null;
    }
    props[prop.name] = value.value;
  }
  return props;
}

function instances(model: ComponentModel) {
  const base = propsFor(model, {}, model.name);
  if (!base) return [];
  const list = [{ label: 'default', props: base }];
  for (const [group, values] of Object.entries(model.variants)) {
    for (const value of values) {
      const variantFixture = VARIANT_FIXTURES[`${model.name}:${group}=${value}`] ?? {};
      list.push({ label: `${group}=${value}`, props: { ...base, [group]: value, ...variantFixture } });
    }
  }
  return list;
}

class ProbeBoundary extends Component<{ name: string; onError: (name: string, message: string) => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error) {
    this.props.onError(this.props.name, error.message);
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function PartProbe({ name, part, main }: { name: string; part: Part; main: unknown }) {
  const PartComponent =
    (main as Record<string, unknown> | undefined)?.[part.name] ??
    modules[name]?.[part.name] ??
    modules[part.name]?.[part.name] ??
    Object.values(modules).find((module) => module?.[part.name] !== undefined)?.[part.name];
  if (!isComponent(PartComponent)) {
    record(name, `part "${part.name}" is not a component`);
    return null;
  }
  const props = propsFor(part, {}, name);
  if (!props) return null;
  const Element = PartComponent as (props: Record<string, unknown>) => ReactNode;
  const extremes = PART_EXTREME_FIXTURES[part.name] ?? {};
  return (
    <div data-probe-part={part.name}>
      <ProbeBoundary name={name} onError={record}>{partContent(name, Element, props)}</ProbeBoundary>
      {Object.entries(extremes).map(([label, overrides]) => (
        <ProbeBoundary name={name} onError={record} key={label}>
          <div data-probe-instance data-probe-variant={`${part.name}:${label}`}>
            {partContent(name, Element, { ...props, ...overrides })}
          </div>
        </ProbeBoundary>
      ))}
    </div>
  );
}

/* Chart parts (ChartPatternDefs in particular) read context only a real
   <Chart> provides. Probe them inside one so the guard does not fire. */
function partContent(name: string, Element: (props: Record<string, unknown>) => ReactNode, props: Record<string, unknown>) {
  const Chart = (name === 'Chart' ? modules['Chart']?.['Chart'] : undefined) as
    ((props: Record<string, unknown>) => ReactNode) | undefined;
  return Chart ? (
    <Chart label="Label" framed={true}>
      <Element {...props} />
    </Chart>
  ) : (
    <Element {...props} />
  );
}

function ComponentProbe({ model }: { model: ComponentModel }) {
  const specimen = specimens[`./specimens/${model.name}.specimen.tsx`]?.default;
  const Main = modules[model.name]?.[model.name];
  if (!specimen && !isComponent(Main)) {
    record(model.name, 'main export is not a component');
    return null;
  }
  const Element = Main as (props: Record<string, unknown>) => ReactNode;
  const instancesList = instances(model);
  return (
    <section data-probe-component={model.name}>
      {specimen && (
        <div data-probe-instance data-probe-variant="specimen">{specimen()}</div>
      )}
      {instancesList.map(({ label, props }) => (
        <ProbeBoundary name={model.name} onError={record} key={label}>
          <div data-probe-instance data-probe-variant={label}>
            <Element {...props} />
          </div>
        </ProbeBoundary>
      ))}
      {model.parts.map((part) => (
        <PartProbe name={model.name} part={part} main={Main} key={part.name} />
      ))}
    </section>
  );
}

function observe() {
  const report: Record<string, Observation> = {};
  for (const section of document.querySelectorAll<HTMLElement>('[data-probe-component]')) {
    const name = section.dataset.probeComponent ?? '';
    report[name] = {
      renders: section.querySelectorAll('[data-probe-instance]').length,
      variants: [...section.querySelectorAll<HTMLElement>('[data-probe-variant]')].map(
        (element) => element.dataset.probeVariant ?? '',
      ),
      parts: [...section.querySelectorAll<HTMLElement>('[data-probe-part]')].map(
        (element) => element.dataset.probePart ?? '',
      ),
      roles: [
        ...new Set(
          [...section.querySelectorAll('*')].map(roleOf),
        ),
      ].sort(),
      errors: errors[name] ?? [],
    };
  }
  window.__MERLIN_PROBE__ = { components: report };
  document.documentElement.dataset.probeDone = 'true';
}

export function ProbeHost() {
  useEffect(() => {
    const frame = requestAnimationFrame(() => { requestAnimationFrame(observe); });
    return () => { cancelAnimationFrame(frame); };
  }, []);

  return (
    <main id="probe">
      {components.map((component) => (
        <ComponentProbe model={component} key={component.name} />
      ))}
    </main>
  );
}
