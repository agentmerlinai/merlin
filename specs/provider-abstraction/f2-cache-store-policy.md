# F2 Cache store and policy

**Needs:** [A7](a7-ports-and-auth-types.md), [F1](f1-cache-key.md)

## Goal

Store cache records with a hard TTL and bounded size.

## Contract added

- `src/cache/types.ts`: `CacheRecord` (schema 1), `CacheStore`, `CachePolicy`.
- `src/cache/store.ts`: `createMemoryCacheStore(policy, clock)`, `assertCacheRecord`.
- `src/cache/policy.ts`: `DEFAULT_POLICY`, `resolvePolicy(kind, override)`.
- `CacheStore.get`, `set`, and `delete` take an `AbortSignal`.

## Rules

- `expiresAt` is authoritative. A store never returns a record whose `expiresAt` is in the past.
- The caller supplies expiry. The store checks it with its injected clock and does not compute TTL.
- `maxEntries` and `maxBytes` are enforced by evicting the oldest record first. A store that cannot enforce a limit rejects a write with an explicit error.
- `DEFAULT_POLICY` entries carry both bounds, so a default store can enforce them.
- A write replaces an existing key. It never extends another key's TTL.
- `set` checks cancellation atomically at commit. Cancellation before commit leaves the store unchanged, including any proposed eviction or replacement.
- A read with a schema mismatch deletes the record and returns `undefined`.
- Record fields are frozen on read and on write.
- Defaults: embedding and rerank are `read-write` with a long and a medium TTL. Chat and classifier are `off`.
- An unknown kind or a negative TTL is rejected at construction.

## Tests

**Proof:** unit

TTL expiry with a fake clock. Oldest-first eviction at both limits. An unbounded store rejects a write. Schema mismatch deletion. Replacement does not touch other keys. Policy defaults and override. Frozen output. Cancel a pending write before commit and verify no replacement and no eviction. Cancelled get and delete.

## Out of scope

Key computation and pipeline integration. F1 and F3 add them.
