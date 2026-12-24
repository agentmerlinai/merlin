/* One axis for paint order and permitted overlap. A component or layout names
   a role; it never names a z-index. The runtime law and the generated CSS read
   this table, so "may overlap" and "paints above" cannot drift.

   `overlaps` lists the roles a box may intersect. The relation is symmetric.
   Same role is always denied; the law allows a declared ancestor/descendant
   pair separately, so a component may contain its own overlay. */

export type LayerRoleName = 'art' | 'flow' | 'chrome' | 'floating' | 'transient';

export type LayerRole = {
  z: number;
  overlaps: LayerRoleName[];
  scroll: string;
  interactive: boolean;
  when: string;
};

export const LAYER_ROLES: Readonly<Record<LayerRoleName, LayerRole>> = Object.freeze({
  art: {
    z: -1,
    overlaps: [],
    scroll: 'fixed',
    interactive: false,
    when: 'A decorative field behind the page. Never holds content or a target.',
  },
  flow: {
    z: 0,
    overlaps: ['art'],
    scroll: 'flow',
    interactive: true,
    when: 'Page content. It scrolls and may not intersect another flow box.',
  },
  chrome: {
    z: 10,
    overlaps: ['art'],
    scroll: 'sticky',
    interactive: true,
    when: 'Fixed or sticky shell navigation. It clears flow at rest and never covers a focused target.',
  },
  floating: {
    z: 20,
    overlaps: ['art', 'flow'],
    scroll: 'fixed',
    interactive: true,
    when: 'A floating action. It may cover flow, never chrome, and keeps its declared inset.',
  },
  transient: {
    z: 30,
    overlaps: ['art', 'flow', 'chrome', 'floating'],
    scroll: 'top',
    interactive: true,
    when: 'A popover, menu, toast, or dialog. The top layer owns its paint; it is dismissible.',
  },
});

export const LAYER_KEYS: LayerRoleName[] = Object.keys(LAYER_ROLES) as LayerRoleName[];

function isLayerRole(name: string): name is LayerRoleName {
  return Object.hasOwn(LAYER_ROLES, name);
}

export function mayOverlap(a: string, b: string): boolean {
  if (!isLayerRole(a)) throw new Error(`layers: unknown role "${a}"`);
  if (!isLayerRole(b)) throw new Error(`layers: unknown role "${b}"`);
  if (a === b) return false;
  return LAYER_ROLES[a].overlaps.includes(b) || LAYER_ROLES[b].overlaps.includes(a);
}

/* Paint order is data. The generated sheet is the only place a sheet reads a
   layer; a raw integer in a `z-index` is a second value. */
export function layersCss(): string {
  const declarations = LAYER_KEYS
    .map((role) => `    --layer-${role}: ${LAYER_ROLES[role].z};`)
    .join('\n');
  return `@layer tokens.components {\n  :root {\n${declarations}\n  }\n}\n`;
}
