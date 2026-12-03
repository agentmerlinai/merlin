# I3 Release gate

**Needs:** [I1](i1-json-schemas.md), [I2](i2-architecture-guards.md)

## Goal

Block a release when an invariant or the isolated install is unproven.

## Contract added

- `tests/invariants.json`: one row per active invariant with id, owning spec, test file, and full test name.
- `scripts/check-invariants.mjs`: verifies the map against structured execution results from the default suite, not test source files.
- `tests/standalone.test.mjs`: packs the package into a temp dir, installs it, imports it, and runs one dispatch through a minimal in-test adapter.
- `packages/ai/docs/adapter-author.md`: conformance and fixture rules for a new adapter.
- CI workflow job `ai-release`: build, typecheck, boundaries, docs, test, Deno test, standalone.

## Rules

- Active invariants are I-1 to I-25, I-27, and I-28. Each appears exactly once. I-26 is retired and absent.
- Every referenced test must exist and execute successfully in the default suite. A skipped, todo, filtered-out, or unreported test fails the gate even if its file ran.
- The standalone test requires the packed package to resolve alone. No other `@merlin/*` package may resolve from the temp project.
- The standalone dispatch injects a fetch port that records calls and throws. Assert zero calls; this proves port use, not process-wide network isolation.
- `docs/adapter-author.md` lists the four adapter steps and the required fixtures. It is not a copy of the design.
- The gate runs on every pull request.
- A new invariant needs a spec row, a design row, and a test in the same PR.

## Tests

**Proof:** guard

The gate rejects a missing or misnamed test and a skipped, todo, or filtered-out test in an otherwise passing file. The real suite executes every mapping. The isolated install imports its own package, resolves no other Merlin package, and makes zero calls to the injected fetch port.

## Out of scope

Everything the design defers: image generation, remote price sources, model routing, and Chat Completions.
