# B5 Catalog snapshots

**Needs:** [A2](a2-runtime.md), [A4](a4-descriptors.md), [A6](a6-errors-and-envelope.md)

## Goal

Persist a catalog snapshot under a content-derived revision that survives restarts.

## Contract added

- `src/catalog/snapshot.ts`: `CatalogSnapshot`, `CatalogStore`, `createMemoryCatalogStore`, `sortDescriptors`, `revisionOf`, `createSnapshot`, `validateSnapshot`.
- `CatalogSnapshot` fields: `provider`, `revision`, `models`, `fetchedAt`, `warnings`.

## Rules

- The revision is a SHA-256 of `canonicalJson` over descriptors sorted by `kind` then `id`.
- The hash ignores `fetchedAt` and warnings. Two identical descriptor sets produce one revision.
- `validateSnapshot` checks the envelope and the owning provider. A fatal envelope failure returns no snapshot and a warning. Validation never throws.
- An invalid or duplicate descriptor is dropped with a warning; valid siblings remain. The returned revision hashes the accepted descriptors, and its warnings include the validation warnings.
- The store never mutates input. `write` persists a frozen copy.
- Catalog reads never throw. A corrupt snapshot yields `undefined` plus a warning.

## Tests

**Proof:** unit

Hash stability across key order and array order. Hash change on any descriptor field. A corrupt entry is dropped with a warning and the revision matches the accepted list. Envelope failure yields no snapshot. Store round-trip preserves the revision. Frozen write.

## Out of scope

Overlay merge and serving. B6 and B7 add them.
