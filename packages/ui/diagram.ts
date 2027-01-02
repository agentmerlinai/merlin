/* The L3 diagram compiler. A spec names topology and labels; ELK owns the
   coordinates. The build writes one typed module per spec, so the page never
   runs a layout engine and the drawing is byte-stable in review.

   The compiler is Node-only. The browser-safe contract lives in
   `diagram-contract.ts`; this module owns validation, layout, and artifacts. */

import { existsSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DIAGRAM } from '@merlin/theme/diagram';
import { RAIL_MIN_EM } from '@merlin/theme/layout';
import { ICON_NAMES } from '@merlin/theme/kits';
import { DEFAULT_SCALE } from '@merlin/theme/scale';
import { DEFAULT_TYPE, resolveFonts } from '@merlin/theme/fonts';
import { resolveTypeStyles } from '@merlin/theme/typography';
import { LABEL_FACES, LABEL_FALLBACK_ADVANCE } from '@merlin/theme/label-metrics';
import type { ELK, ElkEdgeSection, ElkExtendedEdge, ElkLabel, ElkNode, ElkPoint, ElkPort, LayoutOptions } from 'elkjs';
import { stackedGroups } from './src/diagram-groups.ts';
import {
  horizontalFlow,
  junctionLeg,
  junctionSpine,
} from './src/diagram-junctions.ts';
import {
  routeClearanceProblems,
  simplifyPath,
} from './src/diagram-routing.ts';
import {
  elkSide,
  portSideFor,
  type PortDemand,
  type PortGeometry,
  type PortSide,
} from './src/diagram-ports.ts';
import {
  BAND_LABEL,
  DIAGRAM_ARROW_IDS,
  DIAGRAM_DIRECTION_IDS,
  DIAGRAM_EDGE_CHANNEL_IDS,
  DIAGRAM_EDGE_CHANNELS,
  DIAGRAM_EDGE_TONE_IDS,
  DIAGRAM_FIELDS,
  DIAGRAM_KIND_IDS,
  DIAGRAM_LIMITS,
  DIAGRAM_NODE_SIZE_IDS,
  DIAGRAM_REPEAT_MODE_IDS,
  DIAGRAM_ROLES,
  DIAGRAM_ROLE_IDS,
  DIAGRAM_SHAPES,
  DIAGRAM_SHAPE_IDS,
  LEGEND_SHAPE_LABELS,
  LEGEND_SHAPE_ORDER,
  REPEAT_LABELS,
} from './diagram-contract.ts';
import type {
  DiagramArrow,
  DiagramDirection,
  DiagramDrawing,
  DiagramEdge,
  DiagramEdgeSpec,
  DiagramGeometry,
  DiagramGroup,
  DiagramGroupSpec,
  DiagramLegendEntry,
  DiagramNode,
  DiagramNodeShape,
  DiagramNodeSize,
  DiagramNodeSpec,
  DiagramOptions,
  DiagramRect,
  DiagramRepeat,
  DiagramRepeatMode,
  DiagramRole,
  DiagramSpec,
  DiagramStop,
} from './diagram-contract.ts';

export * from './diagram-contract.ts';

const KINDS: Set<string> = new Set(DIAGRAM_KIND_IDS);
const DIRECTIONS: Set<string> = new Set(DIAGRAM_DIRECTION_IDS);
const SIZES: Set<string> = new Set(DIAGRAM_NODE_SIZE_IDS);
const SHAPES: Set<string> = new Set(DIAGRAM_SHAPE_IDS);
const CONTROL_SHAPES: Set<string> = new Set(DIAGRAM_SHAPE_IDS.filter((shape) => DIAGRAM_SHAPES[shape].kind === 'junction'));
const ROLES: Set<string> = new Set(DIAGRAM_ROLE_IDS);
const ROLE_VALUES = DIAGRAM_ROLE_IDS.join(', ');
const EDGE_TONES: Set<string> = new Set(DIAGRAM_EDGE_TONE_IDS);
const EDGE_CHANNELS: Set<string> = new Set(DIAGRAM_EDGE_CHANNEL_IDS);
const REPEAT_MODES: readonly DiagramRepeatMode[] = DIAGRAM_REPEAT_MODE_IDS;
const REPEAT_KEYS: Set<string> = new Set(Object.keys(DIAGRAM_FIELDS.repeat));
const SPEC_KEYS: Set<string> = new Set(Object.keys(DIAGRAM_FIELDS.spec));
const NODE_KEYS: Set<string> = new Set(Object.keys(DIAGRAM_FIELDS.node));
const GROUP_KEYS: Set<string> = new Set(Object.keys(DIAGRAM_FIELDS.group));
const EDGE_KEYS: Set<string> = new Set(Object.keys(DIAGRAM_FIELDS.edge));
const ARROWS: Set<string> = new Set(DIAGRAM_ARROW_IDS);
const ICONS: Set<string> = new Set(ICON_NAMES);
const ID = /^[a-z][a-z0-9-]*$/;
const MAX_DEPTH = DIAGRAM_LIMITS.maxGroupDepth;
/* One CSS hairline from the surface-panel recipe, and the painted-text guard
   tolerance. The compiler reserves both so a card label never wraps or crowds
   its padding. */
const SURFACE_BORDER = 1;
const FIT_TOLERANCE = 1;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

/* Type metrics come from the same resolved table that generates the CSS text
   tokens, so a compiled fit cannot drift from the painted tile. Width is the
   widest registered face: a body-font swap cannot force a tile label to wrap. */
const pxValue = (value: string): number => {
  const lower = value.startsWith('clamp(') ? value.slice(6).split(',')[0]?.trim() ?? value : value;
  return parseFloat(lower) * (lower.includes('rem') ? 16 : 1);
};

type TextStyleMetrics = { size: number; leading: number; tracking: number };

const typeMetrics = (key: 'label' | 'caption' | 'meta'): TextStyleMetrics => {
  const styles = resolveTypeStyles({
    scale: { roles: DEFAULT_SCALE },
    fonts: resolveFonts(DEFAULT_TYPE),
  });
  const style = styles[key];
  if (style === undefined) throw new Error(`diagram: the ${key} type style is missing`);
  const size = pxValue(style.size);
  return {
    size,
    leading: parseFloat(style.leading),
    tracking: parseFloat(style.tracking ?? '0') * size,
  };
};

const TITLE_METRICS = typeMetrics('label');
const CAPTION_METRICS = typeMetrics('caption');
const META_METRICS = typeMetrics('meta');

/* A label is drawing text, not a chip. Whitespace collapses under `nowrap`, so
   measure the collapsed form. */
function measureText(text: string, metrics: TextStyleMetrics): { width: number; height: number } {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const codes: number[] = [];
  for (const character of normalized) codes.push(character.codePointAt(0) ?? 32);
  let advance = 0;
  for (const face of LABEL_FACES) {
    let total = 0;
    for (const code of codes) total += face.advances[String(code)] ?? LABEL_FALLBACK_ADVANCE;
    advance = Math.max(advance, total);
  }
  return {
    width: (advance / 1000) * metrics.size + metrics.tracking * codes.length,
    height: metrics.size * metrics.leading,
  };
}

/* Edge-label geometry pads the pen width for glyph ink and line-box lead. */
function labelSize(text: string): { width: number; height: number } {
  const measured = measureText(text, META_METRICS);
  return {
    width: Math.ceil(measured.width * 100) / 100 + 0.5,
    height: Math.ceil(measured.height * 100) / 100 + 1,
  };
}

const fitNumber = (value: number): string => String(Math.round(value * 10) / 10);

type RecordLike = Record<string, unknown>;
type ParentLookup = {
  nodes: ReadonlyMap<string, { parent?: unknown }>;
  groups: ReadonlyMap<string, { parent?: unknown }>;
};

const isObject = (value: unknown): value is RecordLike =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
/* Diagnostics name the offending value without relying on Object's default
   stringification; an object prints as JSON, never "[object Object]". */
const printable = (value: unknown): string => typeof value === 'string' ? value : JSON.stringify(value);
const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);
const inSet = (set: Set<string>, value: unknown): boolean => typeof value === 'string' && set.has(value);
const unknownFields = (object: RecordLike, allowed: Set<string>, subject: string): string[] =>
  Object.keys(object)
    .filter((key) => object[key] !== undefined && !allowed.has(key))
    .map((key) => `${subject}: unknown field "${key}"`);

const parentOf = ({ nodes, groups }: ParentLookup, id: string): string | null => {
  const parent = (nodes.get(id) ?? groups.get(id))?.parent;
  return typeof parent === 'string' ? parent : null;
};

function repeatProblems(subject: string, value: unknown): string[] {
  if (!isObject(value)) return [`${subject}: repeat must be an object`];
  const problems = unknownFields(value, REPEAT_KEYS, `${subject} repeat`);
  if (!inSet(new Set(REPEAT_MODES), value['mode'])) {
    problems.push(`${subject}: repeat mode must be parallel or sequential`);
  }
  if (!isText(value['of'])) problems.push(`${subject}: repeat of must be text`);
  const limit = value['limit'];
  if (limit !== undefined && (!Number.isInteger(limit) || (limit as number) < 1)) {
    problems.push(`${subject}: repeat limit must be a positive integer`);
  }
  return problems;
}

/* An edge that crosses a band boundary: both ends are nodes in two sibling
   groups. Each level is its own ELK run, so the edge decomposes through
   boundary ports on the two groups and is composed after both runs. */
function handoffParents(edge: { from?: unknown; to?: unknown }, ids: ParentLookup): { from: string; to: string } | null {
  const from = edge.from;
  const to = edge.to;
  if (typeof from !== 'string' || typeof to !== 'string') return null;
  if (!ids.nodes.has(from) || !ids.nodes.has(to)) return null;
  const source = parentOf(ids, from);
  const target = parentOf(ids, to);
  if (source === null || target === null || source === target) return null;
  return parentOf(ids, source) === parentOf(ids, target) ? { from: source, to: target } : null;
}

function groupProblems(group: unknown, groups: Map<string, RecordLike>): string[] {
  const problems: string[] = [];
  if (!isObject(group)) return ['a group is not an object'];
  const id = group['id'];
  const title = group['title'];
  const meta = group['meta'];
  const parent = group['parent'];
  const direction = group['direction'];
  const size = group['size'];
  problems.push(...unknownFields(group, GROUP_KEYS, `group "${String(id)}"`));
  if (!isId(id)) problems.push(`group id "${String(id)}" is invalid`);
  if (!isText(title) && !isText(meta)) problems.push(`group "${String(id)}": a title or meta is required`);
  if (parent !== undefined && (typeof parent !== 'string' || !groups.has(parent))) {
    problems.push(`group "${String(id)}": parent "${printable(parent)}" is not a group`);
  }
  if (parent === id) problems.push(`group "${String(id)}": a group cannot parent itself`);
  if (size !== undefined && !inSet(SIZES, size)) problems.push(`group "${String(id)}": unknown size`);
  if (group['dashed'] !== undefined && typeof group['dashed'] !== 'boolean') {
    problems.push(`group "${String(id)}": dashed must be a boolean`);
  }
  if (direction !== undefined && !inSet(DIRECTIONS, direction)) {
    problems.push(`group "${String(id)}": unknown direction`);
  }
  if (group['repeat'] !== undefined) {
    problems.push(...repeatProblems(`group "${String(id)}"`, group['repeat']));
  }
  return problems;
}

/* A rung belongs to the layer: the nearest group size wins, then the spec. */
type RungNode = { parent?: unknown };
type RungGroup = { parent?: unknown; size?: unknown };

function rungFromGroups(
  node: RungNode,
  groups: ReadonlyMap<string, RungGroup>,
  fallback: DiagramNodeSize,
): DiagramNodeSize {
  const seen = new Set<string>();
  let cursor = typeof node['parent'] === 'string' ? node['parent'] : undefined;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const group = groups.get(cursor);
    if (!group) break;
    if (inSet(SIZES, group['size'])) return group['size'] as DiagramNodeSize;
    cursor = typeof group['parent'] === 'string' ? group['parent'] : undefined;
  }
  return fallback;
}

/* Card labels are single-line facts. The compiler rejects a spec whose title,
   meta, or item rows cannot hold the widest registered face, so the renderer
   never wraps a tile and shifts its content off the peer baseline. */
function cardFitProblems(node: RecordLike, rung: DiagramNodeSize): string[] {
  const problems: string[] = [];
  const id = String(node['id']);
  const box = DIAGRAM.node[rung];
  const inset = DIAGRAM.pad.node + SURFACE_BORDER;
  const contentWidth = box.width - 2 * inset;
  const contentHeight = box.height - 2 * inset;
  const iconReserve = isText(node['icon']) ? DIAGRAM.icon + DIAGRAM.pad.gap : 0;
  const title = isText(node['title']) ? node['title'] : '';
  const meta = isText(node['meta']) ? node['meta'] : '';
  const items = Array.isArray(node['items']) ? node['items'].filter(isText) : [];
  const titleWidth = measureText(title, TITLE_METRICS).width + iconReserve;
  if (titleWidth > contentWidth) {
    problems.push(`node "${id}": title measures ${fitNumber(titleWidth)}u; ${rung} card holds ${fitNumber(contentWidth)}u`);
  }
  const metaWidth = meta ? measureText(meta, CAPTION_METRICS).width : 0;
  if (metaWidth > contentWidth) {
    problems.push(`node "${id}": meta measures ${fitNumber(metaWidth)}u; ${rung} card holds ${fitNumber(contentWidth)}u`);
  }
  const itemWidths = items.map((item) => measureText(item, META_METRICS).width + 2 * (DIAGRAM.pad.node + SURFACE_BORDER));
  for (const [index, width] of itemWidths.entries()) {
    if (width > contentWidth) {
      problems.push(`node "${id}": item "${items[index]}" measures ${fitNumber(width)}u; ${rung} card holds ${fitNumber(contentWidth)}u`);
    }
  }
  let height = Math.max(measureText(title, TITLE_METRICS).height, iconReserve > 0 ? DIAGRAM.icon : 0);
  if (meta) height += DIAGRAM.pad.gap + measureText(meta, CAPTION_METRICS).height;
  if (items.length > 0) {
    let rows = 1;
    let rowWidth = 0;
    for (const width of itemWidths) {
      if (rowWidth > 0 && rowWidth + DIAGRAM.pad.gap + width > contentWidth) {
        rows += 1;
        rowWidth = width;
      } else {
        rowWidth += (rowWidth > 0 ? DIAGRAM.pad.gap : 0) + width;
      }
    }
    const itemHeight = measureText(items[0] ?? '', META_METRICS).height + 2 * (DIAGRAM.pad.gap + SURFACE_BORDER);
    height += DIAGRAM.pad.gap + rows * itemHeight + (rows - 1) * DIAGRAM.pad.gap;
  }
  if (height > contentHeight + 2 * FIT_TOLERANCE) {
    problems.push(`node "${id}": card content measures ${fitNumber(height)}u tall; ${rung} card holds ${fitNumber(contentHeight)}u`);
  }
  return problems;
}

