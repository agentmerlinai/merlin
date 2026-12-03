# B6 Catalog overlay

**Needs:** [B5](b5-catalog-snapshots.md)

## Goal

Merge three catalog layers with visible, per-entry conflicts.

## Contract added

- `src/catalog/overlay.ts`: `mergeCatalog`, `CatalogOverride`, `applyOverride`, `WarningCode`.
- `mergeCatalog({ baseline, dynamic, overrides, provider })`.
- Warning codes: `catalog.unknownOverride`, `catalog.keyChange`, `catalog.providerMismatch`, `catalog.unknownKind`, `catalog.duplicateKey`.

## Rules

- Precedence: provider baseline < dynamic snapshot < host overrides.
- Object fields merge. Arrays replace. `undefined` in an override leaves the base value.
- An override cannot change `provider`, `kind`, or `id`. Such an override is dropped with `catalog.keyChange`.
- A dynamic descriptor whose `provider` differs from the merge owner is dropped with `catalog.providerMismatch`.
- A descriptor with an unknown `kind` is dropped with `catalog.unknownKind`.
- An override for an unknown model key is dropped with `catalog.unknownOverride`. It never adds a model.
- Every rejection produces exactly one warning and does not affect other entries.
- Output uses B5 `sortDescriptors` order and is frozen. A repeated merge is idempotent.

## Tests

**Proof:** unit

Full precedence matrix. Field merge versus array replace. A key change attempt on each immutable field. Unknown override and unknown kind produce the exact warning code. One bad entry leaves the rest untouched. Idempotent merge. Frozen output.

## Out of scope

Stores, live state, and refresh. B7 and D5 add them.
