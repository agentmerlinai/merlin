# G1 Prompt-cache metadata

**Needs:** [D4](d4-chat-stream.md), [F3](f3-cache-pipeline.md)

## Goal

Resolve a cache retention tier and report provider cache usage correctly.

## Contract added

- `src/chat/prompt-cache.ts`: `resolveRetention`, `isEligible`.
- `src/api/helpers/prompt-cache.ts`: `retentionFields(retention, descriptor)` for adapters.
- Chat usage wiring for `cacheRead`, `cacheWrite`, and `cacheWrite1h`.

## Rules

- Eligibility needs a declared lifetime for the selected tier. A model without one is not eligible, and the kernel does not guess a lifetime.
- `none` sends no cache field. `short` and `long` send their tier.
- A request for an ineligible tier keeps the call valid, drops the field, and adds a warning with code `promptCache.ineligible`.
- The adapter maps retention to provider fields. The kernel does not know provider field names.
- Public cache counters are numeric; a missing raw counter defaults to `0`. Keep `cacheWrite1h` absent when the adapter has no one-hour breakdown.
- A present counter must be a finite non-negative integer. Invalid usage is `server`.
- Ordinary `cacheWrite` excludes `cacheWrite1h`. Reasoning is a subset of output, not an extra bucket.
- Prompt caching never uses the client response cache. The two never share a record.
- Providers with automatic caching, such as OpenAI Responses, declare no lifetime and therefore report `cacheRead` only.

## Tests

**Proof:** unit

Eligibility matrix over short, long, and none. An ineligible tier yields a warning and no field. Adapter helper output per tier. Omitted cache fields, a reported zero one-hour count, invalid counters, and disjoint write counts with a missing total. Reasoning is not counted twice. Cost uses B4 rates.

## Out of scope

The warmer and real adapters. G2, H3, and H4 add them.
