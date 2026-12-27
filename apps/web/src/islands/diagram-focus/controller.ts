/* Diagram focus enhancer. The drawing is server-rendered so a reader without
   script keeps the whole document; this island only wires pointer and focus
   travel to the dim state. One mount owns one figure, so two drawings on a
   page never share focus state. Geometry is rebuilt from the painted markup
   (edge ends and group parents ride as data attributes) and the lit-set policy
   stays in the ui kit, shared with the unit tests. */

import {
  diagramFocus,
  type DiagramFocus,
  type DiagramFocusGeometry,
} from '@merlin/ui/internal/diagram-focus';
import type { DiagramEdge, DiagramGroup, DiagramNode } from '@merlin/ui/diagram-contract';

const FIGURE = '[data-diagram-figure]';
const CANVAS = '[data-diagram-canvas]';
type FocusGeometry = DiagramFocusGeometry;

const attr = (el: Element, name: string): string => el.getAttribute(name) ?? '';

const pick = (target: EventTarget | null): DiagramFocus | null => {
  if (!(target instanceof Element)) return null;
  const nodeEl = target.closest('[data-diagram-node]');
  if (nodeEl !== null) return { kind: 'node', id: attr(nodeEl, 'data-diagram-node') };
  const labelEl = target.closest('[data-diagram-edge-label]');
  if (labelEl !== null) return { kind: 'edge', id: attr(labelEl, 'data-diagram-edge-label') };
  const edgeEl = target.closest('[data-diagram-edge]');
  if (edgeEl !== null) return { kind: 'edge', id: attr(edgeEl, 'data-diagram-edge') };
  return null;
};

function geometryOf(canvas: HTMLElement, cache: WeakMap<HTMLElement, FocusGeometry>): FocusGeometry {
  const hit = cache.get(canvas);
  if (hit !== undefined) return hit;
  const nodes = [...canvas.querySelectorAll('[data-diagram-node]')].map((el) => ({
    id: attr(el, 'data-diagram-node'),
    parent: el.getAttribute('data-diagram-parent') ?? undefined,
    shape: attr(el, 'data-diagram-shape'),
  })) as DiagramNode[];
  /* Junctions paint no tile; their spine is their only trace in the markup. */
  for (const el of canvas.querySelectorAll('[data-diagram-junction]')) {
    nodes.push({ id: attr(el, 'data-diagram-junction'), shape: 'fork' } as DiagramNode);
  }
  const edges = [...canvas.querySelectorAll('[data-diagram-edge]')].map((el) => ({
    id: attr(el, 'data-diagram-edge'),
    from: attr(el, 'data-diagram-edge-from'),
    to: attr(el, 'data-diagram-edge-to'),
  })) as DiagramEdge[];
  const groups = [...canvas.querySelectorAll('g[data-diagram-group]')].map((el) => ({
    id: attr(el, 'data-diagram-group'),
    parent: el.getAttribute('data-diagram-group-parent') ?? undefined,
  })) as DiagramGroup[];
  const geometry = { nodes, edges, groups };
  cache.set(canvas, geometry);
  return geometry;
}

function dimWhere(
  canvas: HTMLElement,
  selector: string,
  name: string,
  lit: ReadonlySet<string>,
): void {
  for (const el of canvas.querySelectorAll(selector)) {
    if (!lit.has(attr(el, name))) el.setAttribute('data-dimmed', '');
  }
}

function applyDim(canvas: HTMLElement, geometry: FocusGeometry, active: DiagramFocus | null): void {
  for (const el of canvas.querySelectorAll('[data-dimmed]')) el.removeAttribute('data-dimmed');
  if (active === null) return;
  const lit = diagramFocus(geometry, active);
  dimWhere(canvas, '[data-diagram-node]', 'data-diagram-node', lit.nodes);
  dimWhere(canvas, '[data-diagram-edge]', 'data-diagram-edge', lit.edges);
  dimWhere(canvas, '[data-diagram-edge-label]', 'data-diagram-edge-label', lit.edges);
  dimWhere(canvas, '[data-diagram-group]', 'data-diagram-group', lit.groups);
  dimWhere(canvas, '[data-diagram-junction]', 'data-diagram-junction', lit.junctions);
  dimWhere(canvas, '[data-diagram-stop]', 'data-diagram-stop', lit.nodes);
}

export function initDiagramFocus(root: HTMLElement): void {
  const scope = root.closest<HTMLElement>(FIGURE);
  if (scope === null || scope.getAttribute('data-diagram-presentation') === 'abstract') return;
  const cache = new WeakMap<HTMLElement, FocusGeometry>();
  const current = new WeakMap<HTMLElement, DiagramFocus | null>();
  const show = (canvas: HTMLElement, next: DiagramFocus | null): void => {
    const prev = current.get(canvas) ?? null;
    if (prev?.kind === next?.kind && prev?.id === next?.id) return;
    current.set(canvas, next);
    applyDim(canvas, geometryOf(canvas, cache), next);
  };
  const canvasOf = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>(CANVAS) : null;

  const onPointerOver = (event: PointerEvent): void => {
    const canvas = canvasOf(event.target);
    if (canvas !== null) show(canvas, pick(event.target));
  };
  const onPointerDown = (event: PointerEvent): void => {
    const canvas = canvasOf(event.target);
    if (canvas !== null && pick(event.target) === null) show(canvas, null);
  };
  const onFocusIn = (event: FocusEvent): void => {
    const canvas = canvasOf(event.target);
    const next = pick(event.target);
    if (canvas !== null && next?.kind === 'node') show(canvas, next);
  };
  const onFocusOut = (event: FocusEvent): void => {
    const canvas = canvasOf(event.target);
    const related = event.relatedTarget;
    if (canvas !== null && !(related instanceof Node && canvas.contains(related))) show(canvas, null);
  };
  scope.addEventListener('pointerover', onPointerOver);
  scope.addEventListener('pointerdown', onPointerDown);
  scope.addEventListener('focusin', onFocusIn);
  scope.addEventListener('focusout', onFocusOut);
  for (const canvas of scope.querySelectorAll<HTMLElement>(CANVAS)) {
    canvas.addEventListener('pointerleave', () => { show(canvas, null); });
  }
  scope.dataset['diagramFocus'] = 'ready';
}
