# E1 Classifier operation

**Needs:** [D4](d4-chat-stream.md)

## Goal

Return typed answers to typed questions about JSON state.

## Contract added

- `src/classify/types.ts`: `ClassifyRequest`, `ClassifierQuestion` (choice, score, bool), `ClassifyResult`, `ClassifierAnswer`.
- `ClassifierApi.run(ctx, request)` returns `RawClassifyResult` with answers and raw usage.
- `src/classify/validate.ts`, `src/ops/classify.ts`, and a typed accessor for the classifier registry.
- `Ai` gains `classify`.

## Rules

- Every question key must appear in the answers. A missing key is `invalid_request`.
- An extra answer key is dropped with a warning, not an error.
- A choice answer must be one of the declared criteria. An unknown label is `invalid_request`.
- A score answer must be a finite number. A bool answer must be `true` or `false`.
- A missing probability stays `undefined`. The kernel never fabricates certainty.
- A probability outside `[0, 1]` is `invalid_request`.
- Images are accepted only when the descriptor `input` includes `image`. Otherwise `unsupported`.
- The adapter maps provider tokens to typed answers. The kernel validates the final shape.

## Tests

**Proof:** protocol

The classifier conformance suite runs against the local server: one valid answer per question type, missing key, extra key dropped with a warning, unknown label, non-finite score, invalid probability, missing probability, and image rejection. An adapter response with an invalid bool never returns a public result.

## Out of scope

Cache policy and the real protocol. F2 and H6 add them.
