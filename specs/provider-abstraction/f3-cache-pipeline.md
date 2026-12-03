# F3 Cache in the pipeline

**Needs:** [D4](d4-chat-stream.md), [E3](e3-rerank.md), [F2](f2-cache-store-policy.md)

## Goal

Serve cached results without changing behaviour or billing twice.

## Contract added

- `src/cache/pipeline.ts`: read stage, write stage, and the `cache` call option (`off`, `read`, `read-write`, `refresh`).
- `src/cache/billing.ts`: `applyHitCost`.
- Kernel wiring: `namespace`, `cachePolicies`, `requireAuthOnCacheHit`.
- Events `cache.hit`, `cache.miss`, `cache.write`, `cache.skip`.

## Rules

- Intersect policy and call capabilities. An omitted call option uses the policy. `refresh` bypasses read and join and writes only under `read-write`. No option grants a capability denied by policy.
- Bypass when F1 yields no scope. Pass the operation signal to every store call.
- A hit returns the stored value with `meta.cache = "hit"`, `cost.total = 0`, provenance `cached`, and `cost.saved` equal to the original total when known.
- A hit keeps the original usage for audit, with no billable components. Neither usage nor saved is a new charge.
- A hit is semantically equal to a miss, excluding volatile metadata.
- Write only after full success, validation, and pricing. Errors, partial streams, and cancellation before commit never publish a record.
- Resolve TTL as `cacheTtlMs ?? policy.ttlMs`. Reject a negative or non-finite override before I/O. Set expiry from the injected clock at write time. A hit does not extend the TTL.
- Namespace is part of the key. Two namespaces never share a record.
- `requireAuthOnCacheHit` defaults to false. When true, resolve auth before the read.
- The cache is not an authorization boundary. The host authorizes first.
- No effective read or write yields `meta.cache = "bypass"` and one `cache.skip` event.

## Tests

**Proof:** unit

Compare hit and miss except volatile metadata. Verify retained usage and zero charge. The same request in two namespaces or scopes invokes the adapter twice. Exercise the policy and option matrix, including refresh under every policy. Verify no read or write without a scope, no write on error or abort at commit, and no TTL extension on hit. TTL override and policy fallback. Auth on hit both ways. One event per outcome. Recreate a client with `allowNetwork: false`, the same scoped record, and a fetch port that throws; verify zero fetch calls.

## Out of scope

Concurrent join and prompt-cache warming. F4 and G2 add them.