function nodeProblems(
  node: unknown,
  groups: Map<string, RecordLike>,
  fallbackSize: DiagramNodeSize,
): string[] {
  const problems: string[] = [];
  if (!isObject(node)) return ['a node is not an object'];
  const id = node['id'];
  const title = node['title'];
  const parent = node['parent'];
  const shape = node['shape'];
  const role = node['role'];
  const meta = node['meta'];
  const items = node['items'];
  const icon = node['icon'];
  const href = node['href'];
  const stop = node['stop'];
  const repeat = node['repeat'];
  problems.push(...unknownFields(node, NODE_KEYS, `node "${String(id)}"`));
  if (!isId(id)) problems.push(`node id "${String(id)}" is invalid`);
  if (!isText(title)) problems.push(`node "${String(id)}": a title is required`);
  if (typeof title === 'string' && title.length > 64) problems.push(`node "${String(id)}": title is longer than 64 characters`);
  if (parent !== undefined && (typeof parent !== 'string' || !groups.has(parent))) {
    problems.push(`node "${String(id)}": parent "${printable(parent)}" is not a group`);
  }
  if (node['size'] !== undefined) problems.push(`node "${String(id)}": size is a layer property; set it on the group or the diagram`);
  if (shape !== undefined && !inSet(SHAPES, shape)) problems.push(`node "${String(id)}": unknown shape`);
  if (role !== undefined && !inSet(ROLES, role)) {
    problems.push(`node "${String(id)}": unknown role ${printable(role)} (use ${ROLE_VALUES})`);
  }
  if (meta !== undefined && !isText(meta)) problems.push(`node "${String(id)}": meta must be text`);
  if (items !== undefined) {
    if (!Array.isArray(items) || items.some((item) => !isText(item))) {
      problems.push(`node "${String(id)}": items must be non-empty strings`);
    } else if (items.length > 6) {
      problems.push(`node "${String(id)}": at most 6 items fit a node`);
    }
  }
  if (icon !== undefined) {
    if (!isText(icon)) problems.push(`node "${String(id)}": icon must be text`);
    else if (!ICONS.has(icon)) problems.push(`node "${String(id)}": unknown icon "${icon}"`);
  }
  if (shape && shape !== 'card' && (meta || items)) {
    problems.push(`node "${String(id)}": a ${printable(shape)} node holds only a title and an icon`);
  }
  if (href !== undefined && !isText(href)) problems.push(`node "${String(id)}": href must be text`);
  if (role === 'product' && shape !== undefined && shape !== 'card') {
    problems.push(`node "${String(id)}": a ${printable(shape)} node paints no tile; product needs a card`);
  }
  if (shape && shape !== 'card' && typeof role === 'string' && inSet(ROLES, role)) {
    const channel = DIAGRAM_ROLES[role as DiagramRole].channel;
    if (channel !== 'solid') {
      problems.push(`node "${String(id)}": a ${printable(shape)} node cannot be ${channel}; the ${role} role owns the ${channel} channel`);
    }
  }
  if (typeof shape === 'string' && CONTROL_SHAPES.has(shape)) {
    if (href !== undefined) problems.push(`node "${String(id)}": a ${shape} junction takes no link`);
    if (icon !== undefined) problems.push(`node "${String(id)}": a ${shape} junction takes no icon`);
    if (role !== undefined && role !== 'neutral') {
      problems.push(`node "${String(id)}": a ${shape} junction is neutral, not ${printable(role)}`);
    }
  }
  if (repeat !== undefined) {
    problems.push(...repeatProblems(`node "${String(id)}"`, repeat));
    const supported = shape === undefined || shape === 'card' || shape === 'fork';
    if (!supported) {
      problems.push(`node "${String(id)}": a ${printable(shape)} node cannot carry a repeat`);
    }
    if (shape === 'fork' && isObject(repeat) && repeat['mode'] !== 'parallel') {
      problems.push(`node "${String(id)}": a fork junction carries only a parallel repeat`);
    }
  }
  if (stop !== undefined) {
    if (!isText(stop)) problems.push(`node "${String(id)}": stop must be text`);
    /* One caption line must fit the smallest node's width. */
    else if (stop.length > 24) problems.push(`node "${String(id)}": stop is longer than 24 characters`);
    /* A group frame has no room for a marker below its child; the band owns
       that space. Keep the derived caption out of grouped layouts. */
    if (parent !== undefined) problems.push(`node "${String(id)}": a stop label needs a top-level node`);
  }
  const cardShape = shape === undefined || shape === 'card';
  if (cardShape && isText(title)) {
    const rung = rungFromGroups(node, groups, fallbackSize);
    problems.push(...cardFitProblems(node, rung));
  }
  return problems;
}

function edgeProblems(
  edge: unknown,
  index: number,
  ids: Set<string>,
  nodes: Map<string, RecordLike>,
  groups: Map<string, RecordLike>,
): string[] {
  if (!isObject(edge)) return [`edge ${index} is not an object`];
  const problems: string[] = [];
  const rawId = edge['id'];
  const id = typeof rawId === 'string' ? rawId : `edge-${index}`;
  const from = edge['from'];
  const to = edge['to'];
  const arrow = edge['arrow'];
  const channel = edge['channel'];
  const tone = edge['tone'];
  const loop = edge['loop'];
  const label = edge['label'];
  problems.push(...unknownFields(edge, EDGE_KEYS, `edge "${id}"`));
  const known = (value: unknown): boolean =>
    typeof value === 'string' && (nodes.has(value) || groups.has(value));
  if (ids.has(id)) problems.push(`edge id "${id}" is used twice`);
  if (!known(from)) problems.push(`edge "${id}": source is unknown`);
  if (!known(to)) problems.push(`edge "${id}": target is unknown`);
  if (from === to && loop !== true) problems.push(`edge "${id}": a self loop needs loop: true`);
  if (arrow !== undefined && !inSet(ARROWS, arrow)) problems.push(`edge "${id}": unknown arrow`);
  if (channel !== undefined && !inSet(EDGE_CHANNELS, channel)) problems.push(`edge "${id}": unknown channel`);
  if (tone !== undefined && !inSet(EDGE_TONES, tone)) problems.push(`edge "${id}": unknown tone`);
  if (label !== undefined && !isText(label)) problems.push(`edge "${id}": label must be text`);
  else if (typeof label === 'string' && label.length > DIAGRAM_LIMITS.maxEdgeLabelLength) {
    problems.push(`edge "${id}": label is longer than 32 characters`);
  }
  if (loop !== undefined && typeof loop !== 'boolean') problems.push(`edge "${id}": loop must be a boolean`);
  const fromNode = typeof from === 'string' && nodes.has(from);
  const toNode = typeof to === 'string' && nodes.has(to);
  const fromParent = fromNode && typeof from === 'string' ? parentOf({ nodes, groups }, from) : null;
  const toParent = toNode && typeof to === 'string' ? parentOf({ nodes, groups }, to) : null;
  const local = fromNode && toNode && fromParent === toParent;
  const siblings = handoffParents(edge, { nodes, groups });
  if (loop === true && !local && siblings === null) {
    problems.push(`edge "${id}": a loop tie must be local or join two sibling bands`);
  }
  /* A return wire leaves the band from its last tile: any tile to its right
     would sit under the wire. The source is the model-order last child of the
     source band. */
  if (loop === true && typeof from === 'string' && siblings !== null) {
    let last: string | null = null;
    for (const [nodeId, node] of nodes) {
      if (node['parent'] === siblings.from) last = nodeId;
    }
    if (last !== null && last !== from) {
      problems.push(`edge "${id}": a loop tie must leave the last tile of its band`);
    }
  }
  if (fromNode && toNode && !local && siblings === null) {
    problems.push(`edge "${id}": edges may not cross a group boundary unless both groups are siblings`);
  }
  return problems;
}

function groupCycleProblems(groups: Map<string, RecordLike>): string[] {
  const problems: string[] = [];
  for (const id of groups.keys()) {
    const seen = new Set<string>();
    let cursor: string | undefined = id;
    let depth = 0;
    while (cursor) {
      if (seen.has(cursor)) {
        problems.push(`group "${id}": parent chain is a cycle`);
        break;
      }
      seen.add(cursor);
      cursor = parentOf({ nodes: new Map(), groups }, cursor) ?? undefined;
      depth += 1;
      if (depth > MAX_DEPTH) {
        problems.push(`group "${id}": deeper than ${MAX_DEPTH} levels`);
        break;
      }
    }
  }
  return problems;
}

export function specProblems(spec: unknown): string[] {
  if (!isObject(spec)) return ['diagram spec must be an object'];
  const problems: string[] = [];
  const id = spec['id'];
  const kind = spec['kind'];
  const direction = spec['direction'];
  const size = spec['size'];
  const alt = spec['alt'];
  const caption = spec['caption'];
  problems.push(...unknownFields(spec, SPEC_KEYS, 'spec'));
  if (!isId(id)) problems.push(`id "${String(id)}" is invalid`);
  if (!inSet(KINDS, kind)) problems.push('kind must be flow, architecture, or state');
  if (direction !== undefined && !inSet(DIRECTIONS, direction)) problems.push('unknown direction');
  if (size !== undefined && !inSet(SIZES, size)) problems.push('unknown size');
  if (!isText(alt)) problems.push('alt is required');
  if (caption !== undefined && !isText(caption)) problems.push('caption must be text');
  if (!Array.isArray(spec['nodes']) || spec['nodes'].length === 0) problems.push('nodes must not be empty');
  if (!Array.isArray(spec['edges'])) problems.push('edges must be an array');
  if (spec['groups'] !== undefined && !Array.isArray(spec['groups'])) problems.push('groups must be an array');
  if (Array.isArray(spec['nodes']) && spec['nodes'].length > DIAGRAM_LIMITS.maxNodes) problems.push('at most 200 nodes');
  if (Array.isArray(spec['groups']) && spec['groups'].length > DIAGRAM_LIMITS.maxGroups) problems.push('at most 40 groups');
  if (problems.length > 0) return problems;

  const groupEntries: unknown[] = Array.isArray(spec['groups']) ? spec['groups'] : [];
  const nodeEntries: unknown[] = Array.isArray(spec['nodes']) ? spec['nodes'] : [];
  const edgeEntries: unknown[] = Array.isArray(spec['edges']) ? spec['edges'] : [];

  const seen = new Set<string>();
  for (const entry of [...groupEntries, ...nodeEntries]) {
    if (!isObject(entry)) {
      problems.push('a group or node is not an object');
      continue;
    }
    const entryId = entry['id'];
    if (typeof entryId === 'string') {
      if (seen.has(entryId)) problems.push(`id "${entryId}" is used twice`);
      seen.add(entryId);
    }
  }
  const groups = new Map<string, RecordLike>();
  for (const group of groupEntries.filter(isObject)) {
    const groupId = group['id'];
    if (typeof groupId === 'string') groups.set(groupId, group);
  }
  const nodes = new Map<string, RecordLike>();
  for (const node of nodeEntries.filter(isObject)) {
    const nodeId = node['id'];
    if (typeof nodeId === 'string') nodes.set(nodeId, node);
  }
  const defaultSize = inSet(SIZES, size) ? size as DiagramNodeSize : 'md';
  for (const group of groupEntries.filter(isObject)) problems.push(...groupProblems(group, groups));
  for (const node of nodeEntries.filter(isObject)) problems.push(...nodeProblems(node, groups, defaultSize));
  problems.push(...groupCycleProblems(groups));

  const children = new Set<string>();
  for (const entry of [...nodeEntries, ...groupEntries].filter(isObject)) {
    const parent = entry['parent'];
    if (typeof parent === 'string') children.add(parent);
  }
  for (const groupId of groups.keys()) if (!children.has(groupId)) problems.push(`group "${groupId}": has no children`);

  const edgeIds = new Set<string>();
  edgeEntries.forEach((edge, index) => {
    problems.push(...edgeProblems(edge, index, edgeIds, nodes, groups));
    const rawId = isObject(edge) ? edge['id'] : undefined;
    edgeIds.add(typeof rawId === 'string' ? rawId : `edge-${index}`);
  });
  problems.push(...decisionProblems(nodes, edgeEntries));
  return problems;
}

/* The one notation rule with no exceptions: a decision is where the flow forks,
   so a diamond needs two exits and every exit names its condition. */
function decisionProblems(nodes: Map<string, RecordLike>, edges: unknown[]): string[] {
  const problems: string[] = [];
  const exits = new Map<string, number>();
  edges.forEach((edge, index) => {
    if (!isObject(edge) || typeof edge['from'] !== 'string') return;
    const from = edge['from'];
    exits.set(from, (exits.get(from) ?? 0) + 1);
    if (nodes.get(from)?.['shape'] !== 'diamond' || isText(edge['label'])) return;
    const rawId = edge['id'];
    problems.push(`edge "${typeof rawId === 'string' ? rawId : `edge-${index}`}": a decision exit needs a label`);
  });
  for (const [nodeId, node] of nodes) {
    if (node['shape'] === 'diamond' && (exits.get(nodeId) ?? 0) < 2) {
      problems.push(`node "${nodeId}": a decision needs two exits`);
    }
  }
  return problems;
}

export function validateSpec(spec: unknown): asserts spec is DiagramSpec {
  const problems = specProblems(spec);
  if (problems.length > 0) {
    const id = isObject(spec) ? spec['id'] : undefined;
    throw new Error(`diagram ${typeof id === 'string' ? id : '?'}:\n${problems.join('\n')}`);
  }
}

const padding = ({ top, right, bottom, left }: { top: number; right: number; bottom: number; left: number }): string =>
  `[top=${top},left=${left},bottom=${bottom},right=${right}]`;

const round = (value: number): number => Math.round(value * 100) / 100;
const point = (value: ElkPoint): [number, number] => [round(value.x), round(value.y)];

function edgePoints(sections: readonly ElkEdgeSection[] | undefined): [number, number][] {
  const points: [number, number][] = [];
  const push = (value: ElkPoint | undefined): void => {
    if (!value) return;
    const next = point(value);
    const last = points.at(-1);
    if (last && last[0] === next[0] && last[1] === next[1]) return;
    points.push(next);
  };
  for (const section of sections ?? []) {
    push(section.startPoint);
    for (const bend of section.bendPoints ?? []) push(bend);
    push(section.endPoint);
  }
  return points;
}

function assertNoOverlap(
  spec: DiagramSpec,
  edges: readonly { id: string; points: [number, number][]; arrow: DiagramArrow }[],
): void {
  const problems = routeClearanceProblems(edges.map((edge) => ({
    id: edge.id,
    points: edge.points,
    arrow: edge.arrow,
  })));
  if (problems[0]) throw new Error(`diagram ${spec.id}: ${problems[0]}`);
}

const segmentTouches = (
  a: readonly [number, number],
  b: readonly [number, number],
  box: DiagramRect,
): boolean =>
  Math.min(a[0], b[0]) <= box.x + box.width && Math.max(a[0], b[0]) >= box.x
  && Math.min(a[1], b[1]) <= box.y + box.height && Math.max(a[1], b[1]) >= box.y;

/* Band chrome is obstacle air: a wire may not enter or graze the title or
   meta strip, even when a boundary leg leaves the content row. */
function assertRoutesClearBands(
  spec: DiagramSpec,
  wires: readonly { id: string; points: readonly [number, number][] }[],
  groups: readonly DiagramGroup[],
): void {
  for (const edge of wires) {
    for (let index = 1; index < edge.points.length; index += 1) {
      const a = edge.points[index - 1];
      const b = edge.points[index];
      if (!a || !b) continue;
      for (const group of groups) {
        const title = group.title === undefined ? 0 : DIAGRAM.group.label;
        const meta = group.meta === undefined ? 0 : DIAGRAM.group.band;
        if (title > 0 && segmentTouches(a, b, {
          x: group.x,
          y: group.y + 0.01,
          width: group.width,
          height: title - 0.01,
        })) {
          throw new Error(`diagram ${spec.id}: edge "${edge.id}" touches ${group.id} title strip`);
        }
        if (meta > 0 && segmentTouches(a, b, {
          x: group.x,
          y: group.y + group.height - meta,
          width: group.width,
          height: meta - 0.01,
        })) {
          throw new Error(`diagram ${spec.id}: edge "${edge.id}" touches ${group.id} meta strip`);
        }
      }
    }
  }
}

/* One band chrome model: ELK padding reserves the strips and boundary ports
   stay on open content sides. */
const groupTitleReserve = (group: { title?: string }): number =>
  group.title === undefined ? 0 : DIAGRAM.group.label;
const groupMetaReserve = (group: { meta?: string }): number =>
  group.meta === undefined ? 0 : DIAGRAM.group.band;

let elkPromise: Promise<ELK> | undefined;

function elk(): Promise<ELK> {
  elkPromise ??= import('elkjs').then((module) => new module.default());
  return elkPromise;
}


