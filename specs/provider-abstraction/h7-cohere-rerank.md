# H7 Cohere rerank adapter

**Needs:** [E3](e3-rerank.md)

## Goal

Speak a rerank protocol and map its index-based result to caller ids.

## Contract added

- `apis/cohere-rerank.ts`: `createCohereRerankApi`, `encodeRequest`, `mapResult`, `mapError`.
- `encodeRequest` sends `query`, document text, and `top_n` when set.

## Rules

- The adapter sends document text only. Caller ids never reach the provider.
- On return, each result `index` maps to the request document at that index. An out-of-range index yields `server`.
- The adapter preserves provider order. The kernel sorts and validates descending scores.
- `top_n` is omitted when the request omits `topN`, so the provider returns all documents.
- Usage maps billed searches to the units variant. A missing count yields `usage: null`, not zero.
- An empty results array is valid and yields an empty ranking.
- The adapter reads no cache, price, or credential store.

## Tests

**Proof:** protocol

The rerank conformance suite runs against the local server: full ranking, `topN`, out-of-range index, empty results, units usage, missing usage, and the error matrix. No network.

## Out of scope

Presets and prices. H8 adds them.
