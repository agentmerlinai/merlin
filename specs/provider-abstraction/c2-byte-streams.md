# C2 Byte streams

**Needs:** [A7](a7-ports-and-auth-types.md), [C1](c1-transport-envelope.md)

## Goal

Turn a response or an XHR request into the pull-based `ByteStream` port without assuming a platform stream type.

## Contract added

- `src/transport/stream.ts`: `createFetchByteStream`, `createXhrByteStream`, `collectText`.
- `createFetchByteStream(response)` adapts a reader when present.
- `createXhrByteStream({ url, init })` streams `responseText` increments from `onprogress`.

## Rules

- A stream exposes `next` and `cancel` only. It never exposes `ReadableStream`, `EventSource`, or an async iterator.
- If the response has no body, `next` resolves to `null`. A streaming chat then fails as `unsupported`; a non-streaming call may use `response.text()`.
- The fetch adapter prefers a platform reader and falls back to one `text()` chunk.
- The XHR adapter reads only the new slice of `responseText` on each progress event and honors `abort`.
- `collectText` decodes with the A2 incremental UTF-8 decoder. It never holds a second copy of the full body beyond the caller's buffer.
- `cancel` closes the underlying reader or aborts the XHR.

## Tests

**Proof:** protocol

A reader that splits chunks mid-codepoint. A response with no body. The XHR path in the browser project with a split SSE body. Abort before and after the first chunk. `collectText` on a multi-byte boundary. No test observes a buffered full body.

## Out of scope

SSE framing and retry. C3 adds them.
