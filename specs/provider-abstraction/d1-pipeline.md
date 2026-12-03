# D1 Kernel pipeline

**Needs:** [B1](b1-provider-and-registry.md), [B7](b7-catalog-serve.md), [C1](c1-transport-envelope.md), [C4](c4-auth-precedence-and-store.md), [C5](c5-oauth.md)

## Goal

Run every operation through one ordered pipeline from a single `createAi` instance.

## Contract added

- `src/client.ts`: `createAi`, `CreateAiOptions`, `CallOptions`, `Ai`, `runOperation`.
- `CreateAiOptions` required: `providers`, `apis`, `prices`, `credentials`, `secrets`, `namespace`.
- `CreateAiOptions` optional: `cache`, `cachePolicies`, `catalogOverrides`, `catalogStore`, `priceStore`, `env`, `fetch`, `clock`, `sleep`, `random`, `observer`, `allowNetwork`, `maxInFlight`, `cacheScope`, `requireAuthOnCacheHit`, `requestIdFactory`, `timeoutMs`.
- `Ai` surface in this PR: `models`, `dispose()`.
- `CallOptions`: `signal`, `timeoutMs`, `baseUrl`, `apiKey`, `cache`, `cacheTtlMs`, `cacheScope`, `promptCacheKey`, `retries`.
- `src/kernel/normalize.ts`: one validator per kind. `src/kernel/options.ts`: option validator.

## Rules

- Required options are validated. A missing option rejects creation with its path in the message.
- `createAi` resolves after loading configured snapshots and reads no network.
- Two instances share no state. No module-level registry, catalog, or in-flight map.
- `dispose` aborts in-flight work, clears timers, and rejects later calls with `aborted`.
- An invalid request fails before the adapter call and before any write.
- The adapter receives a `ModelDescriptor` without `price`. The request snapshot is frozen before dispatch.
- A missing adapter yields `unsupported`. There is no fallback.
- No retry, no cache, and no observer event in this PR.
- Stages: validate, snapshot, auth, adapter, envelope, invoke, normalize, cost, assemble.

## Tests

**Proof:** unit, protocol

Creation rejects invalid options. A later caller mutation cannot change the frozen request. Missing adapter yields `unsupported`. Dispose blocks later calls. Two instances stay isolated. A local server counter proves stage order. A per-call base URL wins over the other layers. Creation performs no network call.

## Out of scope

Retry, abort races, events, and public operations. D2 and D4 add them.
