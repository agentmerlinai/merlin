/* Navigation is derived from the route manifest: `routes.json` owns
   each page's label, parent, and order, so the header, the docs tree, the
   breadcrumb, and the pager cannot drift from the page list. Home declares
   `nav: null` and stays out. */
import { routes } from '../../routes.ts';

type Route = (typeof routes)[number];
type NavRoute = Route & { nav: { label: string; parent: string | null; group?: string } };

export type RouteId = string;

export type NavNode = {
  id: RouteId;
  label: string;
  href: string;
  parent: RouteId | null;
  /* Root documents only: the sidebar domain. */
  group?: string;
};

export type NavItem = NavNode & { children: NavItem[] };

const navRoutes = routes.filter((route): route is NavRoute => Boolean(route.nav));

export const navNodes: NavNode[] = navRoutes.map((route) => ({
  id: route.id,
  label: route.nav.label,
  href: route.path,
  parent: route.nav.parent,
  ...(route.nav.group ? { group: route.nav.group } : {}),
}));

export function navNode(id: RouteId): NavNode | undefined {
  return navNodes.find((node) => node.id === id);
}

function itemFor(id: RouteId): NavItem {
  const node = navNode(id);
  if (!node) throw new Error(`nav: unknown node "${id}"`);
  return { ...node, children: childItems(id) };
}

function childItems(parent: RouteId | null): NavItem[] {
  return navNodes.filter((node) => node.parent === parent).map((node) => itemFor(node.id));
}

export const navTree: NavItem[] = childItems(null);

export type NavGroup = { label: string; items: NavItem[] };

/* Roots grouped by their manifest domain, in first-appearance order. A root
   with no group fails loudly: an ungrouped root would silently flatten the
   sidebar back to one domain. */
export const navGroups: NavGroup[] = groupRoots(navTree);

function groupRoots(roots: NavItem[]): NavGroup[] {
  const groups: NavGroup[] = [];
  for (const root of roots) {
    if (!root.group) throw new Error(`nav: root "${root.id}" has no group`);
    const group = groups.find((candidate) => candidate.label === root.group);
    if (group) group.items.push(root);
    else groups.push({ label: root.group, items: [root] });
  }
  return groups;
}

export function navChildren(id: RouteId): NavItem[] {
  return childItems(id);
}

/* Root first, the page itself last. The trail is the breadcrumb and the tree's
   in-path state; a cycle fails loudly instead of hanging the render. */
export function trail(id: RouteId): NavNode[] {
  const path: NavNode[] = [];
  let node = navNode(id);
  while (node) {
    path.unshift(node);
    if (path.length > 8) throw new Error(`nav: cycle at "${id}"`);
    node = node.parent ? navNode(node.parent) : undefined;
  }
  return path;
}

export function isInPath(id: RouteId, current: RouteId): boolean {
  return trail(current).some((node) => node.id === id);
}

/* Depth-first order is the reading order. The pager is a projection of the
   same tree the sidebar paints, so the two cannot disagree. */
function flatten(items: NavItem[], out: NavNode[] = []): NavNode[] {
  for (const item of items) {
    out.push(item);
    flatten(item.children, out);
  }
  return out;
}

export function readingOrder(): NavNode[] {
  return flatten(navTree);
}

/* The header Docs door and the retired hub redirect share one target: the
   first page of the reading order, derived from the manifest, so a reorder
   moves both with no second authored path. */
export function firstDocument(): NavNode {
  const order = readingOrder();
  if (order.length === 0) throw new Error('nav: no first document');
  return order[0];
}

export function neighbours(id: RouteId): { previous?: NavNode; next?: NavNode } {
  const order = readingOrder();
  const index = order.findIndex((node) => node.id === id);
  if (index === -1) return {};
  return { previous: order[index - 1], next: order[index + 1] };
}
