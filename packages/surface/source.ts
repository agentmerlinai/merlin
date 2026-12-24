/* One route, one surface. The definition is authored data: an id that matches
   the route, an optional primary action, and a typed source tree. `satisfies`
   makes TypeScript the first gate; the compiler is the second. */

import { SURFACE_COMPONENTS, type SurfaceComponentName, type SurfaceComponentProps, type SurfaceElement, type SurfaceSource } from './catalog.ts';

export type SurfaceFrame = 'page' | 'document';

export type SurfaceDefinition = {
  readonly id: string;
  /* The page's one editorial door. Required on a page frame; a document frame
     omits it, because the shell owns the reading order. */
  readonly primaryAction?: string;
  /* A document surface sits inside the docs shell, which already owns the
     container and the main grid. The renderer lowers the root PageFrame as a
     fragment so the shell frame is the only one. */
  readonly frame?: SurfaceFrame;
  readonly source: SurfaceSource;
};

export function defineSurface<const T extends SurfaceDefinition>(definition: T): T {
  return definition;
}

type NestedSlotOf<K extends SurfaceComponentName> = (typeof SURFACE_COMPONENTS)[K]['slots'][number];

/* Nested authoring: the tree is inline (children and slots nest elements), and
   `defineNestedSurface` flattens it to the same `SurfaceSource` the compiler,
   catalog, renderer, and artifacts consume. The flatten is lossless: ids,
   types, props, and slot/child relationships survive verbatim. */
export type NestedElement = {
  [K in SurfaceComponentName]: {
    readonly id: string;
    readonly type: K;
    readonly props: SurfaceComponentProps[K];
    readonly children?: readonly NestedElement[];
    readonly slots?: Partial<Record<NestedSlotOf<K>, readonly NestedElement[]>>;
  };
}[SurfaceComponentName];

export type NestedSurfaceDefinition = {
  readonly id: string;
  readonly primaryAction?: string;
  readonly frame?: SurfaceFrame;
  readonly root: NestedElement;
};

export function defineNestedSurface(definition: NestedSurfaceDefinition): SurfaceDefinition {
  const elements: Record<string, SurfaceElement> = {};
  const seen = new Set<string>();

  const flatten = (node: NestedElement): string => {
    const { id, type, props, children, slots } = node;
    if (seen.has(id)) throw new Error(`nested surface ${definition.id}: duplicate element id "${id}"`);
    seen.add(id);
    const flat: Record<string, unknown> = { type, props };
    if (children !== undefined) flat['children'] = children.map(flatten);
    if (slots !== undefined) {
      flat['slots'] = Object.fromEntries(
        Object.entries(slots).map(([slot, nodes]) => [slot, nodes.map(flatten)]),
      );
    }
    elements[id] = flat as SurfaceElement;
    return id;
  };

  const source: SurfaceSource = { root: flatten(definition.root), elements };
  return {
    id: definition.id,
    ...(definition.primaryAction === undefined ? {} : { primaryAction: definition.primaryAction }),
    ...(definition.frame !== undefined ? { frame: definition.frame } : {}),
    source,
  };
}
