/* The layer contract. Layers arrive from least to most specific (computed
   floor, pack, reader, instance) and a `null` leaf is the reset marker: it
   clears that path back to the floor rather than dropping the whole block.
   `merge.js` is the one owner of that meaning; every resolver reads it through
   `splitResets`, so a layer can never state a reset the merge would ignore. */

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

export function mergeLayers<C>(layers: MergeLayer<C>[]): Merged<C>;
export function merge(...configs: Array<object | undefined | null>): object;
export function assertBlock(label: string, value: unknown): void;
export function splitResets(block: object | undefined | null): {
  concrete: Record<string, unknown>;
  reset: string[];
};
export function assertResetKeys(
  label: string,
  noun: string,
  known: string[] | ((key: string) => boolean),
  reset: string[]
): void;
