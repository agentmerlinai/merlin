# F1 Cache key

**Needs:** [A2](a2-runtime.md), [D4](d4-chat-stream.md), [E3](e3-rerank.md)

## Goal

Produce one deterministic key per logical request, on every runtime.

## Contract added

- `src/cache/key.ts`: `CacheKeyInput`, `cacheKey(input)`, `resolveCacheScope`.
- `cacheKey` fields: `namespace`, `scope`, `modelKey`, `modelRevision`, `api`, `adapterVersion`, `request`, `outputOptions`.
- `resolveCacheScope(call, client)` returns a non-empty scope or `undefined`.
- `CreateAiOptions.cacheScope` and `CallOptions.cacheScope` are stable, non-secret deployment identifiers.

## Rules

- The key is `sha256Hex(canonicalJson(input))` and is 64 lowercase hex characters. Both helpers come from A2.
- The key includes namespace and scope, model identity and revision, API id, adapter version, canonical request, and output-affecting options such as `dimensions`, `task`, `topN`, `responseFormat`, and `toolChoice`.
- Exclude routing inputs (`apiKey`, `baseUrl`, `env`, `fetch`, `headers`), credentials, request IDs, timestamps, observer data, timeouts, and retry settings.
- Strings stay exact. No Unicode, case, or whitespace normalization.
- No scope means bypass. A per-call `apiKey` or `baseUrl` override requires an explicit per-call scope; otherwise bypass even when a client scope exists.
- A scope asserts the same deployment: endpoint, account, and output-affecting transport. Never derive it from a credential or header value.
- The same input yields the same key on Node, Deno, Chromium, Firefox, WebKit, and React Native.

## Tests

**Proof:** unit

Golden key vectors committed as fixtures and run in every Vitest project. Field-substitution matrix: each included field changes the key, each excluded field does not. Locale independence under a non-English default locale. Non-finite and `-0` rejection. Scope precedence, different deployments under one namespace, no-scope bypass, and bypass for each routing override without a per-call scope.

## Out of scope

Storing records, policy, and hit semantics. F2 and F3 add them.
