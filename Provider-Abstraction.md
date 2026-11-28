# Merlin AI Provider Abstraction

**Status:** Design proposal, revision 2
**Date:** 2026-11-28
**Package:** `@merlin/ai`, a standalone package inside the Merlin monorepo
**Boundary:** No dependency on any other Merlin module

## How to read this document

This document explains **why** the module has this shape. It is not the contract.

| Question | Read |
|---|---|
| What is built, in what order, at what cost | [specs/provider-abstraction/00-overview.md](specs/provider-abstraction/00-overview.md) |
| What one pull request must add and prove | its spec file under `specs/provider-abstraction/` |
| What the types and bodies are | `packages/ai/src/**` |
| Which invariant is proved by which test | `packages/ai/tests/invariants.json` |
| Why a decision was made, or rejected | this document |

**Single source per concern.** Type bodies live in code. Per-PR rules and tests live in the spec. Order, dependencies, and budgets live in the overview. Invariant statements live in §13; the proof mapping lives in `tests/invariants.json`. Schemas live in `packages/ai/schemas`. This document carries no normative contract, so it rarely changes.

| Layer | Sections | Reader | Purpose |
|---|---|---|---|
| 1 | §1–§4 | Product and architecture review | Decide the shape and scope |
| 2 | §5–§11 | Implementers and integrators | Understand the mechanics |
| 3 | §12–§15 | Reviewers and maintainers | Verify guarantees and constraints |
| 4 | §16–§17 and appendices | Planners and adapter authors | Plan work and map pi concepts |

Most sections start with the decision in bold. Reasoning follows. Cross-references use `§` and invariant IDs. Spec IDs such as A2 or D4 refer to files in `specs/provider-abstraction/`.

---

## 1. Summary

**Merlin needs one stable boundary between what it asks a model to do and how a provider does it.**

| Question | Answer |
|---|---|
| Why does this module exist? | Merlin promises multi-provider runs, per-step model choice, cost control, audit, and on-prem or air-gapped operation. No current module owns that boundary. |
| What does it own? | Provider identity, auth, API adapters, model catalogs, prices, caching, usage, errors, and observability. |
| Where is the boundary? | The Merlin host calls typed operations. The package calls provider APIs through injected ports. The package never imports host code. |
| What does Merlin gain? | A new provider or protocol does not change the host. Models become data. Every call has exact cost and audit data. Offline startup works. |
| What is out of scope? | Agent loop, prompt construction, tool execution, routing, UI, persistence, and vector storage. |

The shape has six parts:

1. **One package.** `@merlin/ai` lives in the monorepo with no `@merlin/*` dependency.
2. **Three layers.** Provider, API adapter, and client kernel. Each changes at a different rate.
3. **Four kinds.** Chat, classifier, embedding, and rerank, each with a typed contract.
4. **One kernel.** Auth, cache, price, retry, validation, and observability run once for all kinds.
5. **Three caches and one price book.** Provider prompt cache, client response cache, snapshot cache, and a versioned price book.
6. **One portable core.** Node, Deno, browsers, and React Native run the same source with no platform API.

**What success looks like:**

- Merlin adds a provider without changing host code.
- Merlin adds a wire protocol without changing providers.
- Merlin runs with `allowNetwork: false` and a persisted catalog.
- Every result carries usage, cost, provenance, and version stamps.
- A client cache hit never bills the session twice.
- The package passes an isolated install with no Merlin modules present.
- The same test suite passes on Node, Deno, three browser engines, and a React Native device.

---

## 2. Why this module exists

**Merlin cannot treat model access as a vendor SDK wrapper.** Model access is a host-level concern. It needs its own boundary.

### 2.1 The gap

Merlin's architecture promises multi-provider runs, majority review, cost optimization, per-step model choice, and full audit. Those promises need a stable model reference and a uniform call contract. The repository has a web application, a theme package, and a UI package. The provider layer must start as an extractable package, not as code inside the host.

If Merlin does not draw this boundary, five failures follow:

1. Provider-specific code spreads into the host.
2. Each new model type adds another branch to every provider.
3. Prices drift between the catalog, the UI, and the billing record.
4. Cache hits and provider cache reads double-count cost.
5. Tests need live provider APIs and become slow and unreliable.

### 2.2 Forces and trade-offs

| Force | Tension | Design response |
|---|---|---|
| Model diversity | Vendors differ in auth, endpoints, payloads, and limits. The host API must stay stable. | Providers carry data and auth. Adapters carry protocol. The kernel carries policy. |
| Operation diversity | Chat, classification, embedding, and rerank have different shapes. | Four typed kinds share one pipeline. |
| Cost precision | Published prices use decimals and multiple units. Audit needs exact sums. | A separate price book and integer money. |
| Offline operation | On-prem and air-gapped hosts cannot fetch at startup. | Persisted catalog and price snapshots. Network is optional. |
| Cache value | Caching saves money and time, but stale or shared data is dangerous. | Exact-match keys, explicit namespaces, per-kind policy, and no default chat cache. |
| Extensibility | Integrators need to add providers without forking the core. | Small interfaces, one registry, and host ports. |
| Runtime diversity | Node, Deno, browsers, and React Native expose different globals. | Pure TypeScript primitives, structural port types, and a guard that bans platform APIs. |
| Audit | The host UI and audit log need structured facts, not log lines. | A normalized envelope and observer events. |

### 2.3 What pi teaches

Pi already proves the central split. Its provider owns identity, auth, catalog, and operations. Its API modules own wire protocols. Its models collection owns auth resolution, dispatch, and snapshots. Models are credential-blind data. The sync catalog read is last-known-good. Refresh is async and atomic. Streams have one terminal event. Usage and cost share one envelope. Fetch, env, abort, and hooks are injectable.

Appendix A maps pi concepts to Merlin concepts. The design keeps the proven split and changes the parts that do not fit Merlin.

### 2.4 Where pi is not enough

