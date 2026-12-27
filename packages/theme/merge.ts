/* Override merge with provenance. Layers arrive from least to most specific:
   computed defaults, theme, user, instance. Arrays replace; a null leaf resets
   to the computed default; an unknown leaf is the validator's job, not ours.

   `null` is the reset marker, and this file owns what it means. A resolver
   reads the same marker through `splitResets`, so a layer can never state a
   reset the merge would ignore, and the merge can never apply a reset the
   validator rejected. */

/** A value with the reset marker allowed on every leaf. Arrays and objects are
 *  replaced whole, so only a scalar leaf — or a whole block — carries `null`. */
export type Resets<T> = T extends Array<unknown> ? T | null
  : T extends object ? { [K in keyof T]?: Resets<T[K]> } | null
  : T | null;

export type LayerSource = string;
export type MergeLayer<C> = { source: LayerSource; config: C };
export type LeafProvenance = { source: LayerSource; path?: string };
export type ResetProvenance = { path: string; source: LayerSource };

export type Merged<C> = {
  /** The merged config. Concrete values only: a reset resolves against the floor. */
  config: C;
  /** Per leaf path, the layer that won it. */
  provenance: Record<string, LeafProvenance>;
  /** Per reset path, the layer that asked for it. */
  resets: ResetProvenance[];
};

type Plain = Record<string, unknown>;

const isPlain = (value: unknown): value is Plain =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const clone = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(clone);
  if (isPlain(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, clone(child)]));
  }
  return value;
};

function readPath(root: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>(
    (node, key) => (isPlain(node) ? node[key] : undefined),
    root,
  );
}

function writePath(root: Plain, path: string, value: unknown): void {
  const keys = path.split('.');
  const leaf = keys.pop();
  if (leaf === undefined) return;
  const parent = keys.reduce<Plain>((node, key) => {
    const child = node[key];
    if (!isPlain(child)) {
      const created: Plain = {};
      node[key] = created;
      return created;
    }
    return child;
  }, root);
  parent[leaf] = value;
}

function deletePath(root: Plain, path: string): void {
  const keys = path.split('.');
  const leaf = keys.pop();
  if (leaf === undefined) return;
  if (keys.length === 0) {
    Reflect.deleteProperty(root, leaf);
    return;
  }
  const parent = readPath(root, keys.join('.'));
  if (isPlain(parent)) Reflect.deleteProperty(parent, leaf);
}

/* A reset replaces a whole subtree, so every leaf below it changes owner. The
   entries inherited from the layer above would name a source the value no
   longer reads. */
function dropSubtree(provenance: Record<string, LeafProvenance>, path: string): void {
  for (const key of Object.keys(provenance)) {
    if (key === path || key.startsWith(`${path}.`)) Reflect.deleteProperty(provenance, key);
  }
}

function seedSubtree(
  provenance: Record<string, LeafProvenance>,
  value: unknown,
  source: LayerSource,
  path: string,
): void {
  for (const [leaf] of leaves(value)) {
    const next = leaf ? `${path}.${leaf}` : path;
    provenance[next] = { source, path: next };
  }
}

function applyLayer(
  target: Plain,
  defaults: Plain,
  source: LayerSource,
  layer: Plain,
  provenance: Record<string, LeafProvenance>,
  resets: ResetProvenance[],
  path: string,
): void {
  for (const [key, value] of Object.entries(layer)) {
    const next = path ? `${path}.${key}` : key;
    if (value === null || value === undefined) {
      const fallback = readPath(defaults, next);
      dropSubtree(provenance, next);
      /* The floor has nothing here, so the reset un-states the leaf: no value,
         no provenance for a path the resolved config does not carry. */
      if (fallback === undefined) deletePath(target, next);
      else {
        writePath(target, next, clone(fallback));
        seedSubtree(provenance, fallback, 'computed', next);
      }
      resets.push({ path: next, source });
      continue;
    }
    if (isPlain(value)) {
      if (!isPlain(readPath(target, next))) {
        /* The shape changed under this path: a leaf becomes a subtree or the
           reverse, so provenance from the old shape would name a value the
           resolved config no longer carries. */
        dropSubtree(provenance, next);
        writePath(target, next, {});
      }
      applyLayer(target, defaults, source, value, provenance, resets, next);
      continue;
    }
    dropSubtree(provenance, next);
    writePath(target, next, clone(value));
    provenance[next] = { source, path: next };
  }
}

function leaves(value: unknown, prefix = ''): Array<[string, unknown]> {
  if (!isPlain(value)) return [[prefix, value]];
  return Object.entries(value).flatMap(([key, child]) =>
    leaves(child, prefix ? `${prefix}.${key}` : key),
  );
}

/* `layers` is [{ source, config }]. The first layer is the computed floor;
   every later layer is a partial override. `resets` lists the leaves a layer
   cleared, with the layer that cleared them, so a reader can tell "the theme
   never stated this" from "the reader unpinned it". */
export function mergeLayers<C>(layers: MergeLayer<C>[]): Merged<C> {
  const defined = layers.filter((layer): layer is MergeLayer<C> => isPlain(layer.config));
  const floor = defined[0];
  const defaults = isPlain(clone(floor?.config)) ? clone(floor?.config) as Plain : {};
  const resolved = clone(defaults) as Plain;
  const provenance = Object.fromEntries(
    leaves(defaults).map(([path]) => [path, { source: floor?.source ?? 'computed', path }]),
  );
  const resets: ResetProvenance[] = [];
  for (const layer of defined.slice(1)) {
    if (isPlain(layer.config)) {
      applyLayer(resolved, defaults, layer.source, layer.config, provenance, resets, '');
    }
  }
  return { config: resolved as C, provenance, resets };
}

/**
 * A block is a map, or absent. Absent and the reset marker (`null`) both mean
 * "this layer states nothing here". An array or a scalar is a shape error, and
 * the message names the owner so a reader finds their edit.
 */
export function assertBlock(label: string, value: unknown): void {
  if (value === undefined || value === null) return;
  if (!isPlain(value)) throw new Error(`${label}: an object is required`);
}

/* The reset marker as a resolver sees it: split a block into the values this
   layer states and the keys it clears. The cleared keys stay invisible to the
   value checks — nothing is stated there — and each resolver still names them
   to its own vocabulary with `assertResetKeys`, so a typo cannot hide as a
   reset. */
export function splitResets(block: unknown): {
  concrete: Plain;
  reset: string[];
} {
  const concrete: Plain = {};
  const reset: string[] = [];
  const source = block ?? {};
  for (const [key, value] of Object.entries(source)) {
    if (value === null) reset.push(key);
    else concrete[key] = value;
  }
  return { concrete, reset };
}

/**
 * `known` is a key list for a closed block (chroma roles, state names) or a
 * predicate for an open one (a scale role name, a palette step).
 */
export function assertResetKeys(
  label: string,
  noun: string,
  known: readonly string[] | ((key: string) => boolean),
  reset: string[],
): void {
  const has = Array.isArray(known)
    ? (key: string) => (known as readonly string[]).includes(key)
    : (known as (key: string) => boolean);
  for (const key of reset) {
    if (!has(key)) throw new Error(`${label}: unknown ${noun} "${key}"`);
  }
}

/* Convenience for callers that only need the merged value. */
export function merge(...configs: Array<object | undefined | null>): object {
  let out: object = {};
  for (const config of configs) {
    out = mergeLayers<object>([
      { source: 'computed', config: out },
      { source: 'override', config: config ?? {} },
    ]).config;
  }
  return out;
}
