import type { DiagramGeometry, DiagramGroup } from '../diagram-contract.ts';

/* A reading stacks its groups when their vertical spans do not overlap. Only a
   stacked reading gives each band a distinct top edge for an adjacent note. */
export function stackedGroups(geometry: DiagramGeometry): readonly DiagramGroup[] | null {
  if (geometry.groups.length < 2) return null;
  const groups = [...geometry.groups].sort((a, b) => a.y - b.y);
  let end = -Infinity;
  for (const group of groups) {
    if (group.y < end) return null;
    end = group.y + group.height;
  }
  return groups;
}
