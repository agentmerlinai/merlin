import type {
  DiagramEdge,
  DiagramGeometry,
  DiagramGroup,
  DiagramNode,
} from '../../diagram-contract.ts';

/* The lit set for one hovered/focused relation. Pure derivation from compiled
   geometry: the renderer only paints the sets, so the policy (what counts as
   related) has one owner and unit tests read it without a DOM. */
export type DiagramFocus =
  | { kind: 'node'; id: string }
  | { kind: 'edge'; id: string };

export type DiagramFocusSets = {
  nodes: ReadonlySet<string>;
  edges: ReadonlySet<string>;
  groups: ReadonlySet<string>;
  junctions: ReadonlySet<string>;
};

/* The enhancer rebuilds this slice from painted markup; the compiler hands
   the renderer the whole geometry. Both satisfy the same policy. */
export type DiagramFocusGeometry = Pick<DiagramGeometry, 'nodes' | 'edges' | 'groups'>;

type Index = {
  nodeById: ReadonlyMap<string, DiagramNode>;
  groupById: ReadonlyMap<string, DiagramGroup>;
  edgeById: ReadonlyMap<string, DiagramEdge>;
  incident: ReadonlyMap<string, readonly DiagramEdge[]>;
};

const indexOf = (geometry: DiagramFocusGeometry): Index => {
  const incident = new Map<string, DiagramEdge[]>();
  for (const edge of geometry.edges) {
    for (const end of [edge.from, edge.to]) {
      const list = incident.get(end) ?? [];
      list.push(edge);
      incident.set(end, list);
    }
  }
  return {
    nodeById: new Map(geometry.nodes.map((node) => [node.id, node])),
    groupById: new Map(geometry.groups.map((group) => [group.id, group])),
    edgeById: new Map(geometry.edges.map((edge) => [edge.id, edge])),
    incident,
  };
};

const isJunction = (node: DiagramNode): boolean =>
  node.shape === 'fork' || node.shape === 'join';

const otherEnd = (edge: DiagramEdge, id: string): string =>
  edge.from === id ? edge.to : edge.from;

/* Group ancestors of a tile, through nested groups. A lit tile keeps every
   band that contains it lit, so the frame never dims around its own focus. */
const tileGroups = (index: Index, node: DiagramNode): string[] => {
  const groups: string[] = [];
  let parent = node.parent;
  while (parent !== undefined) {
    groups.push(parent);
    parent = index.groupById.get(parent)?.parent;
  }
  return groups;
};

const groupAncestors = (index: Index, group: DiagramGroup): string[] => {
  const groups: string[] = [];
  let parent = group.parent;
  while (parent !== undefined) {
    groups.push(parent);
    parent = index.groupById.get(parent)?.parent;
  }
  return groups;
};

/* An edge may name a group as its end. The group stands for its descendant
   tiles: every tile whose band chain passes through the group stays lit. */
const groupTiles = (index: Index, nodes: readonly DiagramNode[], groupId: string): string[] =>
  nodes
    .filter((node) => !isJunction(node) && tileGroups(index, node).includes(groupId))
    .map((node) => node.id);

export function diagramFocus(geometry: DiagramFocusGeometry, active: DiagramFocus): DiagramFocusSets {
  const index = indexOf(geometry);
  const nodes = new Set<string>();
  const edges = new Set<string>();
  const groups = new Set<string>();
  const junctions = new Set<string>();
  const seenJunctions = new Set<string>();

  const lightTile = (node: DiagramNode): void => {
    nodes.add(node.id);
    for (const group of tileGroups(index, node)) groups.add(group);
  };

  const lightGroup = (group: DiagramGroup): void => {
    groups.add(group.id);
    for (const ancestor of groupAncestors(index, group)) groups.add(ancestor);
    for (const tileId of groupTiles(index, geometry.nodes, group.id)) {
      const tile = index.nodeById.get(tileId);
      if (tile !== undefined) lightTile(tile);
    }
  };

  /* A junction carries no tile, so a relation through it stays readable only
     when the spine and the far tiles light with it. `through` also lights the
     junction's other edges (node mode); edge mode lights only the spine. */
  const visitJunction = (id: string, through: boolean): void => {
    if (seenJunctions.has(id)) return;
    seenJunctions.add(id);
    junctions.add(id);
    for (const edge of index.incident.get(id) ?? []) {
      if (through) edges.add(edge.id);
      lightEnd(otherEnd(edge, id), through);
    }
  };

  const lightEnd = (id: string, through: boolean): void => {
    const node = index.nodeById.get(id);
    if (node !== undefined) {
      if (isJunction(node)) visitJunction(id, through);
      else lightTile(node);
      return;
    }
    const group = index.groupById.get(id);
    if (group !== undefined) lightGroup(group);
  };

  if (active.kind === 'edge') {
    const edge = index.edgeById.get(active.id);
    if (edge !== undefined) {
      edges.add(edge.id);
      lightEnd(edge.from, false);
      lightEnd(edge.to, false);
    }
    return { nodes, edges, groups, junctions };
  }

  const node = index.nodeById.get(active.id);
  if (node !== undefined && !isJunction(node)) {
    lightTile(node);
    for (const edge of index.incident.get(node.id) ?? []) {
      edges.add(edge.id);
      lightEnd(otherEnd(edge, node.id), true);
    }
  }
  return { nodes, edges, groups, junctions };
}