/* A rung belongs to the layer: peers share one width, so the reader compares
   content instead of boxes. The nearest group wins, then the diagram default. */
function rungOf(spec: DiagramSpec, node: DiagramNodeSpec): DiagramNodeSize {
  const groups = new Map((spec.groups ?? []).map((group) => [group.id, group]));
  return rungFromGroups(node, groups, spec.size ?? 'md');
}

/* A notation role reshapes its rung; it never changes the topology. */
const SHAPE_RULES = new Map(Object.entries(DIAGRAM.shape));

function nodeBox(
  spec: DiagramSpec,
  node: DiagramNodeSpec,
): { width: number; height: number } {
  const rung = DIAGRAM.node[rungOf(spec, node)];
  if (node.shape === 'fork' || node.shape === 'join') return { width: 0, height: 0 };
  const rule = SHAPE_RULES.get(node.shape ?? 'card');
  if (!rule) return rung;
  if (rule.axis === 'width') {
    return { width: Math.round(rung.width * rule.scale), height: rung.height };
  }
  const side = Math.round(rung.height * rule.scale);
  return { width: side, height: side };
}

const labelOf = (spec: DiagramSpec, id: string): string => {
  const node = spec.nodes.find((entry) => entry.id === id);
  if (node) return node.title;
  const group = (spec.groups ?? []).find((entry) => entry.id === id);
  return group?.title ?? id;
};

/* The key is derived, never authored. Roles follow first appearance in the
   drawing; notation shapes and a dashed band follow them in fixed order. */
function legendOf(spec: DiagramSpec): DiagramLegendEntry[] {
  const entries: DiagramLegendEntry[] = [];
  const roles = new Set<DiagramRole>();
  for (const node of spec.nodes) {
    if (node.role === undefined || node.role === 'neutral' || roles.has(node.role)) continue;
    roles.add(node.role);
    const config = DIAGRAM_ROLES[node.role];
    entries.push({
      mark: 'role',
      role: node.role,
      channel: config.channel,
      emphasis: config.emphasis,
      label: config.label,
    });
  }
  const shapes = new Set(spec.nodes.map((node) => node.shape));
  for (const shape of LEGEND_SHAPE_ORDER) {
    if (!shapes.has(shape)) continue;
    entries.push({ mark: 'shape', shape, label: LEGEND_SHAPE_LABELS[shape] });
  }
  if ((spec.groups ?? []).some((group) => group.dashed === true)) {
    entries.push({ mark: 'band', label: BAND_LABEL });
  }
  /* A wavy edge changes the relation's reading, so the key explains it. */
  if (spec.edges.some((edge) => edge.channel === 'wavy')) {
    entries.push({ mark: 'edge', channel: 'wavy', label: DIAGRAM_EDGE_CHANNELS.wavy.label });
  }
  return entries;
}

const repeatText = (repeat: DiagramRepeat): string => {
  const bound = repeat.limit === undefined ? '' : `, at most ${String(repeat.limit)}`;
  return `${REPEAT_LABELS[repeat.mode]} (${repeat.of}${bound})`;
};

function structureOf(spec: DiagramSpec): string[] {
  /* The text equivalent uses the same role, shape, and repeat labels the key
     paints, so a reader who cannot see colour still gets the meaning. */
  const groups = (spec.groups ?? []).map((group) => {
    const title = group.title ?? group.id;
    const mode = group.dashed ? ' (unattended)' : '';
    const repeat = group.repeat ? ` — ${repeatText(group.repeat)}` : '';
    return group.meta ? `${title}${mode}${repeat}: ${group.meta}` : `${title}${mode}${repeat}`;
  });
  const nodes = spec.nodes.map((node) => {
    const detail = node.meta ?? (node.items?.length ? node.items.join(', ') : '');
    const base = detail ? `${node.title}: ${detail}` : node.title;
    const label = node.role === undefined || node.role === 'neutral'
      ? undefined
      : DIAGRAM_ROLES[node.role].label;
    const shapeLabel = node.shape === undefined || node.shape === 'card'
      || node.shape === 'fork' || node.shape === 'join'
      ? undefined
      : LEGEND_SHAPE_LABELS[node.shape];
    const repeat = node.repeat ? repeatText(node.repeat) : undefined;
    const prefix = [shapeLabel, label, repeat].filter((part) => part !== undefined).join(' — ');
    const spoken = prefix ? `${prefix} — ${base}` : base;
    return node.stop ? `${spoken} — ${node.stop}` : spoken;
  });
  /* Layout-only ties never speak; an abbreviated narrow label speaks full. */
  const edges = spec.edges.filter((edge) => !edge.layoutOnly).map((edge) => {
    const relation = `${labelOf(spec, edge.from)} → ${labelOf(spec, edge.to)}`;
    const spoken = edge.spoken ?? edge.label;
    const named = spoken === undefined ? relation : `${relation} (${spoken})`;
    const channel = edge.channel;
    return channel === undefined || channel === 'solid'
      ? named
      : `${named} — ${DIAGRAM_EDGE_CHANNELS[channel].label}`;
  });
  return [...groups, ...nodes, ...edges].filter(Boolean);
}

/* A stop is a derived marker: the spec names the node that stops, and the
   compiler drops a short route to a caption under the same box. No page or
   spec ever supplies the marker's coordinates. */
function stopGeometry(spec: DiagramSpec, nodes: DiagramNode[]): DiagramStop[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return spec.nodes
    .filter((node) => isText(node.stop))
    .flatMap((node) => {
      const box = byId.get(node.id);
      if (!box || !node.stop) return [];
      const y = box.y + box.height + DIAGRAM.stop.gap;
      const center = round(box.x + box.width / 2);
      return [{
        id: `${node.id}-stop`,
        of: node.id,
        text: node.stop,
        x: round(box.x),
        y: round(y),
        width: round(box.width),
        height: DIAGRAM.stop.height,
        points: [
          boundaryOf(box, [center, round(box.y + box.height)]),
          [center, round(y - DIAGRAM.stop.arrow)],
        ] satisfies [number, number][],
      }];
    });
}

/* The painted outline in user units. A wire ends on what the reader sees, not
   on the layout box, so a sloped or closed kind needs its own boundary. */
const OUTLINE_STEPS = 64;

function sampleArc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  start: number,
  end: number,
): [number, number][] {
  const points: [number, number][] = [];
  for (let step = 0; step <= OUTLINE_STEPS; step += 1) {
    const angle = start + ((end - start) * step) / OUTLINE_STEPS;
    points.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]);
  }
  return points;
}

function outlineOf(node: DiagramNode): [number, number][] {
  const { x, y, width: w, height: h } = node;
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (node.shape === 'diamond') {
    return [[cx, y], [x + w, cy], [cx, y + h], [x, cy]];
  }
  if (node.shape === 'hexagon') {
    return [
      [x + w * 0.25, y], [x + w * 0.75, y], [x + w, cy],
      [x + w * 0.75, y + h], [x + w * 0.25, y + h], [x, cy],
    ];
  }
  if (node.shape === 'ellipse') return sampleArc(cx, cy, w / 2, h / 2, 0, Math.PI * 2);
  if (node.shape === 'stadium') {
    const r = h / 2;
    return [
      ...sampleArc(cx - w / 2 + r, cy, r, r, Math.PI / 2, Math.PI * 1.5),
      ...sampleArc(cx + w / 2 - r, cy, r, r, -Math.PI / 2, Math.PI / 2),
    ];
  }
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

/* The ray against one outline edge: `s` is the ray parameter, `c` the edge
   parameter. A line from a centre and a line from a route endpoint share it. */
function rayEdge(
  origin: [number, number],
  [dx, dy]: [number, number],
  a: [number, number],
  b: [number, number],
): { s: number; c: number } | undefined {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const denominator = dx * ey - dy * ex;
  if (Math.abs(denominator) < 1e-9) return undefined;
  const s = ((a[0] - origin[0]) * ey - (a[1] - origin[1]) * ex) / denominator;
  const c = ((a[0] - origin[0]) * dy - (a[1] - origin[1]) * dx) / denominator;
  return { s, c };
}

const OUTLINE_EPSILON = 1e-6;

/* The first crossing of a ray with the painted outline, measured from the
   origin. Undefined when the ray misses or runs along an edge. */
function firstCrossing(
  outline: readonly [number, number][],
  origin: [number, number],
  direction: [number, number],
): number | undefined {
  let nearest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < outline.length; index += 1) {
    const a = outline[index];
    const b = outline[(index + 1) % outline.length];
    if (!a || !b) continue;
    const hit = rayEdge(origin, direction, a, b);
    if (!hit || hit.s < -OUTLINE_EPSILON || hit.c < 0 || hit.c > 1 || hit.s >= nearest) continue;
    nearest = hit.s;
  }
  return Number.isFinite(nearest) ? nearest : undefined;
}

/* Cast from the box centre toward a box-edge point and keep the first crossing:
   the route then leaves and enters the painted shape, never the empty corner of
   its bounding box. */
function boundaryOf(node: DiagramNode, target: [number, number]): [number, number] {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const dx = target[0] - cx;
  const dy = target[1] - cy;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return [round(cx), round(cy)];
  const distance = firstCrossing(outlineOf(node), [cx, cy], [dx, dy]);
  if (distance === undefined) return [round(target[0]), round(target[1])];
  return [round(cx + distance * dx), round(cy + distance * dy)];
}

/* An endpoint ends on the paint the reader sees, on the line the route already
   travels. The bounding box is an abstraction: a sloped or closed kind paints
   inside it, so a box point floats in dead air. Casting along the route keeps
   the shaft straight and orthogonal; a rectangle returns its own edge point. */
function onPaint(node: DiagramNode, origin: [number, number], direction: [number, number]): [number, number] {
  const distance = firstCrossing(outlineOf(node), origin, direction);
  if (distance === undefined) return origin;
  return [round(origin[0] + distance * direction[0]), round(origin[1] + distance * direction[1])];
}

/* The first and last points dock on their own line: backward into the source,
   forward into the target. Every route obeys this one law, derived or ELK. */
function dockRoute(
  points: readonly [number, number][],
  source: DiagramNode | undefined,
  target: DiagramNode | undefined,
): [number, number][] {
  const docked = points.map(([x, y]) => [x, y] as [number, number]);
  const first = docked[0];
  const second = docked[1];
  if (source && first && second) {
    docked[0] = onPaint(source, first, [first[0] - second[0], first[1] - second[1]]);
  }
  const end = docked.length - 1;
  const last = docked[end];
  const previous = docked[end - 1];
  if (target && last && previous) {
    docked[end] = onPaint(target, last, [last[0] - previous[0], last[1] - previous[1]]);
  }
  return docked;
}

/* "Flipped" is a perpendicular reading: one rotation across the diagonal.
   RIGHT↔DOWN and LEFT↔UP move a flow axis to the other dimension. Only the
   root and each group change direction; labels, roles, and edges stay. */
const PERPENDICULAR: Readonly<Record<DiagramDirection, DiagramDirection>> = Object.freeze({
  RIGHT: 'DOWN',
  DOWN: 'RIGHT',
  LEFT: 'UP',
  UP: 'LEFT',
});

const horizontal = (direction: DiagramDirection): boolean =>
  direction === 'RIGHT' || direction === 'LEFT';

/* A perpendicular reading turns the flow sideways. Turning *every* axis and
   turning only the axes that run horizontally are both valid candidate readings:
   the first transposes the whole drawing, the second keeps the outer stack and
   rotates the rows inside it. The compiler lays out both and keeps every
   geometry that is distinct in fit class, not just the narrowest. */
const reading = (spec: DiagramSpec, axes: 'all' | 'horizontal'): DiagramSpec => {
  const turn = (direction: DiagramDirection): DiagramDirection =>
    axes === 'horizontal' && !horizontal(direction) ? direction : PERPENDICULAR[direction];
  return {
    ...spec,
    direction: turn(spec.direction ?? 'RIGHT'),
    ...(spec.groups === undefined
      ? {}
      : {
          groups: spec.groups.map((group) => ({
            ...group,
            direction: turn(group.direction ?? 'DOWN'),
          })),
        }),
  };
};

type ReadingLayout = 'straight' | 'wrapped' | 'narrow' | 'folded';
type ReadingSpec = { spec: DiagramSpec; layout: ReadingLayout; authored: boolean; aspect?: number };

/* A narrow reading abbreviates every condition to its first word: the full
   wording stays in `spoken`, so the text equivalent never loses meaning. */
const shortLabel = (label: string | undefined): string | undefined =>
  label === undefined ? undefined : label.split(':')[0]?.split(' / ')[0]?.trim().split(' ')[0];

const chainEdges = (spec: DiagramSpec): DiagramEdgeSpec[] => {
  const parents: (string | undefined)[] = [undefined, ...(spec.groups ?? []).map((group) => group.id)];
  return parents.flatMap((parent) => {
    const peers = spec.nodes.filter((node) => node.parent === parent);
    return peers.slice(1).map((node, index) => ({ from: peers[index]?.id ?? '', to: node.id, layoutOnly: true }));
  });
};

/* The narrow candidate: groups serialize downward, peers chain in authored
   order, conditions abbreviate. The root stacks by hand (see stackRoot), so
   no root direction reaches ELK. */
function narrowSpec(spec: DiagramSpec): DiagramSpec {
  return {
    ...spec,
    direction: 'DOWN',
    groups: (spec.groups ?? []).map((group) => ({ ...group, direction: 'DOWN' as const })),
    edges: [
      ...spec.edges.map((edge) => {
        const label = shortLabel(edge.label);
        return {
          ...edge,
          ...(edge.label === undefined ? {} : { spoken: edge.spoken ?? edge.label }),
          ...(label === undefined ? {} : { label }),
        };
      }),
      ...chainEdges(spec),
    ],
  };
}

const readingKey = (spec: DiagramSpec): string =>
  `${spec.direction ?? 'RIGHT'}|${(spec.groups ?? []).map((group) => group.direction ?? 'DOWN').join(',')}`;

/* ELK decides whether an ungrouped diagram can fold without breaking
   topology; three nodes already fold (2+1), so no kind or size veto. */
const wrappable = (spec: DiagramSpec): boolean =>
  (spec.groups ?? []).length === 0 && spec.nodes.length >= 3;

/* A linear band chain is a row of top-level bands whose cross-band relations
   only join model-order neighbours. Folding needs a chain, not a branch: a
   branch has no single order to cut into rows or columns. */
function bandChain(spec: DiagramSpec): readonly string[] | null {
  const groups = spec.groups ?? [];
  if (groups.length < 3) return null;
  if (groups.some((group) => group.parent !== undefined)) return null;
  if (spec.nodes.some((node) => node.parent === undefined)) return null;
  const order = new Map(groups.map((group, index) => [group.id, index]));
  const parentOfNode = new Map(spec.nodes.map((node) => [node.id, node.parent]));
  const links = new Set<string>();
  for (const edge of spec.edges) {
    const source = parentOfNode.get(edge.from);
    const target = parentOfNode.get(edge.to);
    if (source === undefined || target === undefined || source === target) continue;
    const a = order.get(source);
    const b = order.get(target);
    if (a === undefined || b === undefined || Math.abs(a - b) !== 1) return null;
    links.add(`${String(Math.min(a, b))}-${String(Math.max(a, b))}`);
  }
  for (let index = 1; index < groups.length; index += 1) {
    if (!links.has(`${String(index - 1)}-${String(index)}`)) return null;
  }
  return groups.map((group) => group.id);
}

/* A band fold keeps the chain's flow axis and transposes each band so the band
   is narrow inside its cell. ELK's wrapper cuts the chain into rows (or
   columns, when the flow runs down) without scaling a tile or a type role. */
function foldSpec(spec: DiagramSpec): DiagramSpec {
  return {
    ...spec,
    groups: (spec.groups ?? []).map((group) => ({
      ...group,
      direction: PERPENDICULAR[group.direction ?? 'DOWN'],
    })),
  };
}