Pi does not cover embeddings or reranking. It repeats pipeline work per operation. Its prices are embedded floats, its caching is prompt-cache warming only, and its core depends on vendor SDKs. Merlin needs four first-class operations, one kernel, a separate price book, a client response cache, and a dependency-free portable core.

---

## 3. Design principles

**The design follows nine rules. Each answers a repeated failure mode.**

1. **Separate data from behavior.** Descriptors, prices, and snapshots are data. Providers and adapters are code. Data changes without a release. Code changes without a data migration.
2. **Use one kernel for cross-cutting concerns.** Auth, cache, price, retry, validation, and observability must behave the same for every operation.
3. **Put policy at the edge.** The package provides mechanisms. The host provides routing, budget policy, UI, and persistence.
4. **Fail explicitly.** Unknown prices are not zero. Missing adapters are not silent fallbacks. Invalid catalog entries are reported. A hidden fallback makes audit impossible.
5. **Make network optional.** Startup, catalog reads, and cache hits work without network.
6. **Test external contracts.** Tests survive an internal rewrite. They assert stream order, answer shape, vector shape, ranking order, cache semantics, and cost.
7. **Keep identity and money exact.** A model key is stable. Money uses integer units.
8. **Assume no host API.** If the module needs a byte decoder, a hash, a URL parser, or an ID, it ships a pure implementation. It never assumes a platform global exists.
9. **One portable schema subset.** Structured output and strict tools are constrained to the intersection of the supported providers, so a run can switch models without losing a guarantee.

---

## 4. Scope

**The package owns model access. It does not own the agent.**

| In scope | Out of scope |
|---|---|
| Provider definitions and registration | Agent loop and turn control |
| Auth methods and credential-store port | Login screens and UI |
| API adapters for supported protocols | Prompt construction and context compaction |
| Model descriptors and catalog snapshots | Tool definitions and tool execution |
| Price book and cost calculation | Routing, majority voting, fallback policy |
| Provider prompt-cache metadata and warmer | Session storage and audit persistence |
| Client response cache and single-flight | Vector database and retrieval |
| Usage, errors, retries, timeouts, abort | Config-file parsing and YAML/JSON loading |
| Structured output and strict tool contract | Context-reliability or presentation data |
| Observability events and redaction | Telemetry upload |
| Local test kit and conformance suites | Product analytics |

### 4.1 Package rules

- The package is `@merlin/ai` at `packages/ai`, standalone inside the monorepo.
- The root entry imports no adapter and no preset. Adapters and presets live behind subpath exports.
- No runtime dependency. No Node builtin. No DOM lib. Target ES2020, emitted as ESM by `tsc` alone.
- No `src/node` tree and no `./node` subpath. Nothing in the package needs a Node API.
- The host supplies `CredentialStore`, `SecretSource`, `CacheStore`, `CatalogStore`, `PriceStore`, `FetchPort`, `Clock`, `Sleep`, `Random`, and `Observer`.
- The host parses configuration files. The package accepts plain objects and ships JSON Schemas.
- Exports carry `types`, `import`, and `react-native` conditions, plus top-level `main` and `module` for Metro and Jest.
- Tests run the compiled artifact from `dist` on Node, Deno, and a browser. A React Native device checklist covers the remaining matrix.
- No telemetry, no update check, and no phone-home path.

### 4.2 What changes for Merlin

- The host resolves a `ModelKey` and calls `ai.chat.complete` or `ai.chat.stream`.
- The host UI reads observer events and the model catalog. It does not call providers.
- GoatDB stores catalog and price snapshots through host ports.
- A new provider is a preset, one or more adapters, price entries, and conformance tests.
- A new operation is a new kind and adapter contract, not a new branch in every provider.

### 4.3 Runtime matrix

| Runtime | Version | Notes |
|---|---|---|
| Node | ≥ 22.12 | Reference runtime. Tests and CI. |
| Deno | 2.x | Vitest runs through npm compatibility. `deno check` gates types. |
| Chrome | Current and previous | Desktop, Android phone, and tablet. |
| Safari | Current and previous | macOS, iOS phone, and iPad. |
| Firefox | Current and previous | Desktop. |
| React Native | Hermes, Metro, bare and Expo | Guarded APIs, XHR transport, device checklist. |

The core assumes no platform global. A guard fails the build on `crypto`, `TextDecoder`, `TextEncoder`, `URL`, `URLSearchParams`, `structuredClone`, `process`, `Buffer`, `require`, `setImmediate`, `for await`, and async generators.

---

## 5. Architecture

**Three layers separate identity, protocol, and policy. One kernel applies cross-cutting rules to all operations.**

```
┌──────────────────────────────────────────────────────────┐
│ Merlin host                                               │
│ host · UI · GoatDB                                        │
│                                                           │
│ implements: CredentialStore, SecretSource, CacheStore,    │
│ CatalogStore, PriceStore, FetchPort, Clock, Sleep,        │
│ Random, Observer                                          │
└───────────────────────────┬──────────────────────────────┘
                            │ typed operations, results, events
                            ▼
┌──────────────────────────────────────────────────────────┐
│ @merlin/ai                                                │
│                                                           │
│  ModelCatalog ──── Provider ──── AdapterRegistry          │
│        │               │              │                   │
│        └──────────── kernel ──────────┘                   │
│                         │                                 │
│    auth · cache · price · retry · validation · observe    │
└───────────────────────────┬──────────────────────────────┘
                            │ FetchPort + AdapterContext
                            ▼
                 Provider APIs / local runtimes
```

### 5.1 Layer responsibilities

| Layer | Owns | Changes when | Must not know |
|---|---|---|---|
| Provider | Identity, base URL, auth methods, catalog baseline, refresh, API defaults | A vendor, endpoint, or account model changes | Wire payloads, cache keys, prices |
| API adapter | Request encoding, stream decoding, provider error mapping | A protocol or provider quirk changes | Auth storage, cache, prices, host |
| Client kernel | Registry, auth resolution, catalog snapshots, cache, price, retry, validation, observability | Cross-cutting policy changes | Provider wire details |
| Host ports | Secrets, storage, transport, clock, observer | Deployment or persistence changes | Provider internals |

