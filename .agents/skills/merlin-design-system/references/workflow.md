# Workflow

## Where an edit belongs

| You want to | Edit | Never |
|---|---|---|
| change a computed value | `packages/theme/tokens.ts` | a generated CSS file |
| move a whole climate | `packages/theme/packs/<id>.ts` + `packages/theme/packs/index.ts` | a component sheet |
| add an axis | `packages/theme/axis-spec.ts`, then the owning resolver | only the schema |
| change a component | `packages/ui/src/components/<Name>/` | a page sheet |
| change a page | `apps/web/src/pages/<route>/` | a token value |
| change the container or grid | `packages/theme/layout.ts` | `.wrap` in a page sheet |
| opt into a reading cap | `packages/theme/measure.ts` | a span cap or raw `ch` in a component |

## What regenerates

`npm run generate` writes:

- `packages/theme/semantic.css`, `properties.css`, `icon-kits.css`, `layout.css`, `measure.css`
- `packages/theme/schema.json`
- `packages/ui/kit-manifest.json`
- `packages/theme/design-system.json`, `packages/theme/design-system/*.json`
- `apps/web/public/llms.txt`, `apps/web/public/design-system.json`,
  `apps/web/public/design-system/*.json`

Every one of these files has a drift test. A hand edit fails the build on the
next run.

`npm run icons:metrics` writes `scripts/icon-kits/metrics.ts` from the vendored
glyph art (painted ink bounds and each kit's keyline). Run it whenever art
changes; `tests/unit/icons.test.ts` fingerprints the art and fails on stale
metrics.

## Verification ladder

1. `npm run check` — changed-only funnel: lint, mapped unit tests, and targeted
   geometry against the dev server. It escalates shared-token and layout edits
   to the full gate unless `--no-full` is passed.
2. `npm run check:ui -- --component Header` or `--route /process/precommit-review/`
   — the fast geometry probe for one component or route at 375 and 1440.
3. `npm run generate` — the artifacts and the registries agree.
4. `npm run lint` — the manifest-driven CSS gate; fastest failure, line-level.
5. `npm run build` — prerender, typecheck, unit tests, render tests.
6. `npm run test:pages` — the built client's computed styles.
7. `npm run test:pages:dev` — the same contract against the dev server.
8. `npm run verify` — lint, build, the page law, and the visual set; the
   pre-handoff and PR gate.
9. `npm run preview` + `agent-browser` — the visual diff a test cannot see.
   Name the intended visual change before accepting a baseline diff. A panel
   that copies a diagram node must carry the node identity from the compiled
   node, and its body reads in the note voice.

Iterate with `check` and targeted `check:ui`; do not run full-page visual or
all-route suites for every edit. Component crops live in
`tests/visual/components.spec.ts`: `npx playwright test tests/visual/components.spec.ts
--project=component-desktop -g Header` is the single-component pixel check.

`npm run report:tokens -- --diff` lists the token paths a pack moves.
