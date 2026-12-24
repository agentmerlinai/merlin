import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import type {
  SurfaceComponentName,
  SurfaceComponentProps,
  SurfaceSource,
} from './catalog.ts';
import type { SurfaceDefinition } from './source.ts';

/* The renderer is the one interpreter. It walks the typed source, resolves
   slots and children, and calls the component map. It owns no component and no
   link policy; the map does. */
export type SurfaceRenderContext<K extends SurfaceComponentName> = {
  props: SurfaceComponentProps[K];
  children?: ReactNode;
  slots?: Readonly<Record<string, ReactNode>>;
  /* The element's page-sheet anchor; defaults to its id. A component that
     accepts `hook` paints it as `data-surface-el` on its root. */
  hook: string;
};

export type SurfaceComponentRender<K extends SurfaceComponentName> = (
  context: SurfaceRenderContext<K>,
) => ReactNode;

export type SurfaceComponents = {
  [K in SurfaceComponentName]: SurfaceComponentRender<K>;
};

function renderNode(
  id: string,
  source: SurfaceSource,
  components: SurfaceComponents,
  stack: readonly string[],
): ReactNode {
  if (stack.includes(id)) throw new Error(`surface: cycle through "${id}"`);
  const element = source.elements[id];
  if (!element) throw new Error(`surface: child "${id}" is missing`);

  const nextStack = [...stack, id];
  const children = element.children?.map((child) => renderNode(child, source, components, nextStack));
  const slots = element.slots
    ? Object.fromEntries(
        Object.entries(element.slots).map(([slot, ids]) => [
          slot,
          ids.map((child) => renderNode(child, source, components, nextStack)),
        ]),
      )
    : undefined;

  const render = components[element.type] as SurfaceComponentRender<SurfaceComponentName>;
  const context = { props: element.props, children, slots, hook: element.hook ?? id } as SurfaceRenderContext<SurfaceComponentName>;
  const node = render(context);
  /* Every rendered element carries its surface id as a stable hook. A page
     sheet keys off its own element ids (`[data-surface-el]`), never the
     internals of a kit component. A component with no single root keeps the
     plain fragment path. */
  if (isValidElement(node)) {
    return cloneElement(node as ReactElement<Record<string, unknown>>, {
      key: id,
      ...({ 'data-surface-el': id } as Record<string, unknown>),
    });
  }
  return createElement(Fragment, { key: id }, node);
}

export type SurfaceProps = {
  definition: SurfaceDefinition;
  components: SurfaceComponents;
};

function renderDocument(
  definition: SurfaceDefinition,
  components: SurfaceComponents,
): ReactNode {
  const root = definition.source.elements[definition.source.root];
  if (!root) throw new Error(`surface: root "${definition.source.root}" is missing`);
  return <>{root.children?.map((child) => renderNode(child, definition.source, components, [definition.source.root]))}</>;
}

export function Surface({ definition, components }: SurfaceProps) {
  if (definition.frame === 'document') return renderDocument(definition, components);
  return <>{renderNode(definition.source.root, definition.source, components, [])}</>;
}