/* Candidate layouts cover authored, perpendicular, and aspect-targeted folded
   ungrouped flows. Deduplicate before ELK without merging distinct targets.
   Folds run in both orientations: a fold's fit class depends on which axis
   the flow runs along, so one orientation alone leaves width gaps (doc-flows). */
function candidateSpecs(spec: DiagramSpec): ReadingSpec[] {
  const candidates = new Map<string, ReadingSpec>();
  const add = (candidate: DiagramSpec, layout: ReadingLayout, authored: boolean, aspect?: number): void => {
    const key = `${readingKey(candidate)}|${layout}|${aspect ?? ''}`;
    if (!candidates.has(key)) candidates.set(key, { spec: candidate, layout, authored, ...(aspect === undefined ? {} : { aspect }) });
  };
  add(spec, 'straight', true);
  for (const axes of ['all', 'horizontal'] as const) add(reading(spec, axes), 'straight', false);
  if (wrappable(spec)) {
    for (const base of [spec, reading(spec, 'all')]) {
      for (const aspect of DIAGRAM.reading.wrapAspects) add(base, 'wrapped', false, aspect);
    }
  }
  if (bandChain(spec) !== null) {
    const folded = foldSpec(spec);
    for (const aspect of DIAGRAM.reading.foldAspects) add(folded, 'folded', false, aspect);
  }
  /* Last on purpose: layoutDrawing lays the narrow candidate only when no
     cheaper reading already fits the smallest supported slot, so diagrams
     that fit keep their exact existing reading set. */
  add(narrowSpec(spec), 'narrow', false);
  return [...candidates.values()];
}

/* A stop caption is an annotation beside the flow, not a node: a wire over a
   label is never acceptable, so a caption an edge would cross is not painted.
   The text equivalent still names the stop. Orthogonal routes make each segment
   a rectangle, so the test is one box overlap per segment. */
function crossesCaption(
  stop: DiagramStop,
  edges: readonly { points: readonly [number, number][] }[],
): boolean {
  const box = {
    x: stop.x,
    y: stop.y - DIAGRAM.stop.arrow,
    width: stop.width,
    height: stop.height + DIAGRAM.stop.arrow,
  };
  return edges.some((edge) => edge.points.slice(1).some((next, index) => {
    const previous = edge.points[index];
    if (!previous) return false;
    const [px, py] = previous;
    const [x, y] = next;
    return Math.min(px, x) < box.x + box.width
      && Math.max(px, x) > box.x
      && Math.min(py, y) < box.y + box.height
      && Math.max(py, y) > box.y;
  }));
}


type LabelObstacles = {
  nodes: readonly DiagramNode[];
  groups: readonly DiagramGroup[];
  stops: readonly DiagramStop[];
  edges: readonly { points: readonly [number, number][] }[];
  labels: readonly { id: string; box: DiagramRect }[];
  bounds: { width: number; height: number };
};

const boxes = (a: DiagramRect, b: DiagramRect): boolean =>
  a.x < b.x + b.width && a.x + a.width > b.x
  && a.y < b.y + b.height && a.y + a.height > b.y;

const segmentBox = (
  a: readonly [number, number],
  b: readonly [number, number],
  box: DiagramRect,
): boolean =>
  Math.min(a[0], b[0]) < box.x + box.width && Math.max(a[0], b[0]) > box.x
  && Math.min(a[1], b[1]) < box.y + box.height && Math.max(a[1], b[1]) > box.y;

/* A band frame is a rounded outline. A label fully inside the band may sit on
   the content area, never on the frame, the title strip, or the meta strip. */
function crossesBand(box: DiagramRect, group: DiagramGroup): boolean {
  if (!boxes(box, group)) return false;
  const inside = box.x >= group.x + 1 && box.y >= group.y + 1
    && box.x + box.width <= group.x + group.width - 1
    && box.y + box.height <= group.y + group.height - 1;
  if (!inside) return true;
  const title = group.title === undefined ? 0 : DIAGRAM.group.label;
  const meta = group.meta === undefined ? 0 : DIAGRAM.group.band;
  if (title > 0 && box.y < group.y + title) return true;
  if (meta > 0 && box.y + box.height > group.y + group.height - meta) return true;
  return false;
}

function labelClear(box: DiagramRect, owner: string, obstacles: LabelObstacles): boolean {
  if (box.x < 0 || box.y < 0
    || box.x + box.width > obstacles.bounds.width
    || box.y + box.height > obstacles.bounds.height) return false;
  if (obstacles.nodes.some((node) => boxes(box, node))) return false;
  if (obstacles.groups.some((group) => crossesBand(box, group))) return false;
  for (const label of obstacles.labels) {
    if (label.id !== owner && boxes(box, label.box)) return false;
  }
  for (const stop of obstacles.stops) {
    if (boxes(box, stop)) return false;
    for (let index = 1; index < stop.points.length; index += 1) {
      const previous = stop.points[index - 1];
      const next = stop.points[index];
      if (previous && next && segmentBox(previous, next, box)) return false;
    }
  }
  for (const edge of obstacles.edges) {
    for (let index = 1; index < edge.points.length; index += 1) {
      const previous = edge.points[index - 1];
      const next = edge.points[index];
      if (previous && next && segmentBox(previous, next, box)) return false;
    }
  }
  return true;
}

/* The squared box-to-route distance picks the nearest legal label slot. */
function routeDistance(box: DiagramRect, points: readonly [number, number][]): number {
  return points.reduce((best, [x, y]) => {
    const dx = Math.max(box.x - x, 0, x - (box.x + box.width));
    const dy = Math.max(box.y - y, 0, y - (box.y + box.height));
    return Math.min(best, dx * dx + dy * dy);
  }, Number.POSITIVE_INFINITY);
}

function nearestLabelBox(
  edge: DiagramEdge,
  size: { width: number; height: number },
  obstacles: LabelObstacles,
): DiagramRect | undefined {
  let best: { box: DiagramRect; score: number } | undefined;
  for (let y = 0; y <= obstacles.bounds.height - size.height; y += 2) {
    for (let x = 0; x <= obstacles.bounds.width - size.width; x += 2) {
      const box = { x, y, width: size.width, height: size.height };
      if (!labelClear(box, edge.id, obstacles)) continue;
      const score = routeDistance(box, edge.points);
      if (best === undefined || score < best.score) best = { box, score };
    }
  }
  return best?.box;
}

/* Wrapped and folded readings route without root edge labels: labels on
   wrapped hierarchy edges block ELK's cut search. Place each missing label in
   the nearest clear box after routing, against the same obstacle law. */
function placeMissingEdgeLabels(
  id: string,
  edges: readonly DiagramEdge[],
  nodes: readonly DiagramNode[],
  groups: readonly DiagramGroup[],
  stops: readonly DiagramStop[],
  wires: readonly { points: readonly [number, number][] }[],
  bounds: { width: number; height: number },
): void {
  const labels = edges.flatMap((edge) => (edge.labelBox === undefined ? [] : [{ id: edge.id, box: edge.labelBox }]));
  for (const edge of edges) {
    if (edge.label === undefined || edge.labelBox !== undefined) continue;
    const box = nearestLabelBox(edge, labelSize(edge.label), { nodes, groups, stops, edges: wires, labels, bounds });
    if (box === undefined) throw new Error(`diagram ${id}: edge "${edge.id}" label "${edge.label}" has no clear position`);
    edge.labelBox = { x: round(box.x), y: round(box.y), width: box.width, height: box.height };
    labels.push({ id: edge.id, box: edge.labelBox });
  }
}

/* The placement already tests every candidate. This pass states the law on the
   finished drawing, so a future change that bypasses placement still fails. */
function assertLabelsClear(
  spec: DiagramSpec,
  edges: readonly DiagramEdge[],
  wires: readonly { points: readonly [number, number][] }[],
  nodes: readonly DiagramNode[],
  groups: readonly DiagramGroup[],
  stops: readonly DiagramStop[],
  bounds: { width: number; height: number },
): void {
  const labels = edges.flatMap((edge) => (edge.labelBox === undefined ? [] : [{ id: edge.id, box: edge.labelBox }]));
  const obstacles: LabelObstacles = { nodes, groups, stops, edges: wires, labels, bounds };
  for (const edge of edges) {
    if (edge.labelBox === undefined) continue;
    if (!labelClear(edge.labelBox, edge.id, obstacles)) {
      throw new Error(`diagram ${spec.id}: edge "${edge.id}" label "${edge.label ?? ''}" overlaps an obstacle`);
    }
  }
}

type ScopeId = string | null;

type LevelRoute = {
  points: [number, number][];
  complete: boolean;
  part?: 'source-inner' | 'target-inner';
};

type ScopeLayout = {
  width: number;
  height: number;
  nodes: DiagramNode[];
  groups: DiagramGroup[];
  routes: Map<string, LevelRoute>;
  labels: Map<string, DiagramRect>;
  ports: PortGeometry[];
};

type LocalPlan = { kind: 'local'; id: string; edge: DiagramEdgeSpec; scope: ScopeId };
type CrossPlan = {
  kind: 'cross';
  id: string;
  edge: DiagramEdgeSpec;
  scope: ScopeId;
  sourcePort?: PortDemand;
  targetPort?: PortDemand;
  sourceDirect?: string;
  targetDirect?: string;
};
type ScopePlans = {
  locals: Map<string, LocalPlan[]>;
  crossing: Map<string, CrossPlan[]>;
  boundary: Map<string, PortDemand[]>;
};

const scopeDepth = (spec: DiagramSpec, scope: ScopeId): number => {
  const groups = new Map((spec.groups ?? []).map((group) => [group.id, group]));
  let depth = 0;
  let cursor = scope;
  const seen = new Set<string>();
  while (typeof cursor === 'string' && !seen.has(cursor)) {
    seen.add(cursor);
    depth += 1;
    cursor = groups.get(cursor)?.parent ?? null;
  }
  return depth;
};

const diagramNodeOf = (spec: DiagramSpec, source: DiagramNodeSpec, box: DiagramRect): DiagramNode => {
  const role = source.role ?? 'neutral';
  const config = DIAGRAM_ROLES[role];
  return {
    id: source.id,
    ...(source.parent !== undefined ? { parent: source.parent } : {}),
    title: source.title,
    ...(source.meta !== undefined ? { meta: source.meta } : {}),
    ...(source.items !== undefined ? { items: source.items } : {}),
    ...(source.icon !== undefined ? { icon: source.icon } : {}),
    ...(source.href !== undefined ? { href: source.href } : {}),
    ...(source.stop !== undefined ? { stop: source.stop } : {}),
    ...(source.repeat !== undefined ? { repeat: source.repeat } : {}),
    size: rungOf(spec, source),
    shape: source.shape ?? 'card',
    role,
    channel: config.channel,
    emphasis: config.emphasis,
    depth: scopeDepth(spec, source.parent ?? null),
    x: round(box.x),
    y: round(box.y),
    width: round(box.width),
    height: round(box.height),
  };
};

const diagramGroupOf = (spec: DiagramSpec, source: DiagramGroupSpec, box: DiagramRect): DiagramGroup => ({
  id: source.id,
  ...(source.parent !== undefined ? { parent: source.parent } : {}),
  ...(source.title !== undefined ? { title: source.title } : {}),
  ...(source.meta !== undefined ? { meta: source.meta } : {}),
  ...(source.dashed !== undefined ? { dashed: source.dashed } : {}),
  ...(source.direction !== undefined ? { direction: source.direction } : {}),
  ...(source.repeat !== undefined ? { repeat: source.repeat } : {}),
  depth: scopeDepth(spec, source.parent ?? null),
  x: round(box.x),
  y: round(box.y),
  width: round(box.width),
  height: round(box.height),
});

const pushPlan = <T>(map: Map<string, T[]>, scope: ScopeId, plan: T): void => {
  const key = scope ?? '__root__';
  const list = map.get(key) ?? [];
  list.push(plan);
  map.set(key, list);
};
const plansAt = <T>(map: Map<string, T[]>, scope: ScopeId): T[] => map.get(scope ?? '__root__') ?? [];

function buildScopePlans(spec: DiagramSpec, portDirection?: DiagramDirection): ScopePlans {
  const nodes = new Map(spec.nodes.map((node) => [node.id, node]));
  const groups = new Map((spec.groups ?? []).map((group) => [group.id, group]));
  const containerOf = (id: string): ScopeId => {
    const node = nodes.get(id);
    if (node) return node.parent ?? null;
    const group = groups.get(id);
    if (group) return group.parent ?? null;
    throw new Error(`diagram ${spec.id}: unknown endpoint "${id}"`);
  };
  const ancestorsOf = (scope: ScopeId): Set<ScopeId> => {
    const seen = new Set<ScopeId>();
    let cursor = scope;
    while (cursor !== null && !seen.has(cursor)) {
      seen.add(cursor);
      cursor = groups.get(cursor)?.parent ?? null;
    }
    seen.add(null);
    return seen;
  };
  const lca = (left: ScopeId, right: ScopeId): ScopeId => {
    const seen = ancestorsOf(left);
    let cursor = right;
    while (!seen.has(cursor)) {
      if (cursor === null) return null;
      cursor = groups.get(cursor)?.parent ?? null;
    }
    return cursor;
  };
  const plans: ScopePlans = {
    locals: new Map(),
    crossing: new Map(),
    boundary: new Map(),
  };
  spec.edges.forEach((edge, index) => {
    const id = edge.id ?? `edge-${index}`;
    const fromContainer = containerOf(edge.from);
    const toContainer = containerOf(edge.to);
    const scope = lca(fromContainer, toContainer);
    if (fromContainer === scope && toContainer === scope) {
      pushPlan(plans.locals, scope, { kind: 'local', id, edge, scope } satisfies LocalPlan);
      return;
    }
    const directChild = (container: ScopeId): string | undefined => {
      if (container === scope) return undefined;
      const group = container === null ? undefined : groups.get(container);
      if (container === null || !group || (group.parent ?? null) !== scope) {
        throw new Error(`diagram ${spec.id}: edge "${id}" cannot cross a nested group boundary`);
      }
      return container;
    };
    const sourceGroup = directChild(fromContainer);
    const targetGroup = directChild(toContainer);
    let sourcePort: PortDemand | undefined;
    let targetPort: PortDemand | undefined;
    if (sourceGroup !== undefined) {
      const group = groups.get(sourceGroup);
      if (!group) throw new Error(`diagram ${spec.id}: unknown group "${sourceGroup}"`);
      const side = portSideFor(portDirection ?? group.direction ?? 'DOWN', group, 'source');
      sourcePort = { id: `${id}:source`, edgeId: id, end: 'source', side, innerNode: edge.from };
      pushPlan(plans.boundary, sourceGroup, sourcePort);
    }
    if (targetGroup !== undefined) {
      const group = groups.get(targetGroup);
      if (!group) throw new Error(`diagram ${spec.id}: unknown group "${targetGroup}"`);
      const side = portSideFor(portDirection ?? group.direction ?? 'DOWN', group, 'target');
      targetPort = { id: `${id}:target`, edgeId: id, end: 'target', side, innerNode: edge.to };
      pushPlan(plans.boundary, targetGroup, targetPort);
    }
    pushPlan(plans.crossing, scope, {
      kind: 'cross',
      id,
      edge,
      scope,
      ...(sourcePort === undefined ? {} : { sourcePort }),
      ...(targetPort === undefined ? {} : { targetPort }),
      ...(sourcePort === undefined ? { sourceDirect: edge.from } : {}),
      ...(targetPort === undefined ? { targetDirect: edge.to } : {}),
    } satisfies CrossPlan);
  });
  return plans;
}

const scopeDirection = (spec: DiagramSpec, scope: ScopeId): 'RIGHT' | 'DOWN' | 'LEFT' | 'UP' => {
  if (scope === null) return spec.direction ?? 'RIGHT';
  return (spec.groups ?? []).find((group) => group.id === scope)?.direction ?? 'DOWN';
};

