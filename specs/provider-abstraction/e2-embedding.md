# E2 Embedding operation

**Needs:** [D4](d4-chat-stream.md)

## Goal

Return one vector per input, with exact length and order.

## Contract added

- `src/embed/types.ts`: `EmbedRequest`, `EmbedResult`.
- `EmbeddingApi.embed(ctx, request)` returns `RawEmbedResult` with vectors and raw usage.
- `src/embed/validate.ts`, `src/ops/embed.ts`, and a typed accessor for the embedding registry.
- `Ai` gains `embed`.

## Rules

- An empty input, an empty string in the batch, a batch over `limits.maxBatch`, or input over `limits.maxBytes` is `invalid_request`. There is no silent truncation.
- Vector count must equal input count. Any mismatch is `server`.
- Vector length must equal the requested `dimensions`, otherwise the descriptor `dimensions`. A mismatch is `server`.
- A non-finite vector value is `server`.
- Order follows input order exactly.
- Vectors return as produced unless the descriptor sets `normalized`. Then the kernel normalizes and reports it. A zero-norm vector is `server`.
- `dimensions` above the descriptor value is `invalid_request`.
- String input and a single-element array produce the same vector count.

## Tests

**Proof:** protocol, property

The embedding conformance suite runs against the local server: single string, batch, empty input, empty string, over-batch, over-bytes, dimension mismatch, count mismatch, non-finite value, normalized descriptor with a nonzero and a zero vector, zero vector with normalization off, and order preservation. Property test over random batches.

## Out of scope

Cache policy and the real protocol. F2 and H5 add them.
