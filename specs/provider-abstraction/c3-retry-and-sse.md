# C3 Retry policy and SSE parser

**Needs:** [A6](a6-errors-and-envelope.md), [C1](c1-transport-envelope.md)

## Goal

Classify transient failures and parse a stream without buffering it.

## Contract added

- `src/transport/retry.ts`: `RetryPolicy`, `backoffDelay`, `retryDelayFor`, `shouldRetry`.
- `src/transport/sse.ts`: `createSseParser` with `feed(text)` and `end()`.

## Rules

- Backoff is bounded and jittered. It never exceeds `maxDelayMs`.
- `retryAfterMs` wins over computed backoff, then is capped by `capRetryAfterMs`.
- Auth, invalid request, context overflow, and abort never retry. A non-retryable code stops at once.
- The parser holds one incomplete line and one incomplete event. It never accumulates the response body.
- An unknown SSE field is ignored. `data:` without an event name yields the default event.
- The parser does not retry, decode JSON, or map provider fields.
- CRLF, LF, comment lines, and a trailing partial line at `end` are handled.

## Tests

**Proof:** unit, property

Backoff bounds over 1000 samples. `retryAfterMs` cap. Non-retryable codes stop. Fixtures: split chunk mid-field, multi-line data, CRLF, comment-only keep-alive, truncated tail at `end`. A memory assertion proves no body copy.

## Out of scope

The retry loop, abort race, and terminal-event rules. D2 and D4 own them.