### 5.2 Dependency rules

1. The host depends on the package. The package never depends on the host.
2. An adapter depends on a descriptor and `AdapterContext`. It never depends on cache, pricing, or the credential store.
3. The kernel depends on ports. It never imports a concrete file, database, or UI module.
4. A preset depends on descriptors, auth helpers, and adapters. It never depends on the kernel.
5. Core code uses no platform global. The guard makes this executable.

The package has no workspace dependency. A dependency linter blocks `@merlin/*` imports. An isolated install proves the package works alone.

### 5.3 Package layout

| Path | Responsibility |
|---|---|
| `src/index.ts` | Public API |
| `src/model.ts` | Kinds, descriptors, keys, guards |
| `src/message.ts` | Messages, content blocks, tools, response format |
| `src/provider.ts` | Provider definition and defaults |
| `src/api.ts` | Adapter registry and adapter context |
| `src/client.ts` | `createAi` and the operation surface |
| `src/errors.ts`, `src/result.ts` | Error taxonomy and result envelope |
| `src/ports.ts` | Host ports and defaults |
| `src/runtime/` | Pure JSON, UTF-8, SHA-256, freeze, ids, URL helpers |
| `src/json/` | Portable schema validation |
| `src/auth/` | Auth types, precedence, credential store, OAuth |
| `src/cache/` | Key, store, policy, pipeline, single-flight, warmer |
| `src/pricing/` | Money, rates, price book, cost |
| `src/catalog/` | Snapshots, overlay, served catalog, refresh |
| `src/transport/` | Envelope, retry, SSE, byte streams |
| `src/observe/` | Events and request ids |
| `src/kernel/` | Pipeline, retry, abort, options, per-kind validation |
| `src/chat/`, `src/classify/`, `src/embed/`, `src/rerank/` | Kind contracts |
| `src/ops/` | Public operation methods |
| `apis/` | Protocol adapters |
| `providers/` | Provider presets |
| `schemas/` | Published JSON Schemas |
| `test/` | Scenario servers, fixtures, and suites |

### 5.4 Runtime flow

Every operation follows one path. Only the adapter call and the normalizer differ.

1. Validate the kind, the model identity, and the request.
2. Build a frozen canonical request snapshot.
3. Resolve the adapter and the cache scope. Compute a key only when response caching is eligible.
4. Resolve auth before the cache read when `requireAuthOnCacheHit` is set.
5. Read the cache when policy and call options permit it.
6. On an eligible miss, join a compatible in-flight execution.
7. Resolve auth for a new execution, then build the transport envelope.
8. Invoke the adapter with a fresh attempt timeout and composed cancellation.
9. Validate and normalize the raw result. Validate schema-bound output.
10. Compute usage and cost from the price book.
11. Write the cache record after full success.
12. Emit events and return the result with `ResultMeta`.

### 5.5 Why this shape

A boundary at the provider level would put auth and wire logic in the host. A boundary at the adapter level would leak auth, cache, and pricing into protocol code. The three-layer split gives each concern one home.

Each layer changes at a different rate. Model data changes with every catalog update. Protocols change less often. Cross-cutting policy changes rarely. One package keeps versioning and testing simple. Subpaths keep startup small.

A registry keyed by `(kind, api)` avoids a provider-by-protocol matrix. Providers do not carry override maps. A private protocol is registered as another API id. This is deliberately less configurable than the first draft: one dispatch path is easier to review and to reason about.

One kernel is the main correction to pi. Pi resolves auth and applies headers separately per operation. Merlin uses one pipeline, so a retry fix, a cache rule, or a cost change applies to all four kinds. The cache key needs the full canonical request and the adapter version, which an adapter cannot build alone.

Descriptors are data. Resolved models add price and version stamps. Finance can update prices without touching catalog data. Adapters never read prices. Ports are the cost of extraction: the package does not know whether secrets live in a file, a keychain, or GoatDB.

### 5.6 Stable boundaries

The public contract is stable across provider and adapter changes: model keys and descriptors, resolved models, operation requests, results, events, and errors, usage and cost, ports, registration, and observer events.

These are internal and free to change: wire payloads, stream decoders, provider field names, canonical encoding, retry and eviction internals, and cache store internals.

Versioning rules: the public API follows semver. An adapter `version` change invalidates its cache entries. `CatalogSnapshot.revision` and `PriceSnapshot.version` are recorded in every result.

---

## 6. Domain model

**A model is data. A provider is code. An adapter is protocol code. The kernel is policy.**

### 6.1 Model kinds

| Kind | Request | Result | Streaming | Default client cache |
|---|---|---|---|---|
| `chat` | Messages, tools, sampling, output limit, response format | Assistant message and events | Yes | Off |
| `classifier` | JSON state, images, typed questions | Typed answers and probabilities | No | Off |
| `embedding` | Text batch, dimensions, task | Vectors | No | On |
| `rerank` | Query, documents, top-N | Ordered scores | No | On |

The four kinds cover Merlin's stated needs. Image generation is additive later. A new kind adds a real operation contract, not an optional method on an existing model.

A model has exactly one kind. The same upstream id may exist as a chat model and an embedding model. They are different descriptors with different capabilities and prices.

### 6.2 Identity rules

- `(provider, kind, id)` is the unique key. Duplicate keys are rejected at registration.
- The same id across different kinds is allowed.
- `kind` is required. There is no implicit chat default.
- `api` is required after provider defaults are applied.
- `revision` is optional. Use it when provider behaviour changes without an id change. It participates in cache keys.
- Descriptors are immutable, credential-blind, JSON-serializable, and free of secrets.
- A descriptor declares limits, input modalities, and capability flags, including `structuredOutputs` and `strictTools`.
- Descriptors carry no free-form metadata bag and no model-internals data. Context-window and reliability presentation belong to the host UI.

### 6.3 Provider

The provider owns identity, base URL, default headers, auth methods, the catalog baseline, per-kind API defaults, and an optional refresh. It does not own cache, price, retry, or validation.

