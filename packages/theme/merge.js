/* Override merge with provenance. Layers arrive from least to most specific:
   computed defaults, pack, user, instance. Arrays replace; a null leaf resets
   to the computed default; an unknown leaf is the validator's job, not ours.

   `null` is the reset marker, and this file owns what it means. A resolver
   reads the same marker through `splitResets`, so a layer can never state a
   reset the merge would ignore, and the merge can never apply a reset the
   validator rejected. */

const isPlain = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const clone = (value) => {
  if (Array.isArray(value)) return value.map(clone);
  if (isPlain(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, clone(child)]));
  }
  return value;
};

function readPath(root, path) {
  return path.split('.').reduce((node, key) => (node == null ? undefined : node[key]), root);
}

function writePath(root, path, value) {
  const keys = path.split('.');
  const leaf = keys.pop();
  const parent = keys.reduce((node, key) => (node[key] ??= {}), root);
  parent[leaf] = value;
}

function deletePath(root, path) {
  const keys = path.split('.');
  const leaf = keys.pop();
  if (keys.length === 0) {
    delete root[leaf];
    return;
  }
  const parent = readPath(root, keys.join('.'));
  if (isPlain(parent)) delete parent[leaf];
}

/* A reset replaces a whole subtree, so every leaf below it changes owner. The
   entries inherited from the layer above would name a source the value no
   longer reads. */
function dropSubtree(provenance, path) {
  for (const key of Object.keys(provenance)) {
    if (key === path || key.startsWith(`${path}.`)) delete provenance[key];
  }
}

function seedSubtree(provenance, value, source, path) {
  for (const [leaf] of leaves(value)) {
    const next = leaf ? `${path}.${leaf}` : path;
    provenance[next] = { source, path: next };
  }
}

function applyLayer(target, defaults, source, layer, provenance, resets, path) {
  for (const [key, value] of Object.entries(layer ?? {})) {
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

function leaves(value, prefix = '') {
  if (!isPlain(value)) return [[prefix, value]];
  return Object.entries(value).flatMap(([key, child]) =>
    leaves(child, prefix ? `${prefix}.${key}` : key)
  );
}

/* `layers` is [{ source, config }]. The first layer is the computed floor;
   every later layer is a partial override. `resets` lists the leaves a layer
   cleared, with the layer that cleared them, so a reader can tell "the pack
   never stated this" from "the reader unpinned it". */
export function mergeLayers(layers) {
  const defined = layers.filter((layer) => isPlain(layer?.config));
  const defaults = clone(defined[0]?.config ?? {});
  const resolved = clone(defaults);
  const provenance = Object.fromEntries(
    leaves(defaults).map(([path]) => [path, { source: defined[0]?.source ?? 'computed', path }])
  );
  const resets = [];
  for (const layer of defined.slice(1)) {
    applyLayer(resolved, defaults, layer.source, layer.config, provenance, resets, '');
  }
  return { config: resolved, provenance, resets };
}

/**
 * A block is a map, or absent. Absent and the reset marker (`null`) both mean
 * "this layer states nothing here". An array or a scalar is a shape error, and
 * the message names the owner so a reader finds their edit.
 */
export function assertBlock(label, value) {
  if (value === undefined || value === null) return;
  if (!isPlain(value)) throw new Error(`${label}: an object is required`);
}

/* The reset marker as a resolver sees it: split a block into the values this
   layer states and the keys it clears. The cleared keys stay invisible to the
   value checks — nothing is stated there — and each resolver still names them
   to its own vocabulary with `assertResetKeys`, so a typo cannot hide as a
   reset. */
export function splitResets(block) {
  const concrete = {};
  const reset = [];
  for (const [key, value] of Object.entries(block ?? {})) {
    if (value === null) reset.push(key);
    else concrete[key] = value;
  }
  return { concrete, reset };
}

/**
 * `known` is a key list for a closed block (chroma roles, state names) or a
 * predicate for an open one (a scale role name, a palette step).
 */
export function assertResetKeys(label, noun, known, reset) {
  const has = Array.isArray(known) ? (key) => known.includes(key) : known;
  for (const key of reset) {
    if (!has(key)) throw new Error(`${label}: unknown ${noun} "${key}"`);
  }
}

/* Convenience for callers that only need the merged value. */
export function merge(...configs) {
  let out = {};
  for (const config of configs) {
    out = mergeLayers([
      { source: 'computed', config: out },
      { source: 'override', config },
    ]).config;
  }
  return out;
}