const rootScopeOptions = (spec: DiagramSpec, direction: 'RIGHT' | 'DOWN' | 'LEFT' | 'UP', aspect?: number): LayoutOptions => ({
  'elk.algorithm': 'layered',
  /* SIMPLE centers each layer's nodes: boundary port sides differ per band,
     and BK would skew the stack to straighten the tie. */
  'elk.layered.nodePlacement.strategy': 'SIMPLE',
  'elk.direction': direction,
  'elk.edgeRouting': 'ORTHOGONAL',
  ...(aspect === undefined
    ? {}
    : {
        'elk.layered.wrapping.strategy': 'SINGLE_EDGE',
        'elk.aspectRatio': String(aspect),
      }),
  'elk.randomSeed': '1',
  'elk.separateConnectedComponents': 'true',
  'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.considerModelOrder.components': 'MODEL_ORDER',
  'elk.json.shapeCoords': 'ROOT',
  'elk.json.edgeCoords': 'ROOT',
  'elk.padding': padding({
    top: DIAGRAM.root.pad,
    right: DIAGRAM.root.pad,
    bottom: DIAGRAM.root.pad,
    left: DIAGRAM.root.pad,
  }),
  'elk.spacing.nodeNode': String(DIAGRAM.gap.node),
  'elk.layered.spacing.nodeNodeBetweenLayers': String(DIAGRAM.gap.layer),
  'elk.spacing.edgeNode': String(DIAGRAM.gap.edgeNode + DIAGRAM.connector.marker + 2 * DIAGRAM.connector.clearance),
  'elk.spacing.edgeEdge': String(DIAGRAM.gap.edgeEdge + DIAGRAM.connector.clearance),
});

const groupScopeOptions = (
  group: DiagramGroupSpec,
  direction: 'RIGHT' | 'DOWN' | 'LEFT' | 'UP',
  extraBottom = 0,
): LayoutOptions => {
  const meta = groupMetaReserve(group);
  return {
    'elk.algorithm': 'layered',
    'elk.direction': direction,
    'elk.edgeRouting': 'ORTHOGONAL',
    'elk.hierarchyHandling': 'SEPARATE_CHILDREN',
    'elk.portConstraints': 'FIXED_SIDE',
    'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER',
    'elk.randomSeed': '1',
    /* Parallel children are peers in one layer, not serial components. */
    'elk.separateConnectedComponents': group.repeat?.mode === 'parallel' ? 'false' : 'true',
    'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
    'elk.padding': padding({
      top: groupTitleReserve(group) || DIAGRAM.group.pad,
      right: DIAGRAM.group.pad,
      bottom: Math.max(meta || DIAGRAM.group.pad, meta + extraBottom),
      left: DIAGRAM.group.pad,
    }),
    'elk.spacing.nodeNode': String(DIAGRAM.gap.node),
    'elk.layered.spacing.nodeNodeBetweenLayers': String(DIAGRAM.gap.layer),
    'elk.spacing.edgeNode': String(DIAGRAM.gap.edgeNode + DIAGRAM.connector.marker + 2 * DIAGRAM.connector.clearance),
    'elk.spacing.edgeEdge': String(DIAGRAM.gap.edgeEdge + DIAGRAM.connector.clearance),
  };
};

const wrapperOptions = (direction: 'RIGHT' | 'DOWN' | 'LEFT' | 'UP'): LayoutOptions => ({
  'elk.algorithm': 'layered',
  'elk.direction': direction,
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.hierarchyHandling': 'SEPARATE_CHILDREN',
  'elk.randomSeed': '1',
  'elk.padding': padding({ top: 0, right: 0, bottom: 0, left: 0 }),
});

const elkEdgeLabels = (edge: DiagramEdgeSpec, id: string): ElkLabel[] | undefined => {
  if (edge.label === undefined) return undefined;
  const size = labelSize(edge.label);
  return [{ id: `${id}:label`, text: edge.label, width: size.width, height: size.height }];
};

const labelBoxOf = (edge: ElkExtendedEdge | undefined): DiagramRect | undefined => {
  const label = edge?.labels?.[0];
  if (!label) return undefined;
  return {
    x: round(label.x ?? 0),
    y: round(label.y ?? 0),
    width: round(label.width ?? 0),
    height: round(label.height ?? 0),
  };
};

const offsetPoints = (
  points: readonly [number, number][],
  dx: number,
  dy: number,
): [number, number][] => points.map(([x, y]) => [round(x + dx), round(y + dy)]);

/* A single-step repeated container returns to itself below the tile: the
   incoming and outgoing handoffs stay on the sides, so the tie owns no part of
   the main route. */
const selfLoopPoints = (box: DiagramRect): [number, number][] => {
  const cx = round(box.x + box.width / 2);
  const bottom = round(box.y + box.height);
  const half = DIAGRAM.loop.height / 2;
  const out = round(bottom + DIAGRAM.loop.offset);
  return [[round(cx + half), bottom], [round(cx + half), out], [round(cx - half), out], [round(cx - half), bottom]];
};

const singleChildRepeat = (spec: DiagramSpec, scope: ScopeId): DiagramNodeSpec | undefined => {
  if (scope === null) return undefined;
  const group = (spec.groups ?? []).find((entry) => entry.id === scope);
  if (group?.repeat?.mode !== 'sequential') return undefined;
  const children = spec.nodes.filter((node) => (node.parent ?? null) === scope);
  if (children.length !== 1) return undefined;
  const child = children[0];
  const explicit = spec.edges.some((edge) => edge.from === child?.id && edge.to === child.id);
  return explicit ? undefined : child;
};

async function runElkLayout(spec: DiagramSpec, graph: ElkNode): Promise<ElkNode> {
  try {
    return await elk().then((engine) => engine.layout(graph));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`diagram ${spec.id}: ELK failed: ${message}`);
  }
}

/* Narrow root: ELK packs independent bands side by side in a downward
   layering, so a narrow reading stacks bands by hand in authored order and
   routes crossings through perimeter lanes. The result is a fake ELK
   container, so the shared accumulation below stays the one composition
   path. Lanes are coloured by vertical span: two wires share a lane only
   when their vertical runs never overlap, so no segment is ever shared. */
const STACK_PITCH = DIAGRAM.gap.edgeEdge + DIAGRAM.connector.clearance;
const STACK_GAP = DIAGRAM.gap.layer;

type StackChild = { id: string; width: number; height: number; ports: readonly PortGeometry[] };
type StackEnd = { child: number; side: string; local: [number, number] };
type StackSpan = { id: string; start: number; end: number };

function laneColoring(spans: readonly StackSpan[]): Map<string, number> {
  const lanes: number[] = [];
  const assigned = new Map<string, number>();
  for (const span of [...spans].sort((a, b) => a.start - b.start || a.end - b.end)) {
    let lane = lanes.findIndex((end) => end <= span.start);
    if (lane < 0) { lane = lanes.length; lanes.push(span.end); } else lanes[lane] = span.end;
    assigned.set(span.id, lane);
  }
  return assigned;
}

function stackChildList(
  spec: DiagramSpec,
  directGroups: readonly DiagramGroupSpec[],
  directNodes: readonly DiagramNodeSpec[],
  childLayouts: ReadonlyMap<string, ScopeLayout>,
): StackChild[] {
  return [
    ...directGroups.map((group) => {
      const layout = childLayouts.get(group.id);
      if (!layout) throw new Error(`diagram ${spec.id}: missing layout for group "${group.id}"`);
      return { id: group.id, width: layout.width, height: layout.height, ports: layout.ports };
    }),
    ...directNodes.map((node) => ({ id: node.id, ...nodeBox(spec, node), ports: [] as PortGeometry[] })),
  ];
}

type StackGapPlan = { top: Map<number, number>; heights: Map<number, number>; childY: number[]; totalHeight: number };

/* Gap -1 sits above the first child, gap i below child i. Every turn or
   bottom-exit horizontal owns one pitch slot inside its gap. */
function stackGapPlan(
  children: readonly StackChild[],
  turnOf: ReadonlyMap<string, { gap: number; order: number }>,
  exitOf: ReadonlyMap<string, { gap: number; order: number }>,
): StackGapPlan {
  const counts = new Map<number, number>();
  for (const entry of [...turnOf.values(), ...exitOf.values()]) counts.set(entry.gap, (counts.get(entry.gap) ?? 0) + 1);
  const heightOf = (gap: number): number => {
    const count = counts.get(gap) ?? 0;
    return gap === -1 ? (count > 0 ? (count + 1) * STACK_PITCH : 0) : Math.max(STACK_GAP, (count + 1) * STACK_PITCH);
  };
  const heights = new Map<number, number>();
  for (let gap = -1; gap < children.length; gap += 1) heights.set(gap, heightOf(gap));
  const top = new Map<number, number>();
  const childY: number[] = [];
  let cursor = DIAGRAM.root.pad + (heights.get(-1) ?? 0);
  top.set(-1, DIAGRAM.root.pad);
  children.forEach((child, index) => {
    childY.push(cursor);
    top.set(index, cursor + child.height);
    cursor += child.height + (heights.get(index) ?? 0);
  });
  return { top, heights, childY, totalHeight: cursor + DIAGRAM.root.pad };
}

/* Loud lookups for stack invariants: a missing entry is a compiler bug, never a silent skip. */
function mustGet<K, V>(map: ReadonlyMap<K, V>, key: K, what: string): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`${what}: "${String(key)}"`);
  return value;
}

function mustAt<T>(items: readonly T[], index: number, what: string): T {
  const value = items[index];
  if (value === undefined) throw new Error(`${what}: index ${index}`);
  return value;
}

function mustLast<T>(items: readonly T[], what: string): T {
  const value = items.at(-1);
  if (value === undefined) throw new Error(`${what}: empty list`);
  return value;
}

function stackRootContainer(
  spec: DiagramSpec,
  plans: ScopePlans,
  directGroups: readonly DiagramGroupSpec[],
  directNodes: readonly DiagramNodeSpec[],
  childLayouts: ReadonlyMap<string, ScopeLayout>,
): ElkNode {
  const children = stackChildList(spec, directGroups, directNodes, childLayouts);
  const indexOf = new Map(children.map((child, index) => [child.id, index]));
  const indexOfChild = (id: string): number => mustGet(indexOf, id, `diagram ${spec.id}: narrow stack lost child index`);
  const childAt = (index: number): StackChild => mustAt(children, index, `diagram ${spec.id}: narrow stack lost child`);
  const crossings = plansAt(plans.crossing, null);
  const locals = plansAt(plans.locals, null).filter((plan) => plan.edge.from !== plan.edge.to);
  const parentOf = (nodeId: string): string | undefined => spec.nodes.find((node) => node.id === nodeId)?.parent;
  const rawEnd = (port: PortDemand | undefined, directId: string | undefined, end: 'source' | 'target'): StackEnd => {
    const key = port ? parentOf(port.innerNode) : directId;
    const index = key === undefined ? undefined : indexOf.get(key);
    if (index === undefined) throw new Error(`diagram ${spec.id}: narrow stack lost a route end`);
    const child = childAt(index);
    if (!port) return { child: index, side: end === 'source' ? 'right' : 'left', local: end === 'source' ? [child.width, child.height / 2] : [0, child.height / 2] };
    const placed = child.ports.find((candidate) => candidate.id === port.id);
    if (!placed) throw new Error(`diagram ${spec.id}: narrow stack lost boundary port "${port.id}"`);
    return { child: index, side: placed.side, local: [placed.x, placed.y] };
  };
  type Planned = { id: string; src: StackEnd; tgt: StackEnd | undefined; turnGap: number; turnOrder: number; exitOrder: number; local: boolean };
  const counters = new Map<number, number>();
  const nextOrder = (gap: number): number => { const order = counters.get(gap) ?? 0; counters.set(gap, order + 1); return order; };
  const planned: Planned[] = [];
  for (const plan of crossings) {
    const src = rawEnd(plan.sourcePort, plan.sourceDirect, 'source');
    const tgt = rawEnd(plan.targetPort, plan.targetDirect, 'target');
    const turnGap = tgt.side === 'top' ? tgt.child - 1 : tgt.child > src.child ? tgt.child : tgt.child - 1;
    const item: Planned = { id: plan.id, src, tgt, turnGap, turnOrder: nextOrder(turnGap), exitOrder: src.side === 'bottom' ? nextOrder(src.child) : -1, local: false };
    planned.push(item);
  }
  for (const plan of locals) {
    const srcIdx = indexOf.get(plan.edge.from); const tgtIdx = indexOf.get(plan.edge.to);
    if (srcIdx === undefined || tgtIdx === undefined) throw new Error(`diagram ${spec.id}: narrow stack lost a local route end`);
    const srcChild = childAt(srcIdx); const tgtChild = childAt(tgtIdx);
    planned.push({ id: plan.id, src: { child: srcIdx, side: 'right', local: [srcChild.width, srcChild.height / 2] }, tgt: { child: tgtIdx, side: 'right', local: [tgtChild.width, tgtChild.height / 2] }, turnGap: -1, turnOrder: -1, exitOrder: -1, local: true });
  }
  const turnOf = new Map(planned.filter((p) => !p.local).map((p) => [p.id, { gap: p.turnGap, order: p.turnOrder }]));
  const exitOf = new Map(planned.filter((p) => p.src.side === 'bottom').map((p) => [p.id, { gap: p.src.child, order: p.exitOrder }]));
  const gaps = stackGapPlan(children, turnOf, exitOf);
  const childYOf = (index: number): number => mustAt(gaps.childY, index, `diagram ${spec.id}: narrow stack lost child Y`);
  const yTurnOf = (item: Planned): number => (gaps.top.get(item.turnGap) ?? 0) + (item.turnOrder + 1) * STACK_PITCH;
  const exitYOf = (item: Planned): number => (gaps.top.get(item.src.child) ?? 0) + (item.exitOrder + 1) * STACK_PITCH;
  const globalY = (end: StackEnd): number => childYOf(end.child) + end.local[1];
  const rightSpans: StackSpan[] = [];
  const leftSpans: StackSpan[] = [];
  for (const item of planned) {
    const sy = globalY(item.src);
    const ty = item.tgt ? globalY(item.tgt) : sy;
    const turnY = item.local ? ty : yTurnOf(item);
    const rightYs = [item.src.side === 'bottom' ? exitYOf(item) : sy, turnY];
    if (item.tgt?.side === 'right') rightYs.push(ty);
    if (item.src.side === 'right' || item.src.side === 'bottom' || item.local || item.tgt?.side === 'right') {
      rightSpans.push({ id: item.id, start: Math.min(...rightYs), end: Math.max(...rightYs) });
    }
    const leftYs = [turnY];
    if (item.src.side === 'left') leftYs.push(sy);
    if (item.tgt?.side === 'left') leftYs.push(ty);
    if (item.src.side === 'left' || item.tgt?.side === 'left') {
      leftSpans.push({ id: item.id, start: Math.min(...leftYs), end: Math.max(...leftYs) });
    }
  }
  const rightLane = laneColoring(rightSpans);
  const leftLane = laneColoring(leftSpans);
  const rightCount = rightLane.size ? Math.max(...rightLane.values()) + 1 : 0;
  const leftCount = leftLane.size ? Math.max(...leftLane.values()) + 1 : 0;
  const maxWidth = Math.max(0, ...children.map((child) => child.width));
  const x0 = DIAGRAM.root.pad + (leftCount > 0 ? DIAGRAM.root.pad + leftCount * STACK_PITCH : 0);
  const laneRX = (item: Planned): number => x0 + maxWidth + DIAGRAM.root.pad + (rightLane.get(item.id) ?? 0) * STACK_PITCH;
  const laneLX = (item: Planned): number => x0 - DIAGRAM.root.pad - (leftCount - (leftLane.get(item.id) ?? 0)) * STACK_PITCH;
  const totalWidth = rightCount > 0 ? x0 + maxWidth + 2 * DIAGRAM.root.pad + (rightCount - 1) * STACK_PITCH : x0 + maxWidth + DIAGRAM.root.pad;
  const routesOf = (item: Planned): [number, number][] => {
    const tgtEnd = item.tgt;
    if (tgtEnd === undefined) throw new Error(`diagram ${spec.id}: narrow stack lost route target "${item.id}"`);
    const S: [number, number] = [round(x0 + item.src.local[0]), round(globalY(item.src))];
    const T: [number, number] = [round(x0 + tgtEnd.local[0]), round(globalY(tgtEnd))];
    if (item.local) return [S, [laneRX(item), S[1]], [laneRX(item), T[1]], T];
    const pts: [number, number][] = [S];
    if (item.src.side === 'right') pts.push([laneRX(item), S[1]]);
    else if (item.src.side === 'left') pts.push([laneLX(item), S[1]]);
    else if (item.src.side === 'bottom') pts.push([S[0], round(exitYOf(item))], [laneRX(item), round(exitYOf(item))]);
    else throw new Error(`diagram ${spec.id}: narrow stack cannot exit side "${item.src.side}"`);
    const turnY = round(yTurnOf(item));
    pts.push([mustLast(pts, `diagram ${spec.id}: narrow stack lost route point`)[0], turnY]);
    const entryX = tgtEnd.side === 'left' ? laneLX(item) : tgtEnd.side === 'right' ? laneRX(item) : T[0];
    pts.push([round(entryX), turnY]);
    if (tgtEnd.side === 'top') pts.push(T);
    else pts.push([round(entryX), T[1]], T);
    return pts;
  };
  const pointsById = new Map(planned.map((item) => [item.id, routesOf(item)]));
  const shiftedNodes: DiagramNode[] = [];
  const shiftedGroups: DiagramGroup[] = [];
  const shiftedWires: { points: [number, number][] }[] = [];
  const shiftedLabels: { id: string; box: DiagramRect }[] = [];
  children.forEach((child, index) => {
    const layout = childLayouts.get(child.id);
    const dx = x0; const dy = childYOf(index);
    if (layout) {
      for (const node of layout.nodes) shiftedNodes.push({ ...node, x: round(node.x + dx), y: round(node.y + dy) });
      for (const group of layout.groups) shiftedGroups.push({ ...group, x: round(group.x + dx), y: round(group.y + dy) });
      for (const route of layout.routes.values()) shiftedWires.push({ points: offsetPoints(route.points, dx, dy) });
      for (const [id, box] of layout.labels) shiftedLabels.push({ id, box: { ...box, x: round(box.x + dx), y: round(box.y + dy) } });
    }
  });
  directNodes.forEach((node) => {
    const index = indexOfChild(node.id);
    shiftedNodes.push(diagramNodeOf(spec, node, { x: x0, y: childYOf(index), ...nodeBox(spec, node) }));
  });
  directGroups.forEach((group) => {
    const index = indexOfChild(group.id);
    const child = childAt(index);
    shiftedGroups.push(diagramGroupOf(spec, group, { x: x0, y: childYOf(index), width: child.width, height: child.height }));
  });
  const labelObstacles: LabelObstacles = { nodes: shiftedNodes, groups: shiftedGroups, stops: [], edges: [...shiftedWires, ...[...pointsById.values()].map((points) => ({ points }))], labels: shiftedLabels, bounds: { width: round(totalWidth), height: gaps.totalHeight } };
  const labelOf2 = (plan: CrossPlan | LocalPlan, points: [number, number][]): ElkLabel | undefined => {
    if (plan.edge.label === undefined) return undefined;
    const size = labelSize(plan.edge.label);
    for (let i = 1; i < points.length; i += 1) {
      const a = mustAt(points, i - 1, `diagram ${spec.id}: narrow stack lost label segment start`); const b = mustAt(points, i, `diagram ${spec.id}: narrow stack lost label segment end`);
      for (const frac of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const side of [1, -1]) {
        const along = (from: number, to: number): number => round(from + (to - from) * frac);
        const box: DiagramRect = a[1] === b[1]
          ? { x: along(a[0], b[0]) - Math.round(size.width / 2), y: round(a[1] + (side > 0 ? 2 : -size.height - 2)), width: size.width, height: size.height }
          : { x: round(a[0] + (side > 0 ? 2 : -size.width - 2)), y: along(a[1], b[1]) - Math.round(size.height / 2), width: size.width, height: size.height };
        if (labelClear(box, plan.id, labelObstacles)) return { id: `${plan.id}:label`, x: box.x, y: box.y, width: box.width, height: box.height };
      }
    }
    return undefined;
  };
  const elkEdges: ElkExtendedEdge[] = [];
  const allPlans: (CrossPlan | LocalPlan)[] = [...crossings, ...locals];
  for (const plan of allPlans) {
    const points = mustGet(pointsById, plan.id, `diagram ${spec.id}: narrow stack lost route points`);
    const first = mustAt(points, 0, `diagram ${spec.id}: narrow stack lost route start`);
    const last = mustLast(points, `diagram ${spec.id}: narrow stack lost route end`);
    const label = labelOf2(plan, points);
    elkEdges.push({ id: plan.id, sources: [plan.edge.from], targets: [plan.edge.to], sections: [{ id: `${plan.id}:section`, startPoint: { x: first[0], y: first[1] }, endPoint: { x: last[0], y: last[1] }, bendPoints: points.slice(1, -1).map(([x, y]) => ({ x, y })) }], ...(label ? { labels: [label] } : {}) });
  }
  return {
    id: '__root__',
    width: round(totalWidth),
    height: gaps.totalHeight,
    children: children.map((child, index) => ({ id: child.id, x: x0, y: childYOf(index), width: child.width, height: child.height })),
    edges: elkEdges,
  };
}

