# B1 Provider and adapter registry

**Needs:** [A4](a4-descriptors.md), [A7](a7-ports-and-auth-types.md)

## Goal

Separate provider identity from wire protocol, and dispatch on `(kind, api)`.

## Contract added

- `src/provider.ts`: `HeaderRules`, `Provider`, `defineProvider`, `applyProviderDefaults`, `resolveProviderApi`.
- `Provider` fields: `id`, `name`, `baseUrl?`, `headers?`, `auth`, `descriptors`, `defaults?`, `refresh?`.
- `src/api.ts`: `Adapter` (non-empty `version`), `AdapterContext<D>`, `AdapterRegistry`, `createAdapterRegistry`.
- `AdapterContext` fields: `model`, `auth`, `headers`, `baseUrl`, `fetch`, `env`, `signal`, `timeoutMs`, `requestId`.
- Registry methods: `register(kind, api, adapter)`, `get(kind, api)`, `entries()`.

## Rules

- A provider declares at least one auth method. A keyless local provider uses `apiKey.resolve` that returns an empty material with a `source`.
- `defineProvider` rejects an unknown kind in `defaults`, a missing descriptor `api` after defaults, and duplicate model keys. Distinct models may share a `(kind, api)` pair.
- The registry rejects a duplicate `(kind, api)` registration. It never overwrites. `get` returns `undefined` on a miss and never falls back to another API id.
- There is no provider-local override map. A private protocol is registered as another API id.
- An adapter declares a non-empty `version`. The kernel puts it in the cache key.
- At invocation an adapter receives only `AdapterContext` and the operation request.
- Kind-specific typed accessors land with the operation that needs them, not here.

## Tests

**Proof:** unit

Defaults fill. Missing `api` fails. Two model ids share one `(kind, api)`. Duplicate registration fails. Miss returns `undefined`. The context is frozen. A keyless provider resolves an empty material with a source.

## Out of scope

Dispatch execution, typed accessors, and auth resolution. D1, D4, E1 to E3, and C4 add them.
