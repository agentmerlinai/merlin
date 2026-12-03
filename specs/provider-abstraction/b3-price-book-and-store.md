# B3 Price book and store

**Needs:** [B2](b2-money-and-rates.md)

## Goal

Resolve a price by model key from versioned, merged sources, and restore it offline.

## Contract added

- `src/pricing/book.ts`: `PriceBook`, `createPriceBook`, `priceBookFromSnapshot`, `composeVersion`.
- `PriceBook` surface: `version`, `currency`, `get(key)`.
- `createPriceBook({ snapshot, overrides })` is synchronous and returns a frozen book.
- `PriceStore` port with `read(signal)` and `write(snapshot, signal)`. `createMemoryPriceStore()`.

## Rules

- Precedence: bundled snapshot < source order < override. Later wins.
- The book version is the ordered join of source ids and versions plus a hash of the overrides, built with A2 `canonicalJson`.
- `get` returns `undefined` on a miss. There is no nearest match and no default rate.
- One currency per book. Mixed currency input is rejected.
- An override for an unknown key is accepted and becomes reachable. The catalog, not the book, warns about unknown models.
- The book records no file path and reads no file. The host parses files.
- The store never mutates a stored snapshot. A book restored from a valid snapshot keeps its saved version without recomputing it.
- There is no remote price source in this PR. A source can be added later without changing the book contract.

## Tests

**Proof:** unit

Precedence matrix across a snapshot and overrides. Version changes when a source or override changes. Mixed currency rejection. Miss returns `undefined`. Store round-trip. Restore without recomputing the version. A malformed snapshot cannot produce a book.

## Out of scope

Cost arithmetic and schemas. B4 and I1 add them.