async function layoutScope(
  spec: DiagramSpec,
  plans: ScopePlans,
  scope: ScopeId,
  aspect?: number,
  narrowRoot = false,
  stripRootLabels = false,
): Promise<ScopeLayout> {
  const groupSpecs = new Map((spec.groups ?? []).map((group) => [group.id, group]));
  const directNodes = spec.nodes.filter((node) => (node.parent ?? null) === scope);
  const directGroups = (spec.groups ?? []).filter((group) => (group.parent ?? null) === scope);
  const childLayouts = new Map<string, ScopeLayout>();
  for (const group of directGroups) childLayouts.set(group.id, await layoutScope(spec, plans, group.id));

  const ownDemands = scope === null ? [] : plans.boundary.get(scope) ?? [];
  const direction = scopeDirection(spec, scope);
  const childElk: ElkNode[] = [];
  for (const node of directNodes) {
    const box = nodeBox(spec, node);
    childElk.push({ id: node.id, width: box.width, height: box.height });
  }
  for (const group of directGroups) {
    const layout = childLayouts.get(group.id);
    if (!layout) throw new Error(`diagram ${spec.id}: missing layout for group "${group.id}"`);
    const ports: ElkPort[] = layout.ports.map((port) => ({
      id: port.id,
      width: 0,
      height: 0,
      x: port.x,
      y: port.y,
      layoutOptions: { 'elk.port.side': elkSide(port.side) },
    }));
    childElk.push({
      id: group.id,
      width: layout.width,
      height: layout.height,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      ...(ports.length ? { ports } : {}),
    });
  }

  const selfLoop = spec.edges.some((edge) => edge.from === edge.to
    && (spec.nodes.find((node) => node.id === edge.from)?.parent ?? null) === scope)
    || singleChildRepeat(spec, scope) !== undefined;
  const loopReserve = selfLoop ? DIAGRAM.loop.offset + DIAGRAM.connector.clearance : 0;
  const baseOptions = scope === null
    ? rootScopeOptions(spec, direction, aspect)
    : groupScopeOptions(groupSpecs.get(scope) ?? { id: scope }, direction, loopReserve);
  /* Boundary edges are not ELK routes: the outer layout owns the tie between
     band ports, and the inner leg docks on the same band side. */
  const buildEdges = (): ElkExtendedEdge[] => {
    const edges: ElkExtendedEdge[] = [];
    const withLabels = !(scope === null && stripRootLabels);
    for (const plan of plansAt(plans.locals, scope)) {
      if (plan.edge.from === plan.edge.to) continue;
      const labels = withLabels ? elkEdgeLabels(plan.edge, plan.id) : undefined;
      edges.push({
        id: plan.id,
        sources: [plan.edge.from],
        targets: [plan.edge.to],
        ...(labels === undefined ? {} : { labels }),
      });
    }
    for (const plan of plansAt(plans.crossing, scope)) {
      const labels = withLabels ? elkEdgeLabels(plan.edge, plan.id) : undefined;
      edges.push({
        id: plan.id,
        sources: [plan.sourcePort?.id ?? plan.sourceDirect ?? plan.edge.from],
        targets: [plan.targetPort?.id ?? plan.targetDirect ?? plan.edge.to],
        ...(labels === undefined ? {} : { labels }),
      });
    }
    return edges;
  };
  const runScope = async (
    ports: ElkPort[],
    fixed: boolean,
    size?: { width: number; height: number },
  ): Promise<ElkNode> => {
    const options = fixed ? { ...baseOptions, 'elk.portConstraints': 'FIXED_POS' } : baseOptions;
    const scopeNode: ElkNode = scope === null
      ? {
          id: '__root__',
          layoutOptions: options,
          children: childElk,
          edges: buildEdges(),
        }
      : {
          id: scope,
          ...(size === undefined ? {} : { width: size.width, height: size.height }),
          layoutOptions: options,
          children: childElk,
          edges: buildEdges(),
          ...(ports.length ? { ports } : {}),
        };
    const graph: ElkNode = scope === null
      ? scopeNode
      : {
          id: '__wrapper__',
          layoutOptions: wrapperOptions(direction),
          children: [scopeNode],
        };
    const result = await runElkLayout(spec, graph);
    const inner = scope === null ? result : result.children?.[0];
    if (!inner) throw new Error(`diagram ${spec.id}: ELK did not lay out scope "${scope ?? 'root'}"`);
    return inner;
  };
  const portPitch = DIAGRAM.connector.marker + 2 * DIAGRAM.connector.clearance;
  const sizedPorts = (width: number, height: number, measuredChildren: readonly ElkNode[]): ElkPort[] => {
    const group = scope === null ? undefined : groupSpecs.get(scope);
    const title = group === undefined ? 0 : groupTitleReserve(group);
    const meta = group === undefined ? 0 : groupMetaReserve(group);
    const childById = new Map(measuredChildren.map((child) => [child.id, child]));
    const sideDemands = new Map<PortSide, PortDemand[]>();
    for (const demand of ownDemands) {
      const list = sideDemands.get(demand.side) ?? [];
      list.push(demand);
      sideDemands.set(demand.side, list);
    }
    const placed = new Map<string, { x: number; y: number }>();
    for (const [side, demands] of sideDemands) {
      const vertical = side === 'left' || side === 'right';
      const length = vertical ? height : width;
      const lowInset = vertical ? title + DIAGRAM.connector.clearance : DIAGRAM.group.pad;
      const highInset = vertical ? meta + DIAGRAM.connector.clearance : DIAGRAM.group.pad;
      const low = lowInset;
      const high = length - highInset;
      const span = (demands.length - 1) * portPitch;
      if (span > high - low) throw new Error(`diagram ${spec.id}: group "${scope ?? '?'}" has no room for ${demands.length} ports`);
      /* Anchor each port to the inner tile's centre along the side, then spread
         collisions by one port slot while staying inside the chrome insets. */
      const wanted = demands.map((demand, order) => {
        const child = childById.get(demand.innerNode);
        const coordinate = child === undefined
          ? length / 2
          : vertical ? (child.y ?? 0) + (child.height ?? 0) / 2 : (child.x ?? 0) + (child.width ?? 0) / 2;
        return { demand, order, coordinate: Math.min(Math.max(coordinate, low), high) };
      }).sort((a, b) => a.coordinate - b.coordinate || a.order - b.order);
      for (let index = 1; index < wanted.length; index += 1) {
        const previous = wanted[index - 1];
        const current = wanted[index];
        if (previous && current) current.coordinate = Math.max(current.coordinate, previous.coordinate + portPitch);
      }
      const last = wanted.at(-1);
      if (last && last.coordinate > high) {
        last.coordinate = high;
        for (let index = wanted.length - 2; index >= 0; index -= 1) {
          const current = wanted[index];
          const next = wanted[index + 1];
          if (current && next) current.coordinate = Math.min(current.coordinate, next.coordinate - portPitch);
        }
      }
      wanted.forEach(({ demand, coordinate }) => {
        const slot = round(coordinate);
        if (side === 'left') placed.set(demand.id, { x: 0, y: slot });
        else if (side === 'right') placed.set(demand.id, { x: width, y: slot });
        else if (side === 'top') placed.set(demand.id, { x: slot, y: 0 });
        else placed.set(demand.id, { x: slot, y: height });
      });
    }
    return ownDemands.map((port) => {
      const point = placed.get(port.id) ?? { x: 0, y: 0 };
      return {
        id: port.id,
        width: 0,
        height: 0,
        x: point.x,
        y: point.y,
        layoutOptions: { 'elk.port.side': elkSide(port.side) },
      };
    });
  };
  let container: ElkNode;
  if (scope === null && narrowRoot) {
    container = stackRootContainer(spec, plans, directGroups, directNodes, childLayouts);
  } else if (ownDemands.length > 0) {
    const measured = await runScope([], false);
    const fixedPorts = sizedPorts(measured.width ?? 0, measured.height ?? 0, measured.children ?? []);
    /* Freeze the measured frame so fixed ports stay on the band outline. */
    container = await runScope(fixedPorts, true, { width: measured.width ?? 0, height: measured.height ?? 0 });
  } else {
    container = await runScope([], false);
  }

  const resultChild = new Map((container.children ?? []).map((child) => [child.id, child]));
  const resultEdges = new Map((container.edges ?? []).map((edge) => [edge.id, edge]));
  const nodes: DiagramNode[] = [];
  const groups: DiagramGroup[] = [];
  const routes = new Map<string, LevelRoute>();
  const labels = new Map<string, DiagramRect>();
  const partialsByEdge = new Map<string, { points: [number, number][]; part: 'source-inner' | 'target-inner' }[]>();

  for (const source of directNodes) {
    const placed = resultChild.get(source.id);
    if (!placed) throw new Error(`diagram ${spec.id}: node "${source.id}" is missing from layout`);
    nodes.push(diagramNodeOf(spec, source, {
      x: placed.x ?? 0,
      y: placed.y ?? 0,
      width: placed.width ?? 0,
      height: placed.height ?? 0,
    }));
  }
  for (const source of directGroups) {
    const placed = resultChild.get(source.id);
    const child = childLayouts.get(source.id);
    if (!placed || !child) throw new Error(`diagram ${spec.id}: group "${source.id}" is missing from layout`);
    const dx = round(placed.x ?? 0);
    const dy = round(placed.y ?? 0);
    groups.push(diagramGroupOf(spec, source, {
      x: dx,
      y: dy,
      width: placed.width ?? child.width,
      height: placed.height ?? child.height,
    }));
    for (const nested of child.groups) {
      groups.push({ ...nested, x: round(nested.x + dx), y: round(nested.y + dy) });
    }
    for (const node of child.nodes) {
      nodes.push({ ...node, x: round(node.x + dx), y: round(node.y + dy) });
    }
    for (const [id, route] of child.routes) {
      const shifted = offsetPoints(route.points, dx, dy);
      if (route.complete) {
        routes.set(id, { points: shifted, complete: true });
      } else if (route.part) {
        const list = partialsByEdge.get(id) ?? [];
        list.push({ points: shifted, part: route.part });
        partialsByEdge.set(id, list);
      }
    }
    for (const [id, box] of child.labels) {
      labels.set(id, { ...box, x: round(box.x + dx), y: round(box.y + dy) });
    }
  }

  for (const plan of plansAt(plans.locals, scope)) {
    if (plan.edge.from === plan.edge.to) {
      const placed = resultChild.get(plan.edge.from);
      if (!placed) throw new Error(`diagram ${spec.id}: self loop node "${plan.edge.from}" is missing`);
      routes.set(plan.id, {
        points: selfLoopPoints({
          x: placed.x ?? 0,
          y: placed.y ?? 0,
          width: placed.width ?? 0,
          height: placed.height ?? 0,
        }),
        complete: true,
      });
      continue;
    }
    const edge = resultEdges.get(plan.id);
    const points = edgePoints(edge?.sections).map(([x, y]) => [round(x), round(y)] as [number, number]);
    if (points.length < 2) throw new Error(`diagram ${spec.id}: edge "${plan.id}" has no route`);
    routes.set(plan.id, { points, complete: true });
    const label = labelBoxOf(edge);
    if (label) labels.set(plan.id, label);
  }
  for (const plan of plansAt(plans.crossing, scope)) {
    const edge = resultEdges.get(plan.id);
    const parentPoints = edgePoints(edge?.sections).map(([x, y]) => [round(x), round(y)] as [number, number]);
    if (parentPoints.length < 2) throw new Error(`diagram ${spec.id}: edge "${plan.id}" has no route`);
    const sourcePartial = plan.sourcePort
      ? partialsByEdge.get(plan.id)?.find((entry) => entry.part === 'source-inner')?.points
      : undefined;
    const targetPartial = plan.targetPort
      ? partialsByEdge.get(plan.id)?.find((entry) => entry.part === 'target-inner')?.points
      : undefined;
    if (plan.sourcePort && !sourcePartial) throw new Error(`diagram ${spec.id}: edge "${plan.id}" has no source port route`);
    if (plan.targetPort && !targetPartial) throw new Error(`diagram ${spec.id}: edge "${plan.id}" has no target port route`);
    const points = simplifyPath([
      ...(sourcePartial ?? []),
      ...parentPoints,
      ...(targetPartial ?? []),
    ]);
    routes.set(plan.id, { points, complete: true });
    const label = labelBoxOf(edge);
    if (label) labels.set(plan.id, label);
  }

  /* A boundary leg runs from the tile side to the band port on that same side.
     When the port aligns with the tile span this is one straight dock; chrome
     insets keep the fallback channel out of the title and meta strips. */
  const boundaryLeg = (node: DiagramNode, port: PortGeometry): [number, number][] => {
    const cx = round(node.x + node.width / 2);
    const cy = round(node.y + node.height / 2);
    if (port.side === 'left' || port.side === 'right') {
      const edgeX = port.side === 'left' ? node.x : node.x + node.width;
      if (port.y >= node.y && port.y <= node.y + node.height) return [[edgeX, port.y], [port.x, port.y]];
      const channel = round((edgeX + port.x) / 2);
      return [[edgeX, cy], [channel, cy], [channel, port.y], [port.x, port.y]];
    }
    const edgeY = port.side === 'top' ? node.y : node.y + node.height;
    if (port.x >= node.x && port.x <= node.x + node.width) return [[port.x, edgeY], [port.x, port.y]];
    const channel = round((edgeY + port.y) / 2);
    return [[cx, edgeY], [cx, channel], [port.x, channel], [port.x, port.y]];
  };
  const ports: PortGeometry[] = [];
  const containerPorts = new Map((container.ports ?? []).map((port) => [port.id, port]));
  for (const demand of ownDemands) {
    const placed = containerPorts.get(demand.id);
    if (!placed) throw new Error(`diagram ${spec.id}: boundary port "${demand.id}" is missing`);
    const port: PortGeometry = {
      ...demand,
      x: round(placed.x ?? 0),
      y: round(placed.y ?? 0),
      width: round(placed.width ?? 0),
      height: round(placed.height ?? 0),
    };
    ports.push(port);
    const node = nodes.find((entry) => entry.id === demand.innerNode);
    if (!node) throw new Error(`diagram ${spec.id}: boundary node "${demand.innerNode}" is missing`);
    const leg = boundaryLeg(node, port);
    const points = simplifyPath(demand.end === 'source' ? leg : [...leg].reverse());
    routes.set(demand.edgeId, {
      points,
      complete: false,
      part: demand.end === 'source' ? 'source-inner' : 'target-inner',
    });
  }

  return {
    width: round(container.width ?? 0),
    height: round(container.height ?? 0),
    nodes,
    groups,
    routes,
    labels,
    ports,
  };
}

