# H8 Provider presets and prices

**Needs:** [H1](h1-responses-chat.md) to [H7](h7-cohere-rerank.md)

## Goal

Ship provider data that a host can register without writing code.

## Contract added

- `providers/openai.ts`: Responses API, API-key auth, chat, embedding, and classifier descriptors.
- `providers/anthropic.ts`: Messages API, API-key auth, chat descriptors.
- `providers/ollama.ts`: Responses API, keyless local base URL, chat descriptors.
- `providers/index.ts`: one factory per provider returning `{ provider, apis }`.
- `prices/bundled.json`: initial price snapshot with source id and version.

## Rules

- A preset exports data plus its adapters. It never imports the kernel, a client, a store, or a port implementation.
- A factory takes an optional base URL override and returns frozen values.
- Descriptors declare limits, capabilities, revision, and the structured-output capability. They carry no secret.
- OpenAI declares `gpt-6.2-astra` descriptors with `structuredOutputs: "strict"` and `strictTools: true`. Model ids, limits, capabilities, and prices are verified against provider documentation in this PR.
- Anthropic declares `claude-opus-5-5` descriptors with explicit prompt-cache lifetimes.
- Ollama uses `apiKey.resolve` returning an empty material with `source: "local"` and a placeholder key. It declares no prompt-cache lifetime.
- The bundled snapshot covers every shipped descriptor. A missing entry is a test failure.
- Presets stay behind subpath exports. The root entry does not load them. Importing one preset loads no other.

## Tests

**Proof:** protocol, guard

Register each preset and run one local-server scenario per kind. Descriptor coverage against the bundled snapshot. Keyless resolution. Frozen values. Import isolation: loading `providers/openai` loads no Anthropic module. Price lookup for every descriptor.

## Out of scope

Schemas, guards, and the release gate. I1 to I3 add them.