A provider declares at least one auth method. A keyless local provider uses an API-key method whose resolve step returns an empty material with a source label.

There is no provider-local adapter override map. A private protocol is another registered API id. There is no credential-aware listing method: the catalog is credential-blind.

### 6.4 Adapter

An adapter receives a descriptor, auth material, resolved headers and base URL, the fetch port, the environment, a signal, a timeout, and a request id. It returns raw content, raw usage, and optional billed cost. The kernel validates and normalizes.

Each kind has one adapter interface. Chat is a pull stream. Classifier, embedding, and rerank return a promise. An adapter declares a non-empty `version`, which is part of the cache key. The adapter contract is owned by the operation spec that first needs it.

The registry stores adapters by `(kind, api)`. A duplicate registration fails. A kind-specific typed accessor lands with its operation.

### 6.5 Catalog

The catalog joins descriptors with prices and version stamps. Reads are synchronous, frozen, and never throw. Publishing one provider state replaces descriptors, revision, and warnings together.

Snapshots carry a content-derived revision. Overlays merge provider baseline, dynamic snapshot, and host overrides, with one visible warning per rejected entry. A failed refresh keeps last-known-good state.

### 6.6 Symbol map

| Symbol family | Owning spec |
|---|---|
| JSON and runtime primitives | A2 |
| Descriptors and keys | A4 |
| Messages, blocks, tools, response format | A5 |
| Errors, usage, cost, result meta | A6 |
| Ports and auth types | A7 |
| Provider and adapter registry | B1 |
| Money, rates, price book, cost | B2, B3, B4 |
| Catalog snapshot, overlay, served catalog, refresh | B5, B6, B7, D5 |
| Transport envelope, retry, SSE, byte streams | C1, C2, C3 |
| Auth precedence, store, OAuth | C4, C5 |
| Client, options, pipeline, events | D1, D2 |
| Portable schema contract | D3 |
| Chat request, events, stream | D4 |
| Classifier, embedding, rerank | E1, E2, E3 |
| Response cache and warmer | F1, F2, F3, F4, G1, G2 |
| Protocol adapters | H1 to H7 |
| Provider presets and prices | H8 |
| JSON Schemas | I1 |

---

## 7. Operations

**All operations share one result envelope. Each kind adds only its own request and result fields.**

### 7.1 Shared envelope

Usage has a token variant and a units variant. The token variant counts input, output, cache read, ordinary cache write, an optional one-hour cache write, and an optional reasoning subset of output. Ordinary cache write excludes the one-hour count. A missing total is derived once.

Cost is integer nano-USD. `total` is `null` when unknown and may be zero when known. Provenance separates billed, estimated, free, cached, and joined zero. `saved` records the avoided charge on a client cache hit.

The result meta carries the request id, model key, API id, timing, cache status, usage, cost, catalog revision, price-book version, and warnings.

### 7.2 Chat

Chat is stream-first. A non-streaming call is a collection over the stream. The caller gets a handle immediately; validation and capture happen before the handle returns; auth and transport setup happen later and report in-band.

The stream is pull-based. It exposes `next`, `result`, and `abort`. There is no async iterator in the public API or the adapter contract. This keeps the package free of async generators and `for await`, which Hermes and some bundlers handle unevenly.

Rules: `start` precedes content; content indexes are stable; exactly one terminal event; `result` resolves for every terminal event; `complete` rejects on error or abort; tool calls end with parsed arguments or an explicit argument error; the kernel never buffers the response; a stopped consumer cancels the adapter; retry is allowed only before `start`.

### 7.3 Structured output and tools

Tools are declared with a name, description, input schema, and an optional strict flag. Tool choice is auto, none, required, or a named tool. A request may declare a text or JSON-schema response format.

The kernel validates the declared schema against the portable subset before any I/O. It validates schema-bound output after parsing. A provider that cannot honour the requested guarantee yields `unsupported`; there is no silent downgrade.

Provider mapping is adapter-owned. OpenAI Responses uses a flat function tool form and `text.format`. Anthropic Messages uses `input_schema`, `strict`, and `output_config.format`. Appendix B lists the OpenAI shape.

### 7.4 Classifier

A classifier answers typed questions about JSON state. Each question is a choice, a score, or a bool. Answer keys match question keys. A missing probability stays undefined. An extra answer key is dropped with a warning.

### 7.5 Embedding

Embedding is a batch operation with exact shape and order. Empty input, over-batch, or over-byte input is an explicit error. Vector count equals input count; vector length equals the requested or declared dimensions. Normalization applies only when the descriptor declares it, and a zero vector is an error.

### 7.6 Rerank

Rerank returns a stable ordering over caller-owned document ids. Ids are unique. Scores are finite. The order is descending with ascending original index on ties. Scores are comparable only within one response.

### 7.7 Errors

Twelve stable codes: auth, unsupported, invalid request, rate limit, timeout, context overflow, content filter, server, network, aborted, overloaded, and unknown. Provider detail stays in a provider code and a cause.

The adapter classifies provider errors. The kernel owns retry policy. Auth, invalid request, context overflow, and abort never retry. Rate limit, timeout, server, network, and overloaded may retry. Abort is terminal.

---

## 8. Caching

**Merlin has three caches with different owners, lifetimes, and billing rules. They must not share one mechanism.**

| Cache | Location | Billed? | Purpose | Owner |
|---|---|---|---|---|
| Provider prompt cache | Provider side | Yes, at cache rates | Reuse long prompt prefixes | Provider and adapter |
| Client response cache | Merlin host | No | Reuse deterministic results | Kernel and host store |
| Snapshot cache | Merlin host | No | Offline catalog and price startup | Host store |

### 8.1 Provider prompt cache

The provider prompt cache is a capability, not a local store. A chat descriptor may declare short and long lifetimes. A call selects a retention tier. The adapter maps the tier to provider fields. Usage reports cache reads and writes, and the price book prices each field.

