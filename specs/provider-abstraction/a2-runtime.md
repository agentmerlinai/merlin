# A2 Portable runtime primitives

**Needs:** [A1](a1-build.md)

## Goal

Make the package depend on no platform global. Every primitive is pure TypeScript and deterministic.

## Contract added

- `src/json/types.ts`: `JsonValue`, `JsonSchema`.
- `src/json/canonical.ts`: `canonicalJson(value)`.
- `src/runtime/freeze.ts`: `deepFreeze(value)`.
- `src/runtime/utf8.ts`: `encodeUtf8`, `decodeUtf8`, `createUtf8Decoder()` with `write(bytes)` and `end()`.
- `src/runtime/sha256.ts`: `sha256Hex(text)`.
- `src/runtime/ids.ts`: `createIdFactory({ now, random })`.
- `src/runtime/url.ts`: `parseUrl`, `assertSafeUrl`, `joinUrl`.

## Rules

- No use of `crypto`, `TextDecoder`, `TextEncoder`, `URL`, `URLSearchParams`, `structuredClone`, `Buffer`, `process`, `BigInt`, or `performance`. I2 enforces this.
- `canonicalJson` sorts object keys by code unit, preserves array order, keeps strings exact, and rejects `NaN`, `Infinity`, `-0`, `undefined`, and cycles.
- SHA-256 is pure and returns 64 lowercase hex characters. WebCrypto is not a second path.
- The UTF-8 decoder keeps an incomplete multibyte sequence across `write` calls. `end` rejects a truncated tail.
- `deepFreeze` freezes nested objects and arrays and rejects a cycle.
- `createIdFactory` produces a time-ordered, process-unique identifier from injected ports. It is documented as non-cryptographic.
- `assertSafeUrl` rejects user info, a non-http protocol, and a fragment. `joinUrl` never produces a double slash.

## Tests

**Proof:** unit

NIST vectors for the empty string and `abc`. Unicode and emoji round-trip. Split every multibyte sequence at every byte boundary. Canonical output is identical under a non-English default locale. Rejection matrix for non-finite numbers, `-0`, and cycles. Deep freeze blocks nested mutation. Ten thousand ids are unique and non-decreasing. URL matrix: user info, `ftp:`, fragment, empty, relative join.

## Out of scope

Network, auth, cache keys, and schema validation. C1, C2, F1, and D3 add them.
