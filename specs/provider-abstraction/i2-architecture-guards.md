# I2 Architecture and doc guards

**Needs:** [H8](h8-presets-and-prices.md)

## Goal

Make every dependency, portability, and documentation rule executable, so drift fails CI and not review.

## Contract added

- `scripts/check-boundaries.mjs`: import and portability rules.
- `scripts/check-docs.mjs`: spec, link, and single-source rules.
- `package.json` scripts `lint:boundaries` and `lint:docs`, wired into the root build and the CI job.

## Rules

Import and portability checks:

1. No `@merlin/*` import anywhere in the package.
2. No Node builtin, whether `node:`-prefixed or bare. Use Node's builtin list, not a package-name heuristic.
3. No `process`, `Buffer`, `require`, `__dirname`, or `setImmediate`.
4. No `crypto`, `TextDecoder`, `TextEncoder`, `URL`, `URLSearchParams`, or `structuredClone` anywhere in `src`.
5. No `for await` and no async generator in `src`.
6. Only `src/ports.ts` may use `setTimeout` and `clearTimeout`.
7. The root entry imports no file under `apis/` or `providers/`.
8. The kernel imports no file under `apis/` or `providers/`.
9. An adapter imports no file under `cache/`, `pricing/`, or `auth/`.
10. A preset imports no file under `kernel/`, `client`, or a port implementation.
11. `package.json` has no `dependencies`. `tsconfig` lib is `ES2020` only.
12. Every relative import resolves to an existing file.

Documentation checks:

13. Each spec has exactly one ledger row in the overview, and each row has one spec.
14. Each spec is under 1000 tokens.
15. No spec contains an `export` declaration in a fenced block.
16. Every relative link resolves.
17. Every design `§` reference resolves.
18. The invariant IDs in the design match `tests/invariants.json`.
19. Every spec `Needs` link points to an earlier spec in its milestone or an earlier milestone.

## Rules for both checkers

- Parse imports with the TypeScript compiler API. No regex on source text.
- One rule table per script, so a new rule adds one row.
- Print file, line, rule id, and rule text. Exit non-zero on any violation.
- Read no network and write no file.

## Tests

**Proof:** guard

One fixture violation per rule must fail with the right rule id. Prefixed and bare builtin imports both fail. The real package passes both checkers. A missing import target fails. A spec over the token limit, a broken link, an unknown invariant, and a reversed `Needs` edge each fail.

## Out of scope

Executing mapped tests and the isolated install. I3 adds them.
