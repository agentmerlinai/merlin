# I1 JSON Schemas

**Needs:** [B7](b7-catalog-serve.md), [D4](d4-chat-stream.md)

## Goal

Publish machine-readable schemas so a host can validate files before it builds objects.

## Contract added

- `schemas/descriptor.schema.json`: one descriptor for all four kinds.
- `schemas/catalog.schema.json`: a catalog snapshot.
- `schemas/price.schema.json`: a price snapshot.
- `schemas/config.schema.json`: a host config with providers, prices, namespace, cache policy, and scope.
- `schemas/chat-request.schema.json` and `schemas/chat-result.schema.json`: the public chat shapes, including tools and response format.
- `src/schema.ts`: `SCHEMA_FILES` and `schemaPath(name)`.

## Rules

- A schema matches the TypeScript type exactly. A mandatory field in one is mandatory in the other.
- Schemas use draft 2020-12 and are self-contained through `$defs`. No remote `$ref`.
- Close fixed-shape objects with `additionalProperties: false`. Keep declared open maps open, with `additionalProperties` validating each value against its type.
- Each schema carries a stable `$id` under `https://merlin.dev/schemas/<name>.json`.
- The package ships the files. It does not validate at runtime and does not load a validator.
- The host parses files. The package accepts parsed objects.
- A change that rejects a previously supported document is breaking. Do not treat every schema change as a minor release.
- `ajv` is a dev dependency only.

## Tests

**Proof:** unit, guard

Shared positive and negative fixtures per schema and variant, checked in both directions against TypeScript and the schema. Required fields, value types, extra keys on closed objects, and arbitrary keys with valid and invalid values on open maps. Fresh object literals for TypeScript excess-property checks. `SCHEMA_FILES` paths exist after pack. No remote `$ref`.

## Out of scope

Boundary and doc guards, and the release gate. I2 and I3 add them.
