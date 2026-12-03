# D4 Chat stream

**Needs:** [D1](d1-pipeline.md), [D2](d2-retry-abort-events.md), [D3](d3-schema-contract.md)

## Goal

Ship the first public operation with a synchronous handle, a pull stream, and an in-band error path.

## Contract added

- `src/chat/types.ts`: `ChatRequest`, `ChatEvent` (12 variants), `ChatResult`, `ChatStream`, `ChatApi`, `RawChatEvent`, `RawChatStream`.
- `ChatRequest`: `messages`, `tools?`, `toolChoice?`, `parallelToolCalls?`, `responseFormat?`, `sampling?`, `maxOutputTokens?`, `cacheRetention?`, `sessionId?`, `metadata?`.
- `ChatStream`: `next()`, `result()`, `abort()`. `ChatApi.stream(ctx, request)` returns a `RawChatStream` with `next()` and `cancel()`.
- `src/chat/stream.ts`, `src/chat/collect.ts`, `src/chat/retry.ts`, `src/ops/chat.ts`, `src/api/chat.ts`.
- `Ai` gains `chat.stream` and `chat.complete`.

## Rules

- The request is validated and frozen synchronously before the handle returns. Deferred setup uses that snapshot.
- A synchronous validation or capture failure is queued as one terminal `error` event. `stream()` does not throw.
- Auth and transport failures use the same in-band path.
- `start` precedes every content event. A content index is stable for the stream life.
- Exactly one terminal event. No event after `done` or `error`. `result()` resolves for every terminal event. `complete()` rejects on `error` or `aborted`.
- `toolcall_end` carries parsed arguments or an explicit `argumentsError`. When `strict` or a `jsonSchema` response format applies, D3 validates the arguments.
- The kernel does not buffer the response. When the consumer stops, the stream cancels the adapter.
- Retry happens only before `start`. After partial output the error is surfaced.
- A malformed upstream chunk, or iterator exhaustion without a valid terminal event, ends the stream with one `server` error.
- Events are pull-based. No async generator and no `for await` in the package.

## Tests

**Proof:** protocol

The chat conformance suite runs against the local Responses server: success, setup error, abort before and after `start`, malformed chunk, empty stream, partial output then exhaustion, tool call, thinking block. Mutate a nested input right after `stream()` returns and verify the adapter saw the original. Invalid input returns a handle with one terminal error and zero adapter calls. Stopping mid-stream cancels the server request.

**Size note:** 540 lines. The stream state machine and its conformance suite are one contract. Splitting them separates a rule from its proof.

## Out of scope

Cache, prompt-cache retention, and real protocols. F3, G1, H1 to H4 add them.
