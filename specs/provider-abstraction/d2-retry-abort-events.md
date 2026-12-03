# D2 Kernel retry, abort, and events

**Needs:** [D1](d1-pipeline.md), [C3](c3-retry-and-sse.md)

## Goal

Add the retry loop, one abort rule, and the structured event stream to the pipeline.

## Contract added

- `src/kernel/retry.ts`: bounded loop over the C3 policy with one attempt counter.
- `src/kernel/abort.ts`: `withAbort(signal, stage)`.
- `src/observe/emit.ts`: `emit(observer, event)` with safe payload construction.
- `src/observe/ids.ts`: `createRequestId`, injectable through `requestIdFactory`.
- Pipeline wiring for `request.start`, `request.retry`, `request.end`, and `cache.skip`.

## Rules

- Each attempt gets a fresh C1 timeout and signal. Clean up the attempt before backoff.
- A timeout may retry. A caller or disposal abort ends the request and interrupts backoff.
- A retry never starts after a terminal event, after a caller abort, or after a cache write.
- Cancellation before commit prevents a write by the canceled execution.
- Emit exactly one `request.end` per request. On abort use error `aborted`, `usage: null`, and unknown cost with `total: null`. Do not attach partial attempt data.
- An observer throw is caught and dropped. It cannot change the result.
- Events are JSON-serializable and carry no header value, credential, prompt, or response text.
- Retry usage is not summed into the final usage. Only the accepted attempt reports usage.
- `requestId` appears in request and cache events and in `ResultMeta`. `refresh.end` has no request ID.

## Tests

**Proof:** unit, protocol

Abort at each stage with a server counter. A timeout retries and the next attempt gets a full timeout. Abort during backoff starts no attempt and emits one `request.end`. Retry exhaustion emits one `request.end` with the final error. Observer exceptions do not change results. Serialized events contain no secret or content sentinel. Injected ids are used.

## Out of scope

Chat terminal rules and cache interaction. D4 and F3 add them.