const orthogonalize = (points: [number, number][]): [number, number][] => {
  const out: [number, number][] = [];
  for (const point of points) {
    const last = out.at(-1);
    if (last && last[0] !== point[0] && last[1] !== point[1]) out.push([last[0], point[1]]);
    if (!last || last[0] !== point[0] || last[1] !== point[1]) out.push(point);
  }
  return simplifyPath(out);
};

const isControlShape = (shape: DiagramNodeShape | undefined): boolean =>
  shape === 'fork' || shape === 'join';

const nodeCenter = (node: DiagramNode): [number, number] => [
  round(node.x + node.width / 2),
  round(node.y + node.height / 2),
];

const directionOfNode = (spec: DiagramSpec, node: DiagramNode): DiagramDirection => {
  if (node.parent === undefined) return spec.direction ?? 'RIGHT';
  return (spec.groups ?? []).find((group) => group.id === node.parent)?.direction ?? 'DOWN';
};

const branchDock = (
  node: DiagramNode,
  spineFlow: number,
  horizontal: boolean,
): [number, number] => {
  const center = nodeCenter(node);
  return boundaryOf(node, horizontal ? [spineFlow, center[1]] : [center[0], spineFlow]);
};

type RawEdgeRoute = { id: string; edge: DiagramEdgeSpec; points: [number, number][] };
type ControlEdgeIndex = {
  incoming: Map<string, RawEdgeRoute[]>;
  outgoing: Map<string, RawEdgeRoute[]>;
};

type JunctionGeometry = {
  points: Map<string, [number, number][]>;
  spines: Map<string, [number, number][]>;
};

const appendRoute = (map: Map<string, RawEdgeRoute[]>, id: string, route: RawEdgeRoute): void => {
  const list = map.get(id) ?? [];
  list.push(route);
  map.set(id, list);
};

function indexControlEdges(
  nodeById: Map<string, DiagramNode>,
  rawRoutes: readonly RawEdgeRoute[],
): ControlEdgeIndex {
  const incoming = new Map<string, RawEdgeRoute[]>();
  const outgoing = new Map<string, RawEdgeRoute[]>();
  for (const route of rawRoutes) {
    const source = nodeById.get(route.edge.from);
    const target = nodeById.get(route.edge.to);
    if (isControlShape(source?.shape)) appendRoute(outgoing, route.edge.from, route);
    if (isControlShape(target?.shape)) appendRoute(incoming, route.edge.to, route);
  }
  return { incoming, outgoing };
}

const junctionBranches = (node: DiagramNode, index: ControlEdgeIndex): RawEdgeRoute[] =>
  node.shape === 'fork' ? index.outgoing.get(node.id) ?? [] : index.incoming.get(node.id) ?? [];

function routeBranches(
  spec: DiagramSpec,
  node: DiagramNode,
  branches: readonly RawEdgeRoute[],
  nodeById: Map<string, DiagramNode>,
  horizontal: boolean,
  spineFlow: number,
  points: Map<string, [number, number][]>,
): [number, number][] {
  return branches.map((route) => {
    const otherId = node.shape === 'fork' ? route.edge.to : route.edge.from;
    const other = nodeById.get(otherId);
    if (!other || isControlShape(other.shape)) {
      throw new Error(`diagram ${spec.id}: control node "${node.id}" must join real tiles`);
    }
    const dock = branchDock(other, spineFlow, horizontal);
    points.set(route.id, junctionLeg(dock, spineFlow, horizontal, node.shape === 'join'));
    return dock;
  });
}

function routeTrunk(
  node: DiagramNode,
  index: ControlEdgeIndex,
  nodeById: Map<string, DiagramNode>,
  points: Map<string, [number, number][]>,
): void {
  const trunk = node.shape === 'fork'
    ? index.incoming.get(node.id)?.[0]
    : index.outgoing.get(node.id)?.[0];
  if (!trunk) return;
  const raw = orthogonalize(trunk.points);
  if (node.shape === 'fork') {
    const source = nodeById.get(trunk.edge.from);
    points.set(trunk.id, dockRoute(raw, source, undefined));
    return;
  }
  const target = nodeById.get(trunk.edge.to);
  points.set(trunk.id, dockRoute(raw, undefined, target));
}

function deriveJunction(
  spec: DiagramSpec,
  node: DiagramNode,
  nodeById: Map<string, DiagramNode>,
  index: ControlEdgeIndex,
  geometry: JunctionGeometry,
): void {
  const branches = junctionBranches(node, index);
  if (branches.length === 0) return;
  const horizontal = horizontalFlow(directionOfNode(spec, node));
  const center = nodeCenter(node);
  const spineFlow = horizontal ? center[0] : center[1];
  const docks = routeBranches(spec, node, branches, nodeById, horizontal, spineFlow, geometry.points);
  const spine = junctionSpine(center, docks, horizontal);
  if (spine.length >= 2) geometry.spines.set(node.id, spine);
  routeTrunk(node, index, nodeById, geometry.points);
}

function deriveJunctionGeometry(
  spec: DiagramSpec,
  nodes: readonly DiagramNode[],
  rawRoutes: readonly RawEdgeRoute[],
): JunctionGeometry {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const index = indexControlEdges(nodeById, rawRoutes);
  const geometry: JunctionGeometry = { points: new Map(), spines: new Map() };
  for (const node of nodes) {
    if (isControlShape(node.shape)) deriveJunction(spec, node, nodeById, index, geometry);
  }
  return geometry;
}

const spineWiresOf = (spines: ReadonlyMap<string, [number, number][]>): {
  id: string;
  points: [number, number][];
  arrow: DiagramArrow;
}[] => [...spines].map(([id, points]) => ({
  id: `${id}-spine`,
  points,
  arrow: 'none',
}));

export async function layoutDiagram(spec: DiagramSpec, layout: ReadingLayout = 'straight', aspect?: number): Promise<DiagramGeometry> {
  validateSpec(spec);
  const plans = buildScopePlans(spec, layout === 'folded' ? spec.direction ?? 'RIGHT' : undefined);
  const wrapAspect = layout === 'wrapped'
    ? aspect ?? DIAGRAM.reading.wrapAspects[0]
    : layout === 'folded' ? aspect ?? DIAGRAM.reading.foldAspects[0] : undefined;
  const root = await layoutScope(spec, plans, null, wrapAspect, layout === 'narrow', layout === 'folded' || layout === 'wrapped');
  const nodes = [...root.nodes].sort((a, b) => {
    const order = new Map(spec.nodes.map((node, index) => [node.id, index]));
    return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  });
  const groups = [...root.groups].sort((a, b) => {
    const order = new Map((spec.groups ?? []).map((group, index) => [group.id, index]));
    return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  });
  const nodeBoxes = new Map(nodes.map((node) => [node.id, node]));
  const rawRoutes: RawEdgeRoute[] = spec.edges.flatMap((edge, index) => {
    if (edge.layoutOnly) return [];
    const id = edge.id ?? `edge-${index}`;
    const route = root.routes.get(id);
    if (!route?.complete) throw new Error(`diagram ${spec.id}: edge "${id}" has no complete route`);
    return [{ id, edge, points: orthogonalize(route.points) }];
  });
  const junctions = deriveJunctionGeometry(spec, nodes, rawRoutes);
  const outEdges: DiagramEdge[] = rawRoutes.map(({ id, edge, points: raw }) => {
    const source = nodeBoxes.get(edge.from);
    const target = nodeBoxes.get(edge.to);
    const points = junctions.points.get(id) ?? dockRoute(raw, source, target);
    const labelBox = root.labels.get(id);
    return {
      id,
      from: edge.from,
      to: edge.to,
      arrow: isControlShape(target?.shape) ? 'none' : edge.arrow ?? 'end',
      channel: edge.channel ?? 'solid',
      tone: edge.tone ?? 'neutral',
      points,
      ...(edge.label === undefined ? {} : { label: edge.label }),
      ...(labelBox === undefined ? {} : { labelBox }),
    };
  });
  const derivedLoops: DiagramEdge[] = (spec.groups ?? []).flatMap((group) => {
    const child = singleChildRepeat(spec, group.id);
    const box = child === undefined ? undefined : nodeBoxes.get(child.id);
    if (child === undefined || box === undefined) return [];
    return [{
      id: `${group.id}-repeat`,
      from: child.id,
      to: child.id,
      arrow: 'end' as const,
      channel: 'dashed' as const,
      tone: 'neutral' as const,
      loop: true,
      points: selfLoopPoints(box),
    }];
  });
  outEdges.push(...derivedLoops);
  const spineWires = spineWiresOf(junctions.spines);
  const wires = [...outEdges, ...spineWires];
  const stops = stopGeometry(spec, nodes).filter((stop) => !crossesCaption(stop, wires));
  assertNoOverlap(spec, wires);
  assertRoutesClearBands(spec, wires, groups);
  const bounds = { width: root.width, height: root.height };
  for (const stop of stops) {
    bounds.width = Math.max(bounds.width, round(stop.x + stop.width + DIAGRAM.root.pad));
    bounds.height = Math.max(bounds.height, round(stop.y + stop.height + DIAGRAM.root.pad));
  }
  placeMissingEdgeLabels(spec.id, outEdges, nodes, groups, stops, wires, bounds);
  assertLabelsClear(spec, outEdges, wires, nodes, groups, stops, bounds);
  const geometryNodes = nodes.map((node) => {
    const spine = junctions.spines.get(node.id);
    return spine === undefined ? node : { ...node, spine };
  });
  const legend = legendOf(spec);
  return {
    id: spec.id,
    kind: spec.kind,
    direction: spec.direction ?? 'RIGHT',
    bounds,
    groups,
    nodes: geometryNodes,
    edges: outEdges,
    stops,
    text: {
      alt: spec.alt,
      ...(spec.caption !== undefined ? { caption: spec.caption } : {}),
      ...(legend.length ? { legend } : {}),
      structure: structureOf(spec),
    },
  };
}

type ReadingCandidate = { geometry: DiagramGeometry; authored: boolean; narrow?: boolean; folded?: boolean };

/* Semantic equality guards every reading: a transform may move boxes, never
   drop a node, edge, key entry, or spoken line. */
function contentKey(geometry: DiagramGeometry, abbreviate = false): string {
  return JSON.stringify({
    groups: geometry.groups.map((group) => [
      group.id, group.parent, group.title, group.meta, group.dashed, group.size, group.repeat ?? null,
    ]),
    nodes: geometry.nodes.map((node) => [
      node.id, node.parent, node.title, node.meta, node.items, node.icon,
      node.href, node.stop, node.role, node.shape, node.size, node.repeat ?? null,
    ]),
    edges: geometry.edges.map((edge) => [
      edge.id, edge.from, edge.to, edge.arrow, edge.channel, edge.tone, abbreviate ? shortLabel(edge.label) : edge.label,
    ]),
    text: geometry.text,
  });
}

function geometryKey(geometry: DiagramGeometry): string {
  return JSON.stringify({
    bounds: geometry.bounds,
    groups: geometry.groups.map((group) => [group.id, group.x, group.y, group.width, group.height]),
    nodes: geometry.nodes.map((node) => [node.id, node.x, node.y, node.width, node.height, node.spine ?? null]),
    edges: geometry.edges.map((edge) => [edge.id, edge.points, edge.labelBox]),
    stops: geometry.stops.map((stop) => [
      stop.id, stop.of, stop.text, stop.x, stop.y, stop.width, stop.height, stop.points,
    ]),
  });
}

const readingThreshold = (geometry: DiagramGeometry): number => Number((geometry.bounds.width / 16).toFixed(6));