A model without a lifetime for the selected tier is not eligible. The kernel does not guess a lifetime. OpenAI Responses caches automatically and reports cached tokens, so its presets declare no lifetime and no marker is sent.

The warmer replays a replay-safe request with a one-token output cap and response caching off. It refuses a request whose replay could change the provider cache identity, such as a thinking budget derived from the output cap. It stops when a real call starts, when stopped, when superseded, or after a run limit. Warming cost is reported to the host and never added to a session total.

### 8.2 Client response cache

The response cache stores exact results for deterministic operations. The key is a SHA-256 over a canonical string built from the namespace, deployment scope, model identity and revision, API id, adapter version, canonical request, and output-affecting options.

Canonicalization sorts object keys by code unit, preserves array order, keeps strings exact, and rejects non-finite numbers. Routing inputs, credentials, request ids, timestamps, observer data, timeouts, and retry settings are excluded. The scope represents deployment and must never derive from a secret. No scope means bypass.

Default policies: embedding and rerank are read-write; chat and classifier are off. A hit returns the same semantic value as a miss, with zero charge, retained usage for audit, and the avoided cost in `saved`. The cache store enforces TTL and bounded size. Cancellation before commit leaves the store unchanged.

The cache is not an authorization boundary. The host authorizes first. A host that needs auth on every call sets `requireAuthOnCacheHit`.

### 8.3 Single-flight

Single-flight deduplicates concurrent identical cacheable requests. Join happens only after a scoped read misses. Chat and refresh never join. Joiners must match the key, timeout, retry policy, write permission, and effective TTL. Each waiter has its own request id and cancellation. The last detach cancels the shared execution and any pending commit. The original cost is assigned once, to the earliest live waiter; the rest report joined zero. The in-flight map is bounded, and overflow returns `overloaded`.

### 8.4 Snapshot cache

Catalog and price snapshots have their own stores and schema versions. They are not response records. They make offline startup possible and make provider changes auditable by version.

### 8.5 Why caching is a kernel concern

The key needs the full canonical request, the model identity, the adapter version, and the namespace. An adapter sees only its own wire context. If each adapter implemented caching, keys would drift, billing would differ, and single-flight would not compose across providers.

---

## 9. Price data

**Prices are versioned data, separate from model identity. Money uses integer units.**

### 9.1 Why a separate price book

Rates change more often than model identity. Providers publish different units: tokens, requests, and searches. Audit needs to know which rate produced a charge. A descriptor must stay stable when a price changes. A separate book gives all three.

A model's price is resolved on read. Descriptors carry no rates. Resolved models carry the current price and the book version. Adapters receive descriptors, so they cannot read or change prices.

### 9.2 Money model

Costs use integer nano-USD. Token cost rounds once per component. Unit cost rounds once per component. A total is the exact integer sum of components. Floats are never aggregated.

Floating-point USD is rejected because sums drift and audit cannot reproduce a total. Micro-USD rounds sub-micro request costs to zero. Nano-USD keeps small embedding and rerank calls visible while staying exact in integer arithmetic. Per-request values stay inside the safe-integer range; session aggregation belongs to the host.

### 9.3 Rates and tiers

Rates cover input, output, cache read, ordinary cache write, an optional one-hour cache write, and optional tiers. A tier threshold is expressed in input tokens and strictly increases. Cache reads and writes have their own rates.

### 9.4 Cost calculation

Total input tokens are input plus cache read plus both write categories. The highest tier whose threshold is below the total applies to the whole request. Ordinary and one-hour writes are priced separately, with the ordinary write rate as the fallback.

A provider-billed total wins even without usage or price, including billed zero. Billed components are preserved when supplied and are never mixed with estimates. A free price yields zero with provenance free. A missing price or incompatible usage yields unknown, not zero.

### 9.5 Provenance

| Provenance | Meaning | `total` |
|---|---|---|
| `estimated` | Calculated from the price book | Integer nano-USD |
| `billed` | Reported by the provider | Integer nano-USD |
| `cached` | Served from the client response cache | `0` |
| `joined` | Shared execution cost assigned to another caller | `0` |
| `free` | Explicitly free model | `0` |
| `unknown` | No usable price and usage, and no billed total | `null` |

Unknown is not free. A missing price must never make a model look cheaper.

### 9.6 Updates and overrides

Precedence: bundled snapshot, then overrides. The book version is the ordered source ids and versions plus an override hash. A price update does not change the catalog. Unknown keys return undefined. One currency per book. No remote price source in this version; a source can be added without changing the book contract.

---

## 10. Catalog, auth, and transport

**Catalog is data. Auth is a port. Transport is a port. None of them read host code.**

### 10.1 Catalog lifecycle

A snapshot carries provider, revision, descriptors, fetch time, and warnings. The revision hashes the accepted descriptors and ignores fetch time and warnings. Validation never throws: a fatal envelope failure yields no snapshot plus a warning, and an invalid entry is dropped with a warning.

Creation reads configured stores before it resolves and does not fetch. A valid persisted catalog overlays the baseline. A valid persisted price snapshot becomes the active book. Refresh loads the provider refresh, validates and merges the result, commits the dynamic snapshot, then publishes descriptors, revision, and warnings atomically. A failed commit changes none of them and blocks no other provider.

Reads stay synchronous and credential-blind. Refresh is asynchronous and returns an error map rather than rejecting.

### 10.2 Overlay rules

Precedence: provider baseline, dynamic snapshot, host overrides. Object fields merge; arrays replace; an undefined override value leaves the base. An override cannot change provider, kind, or id. A mismatched provider, unknown kind, unknown key, or duplicate key is dropped with one warning. Output is sorted and frozen, and a repeated merge is idempotent.

### 10.3 Auth

Precedence is per-call key, stored credential, then ambient environment. A stored credential owns the provider, so an environment key is never mixed in. A per-call key applies to one call and is never stored.

`modify` is the only write path and serializes per provider. A throwing callback leaves the store unchanged. Listing never executes a secret command.

Stored OAuth resolves through the provider's OAuth methods. Concurrent callers share one pending refresh. Expiry is rechecked under the store lock. A failed refresh preserves the token and never falls back to ambient auth. A rotated refresh token replaces the old one in the same write.

