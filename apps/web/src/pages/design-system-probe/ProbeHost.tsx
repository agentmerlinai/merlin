import { Component, type ReactNode, useEffect } from 'react';
import { MODEL } from '../../docs/model';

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

const components = MODEL.components as unknown as ComponentModel[];
const modules = Object.fromEntries(
  Object.entries(
    import.meta.glob('../../../../../packages/ui/src/components/*/index.ts', { eager: true }) as Record<
      string,
      Record<string, unknown>
    >,
  ).map(([path, module]) => [path.match(/components\/([^/]+)\/index\.ts$/)?.[1], module]),
);

const specimens = import.meta.glob('./specimens/*.specimen.tsx', { eager: true }) as Record<
  string,
  { default: () => ReactNode }
>;

const errors: Record<string, string[]> = {};
const record = (name: string, message: string) => {
  (errors[name] ??= []).push(message);
};

const ROLES: Record<string, string> = {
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

const roleOf = (element: Element) =>
  element.getAttribute('role') ?? ROLES[element.tagName.toLowerCase()] ?? 'generic';

const isComponent = (value: unknown) =>
  typeof value === 'function' || (typeof value === 'object' && value !== null && '$$typeof' in value);

/* Type-derived placeholders keep the matrix generic. A required shape the
   analyzer cannot fill is reported, and the component needs a specimen. */
function valueFor(prop: Prop, variants: Record<string, string[]>): { ok: boolean; value?: unknown } {
  if (variants[prop.name]?.length) return { ok: true, value: variants[prop.name][0] };
  if (prop.type.endsWith('[]')) return { ok: true, value: [] };
  if (prop.type.includes('ReactNode') || prop.name === 'children') return { ok: true, value: 'Content' };
  if (prop.type === 'string') return { ok: true, value: prop.name === 'label' ? 'Label' : 'Text' };
  if (prop.type === 'number') return { ok: true, value: 1 };
  if (prop.type === 'boolean') return { ok: true, value: false };
  return { ok: false };
}

/* A void element cannot take children. The inherited base tells the probe
   which components own a child slot, so `Input` stays empty. */
const acceptsChildren = (model: ComponentModel | Part) =>
  model.props.some((prop) => prop.name === 'children') ||
  model.inherits.some((base) => base.includes('HTMLAttributes') && !/Input|Textarea|Img/.test(base));

function propsFor(model: ComponentModel | Part, overrides: Record<string, unknown>, owner: string) {
  const props: Record<string, unknown> = { ...(acceptsChildren(model) ? { children: 'Content' } : {}), ...model.defaults, ...overrides };
  if (model.props.some((prop) => prop.name === 'label') && props.label === undefined) props.label = 'Label';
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
    for (const value of values) list.push({ label: `${group}=${value}`, props: { ...base, [group]: value } });
  }
  return list;
}

class ProbeBoundary extends Component<{ name: string; onError: (name: string, message: string) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    this.props.onError(this.props.name, error.message);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function PartProbe({ name, part, main }: { name: string; part: Part; main: unknown }) {
  const PartComponent = (main as Record<string, unknown> | undefined)?.[part.name] ?? modules[name]?.[part.name];
  if (!isComponent(PartComponent)) {
    record(name, `part "${part.name}" is not a component`);
    return null;
  }
  const props = propsFor(part, {}, name);
  if (!props) return null;
  const Element = PartComponent as (props: Record<string, unknown>) => ReactNode;
  return (
    <ProbeBoundary name={name} onError={record}>
      <div data-probe-part={part.name}>
        <Element {...props} />
      </div>
    </ProbeBoundary>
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
  return (
    <section data-probe-component={model.name}>
      {specimen ? (
        <div data-probe-instance data-probe-variant="specimen">{specimen()}</div>
      ) : (
        instances(model).map(({ label, props }) => (
          <ProbeBoundary name={model.name} onError={record} key={label}>
            <div data-probe-instance data-probe-variant={label}>
              <Element {...props} />
            </div>
          </ProbeBoundary>
        ))
      )}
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
    const frame = requestAnimationFrame(() => requestAnimationFrame(observe));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <main id="probe">
      {components.map((component) => (
        <ComponentProbe model={component} key={component.name} />
      ))}
    </main>
  );
}
