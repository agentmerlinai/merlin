# A1 Build and package

**Needs:** none

## Goal

Create `packages/ai` so it builds, typechecks, and tests on Node, Deno, and a browser with no other Merlin module.

## Contract added

- `package.json`: `"type": "module"`, no `dependencies`. Exports: `.`, `./apis/*`, `./providers/*`, `./schemas/*`. Each entry has `types` and `import` conditions, plus a `react-native` condition and top-level `main`/`module` for Metro and Jest. `sideEffects: false`.
- `tsconfig.json`: `target` ES2020, `lib` [`ES2020`], `module` and `moduleResolution` NodeNext, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `declaration`, `rootDir` `.`, `outDir` `dist`, `include` [`src`, `test`].
- `vitest.config.ts`: projects `unit`, `protocol`, `browser`, and `deno`. Include `dist/test/**/*.test.js`. Browser project uses the Playwright provider with chromium, firefox, and webkit.
- `src/index.ts`: `PACKAGE_VERSION`.
- Scripts: `build` (tsc), `typecheck` (tsc --noEmit), `test` (build, then vitest run), `test:deno` (deno run -A npm:vitest run --project deno), `deno:check`, `lint:boundaries` (stub that exits 0).
- Root `package.json`: add the package to the build chain. CI runs typecheck, test, test:deno, and boundaries.

## Rules

- No runtime dependency and no Node builtin in any source file.
- Relative imports use `.js` specifiers. Output is ES2020 ESM.
- Tests run from `dist`, never from TypeScript source. The shipped artifact is what the suite proves.
- The root entry imports no adapter and no preset.
- Subpath exports exist now, so later PRs add files, not package metadata.
- Deno mode is a build requirement, not an optional script: `deno check` and one Vitest project must pass. Validate Vitest worker support under Deno in this PR.

## Tests

**Proof:** guard

Import the package from `dist` and assert `PACKAGE_VERSION` is a non-empty string. Assert every `exports` key resolves to an existing file. Run one trivial test in `unit` and one in `browser`. Run the `deno` project and `deno check`. Fail the PR if Vitest cannot execute a worker under Deno.

## Out of scope

Contracts, runtime shims, test servers, and real boundary rules. A2 to A3 and I2 add them.
