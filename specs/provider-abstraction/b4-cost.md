# B4 Cost calculation

**Needs:** [A6](a6-errors-and-envelope.md), [B3](b3-price-book-and-store.md)

## Goal

Turn usage and a price into an exact cost with explicit provenance.

## Contract added

- `src/pricing/cost.ts`: `calculateCost`, `selectTier`, `provenanceFor`, `zeroCost`.
- `calculateCost({ usage, price, priceBookVersion, billed? })` accepts `Usage | null` and `ModelPrice | undefined`.
- `billed` carries a provider total in integer nano-USD and optional components in the A6 `Cost` shape.

## Rules

- Tier input is `input + cacheRead + cacheWrite + (cacheWrite1h ?? 0)` using A6 disjoint counts.
- The highest tier whose `inputTokensAbove` is below the total input applies to the whole request.
- Ordinary and one-hour writes are priced separately. Use the tier `cacheWrite1h` rate when present; otherwise use its ordinary `cacheWrite` rate. Sum both into `components.cacheWrite`.
- A billed total wins even without usage or price, including billed `0`. Preserve billed components when supplied; otherwise `components` is `null`. Never mix estimates into billed components.
- Without a billed total, a `free` price yields `0` with provenance `free`. A missing price, missing usage, or incompatible usage yields `unknown` with `total: null`.
- A known estimate may be `0` with provenance `estimated`.
- A cached result yields `0` with provenance `cached`; the caller sets `saved`.
- An unknown price adds one `Warning` with code `price.unknown` when no billed total settles the cost.

## Tests

**Proof:** unit

The four design examples. Every tier boundary, including a crossing caused only by one-hour writes. Combined write charges with and without a one-hour rate. Billed with and without a breakdown or usage. Null usage versus zero usage. Billed, estimated, free, and cached zero stay distinct. One warning per request.

## Out of scope

Cache hit detection and `saved` assignment. F3 adds them.
