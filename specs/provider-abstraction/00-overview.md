# Provider abstraction build plan

**Normative sources.** This page owns order, dependency graph, ledger, and PR rules. Each spec file owns one PR contract. `Provider-Abstraction.md` owns rationale and invariants. `tests/invariants.json` owns the invariant-to-test mapping (added by I3). Code and tests own type bodies and behavior. A spec never copies a type body.

## What gets built

One workspace package, `packages/ai` (`@merlin/ai`), with no `@merlin/*` dependency. It owns model access: identity, auth, protocol adapters, catalogs, prices, caches, usage, errors, and observability. It does not own the agent, routing, UI, or persistence.

Provider holds identity, adapter holds protocol, kernel holds policy. Host ports supply storage, transport, clock, and secrets.

Runtimes: Node ≥22, Deno, Chrome, Safari, Firefox on desktop, mobile, and tablet, and React Native (Hermes/Metro). Pure TypeScript. tsc-only build. Zero runtime dependencies. No Node builtins. No DOM lib.

Kinds: `chat`, `classifier`, `embedding`, `rerank`.

## Document roles

| Concern | Sole source |
|---|---|
| Type bodies | `packages/ai/src/**` |
| Per-PR contract and tests | the spec file |
| Invariant ID, statement, why | `Provider-Abstraction.md` §13 |
| Invariant to spec and test mapping | `tests/invariants.json` |
| Order, dependencies, ledger, PR rules | this page |
| JSON Schemas | `packages/ai/schemas/*.json` |
| Rationale, rejected alternatives, glossary | `Provider-Abstraction.md` |

## Milestones

| Order | Milestone | Specs | Entry needs |
|---|---|---|---|
| 1 | A Substrate | A1–A7 | none |
| 2 | B Data plane ∥ C Edge | B1–B7, C1–C5 | A4, A7 |
| 3 | D Kernel | D1–D5 | B7, C1, C5 |
| 4 | E Kinds | E1–E3 | D4 |
| 5 | F Response cache | F1–F4 | D4, E3 |
| 6 | G Prompt cache | G1–G2 | F3, F4 |
| 7 | H Adapters | H1–H8 | D4, D3, E1–E3, G1 |
| 8 | I Guards and release | I1–I3 | H8 |

Internal order:

- A: `A1 → A2 → A3 → A4 → {A5, A6, A7}`
- B: `B1`; `B2 → B3 → B4`; `B5 → B6 → B7`
- C: `C1 → C2`; `C1 → C3`; `C4 → C5` (C4 needs B1)
- D: `D1 → D2`; `D3` after A5; `D4` after D2, D3; `D5` after D2, B5, B7
- E: `E1`, `E2`, `E3` in parallel after D4
- F: `F1 → F2 → F3 → F4`
- G: `G1` after F3; `G2` after G1, F4
- H: `H1 → H2`; `H3 → H4`; `H5`, `H6`, `H7` in parallel; `H8` last
- I: `I1` after B7; `I2` after H8; `I3` after I1, I2

B and C run concurrently. They share A7. C4 also needs B1.

## PR rules

1. One contract or one behaviour family per PR. Never auth with retry, or catalog with price.
2. Every PR leaves the build green. Its tests exercise what it adds.
3. A pure unit lands before its first consumer. A port lands with a default and a failure-path test.
4. One spec file per PR, under 1000 tokens. The spec names symbols, rules, and tests only.
5. Under 500 added lines: code plus tests. The ledger publishes the split. One spec exceeds 500 and carries a size note: [D4](d4-chat-stream.md). No spec exceeds 1000 lines.
6. No forward dependency: a PR imports no file added by a later PR.
7. No compatibility layer, alias, or deprecated form.
8. Tests hit real code paths through real local protocol servers. No fetch stubs.
9. No second source of truth. Specs change with the contract in the same PR. The design doc changes only when a decision changes.

## Spec template

Every spec file holds these sections, in this order: Goal · Contract added · Rules · Tests · Out of scope. D4 and I2 add a Size note. `Out of scope` ends with the forward owner, so the roadmap can read each PR's next step. `Tests` opens with a `Proof` line naming one or two kinds: `unit` (pure matrices), `protocol` (real local servers), `property` (generated or seeded samples), `guard` (static, schema, document, or release checks). Each `Tests` sentence is one check the roadmap shows, so the section states behaviour a reviewer can verify. The spec names files and symbols. It never restates a type body or the invariant table.

## Ledger

Code is shipped source, schemas, scripts, and build configuration. Tests are test
files, fixtures, protocol servers, and test harness. Every row's two columns sum
to its PR budget. The counts are planning allocations: they start from each spec's
`Tests` section and round to ten lines.

