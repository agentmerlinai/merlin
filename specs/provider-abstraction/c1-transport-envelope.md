# C1 Transport envelope

**Needs:** [A2](a2-runtime.md), [A7](a7-ports-and-auth-types.md)

## Goal

Build the request envelope: headers, base URL, URL safety, and timeout.

## Contract added

- `src/transport/http.ts`: `mergeHeaders`, `resolveBaseUrl`, `assertSafeUrl`, `composeSignals`, `request`.
- `request(ctx)` returns a `FetchResponseLike` from the injected `FetchPort`.

## Rules

- Header order is provider defaults, credential headers, model headers, caller headers. The caller wins.
- A `null` header value suppresses the inherited value. An empty string is a value.
- Base URL precedence is per-call, credential, model, provider. An empty result is an error, not a default.
- URL validation uses A2 string helpers. Reject user info, a non-http protocol, and a fragment. Credentials never appear in a URL.
- The timeout composes with the caller signal through the `Sleep` port. The first abort wins and keeps the `timeout` versus `aborted` distinction.
- Cleanup cancels the deadline and removes listeners when the attempt settles.
- The transport adds no telemetry header and no user agent of its own.
- Header names are case-insensitive. If two layers use different spellings, the last spelling is kept.

## Tests

**Proof:** unit

Header matrix with suppression and empty values. Base URL precedence and empty error. URL rejection cases. Timeout-first and caller-abort-first with a controlled `Sleep`. A settled attempt cannot abort later work. No header value appears in a thrown error.

## Out of scope

Retry, SSE, streams, and auth resolution. C2, C3, and C4 add them.