No secret appears in a catalog, price, cache key, cache value, error, or event. Diagnostics use a source label only.

### 10.4 Transport

Headers merge in this order: provider defaults, credential headers, model headers, caller headers. The caller wins. A null value suppresses an inherited value; an empty string is a value.

Base URL precedence is per-call, credential, model, provider. An empty result is an error. URLs with user info, a non-http protocol, or a fragment are rejected. The package never parses URLs with a platform `URL` class.

Each attempt has a fresh timeout composed with the caller signal through the sleep port. The first abort wins and keeps the timeout-versus-cancellation distinction. Cleanup cancels the deadline and removes listeners.

The transport is a pull-based byte stream, not a platform `ReadableStream`. A fetch adapter prefers a platform reader and falls back to one text chunk. An XHR adapter streams `responseText` increments and covers React Native and browsers. If a response has no body, streaming chat fails explicitly as unsupported; non-streaming calls may use text.

No telemetry. The package makes no call the host did not request.

### 10.5 Offline and air-gapped operation

`allowNetwork` defaults to true for server hosts. Air-gapped hosts set it to false. Then refresh is skipped, the host persists catalog and price snapshots before deployment, local providers work without external network, and a cache hit needs no auth by default. The package has no update check.

---

## 11. Extension points

**The package extends through small interfaces. Policy stays in the host.**

| Extension point | Interface | Owner | Example |
|---|---|---|---|
| Wire protocol | Adapter registration on `(kind, api)` | Protocol author | OpenAI Responses, Anthropic Messages, Cohere Rerank |
| Provider preset | `Provider` definition | Vendor or integrator | OpenAI, Anthropic, Ollama |
| Catalog refresh | `Provider.refresh` | Host or integrator | Static list, remote registry, local discovery |
| Price data | Bundled snapshot and host overrides | Host or finance | Manual rate sheet |
| Auth method | `ProviderAuth` | Integrator | API key, OAuth, workload identity |
| Credential storage | `CredentialStore` | Host | File, keychain, GoatDB |
| Response cache | `CacheStore` | Host | Memory, file, GoatDB, Redis |
| Cache policy | Per-kind `CachePolicy` | Host | TTL and mode per operation |
| Snapshot storage | `CatalogStore`, `PriceStore` | Host | File, GoatDB |
| Transport | `FetchPort`, `ByteStream`, `Clock`, `Sleep`, `Random` | Host | Proxy, offline replay, tests |
| Observability | `Observer` | Host | Audit trail, metrics, UI |

Rules: an adapter encodes and decodes a protocol only. A provider describes identity, auth, baseline models, and refresh. An observer must not throw into the request path. A port owns its errors and honors cancellation. There is one canonical registration path and no legacy form.

### 11.1 Deliberately not extensible

Model routing is not an extension point. Round-table voting, fallback chains, and cost-based selection are host policy. The package provides keys, prices, usage, and events.

The agent loop, prompt construction, tool execution, UI, and persistence are host concerns. Keeping them out preserves a stable core and lets the package run outside Merlin.

---

## 12. Observability and audit

**Every request produces structured facts. The host decides where they go.**

Events cover request start, retry, and end, cache hit, miss, write, and skip, and provider refresh end.

Rules: every event is JSON-serializable. No prompt text, response text, credential, or header value appears by default. Request and cache events use a kernel-generated request id; a factory can replace it in tests. Refresh events are provider-scoped and carry no request id. Usage and cost are final at request end. Observer failures never change the result.

The package does not expose raw provider payloads. Adapters own wire formats. The host records prompt and response content around the call; the package records normalized metadata.

This stream gives the host UI cost per step, cache behaviour, retry history, and error class without coupling the package to the UI. It gives auditors the exact price-book and catalog versions behind a charge.

---

## 13. Invariants

**These guarantees define the module. Each one has an executable test.** The proof mapping lives in `packages/ai/tests/invariants.json` (spec I3). This table owns the statement and the reason.

| ID | Guarantee | Why |
|---|---|---|
| I-1 | The package has no `@merlin/*` dependency. | It must be extractable and usable alone. |
| I-2 | No secret appears in a catalog, price, cache key, cache value, error, or event. | Leaked keys are a security incident. |
| I-3 | `(provider, kind, id)` is unique. The same id across kinds is allowed. | Stable identity drives lookup and cache keys. |
| I-4 | Every model's `(kind, api)` resolves to exactly one adapter. | Silent fallback hides configuration errors. |
| I-5 | Catalog reads never throw. | The UI must stay usable with corrupt storage. |
| I-6 | A provider refresh publishes all valid descriptors or keeps the previous set. | Partial catalogs confuse routing and billing. |
| I-7 | Auth precedence is per-call, stored, ambient. A stored credential owns the provider. | Mixed credentials are unpredictable and unsafe. |
| I-8 | Catalog reads do not resolve credentials. | Listing models must not trigger secret access. |
| I-9 | A chat stream has exactly one terminal event and no event after it. | Leaked events corrupt UI state and usage. |
| I-10 | Successful results have final usage and cost. Unknown price yields `null`, not zero. | Audit and cost optimization depend on it. |
| I-11 | Costs use integer units and round once per component. | Float drift breaks reconciliation. |
| I-12 | The highest matching tier applies to the whole request, including cache tokens. | Tier selection must be deterministic. |
| I-13 | Cache keys depend only on namespace, scope, model identity and revision, API and adapter version, request content, and output-affecting options. | Unstable or unscoped keys reuse the wrong result. |
| I-14 | A cache hit is semantically equal to a miss and reports zero billing. | A hit must not change behaviour or double-bill. |
| I-15 | Different namespaces never share cache entries. | Tenant isolation is a hard requirement. |
| I-16 | Compatible scoped misses share one execution and charge. A waiter can leave without cancelling the rest. | Parallel calls must not duplicate work or cost. |
| I-17 | Embedding count equals input count. Vector length equals declared dimensions. | Vector stores corrupt on shape mismatch. |
| I-18 | Rerank ids are unique, scores are finite, and ranking is descending. | Consumers rely on order and identity. |
| I-19 | Classifier answer keys match question keys. Labels and probabilities are valid. | Routing and validation depend on exact answers. |
| I-20 | I/O honours cancellation. Cancellation before commit leaves the cache unchanged. A live chat emits one abort error and no later chat event. | Cancellation must be reliable. |
| I-21 | Chat retries only before `start`. Idempotent operations retry only on transient errors. | Replaying partial model output is unsafe. |
| I-22 | Validate inputs before provider I/O. Validate adapter output before success or commit. | Bad data must not reach providers or storage. |
| I-23 | Models, descriptors, messages, requests, and results are readonly or frozen. | Caller mutation can poison caches. |
| I-24 | Two clients with different ports share no auth, cache, catalog, or in-flight state. | Global state breaks tests and multi-tenancy. |
| I-25 | With persisted snapshots, startup and cached calls work with `allowNetwork: false`. | Air-gapped operation is a product requirement. |
| I-27 | Declared schemas use the portable subset and are validated before I/O. Schema-bound output is validated after parse. No silent downgrade. | A model switch must not weaken a guarantee. |
| I-28 | The package uses no platform global and produces identical golden vectors on every supported runtime. | Portability must be executable, not aspirational. |

