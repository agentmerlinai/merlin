# C5 OAuth login and refresh

**Needs:** [C4](c4-auth-precedence-and-store.md)

## Goal

Keep an OAuth token fresh under the store lock without losing a good token.

## Contract added

- `src/auth/oauth.ts`: `login`, `ensureFresh`, `toAuthMaterial`, `createStoredOAuthResolver`, `oauthError`.
- `ensureFresh(provider, credential, { signal, minOAuthValidityMs }, store)`.
- `createStoredOAuthResolver` returns the resolver C4 accepts.

## Rules

- Callers that need the same provider refresh join one pending attempt.
- The attempt rechecks expiry under `store.modify` before refreshing and writing.
- A token with more than `minOAuthValidityMs` remaining is returned as is. No network call.
- A failed refresh preserves the stored token. All waiters get the same `auth` failure. None falls back to an environment key. After settlement a later call can start a new attempt.
- A rotated refresh token replaces the old one in the same `modify`.
- `login` sends prompts through `AuthInteraction`. It does not read stdin, open a browser, or read env directly.
- No token value appears in an error, a warning, or an event. Only provider and source appear.
- An aborted interaction stops before a write.

## Tests

**Proof:** unit

Concurrent stale reads trigger one refresh; fresh reads trigger none. Concurrent failure: one provider call, unchanged credential, `auth` for every waiter despite an ambient key. A later call can retry. Rotated token persists. Abort during prompt writes nothing. Error text has no token.

## Out of scope

Device code flows and callback servers. They are host or preset code.
