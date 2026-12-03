# A4 Model descriptors

**Needs:** [A1](a1-build.md), [A2](a2-runtime.md)

## Goal

Make model identity immutable, credential-blind, and JSON-serializable.

## Contract added

- `src/model.ts`: `ProviderId`, `ModelKind`, `Modality`, `ModelKey`, `DescriptorBase`, `ChatDescriptor`, `ClassifierDescriptor`, `EmbeddingDescriptor`, `RerankDescriptor`, `ModelDescriptor`.
- `DescriptorBase` fields: `kind`, `provider`, `id`, `name`, `api`, `baseUrl?`, `input`, `limits`, `capabilities`, `headers?`, `revision?`.
- Capability flags: `streaming`, `tools`, `json`, `thinking`, `deterministic`, `structuredOutputs` (`strict`, `json`, `none`), `strictTools`.
- `modelKeyString`, `parseModelKey`, `assertDescriptor`, `assertUniqueKeys`, `freezeDescriptor`, and a guard per kind.

## Rules

- `kind` is required. There is no chat default.
- An unknown kind, a missing field, or an extra field is rejected. Numbers are finite and non-negative.
- A descriptor is rejected if it carries a secret, an auth header, or a signed URL.
- A key is unique on `(provider, kind, id)`. The same `id` in two kinds is valid.
- Output is deep-frozen. Callers cannot mutate identity.
- `revision` is optional and participates in cache keys. `api` is required; B1 fills it from provider defaults before this validation runs.
- There is no free-form metadata bag and no model-internals data.

## Tests

**Proof:** unit

A shape matrix per kind. Duplicate key rejection. Cross-kind acceptance. Mutation after `freezeDescriptor` fails. JSON round-trip equality. Secret-shaped values are rejected. Capability defaults and unknown capability values are rejected.

## Out of scope

Pricing, provider binding, and messages. B1, B4, and A5 add them.
