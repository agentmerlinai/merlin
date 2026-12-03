# G2 Cache warmer

**Needs:** [D4](d4-chat-stream.md), [F4](f4-single-flight.md), [G1](g1-prompt-cache.md)

## Goal

Replay a replay-safe chat request before its prompt cache expires.

## Contract added

- `src/cache/warmer.ts`: `createCacheWarmer`, `warm`, `stop`, `stats`, `WarmReport`.
- `CallOptions.promptCacheKey` carries the provider prompt-cache identity on a real chat call.
- A private client binding prepares adapter context and subscribes to real request starts through `ChatApi.isWarmable`. `Ai` does not expose the adapter, auth material, or listener registry.

## Rules

- The identity is non-secret and specific to the deployment, model, and provider-relevant prefix and options. It is not the F1 response key, and neither replaces the other.
- Use the bound client's adapter resolution and context for `isWarmable`. Require a declared lifetime for the selected tier.
- A missing or false hook, a missing lifetime, or a one-token cap that changes provider cache identity refuses the replay with `warm.refused` and no adapter call.
- Replay the same canonical request with a one-token output cap and force `cache: "off"`, even when the caller opts in. Mark the replay as internal so it cannot cancel itself.
- Before real provider work starts, the bound client notifies the warmer with the real call's prompt-cache identity.
- Stop the matching run when notified, when `stop()` runs, when the run is no longer current, or after `maxRuns`.
- Timing uses injected `Clock` and `Sleep`. Tests use no real timer.
- The warmer returns usage to the host. The package never adds warming cost to a session total.
- The warmer performs no response-cache read, join, or write.

## Tests

**Proof:** unit

Warm before expiry with a fake clock. Provider overrides select the same adapter for the hook and the replay. Stop on a matching real call, not on a different key or the replay itself. Refuse a thinking-budget change and a missing or false hook. Verify `maxRuns`, idempotent `stop`, usage reporting without session billing, and no cache I/O even when the caller enables it.

## Out of scope

Provider presets and release gates. H8 and I3 add them.