I-26 is retired and its ID is never reused.

---

## 14. Constraints

| Constraint | Reason | Enforcement |
|---|---|---|
| No host imports | Extractable package | Dependency lint and isolated install |
| No runtime dependencies | Air-gap, supply chain, portability | `package.json` review and CI |
| Portable core | Node, Deno, browser, React Native | Banned-API guard, browser and Deno runs, device checklist |
| JSON-serializable public data | Audit, sync, storage | Type tests and serialization tests |
| No secrets in data | Security | Redaction tests and review |
| Bounded caches and in-flight maps | Long runs must not exhaust memory | Configured limits and eviction tests |
| Lazy adapter loading | Fast startup and isolation | Import-time test |
| Deterministic canonicalization | Cache correctness | Golden vectors on every runtime |
| Stable error codes | Host policy and UI | Contract tests |
| Versioned schemas | Safe upgrades | Schema parity tests |
| No command execution in core | Security | Guard and review |
| No telemetry | Air-gap | Fetch port that throws |
| Integer money | Audit precision | Property tests |
| Immutable identity | Cache and routing correctness | Registration and freeze tests |
| One portable schema subset | Cross-provider guarantees | Schema contract tests |

### 14.1 Banned platform APIs

The guard rejects these in `src`: `crypto`, `TextDecoder`, `TextEncoder`, `URL`, `URLSearchParams`, `structuredClone`, `process`, `Buffer`, `require`, `__dirname`, `setImmediate`, `for await`, and async generators. Only `src/ports.ts` may use timers.

The package ships its own UTF-8 codec, SHA-256, canonical JSON writer, deep freeze, id factory, and URL string helpers.

---

## 15. Testing

**Tests target external contracts. They must survive an internal rewrite.**

- **Vitest projects.** `unit` for pure functions, `protocol` for local-server scenarios, `browser` for chromium, firefox, and webkit, and `deno` for the Deno runtime. The release gate packs and installs the artifact.
- **Real local protocol servers.** Every adapter, cache, auth, retry, and abort test talks to a protocol-faithful server on `127.0.0.1` with a dynamic port. Servers control SSE flush boundaries, status codes, error bodies, usage payloads, mid-stream close, and malformed frames. Fetch is never stubbed.
- **Fixtures.** Recorded request, stream, and response data per provider and scenario. No live endpoint and no secret.
- **Compiled artifact.** Tests run `dist`, not TypeScript source, so Node, Deno, and browser projects prove the shipped files.
- **Deno.** Vitest runs through Deno npm compatibility. `deno check` gates types. If worker support fails, the documented fallback is a `deno test` artifact smoke plus `deno check`; the fallback is never silent.
- **React Native.** The banned-API guard, the browser projects, and a manual bare-RN and Expo checklist. No emulator in CI.
- **Golden vectors.** Cache keys and cost arithmetic are shared fixtures across every project.
- **Property tests.** Canonical serialization, cost sums, embedding shape, rerank order, and classifier answers.
- **Conformance suites.** One shared suite per kind. Every adapter proves the same external behaviour.
- **Invariant gate.** Each invariant maps to a named test. A missing, skipped, or unreported test fails the release.

---

## 16. Milestones

| Order | Milestone | Exit criteria |
|---|---|---|
| 1 | Substrate | Builds and tests on Node, Deno, and a browser; pure runtime primitives; scenario servers; descriptors, messages, errors, ports |
| 2 | Data plane and edge | Price book and cost, catalog snapshot, overlay, served catalog; transport envelope, streams, retry, SSE, auth, OAuth |
| 3 | Kernel | One pipeline, retry and abort, events, schema contract, chat stream, refresh |
| 4 | Kinds | Classifier, embedding, and rerank conformance suites pass |
| 5 | Response cache | Key, store, pipeline, single-flight, billing |
| 6 | Prompt cache | Retention metadata and replay-safe warmer |
| 7 | Adapters | OpenAI Responses, Anthropic Messages, OpenAI embedding and classifier, Cohere rerank, presets and prices |
| 8 | Guards and release | Schemas, import and doc guards, invariant gate, isolated install |

Order, dependencies, and budgets live in the [overview](specs/provider-abstraction/00-overview.md).

---

## 17. Open decisions

| Decision | Current choice | Revisit when |
|---|---|---|
| OpenAI model ids, limits, and prices | `gpt-6.2-astra` descriptors | H8 verifies against provider documentation |
| Anthropic model ids, limits, and prices | `claude-opus-5-5` descriptors | H8 verifies against provider documentation |
| OpenAI protocol | Responses first | A Chat Completions adapter is added as v2 behind the same interface |
| Classifier logprob surface | Responses logprob fields | H6 pins the fields; a provider without candidates yields `unsupported` |
| Rerank protocol version | Cohere v2 rerank | H7 pins the request and response fields |
| Deno Vitest workers | Required | A1 proves it; a documented artifact smoke is the fallback |
| Context-profile data | Out of scope; the host UI owns it | The host provides the context profile and ruler |

