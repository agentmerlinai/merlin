# D5 Catalog refresh and offline startup

**Needs:** [D2](d2-retry-abort-events.md), [B5](b5-catalog-snapshots.md), [B7](b7-catalog-serve.md)

## Goal

Refresh the catalog atomically and start with no network.

## Contract added

- `src/catalog/refresh.ts`: `RefreshOptions`, `RefreshReport`, and `models.refresh(opts)`.
- `src/catalog/startup.ts`: load persisted catalog and price snapshots before `createAi` resolves.
- `RefreshContext` assembly for `Provider.refresh`.
- One `refresh.end` event per provider processed.

## Rules

- For each provider, load its refresh and merge the result with B6. Drop invalid entries with warnings; valid siblings remain.
- A refresh error, invalid envelope, or store write failure keeps the prior state and adds a provider error to the report. `refresh` does not reject.
- If configured, commit the validated dynamic snapshot to `CatalogStore` before publication. Never persist baseline or host overrides as dynamic data.
- Publish descriptors, revision, and warnings together through B7. A failed commit changes none of them and does not block other providers.
- `allowNetwork: false` skips refresh. Startup overlays persisted data on provider baselines. A missing or invalid snapshot leaves the baseline usable and visible as a warning.
- Startup reads both stores without fetching. A valid persisted price snapshot wins over the supplied book and keeps its version.
- `list` and `get` remain synchronous after creation.
- Emit one `refresh.end` per processed provider with added, removed, and warning counts. Omit `requestId`.

## Tests

**Proof:** unit

Block a store write and verify reads show the old descriptors, revision, and warnings until commit. Reject a write and verify all three stay unchanged while another provider commits. A bad list entry warns and preserves siblings; a malformed list preserves prior state. Start offline with conflicting stored and supplied prices: the persisted price and version win, the supplied book is the fallback, and no fetch occurs. Corrupt catalog fallback appears in `models.warnings`. One ID-less `refresh.end` per provider.

## Out of scope

Price refresh and response cache. F3 adds the cache.
