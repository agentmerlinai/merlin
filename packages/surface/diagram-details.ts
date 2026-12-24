/* Diagram detail binding: the compiled drawing is the one source of node
   identity, and page copy attaches to node ids. The binding derives scoped
   panel ids and node links so page markup never owns anchors. */

import type { DiagramDrawing, DiagramNode } from '@merlin/ui/diagram-contract';
import type { SurfaceComponentProps } from './catalog.ts';

export type DiagramDetail = NonNullable<SurfaceComponentProps['Diagram']['details']>[number];

export type ResolvedDetail = DiagramDetail & {
  id: string;
  identity: DiagramNode;
};

const sameIdentity = (a: DiagramNode, b: DiagramNode): boolean =>
  a.title === b.title
  && a.meta === b.meta
  && a.icon === b.icon
  && a.role === b.role
  && a.channel === b.channel;

export function resolveDiagramDetails(
  drawing: DiagramDrawing,
  details: readonly DiagramDetail[],
  scope: string,
): { drawing: DiagramDrawing; entries: ResolvedDetail[] } {
  const byId = new Map<string, DiagramNode>();
  for (const reading of drawing.readings) {
    for (const node of reading.nodes) {
      const seen = byId.get(node.id);
      if (seen !== undefined && !sameIdentity(seen, node)) {
        throw new Error(`surface: diagram "${reading.id}" node "${node.id}" changes identity across readings`);
      }
      byId.set(node.id, node);
    }
  }
  const keys = new Set<string>();
  const linked = new Set<string>();
  const entries = details.map((detail): ResolvedDetail => {
    if (keys.has(detail.key)) throw new Error(`surface: diagram "${drawing.readings[0].id}" repeats detail key "${detail.key}"`);
    keys.add(detail.key);
    if (detail.nodes.length === 0) throw new Error(`surface: diagram detail "${detail.key}" targets no node`);
    const targets = detail.nodes.map((id) => {
      const node = byId.get(id);
      if (node === undefined) throw new Error(`surface: diagram detail "${detail.key}" targets unknown node "${id}"`);
      if (node.shape === 'fork' || node.shape === 'join') {
        throw new Error(`surface: diagram detail "${detail.key}" targets junction "${id}"`);
      }
      if (linked.has(id)) throw new Error(`surface: diagram node "${id}" links to more than one detail panel`);
      linked.add(id);
      return node;
    });
    const identity = targets[0];
    if (identity === undefined) throw new Error(`surface: diagram detail "${detail.key}" targets no node`);
    if (targets.some((node) => !sameIdentity(node, identity))) {
      throw new Error(`surface: diagram detail "${detail.key}" targets nodes with different identities`);
    }
    return { ...detail, id: `${scope}-detail-${detail.key}`, identity };
  });
  const anchorByNode = new Map<string, string>();
  for (const entry of entries) {
    for (const node of entry.nodes) anchorByNode.set(node, `#${entry.id}`);
  }
  const linkReading = (reading: DiagramDrawing['readings'][number]) => ({
    ...reading,
    nodes: reading.nodes.map((node) => {
      const href = anchorByNode.get(node.id);
      return href === undefined ? node : { ...node, href };
    }),
  });
  const [firstReading, ...restReadings] = drawing.readings;
  const linkedDrawing: DiagramDrawing = {
    readings: [linkReading(firstReading), ...restReadings.map(linkReading)],
  };
  return { drawing: linkedDrawing, entries };
}