---

## Appendix A: Pi mapping

| Pi concept | Merlin concept | Change |
|---|---|---|
| `Provider` | `Provider` | Keep identity, auth, catalog, and refresh. Move cache and price to the kernel. |
| `Models` collection | `Ai` kernel and `ModelCatalog` | Add response cache, single-flight, price, and four kinds. |
| API modules | Adapter modules | Register by `(kind, api)`. No provider override map. |
| `Model` | Descriptor and resolved model | Split credential-blind descriptor from priced model. |
| `ImageModel` | Future `ImageDescriptor` | Add only when needed. |
| `ClassifierModel` | `ClassifierDescriptor` | Keep typed questions. Add kernel validation and pricing. |
| `calculateCost` | Price book and kernel | Integer nano-USD, explicit provenance, separate cache rates. |
| `CacheWarmer` | Optional warmer | Keep replay and cost logic. Remove session coupling. |
| `models.json` | Host config to descriptors | The package accepts objects; the host parses files. |
| `registerProvider` | `defineProvider` and registry | One canonical path. |
| `CredentialStore` | `CredentialStore` port | Keep serialized modify and the OAuth lock. |
| `ModelsStore` | `CatalogStore` and `PriceStore` | Separate catalog and price snapshots. |
| `lazyStream` | `ChatStream` | Keep the synchronous handle and in-band errors. Add a pull interface. |
| Faux provider | Local protocol servers | Real HTTP and SSE, no stub. |
| `compat` flags | Adapter-owned compatibility data | No legacy aliases. |

---

## Appendix B: Add a Responses provider

1. Declare descriptors with ids, limits, modalities, and capability flags such as `structuredOutputs` and `strictTools`.
2. Register the Responses adapter for the `chat` and `embedding` API ids.
3. Add price entries for every descriptor.
4. Add the preset factory with base URL, auth, and headers.
5. Add a scenario server and fixtures for each supported operation.
6. Run the conformance suites and the price-coverage test.

The host does not change. It sees a new `ModelKey`.

The Responses request carries the model, input items, instructions, output limit, sampling, tools, tool choice, response format, and `stream: true`. Streaming maps provider events to text, thinking, tool-call, and terminal events. Usage arrives on the completed response. No `previous_response_id` is used.

---

## Appendix C: Glossary

| Term | Meaning |
|---|---|
| Adapter | Code that converts a normalized request to one wire protocol and back. |
| Catalog revision | Hash or version that identifies the current catalog snapshot. |
| Client response cache | Local exact-match cache for deterministic operation results. |
| Descriptor | Immutable, credential-blind model data. |
| Kind | One of chat, classifier, embedding, or rerank. |
| Kernel | Shared execution path for validation, auth, cache, price, retry, and observe. |
| Model | A descriptor joined with its current price and version stamps. |
| Namespace | Isolation key for cache entries. |
| Nano-USD | Integer unit equal to `1e-9 USD`. |
| Portable subset | The JSON Schema keywords every supported provider can enforce. |
| Price book | Versioned data set of model rates. |
| Prompt cache | Provider-side cache for long prompt prefixes. |
| Provider | Identity, auth, catalog baseline, and refresh for one vendor or endpoint. |
| Pull stream | A stream the consumer advances with `next`, with no async iterator. |
| Single-flight | Deduplication of concurrent identical cacheable requests. |
| Snapshot cache | Persisted catalog and price data for offline startup. |
| TTL | Time to live. |

---

## Appendix D: Rejected alternatives

| Alternative | Why it is rejected | See |
|---|---|---|
| Put provider logic in the host | The host would own wire formats, auth, and retries. | §5 |
| One package per provider | Shared contracts drift and conformance tests diverge. | §4.1 |
| A native or WASM core | Adds a build and deployment surface for every runtime. | §14 |
| An async-iterator public API | Hermes and some bundlers handle `for await` unevenly. | §7.2 |
| Node-only tooling | Excludes Deno and browser runs and hides artifact defects. | §15 |
| A generic kind-to-adapter type map | One dispatch shape is easier to review and to change. | §6.4 |
| Provider-local adapter override maps | A private protocol is just another API id. | §6.3 |
| Two catalog refresh paths | Two ways to produce the same state drift apart. | §10.1 |
| A remote price source in v1 | Bundled data plus overrides and a store cover launch and audit. | §9.6 |
| A shipped testing SDK | Internal conformance suites cover adapter authors. | §15 |
| Stateful Responses via `previous_response_id` | Ollama lacks it, and full history keeps audit and replay simple. | §7.2 |
| vLLM realtime WebSocket | It is not the Responses protocol. | §7.3 |
| One cache for prompt, response, and snapshots | Different billing, lifetime, trust, and ownership. | §8 |
| Cache chat completions by default | Chat is non-deterministic and can cause side effects. | §8.2 |
| A semantic response cache | False hits make audit and replay unreliable. | §8.2 |
| Adapters owning auth, cache, or pricing | Keys and billing rules drift. | §5.5 |
| A mutable global catalog | Tests interfere and multi-tenant hosts leak state. | §6.5 |
| Vendor SDKs in the core | Startup weight, supply-chain risk, and air-gap friction. | §4.1 |
| A legacy compatibility layer | Permanent drift and two registration paths. | §11 |
| Model routing in the package | Routing needs run context and user intent. | §11.1 |
| An untyped `invoke` method | It loses typed requests and results. | §7 |
| Skipping single-flight | Parallel branches duplicate identical calls. | §8.3 |
| Warming every prompt cache | Warming costs money and can change the cache key. | §8.1 |
| Exposing raw provider payloads | It leaks wire formats into the host. | §12 |
