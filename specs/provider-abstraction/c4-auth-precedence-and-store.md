# C4 Auth precedence and credential store

**Needs:** [A7](a7-ports-and-auth-types.md), [B1](b1-provider-and-registry.md)

## Goal

Resolve one credential per call with a fixed precedence and one serialized write path.

## Contract added

- `src/auth/resolve.ts`: `resolveAuth`, `resolveKeyless`, `AuthResolutionError` with codes `auth.missing`, `auth.conflict`, and `auth.expired`.
- `src/auth/store.ts`: `CredentialStore` port, `createMemoryCredentialStore`, and a per-provider write queue.

## Rules

- Precedence: per-call key, stored credential, ambient environment. A stored credential owns the provider, so an environment key is not mixed in.
- A per-call key applies to one call and is never stored.
- `modify` is the only write path. Two concurrent calls serialize per provider.
- A `modify` callback that throws leaves the stored value unchanged.
- `list` never executes a secret command. It returns provider and type only.
- A stored OAuth credential without a resolver fails as `auth`, not as an ambient fallback. C5 supplies the resolver.
- No API key, token, or header value reaches a catalog, price, cache key, error, or event. Errors name the source, not the value.
- The keyless path returns an empty key and a real `source`.

## Tests

**Proof:** unit

Full precedence matrix, including stored OAuth with and without a resolver and with ambient auth configured. Conflict detection. Concurrent `modify` serialization. A throwing callback preserves state. Keyless resolution. Error text never contains a key.

## Out of scope

OAuth login, refresh, expiry, and lock. C5 adds them.
