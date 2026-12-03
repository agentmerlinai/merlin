# A7 Ports and auth types

**Needs:** [A2](a2-runtime.md), [A4](a4-descriptors.md), [A6](a6-errors-and-envelope.md)

## Goal

Declare every host port and every auth data type, with working defaults.

## Contract added

- `src/ports.ts`: `FetchPort`, `FetchInit`, `FetchResponseLike`, `ByteStream`, `Clock`, `Sleep`, `Random`, `Observer`, `SecretSource`.
- `ByteStream.next()` resolves to a byte chunk or `null`. It also has `cancel()`.
- Defaults: `systemClock`, `systemSleep`, `systemRandom`, `noopObserver`, `defaultFetch`.
- `src/observe/events.ts`: `AiEvent` with request start, retry, and end, cache hit, miss, write, and skip, and refresh end.
- `src/auth/types.ts`: `AuthPrompt`, `AuthInteraction`, `Credential` (API key or OAuth), `CredentialInfo`, `ProviderAuth`, `AuthMaterial`, `CredentialStore`.

## Rules

- A port implementation owns its errors and honors `AbortSignal`.
- `systemSleep` uses one timer and clears it on abort. It rejects once.
- `defaultFetch` reads `globalThis.fetch` at call time, not import time. A host may inject any compatible function.
- `Observer.event` must not throw into the request path.
- Auth types hold data only. There is no resolution, storage, or refresh logic.
- `AuthMaterial` is secret-bearing and is never serialized. Diagnostics use a safe projection with a `source` label such as `stored` or `env:OPENAI_API_KEY`.
- `SecretSource` has `read` only. The core never runs a command.

## Tests

**Proof:** unit

Abort during `systemSleep` rejects once. Defaults satisfy their interfaces. An observer narrows on `event.type`, including a `refresh.end` with no `requestId`. `defaultFetch` is lazy. An auth projection carries `source` and no key material.

## Out of scope

Resolution, storage, refresh, and event emission. C4, C5, and D2 add them.
