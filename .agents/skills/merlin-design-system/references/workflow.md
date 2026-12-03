# Workflow

## Where an edit belongs

| You want to | Edit | Never |
|---|---|---|
| change a computed value | `packages/theme/tokens.js` | a generated CSS file |
| move a whole climate | `packages/theme/packs/<id>.js` + `packages/theme/packs/index.js` | a component sheet |
| add an axis | `packages/theme/axis-spec.js`, then the owning resolver | only the schema |
| change a component | `packages/ui/src/components/<Name>/` | a page sheet |
| change a page | `apps/web/src/pages/<route>/` | a token value |
| change the container or grid | `packages/theme/layout.js` | `.wrap` in a page sheet |

## What regenerates

`npm run generate` writes:

- `packages/theme/semantic.css`, `properties.css`, `icon-kits.css`, `layout.css`
- `packages/theme/schema.json`
- `packages/ui/kit-manifest.json`
- `packages/theme/design-system.json`, `packages/theme/design-system/*.json`
- `apps/web/public/llms.txt`, `apps/web/public/design-system.json`,
  `apps/web/public/design-system/*.json`

Every one of these files has a drift test. A hand edit fails the build on the
next run.

## Verification ladder

1. `npm run generate` — the artifacts and the registries agree.
2. `npm run lint` — the manifest-driven CSS gate; fastest failure, line-level.
3. `npm run build` — prerender, typecheck, unit tests, render tests.
4. `npm run test:pages` — the built client's computed styles.
5. `npm run test:pages:dev` — the same contract against the dev server.
6. `npm run test:all` — the full gate, including hero, Safari motion, and deck.
7. `npm run preview` + `agent-browser` — the visual diff a test cannot see.

`npm run report:tokens -- --diff` lists the token paths a pack moves.
