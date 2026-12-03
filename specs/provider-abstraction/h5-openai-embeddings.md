# H5 OpenAI embeddings adapter

**Needs:** [E2](e2-embedding.md)

## Goal

Speak the OpenAI embeddings protocol behind `EmbeddingApi`.

## Contract added

- `apis/openai-embeddings.ts`: `createOpenAiEmbeddingsApi`, `encodeRequest`, `mapResult`, `mapError`.
- `encodeRequest` sends the input batch and `dimensions` when the request sets it.

## Rules

- `data` is sorted by `index` before returning. A gap or a duplicate index yields `server`.
- `dimensions` is sent only when the request sets it. The kernel resolves the default from the descriptor.
- A `task` value is `unsupported`, because the protocol has no task field. There is no silent drop.
- Usage maps prompt tokens to the token variant and derives the total through A6.
- A non-finite vector value is `server`. Order is preserved after sorting by index.
- The adapter reads no cache, price, or credential store.

## Tests

**Proof:** protocol

The embedding conformance suite runs against the local server: out-of-order indexes, index gap, duplicate index, dimension request, missing dimensions, task rejection, and the error matrix. No network.

## Out of scope

Presets and prices. H8 adds them.
