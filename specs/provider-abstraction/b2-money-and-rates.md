# B2 Money and rates

**Needs:** [A6](a6-errors-and-envelope.md)

## Goal

Represent money as integers and define rate data with no float path.

## Contract added

- `src/pricing/money.ts`: `NanoUsd`, `usdToNano`, `nanoToUsd`, `tokenCost`, `unitCost`, `sumComponents`.
- `src/pricing/rates.ts`: `ModelPrice`, `TokenRates`, `PriceSourceInfo`, `PriceRecord`, `PriceSnapshot`, `assertPrice`, `assertRates`.
- `ModelPrice` units: `tokens`, `request`, `search`, `free`.
- `TokenRates`: `input`, `output`, `cacheRead`, `cacheWrite`, `cacheWrite1h?`, `tiers?`.

## Rules

- Token cost is `round(tokens * usdPerMillion * 1000)`. Unit cost is `round(count * usdPerUnit * 1e9)`. Round once per component.
- A total is the exact integer sum of components. Never aggregate with floats.
- Reject `NaN`, `Infinity`, negatives, and a rate given as a string. Reject a result outside the safe-integer range.
- Tier thresholds are strictly increasing and expressed in input tokens. A tier repeats every ordinary rate.
- `free` carries no rate. `usdToNano` and `nanoToUsd` are display helpers only and are not used in cost math.
- There are no `image` or `second` units. Image generation is out of scope.

## Tests

**Proof:** unit, property

Property test: component sum equals total and every value is an integer. Rounding boundaries at `0.5` nano-USD. Rejection matrix for non-finite, negative, and string rates. Tier order validation. Overflow guard.

## Out of scope

Book construction, tier selection, and provenance. B3 and B4 add them.
