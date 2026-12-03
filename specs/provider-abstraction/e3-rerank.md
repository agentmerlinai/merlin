# E3 Rerank operation

**Needs:** [D4](d4-chat-stream.md)

## Goal

Return a stable descending ranking over caller-owned document ids.

## Contract added

- `src/rerank/types.ts`: `RerankRequest`, `RerankResult`.
- `RerankApi.rerank(ctx, request)` returns `RawRerankResult` with `id`, original `index`, and `score` entries, plus raw usage.
- `src/rerank/validate.ts`, `src/ops/rerank.ts`, and a typed accessor for the rerank registry.
- `Ai` gains `rerank`.

## Rules

- Document ids must be non-empty and unique in the request. A duplicate is `invalid_request`.
- Document count over `maxDocuments`, or an empty query, is `invalid_request`.
- If set, `topN` must be an integer from 1 through the document count. If omitted, request all documents.
- Each returned `index` must be an integer inside the original array, and its document id must equal the returned `id`. A bad index, unknown id, or mismatch is `server`.
- A returned id appears at most once. A duplicate is `server`.
- Scores must be finite. A non-finite score is `server`.
- Ranking order is descending by score. Equal scores keep ascending `index`.
- A result longer than `topN`, or the document count when omitted, is `server`.
- Scores are comparable only inside one response. The kernel never compares across calls.

## Tests

**Proof:** protocol, property

The rerank conformance suite runs against the local server: full ranking; `topN` at 1 and at the document count; reject zero, negative, fractional, and oversized `topN` before dispatch; reject excess results, duplicate request or response ids, unknown ids, non-integer and out-of-range indexes, and an index paired with another valid id. Cover non-finite scores, equal scores, empty query, over-limit documents, and one document. Property test over random score sets.

## Out of scope

Cache policy and the real protocol. F2 and H7 add them.