function preferredReading(candidate: ReadingCandidate, current: ReadingCandidate): boolean {
  const a = candidate.geometry.bounds;
  const b = current.geometry.bounds;
  if (a.height !== b.height) return a.height < b.height;
  if (candidate.authored !== current.authored) return candidate.authored;
  return a.width < b.width;
}

/* Distinct means selectable: exact geometry duplicates collapse, and two
   readings that share one CSS threshold can never both be painted, so keep one.
   A smaller height wins a threshold tie; authored wins an exact footprint tie. */
function distinctReadings(candidates: ReadingCandidate[]): DiagramGeometry[] {
  const seen = new Set<string>();
  const unique: ReadingCandidate[] = [];
  for (const candidate of candidates) {
    const key = geometryKey(candidate.geometry);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(candidate);
  }
  const byThreshold = new Map<number, ReadingCandidate>();
  for (const candidate of unique) {
    const threshold = readingThreshold(candidate.geometry);
    const current = byThreshold.get(threshold);
    if (current === undefined || preferredReading(candidate, current)) {
      byThreshold.set(threshold, candidate);
    }
  }
  return [...byThreshold.values()]
    .map((candidate) => candidate.geometry)
    .sort((a, b) => a.bounds.width - b.bounds.width || a.bounds.height - b.bounds.height);
}

/* Perpendicular readings are structural alternatives, not magnified copies.
   Keep every distinct fit class; the CSS switch paints the widest one the slot
   can hold. */
export async function layoutDrawing(spec: DiagramSpec): Promise<DiagramDrawing> {
  const candidates: ReadingCandidate[] = [];
  let narrowError: Error | undefined;
  for (const candidate of candidateSpecs(spec)) {
    if (candidate.layout === 'narrow' && candidates.some((entry) => entry.geometry.bounds.width <= DIAGRAM.reading.fitWidthU)) continue;
    try {
      candidates.push({
        geometry: await layoutDiagram(candidate.spec, candidate.layout, candidate.aspect),
        authored: candidate.authored,
        narrow: candidate.layout === 'narrow',
        folded: candidate.layout === 'folded',
      });
    } catch (error) {
      /* A failed narrow candidate is redundant only when another reading
         already fits the smallest slot; otherwise the slot law below
         fails loudly on the narrowest survivor. */
      if (candidate.layout !== 'narrow') throw error;
      narrowError = error instanceof Error ? error : new Error(String(error));
    }
  }
  const authored = candidates[0];
  if (authored === undefined) throw new Error(`diagram ${spec.id}: no layout candidate`);
  const expected = contentKey(authored.geometry);
  const expectedNarrow = contentKey(authored.geometry, true);
  for (const candidate of candidates) {
    if (contentKey(candidate.geometry) !== (candidate.narrow ? expectedNarrow : expected)) {
      throw new Error(`diagram ${spec.id}: a reading changed the drawing's content`);
    }
  }
  const distinct = distinctReadings(candidates);
  const [first, ...rest] = distinct;
  if (first === undefined) throw new Error(`diagram ${spec.id}: no distinct reading`);
  if (first.bounds.width > DIAGRAM.reading.fitWidthU) {
    throw new Error(`diagram ${spec.id}: narrowest reading ${first.bounds.width}u exceeds fit width ${DIAGRAM.reading.fitWidthU}u${narrowError ? ` (narrow candidate failed: ${narrowError.message})` : ''}`);
  }
  /* A reading wider than any slot can hold never paints; drop it. The
     narrowest always survives so the slot law above stays meaningful. */
  const readings: [DiagramGeometry, ...DiagramGeometry[]] = [first, ...rest.filter((reading) => reading.bounds.width <= DIAGRAM.reading.reachableWidthU)];
  /* A foldable chain must produce a folded reading a supported slot can paint;
     otherwise the fold silently collapses back to the portrait floor. */
  if (bandChain(spec) !== null
    && !candidates.some((candidate) => candidate.folded === true && candidate.geometry.bounds.width <= DIAGRAM.reading.reachableWidthU)) {
    throw new Error(`diagram ${spec.id}: foldable band chain has no reachable folded reading`);
  }
  return { readings };
}

const serialize = (drawing: DiagramDrawing): string => `/* Generated by @merlin/ui/diagram — do not edit. */
import type { DiagramDrawing, DiagramGeometry } from '@merlin/ui/diagram-contract';

export const readings: DiagramDrawing['readings'] = ${JSON.stringify(drawing.readings, null, 2)};

export const drawing: DiagramDrawing = { readings };

export default drawing;
`;

/* The switch paints one compiled geometry per drawing: in landscape the widest
   reading whose measure fits the drawing slot, and in portrait the narrowest
   reading centered. The slot is the drawing's own column, so an inspector rail
   cannot take width the drawing was measured against. No rule magnifies
   geometry; a wider slot picks another compiled reading or leaves composition.
   Thresholds use the slot's body em, the same type --graphics-unit is built from.
   Equality selects the wider reading because the keyline is an outline, never a
   layout border. */
const SWITCH_CONTAINER = 'diagram';
const SLOT_CONTAINER = 'diagram-slot';

function portraitSwitch(drawings: DiagramDrawing[]): string {
  if (!drawings.some((drawing) => drawing.readings.length > 1)) return '';
  return `@media (orientation: portrait) {
  [data-diagram-figure][data-diagram-multi] [data-component="Diagram"]:not([data-diagram-reading="0"]) { --art-frame-display: none; }
  [data-diagram-figure][data-diagram-multi] [data-component="Diagram"][data-diagram-reading="0"] { --art-frame-display: initial; --diagram-column: 100%; --diagram-copy-inset: 0px; }
}`;
}

function readingSelector(id: string, index: number): string {
  return `[data-diagram-figure="${id}"] [data-component="Diagram"][data-diagram-reading="${index}"]`;
}

function readingVisibility(id: string, selected: number, total: number): string {
  const hidden = Array.from({ length: total }, (_, index) => index)
    .filter((index) => index !== selected)
    .map((index) => readingSelector(id, index));
  const show = `${readingSelector(id, selected)} { --art-frame-display: initial; }`;
  return hidden.length > 0
    ? `${hidden.join(',\n  ')} { --art-frame-display: none; }\n  ${show}`
    : show;
}

function readingBlock(id: string, geometry: DiagramGeometry, index: number, total: number): string {
  const threshold = readingThreshold(geometry);
  return `@container ${SLOT_CONTAINER} (min-width: ${threshold}em) {
  ${readingVisibility(id, index, total)}
  [data-diagram-figure="${id}"] [data-component="Diagram"][data-diagram-reading="${index}"] { --diagram-column: min(100%, calc(${geometry.bounds.width} * var(--graphics-unit))); --diagram-copy-inset: var(--diagram-band-inset); }
}`;
}

/* The inspector pair opens when the widest compiled measure plus the rail
   floor fit in the figure container. Geometry gives the drawing em; the rail
   floor is the layout token. The pair is capped to drawing + rail and centred,
   so extra figure width never widens the rail or stretches the drawing. */
const pairReading = (drawing: DiagramDrawing): DiagramGeometry => {
  const reading = drawing.readings[Math.min(1, drawing.readings.length - 1)];
  if (reading === undefined) throw new Error('diagram: a drawing has no reading');
  return reading;
};

const pairAtGeometry = (geometry: DiagramGeometry): number =>
  round(Math.max(readingThreshold(geometry) + RAIL_MIN_EM, 2 * RAIL_MIN_EM));

const pairAtFor = (drawing: DiagramDrawing): number => pairAtGeometry(pairReading(drawing));

function inspectorRule(id: string, drawing: DiagramDrawing): string {
  const widest = drawing.readings[drawing.readings.length - 1];
  if (widest === undefined) return '';
  const inspectorAt = pairAtFor(drawing);
  return `@container ${SWITCH_CONTAINER} (min-width: ${inspectorAt}em) {
  [data-diagram-figure="${id}"][data-has-inspector] [data-diagram-body] {
    --diagram-drawing-measure: calc(${widest.bounds.width} * var(--graphics-unit));
    --diagram-rail-cap: min(var(--measure-reading), var(--diagram-drawing-measure));
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(var(--layout-rail-min), 1fr);
    inline-size: min(100%, calc(var(--diagram-drawing-measure) * 1.5), calc(var(--diagram-rail-cap) * 3));
    margin-inline: auto;
    column-gap: 0;
    align-items: start;
  }
  [data-diagram-figure="${id}"][data-has-inspector] [data-diagram-body] > [data-diagram-slot] {
    grid-column: 1;
    grid-row: 1;
    min-inline-size: 0;
  }
  [data-diagram-figure="${id}"][data-has-inspector] [data-diagram-body] > [data-diagram-rail] {
    grid-column: 2;
    grid-row: 1;
    align-self: stretch;
    min-inline-size: 0;
    border-inline-start: var(--border-width) solid var(--border-muted);
  }
  [data-diagram-figure="${id}"][data-has-inspector]:not([data-inspector-align="bands"]) [data-diagram-body] > [data-diagram-rail] > [data-diagram-inspector] {
    position: sticky;
    inset-block-start: calc(var(--chrome-h, var(--space-stack-xs)) + var(--space-stack-md));
  }
}`;
}

/* Band-aligned inspector: each note top starts on its band top. A row's
   minimum is the distance to the next band top, so a note that outgrows its
   band pushes the next note down instead of overlapping it. Offsets are the
   compiled geometry times --graphics-unit, never a page value. */
function stackedAlignRule(
  id: string,
  groups: readonly DiagramGroup[],
  orientation: 'landscape' | 'portrait',
  threshold: number,
): string {
  const first = groups[0];
  if (first === undefined) return '';
  const rows = groups.slice(1).map((group, index) => {
    const previous = groups[index];
    if (previous === undefined) return '';
    return `minmax(calc(${String(round(group.y - previous.y))} * var(--graphics-unit)), auto)`;
  });
  rows.push('auto');
  const scope = `[data-diagram-figure="${id}"][data-has-inspector][data-inspector-align="bands"]`;
  const notes = groups
    .map((group, index) => `    ${scope} [data-diagram-inspector-note="${group.id}"] { grid-row: ${String(index + 1)}; }`)
    .join('\n');
  return `@media (orientation: ${orientation}) {
  @container ${SWITCH_CONTAINER} (min-width: ${String(threshold)}em) {
    ${scope} [data-diagram-inspector] {
      display: grid;
      padding-block-start: calc(${String(first.y)} * var(--graphics-unit));
      grid-template-rows: ${rows.join(' ')};
    }
${notes}
  }
}`;
}

/* Portrait always paints reading 0; landscape paints a reading only when the
   rail plus the reading's own measure fit beside it. Only a stacked reading
   can pair bands with notes by top edge. */
function stackedAlignRules(id: string, drawing: DiagramDrawing): string[] {
  const base = pairAtFor(drawing);
  return drawing.readings.flatMap((geometry, index) => {
    const groups = stackedGroups(geometry);
    if (groups === null) return [];
    const threshold = index === 0 ? base : Math.max(base, pairAtGeometry(geometry));
    return [stackedAlignRule(id, groups, index === 0 ? 'portrait' : 'landscape', threshold)];
  });
}

function drawingCss(drawing: DiagramDrawing): string {
  const id = drawing.readings[0].id;
  if (drawing.readings.length === 1) return inspectorRule(id, drawing);
  const total = drawing.readings.length;
  const base = `[data-diagram-figure="${id}"] { --diagram-column: 100%; --diagram-copy-inset: 0px; }
[data-diagram-figure="${id}"] [data-component="Diagram"]:not([data-diagram-reading="0"]) { --art-frame-display: none; }`;
  const blocks = drawing.readings
    .slice(1)
    .map((geometry, offset) => readingBlock(id, geometry, offset + 1, total));
  return [base, ...blocks, inspectorRule(id, drawing), ...stackedAlignRules(id, drawing)].filter(Boolean).join('\n\n');
}

const serializeSwitch = (drawings: DiagramDrawing[]): string =>
  `/* Generated by @merlin/ui/diagram — do not edit. */\n${[portraitSwitch(drawings), ...drawings.map(drawingCss)].filter(Boolean).join('\n\n')}\n`;

const paths = ({ root = ROOT, specDir, outDir }: DiagramOptions): {
  root: string;
  specDir: string;
  outDir: string;
} => ({
  root,
  specDir: join(root, specDir),
  outDir,
});

export async function buildDiagramArtifacts(options: DiagramOptions): Promise<{
  files: Map<string, string>;
  ids: string[];
}> {
  const { specDir, outDir } = paths(options);
  if (!existsSync(specDir)) return { files: new Map(), ids: [] };
  const names = readdirSync(specDir).filter((name) => name.endsWith('.ts')).sort();
  const files = new Map<string, string>();
  const ids: string[] = [];
  const drawings: DiagramDrawing[] = [];
  const entries: { id: string; index: number }[] = [];
  for (const name of names) {
    const file = join(specDir, name);
    const expected = basename(name, '.ts');
    const loaded = (await import(pathToFileURL(file).href)) as { default?: unknown };
    const spec = loaded.default;
    validateSpec(spec);
    if (spec.id !== expected) {
      throw new Error(`diagram ${expected}: the spec id must match its file name ("${spec.id}")`);
    }
    if (ids.includes(spec.id)) throw new Error(`diagram ${spec.id}: the id is used twice`);
    ids.push(spec.id);
    entries.push({ id: spec.id, index: entries.length });
    const drawing = await layoutDrawing(spec);
    drawings.push(drawing);
    files.set(`${outDir}/${spec.id}.ts`, serialize(drawing));
  }
  files.set(`${outDir}/registry.ts`, serializeRegistry(entries));
  files.set(`${outDir}/diagrams.css`, serializeSwitch(drawings));
  return { files, ids };
}

function serializeRegistry(entries: readonly { id: string; index: number }[]): string {
  const imports = entries.map(({ id, index }) => `import drawing${String(index)} from './${id}';`).join('\n');
  const map = entries.map(({ id, index }) => `  '${id}': drawing${String(index)},`).join('\n');
  return `/* Generated by @merlin/ui/diagram — do not edit. */
import type { DiagramDrawing } from '@merlin/ui/diagram-contract';
${imports}

export const DIAGRAMS: Readonly<Record<string, DiagramDrawing>> = {
${map}
};
`;
}

function generatedFiles(root: string, outDir: string): string[] {
  const dir = join(root, outDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.ts') || name.endsWith('.css'))
    .map((name) => `${outDir}/${name}`);
}

export function checkDiagramArtifacts(
  files: Map<string, string>,
  { root = ROOT, outDir }: { root?: string; outDir?: string } = {},
): string[] {
  const stale: string[] = [];
  for (const [relative, body] of files) {
    const file = join(root, relative);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== body) stale.push(relative);
  }
  if (outDir !== undefined) {
    const expected = new Set([...files.keys()].map((relative) => join(root, relative)));
    for (const relative of generatedFiles(root, outDir)) {
      if (!expected.has(join(root, relative))) stale.push(relative);
    }
  }
  return stale;
}

export function pruneDiagramArtifacts(
  files: Map<string, string>,
  { root = ROOT, outDir }: { root?: string; outDir?: string } = {},
): string[] {
  if (outDir === undefined) return [];
  const expected = new Set([...files.keys()].map((relative) => join(root, relative)));
  const removed: string[] = [];
  for (const relative of generatedFiles(root, outDir)) {
    if (expected.has(join(root, relative))) continue;
    unlinkSync(join(root, relative));
    removed.push(relative);
  }
  return removed;
}

export function diagramOutputPaths(options: DiagramOptions): string[] {
  const { specDir, outDir } = paths(options);
  if (!existsSync(specDir)) return [];
  return [
    ...readdirSync(specDir)
      .filter((name) => name.endsWith('.ts'))
      .sort()
      .map((name) => `${outDir}/${basename(name, '.ts')}.ts`),
    `${outDir}/registry.ts`,
    `${outDir}/diagrams.css`,
  ];
}
