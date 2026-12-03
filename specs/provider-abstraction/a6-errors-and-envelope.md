# A6 Errors and result envelope

**Needs:** [A2](a2-runtime.md)

## Goal

Give every failure and every success one stable, serializable shape.

## Contract added

- `src/errors.ts`: `ErrorCode` (12 values), `AiError`, `RETRYABLE_CODES`, `isRetryableCode`, `aiError`, `toAiError`, `isAiError`.
- `src/result.ts`: `Usage` (tokens or units), `usageTotal`, `completeUsage`, `Cost`, `ResultMeta`, `Warning`, `CacheStatus`.
- Token usage fields: `input`, `output`, `cacheRead`, `cacheWrite`, `cacheWrite1h?`, `reasoning?`, `total`. Ordinary `cacheWrite` excludes `cacheWrite1h`.
- Cost fields: integer nano-USD `total` or `null`, `components`, `provenance`, `priceBookVersion?`, `saved?`.

## Rules

- Auth, invalid request, context overflow, and abort are never retryable. Rate limit, timeout, server, network, and overloaded are retryable.
- Classification lives here. The retry loop lives in D2.
- `Cost.total` is `null` when a charge is unknown. A known amount may be `0`; provenance separates billed, estimated, free, cached, and joined zero.
- `completeUsage` defaults missing cache counters to `0`, keeps `cacheWrite1h` absent when unreported, treats reasoning as a subset of output, and derives a missing total.
- Errors and results are JSON-serializable. No payload, header, token, or credential appears.
- The message is short. Provider detail stays in `providerCode` and `cause`.

## Tests

**Proof:** unit

Every code maps to the retryable set. `toAiError` keeps an existing `AiError`. JSON round-trip of the envelope. Missing total with both write categories counts each once. A reported total is preserved. Reasoning is not added twice. No secret sentinel survives serialization.

## Out of scope

Cost arithmetic and price lookup. B2 and B4 add them.