| Spec | PR concern | Code | Tests |
|---|---|---|---|
| **A Substrate** | | **940** | **1140** |
| A1 [build](a1-build.md) | package, tsc ES2020, exports, Vitest projects, Deno spike | 110 | 80 |
| A2 [runtime](a2-runtime.md) | structural types, pure UTF-8 and SHA-256, canonical JSON, freeze, ids, URL | 160 | 180 |
| A3 [test substrate](a3-test-substrate.md) | scenario protocol servers, fixtures, CORS, request recorder | 0 | 350 |
| A4 [descriptors](a4-descriptors.md) | 4 kinds, keys, guards, capability flags | 220 | 180 |
| A5 [messages and tools](a5-messages-and-tools.md) | normalized messages, content blocks, tools, response format | 120 | 100 |
| A6 [errors and envelope](a6-errors-and-envelope.md) | codes, retry set, usage, cost, result meta | 150 | 130 |
| A7 [ports and auth types](a7-ports-and-auth-types.md) | fetch, byte stream, clock, sleep, random, observer, secrets, auth | 180 | 120 |
| **B Data plane** | | **1110** | **950** |
| B1 [provider and registry](b1-provider-and-registry.md) | provider identity, adapter registry, context | 150 | 130 |
| B2 [money and rates](b2-money-and-rates.md) | nano-USD, rate cards, tiers | 140 | 120 |
| B3 [price book and store](b3-price-book-and-store.md) | merge, version, snapshot store | 160 | 140 |
| B4 [cost](b4-cost.md) | tiers, cache writes, billed, provenance | 180 | 160 |
| B5 [catalog snapshots](b5-catalog-snapshots.md) | revision hash, validate, store | 170 | 130 |
| B6 [catalog overlay](b6-catalog-overlay.md) | merge rules and warnings | 160 | 140 |
| B7 [catalog serve](b7-catalog-serve.md) | sync reads, price join, atomic publish | 150 | 130 |
| **C Edge** | | **870** | **720** |
| C1 [transport envelope](c1-transport-envelope.md) | headers, base URL, URL safety, timeout | 160 | 120 |
| C2 [byte streams](c2-byte-streams.md) | fetch reader and XHR transports | 130 | 90 |
| C3 [retry and SSE](c3-retry-and-sse.md) | backoff policy, SSE parser | 180 | 170 |
| C4 [auth precedence](c4-auth-precedence-and-store.md) | precedence and serialized store | 220 | 170 |
| C5 [OAuth](c5-oauth.md) | login, refresh join, no fallback | 180 | 170 |
| **D Kernel** | | **1170** | **920** |
| D1 [pipeline](d1-pipeline.md) | createAi, stage runner, options | 230 | 190 |
| D2 [retry, abort, events](d2-retry-abort-events.md) | loop, cancellation, observer | 240 | 190 |
| D3 [schema contract](d3-schema-contract.md) | portable schema subset, capability gate | 220 | 160 |
| D4 [chat stream](d4-chat-stream.md) | pull stream, tools, structured output | 300 | 240 |
| D5 [catalog refresh](d5-catalog-refresh.md) | atomic refresh, offline startup | 180 | 140 |
| **E Kinds** | | **470** | **440** |
| E1 [classifier](e1-classifier.md) | typed questions and answers | 180 | 160 |
| E2 [embedding](e2-embedding.md) | batch shape and order | 150 | 140 |
| E3 [rerank](e3-rerank.md) | ids, top-N, ordering | 140 | 140 |
| **F Response cache** | | **700** | **740** |
| F1 [key](f1-cache-key.md) | canonical key and scope | 150 | 160 |
| F2 [store and policy](f2-cache-store-policy.md) | TTL, eviction, policy | 190 | 200 |
| F3 [pipeline](f3-cache-pipeline.md) | cache stages and billing | 210 | 210 |
| F4 [single-flight](f4-single-flight.md) | join, detach, cost assignment | 150 | 170 |
| **G Prompt cache** | | **320** | **320** |
| G1 [metadata](g1-prompt-cache.md) | retention tiers and cache usage | 150 | 150 |
| G2 [warmer](g2-cache-warmer.md) | replay-safe prefetch | 170 | 170 |
| **H Adapters** | | **1490** | **1180** |
| H1 [Responses chat](h1-responses-chat.md) | OpenAI Responses core | 260 | 210 |
| H2 [Responses tools](h2-responses-tools-structured.md) | strict tools and structured output | 170 | 130 |
| H3 [Anthropic chat](h3-anthropic-chat.md) | Messages core | 270 | 210 |
| H4 [Anthropic tools](h4-anthropic-tools-structured.md) | strict tools, structured output, cache markers | 180 | 140 |
| H5 [OpenAI embeddings](h5-openai-embeddings.md) | embedding protocol | 110 | 90 |
| H6 [OpenAI classifier](h6-openai-classifier.md) | logprob answers | 120 | 100 |
| H7 [Cohere rerank](h7-cohere-rerank.md) | rerank protocol | 160 | 130 |
| H8 [presets and prices](h8-presets-and-prices.md) | openai, anthropic, ollama, bundled snapshot | 220 | 170 |
| **I Guards and release** | | **600** | **470** |
| I1 [JSON Schemas](i1-json-schemas.md) | published schemas and parity tests | 190 | 180 |
| I2 [guards](i2-architecture-guards.md) | import, portability, and doc drift guards | 230 | 150 |
| I3 [release gate](i3-release-gate.md) | invariant map, standalone install | 180 | 140 |

Total: 44 specs, 7,670 code + 6,880 tests = 14,550 lines, average 331.

## Adapter map

| Kind | Adapter specs |
|---|---|
| chat | H1, H2 (OpenAI Responses), H3, H4 (Anthropic Messages) |
| classifier | H6 (OpenAI logprobs) |
| embedding | H5 (OpenAI embeddings) |
| rerank | H7 (Cohere rerank) |

Chat Completions is deferred to v2. It adds an adapter behind the existing `ChatApi`. vLLM has no Responses endpoint and stays out.

## Invariants

The design doc lists I-1 to I-25, I-27, and I-28. I-26 is retired. [I3](i3-release-gate.md) proves the full mapping.
