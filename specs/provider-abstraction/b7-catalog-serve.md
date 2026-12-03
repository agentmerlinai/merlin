# B7 Model catalog

**Needs:** [B4](b4-cost.md), [B6](b6-catalog-overlay.md)

## Goal

Serve priced models synchronously from last-known-good state.

## Contract added

- `src/catalog/catalog.ts`: `Model`, `ChatModel`, `ClassifierModel`, `EmbeddingModel`, `RerankModel`, `ModelCatalog`, `createModelCatalog`, `publish`, `joinPrice`.
- `Model<D>` adds `price`, `catalogRevision`, and `priceBookVersion` to a descriptor. A2 descriptors stay price-blind.
- `ModelCatalog` surface: `list(kind?)`, `get(key)`, `revision`, `warnings`.
- `createModelCatalog({ providerStates, priceBook, catalogRevision })`.
- `publish(provider, { descriptors, revision, warnings })` is internal and called by D5.

## Rules

- `list` and `get` are synchronous. They never throw and never await.
- An unknown key yields `undefined`. An empty catalog yields an empty list.
- `get` joins the descriptor with the current price and stamps `catalogRevision` and `priceBookVersion`. A missing price yields `price: null` and does not hide the model.
- State is per instance. There is no module-level map and no global cache.
- `list` returns frozen values in `sortDescriptors` order.
- `list` never reads a store, a credential, or the network.
- One provider state change replaces descriptors, revision, and warnings together. Readers never see a partial state.
- There is no auth-aware listing. The catalog is credential-blind.

## Tests

**Proof:** unit

Empty catalog. Unknown key. Price join and stamp update after a price book change. Two instances stay isolated. List order is stable. Frozen output rejects mutation. Publishing replaces all three fields as one state. A warning-only change is visible without a new revision. A credential store spy sees no calls.

## Out of scope

Refresh, startup, and auth-aware listing. D5 adds refresh and startup.
