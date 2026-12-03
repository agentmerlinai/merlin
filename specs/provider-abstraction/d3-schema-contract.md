# D3 Schema contract

**Needs:** [A2](a2-runtime.md), [A5](a5-messages-and-tools.md)

## Goal

Guarantee one portable JSON Schema subset across providers, and reject unsupported requests before I/O.

## Contract added

- `src/json/schema.ts`: `validateSchema`, `validateAgainstSchema`, `assertPortableSchema`, `assertCapability`.
- `SchemaIssue` with `path` and `message`. `validateAgainstSchema` returns issues and never throws.
- `assertCapability(descriptor, request)` checks structured output and strict tool support.

## Rules

- The portable subset is the intersection of the provider strict subsets: root `object`, `properties`, every property listed in `required`, `additionalProperties: false`, arrays with `items`, `enum`, `const`, `anyOf` or `oneOf` outside the root, and numeric and string bounds.
- `$ref`, `patternProperties`, and root `anyOf` are rejected.
- Optional data uses a required nullable union. A schema with an optional property is rejected.
- The declared schema is validated before any I/O. A violation is `invalid_request`.
- A schema-bound result is validated after parse. A violation is `server`.
- A descriptor capability of `structuredOutputs: "none"` or `strictTools: false` with the matching request yields `unsupported`. There is no silent downgrade.
- Validation is structural. It does not resolve remote references or fetch anything.

## Tests

**Proof:** unit

Accept and reject matrix for every allowed and banned keyword. Nested objects and arrays. Nullable required unions. Root `anyOf` rejected. Output validation catches a wrong type, a missing key, and an extra key. Capability gate for strict, json, and none. No downgrade.

## Out of scope

Provider field mapping. H2 and H4 add it.
