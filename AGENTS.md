# AGENTS.md

Merlin is an agent runtime in development. Its presentation subsystem is one token engine (`packages/theme`), one React kit (`packages/ui`), and one prerendered site (`apps/web`). This file is a pointer, not a copy: every fact it names lives in a generated artifact or a page.

## Read first

1. `apps/web/public/llms.txt` — commands, the ten hard constraints, where each fact lives.
2. `apps/web/public/design-system.json` — exact token values and component prop contracts.
3. `/design-system/reference/` — axes, precedence, guards, seams. `/design-system/components/` — per-component guidance.

`npm run generate` keeps all three current. Never edit a generated file:
`packages/theme/{semantic,properties,layout,measure,layers}.css`,
`packages/theme/schema.json`, `packages/ui/kit-manifest.json`,
`apps/web/routes.json`, `apps/web/public/{llms.txt,design-system.json}`, and
`apps/web/public/design-system/*`.

## Skill

The project skill is `.agents/skills/merlin-design-system/SKILL.md`: the read
order, where each edit belongs, and the verification ladder. Use it for any
colour, grid, motion, or component work.

When workflow sources or provider facts change, use
`.agents/skills/merlin-docs/SKILL.md`: run `npm run docs:affected`, update the
listed doctrine topics, then run `npm run docs:gate`.

## Doc map

| Guide | Covers |
|---|---|
| `DESIGN_SYSTEM.md` | pipeline, axes, precedence, grid, motion, seams, stance |
| `COLOR_GUIDE.md` | colour methodology and the engine contract: semantic axis, role hues, contrast |
| `SPATIAL_GUIDE.md` | spatial methodology and the engine contract: layout, grid, page unit, density |
| `ILLUSTRATION_GUIDE.md` | illustration methodology and the engine contract: brand inks, radii, art unit |

## Map

| Layer | Owns | Never |
|---|---|---|
| `packages/theme/tokens.ts` | every computed value | a second value anywhere |
| `packages/theme/surfaces.css` | the three surface roles | a component-owned shadow |
| `packages/ui/src` | component markup, metrics, variants | a page-specific rule |
| `apps/web/src/styles/site.css` | page composition | a component recipe |
| `apps/web/src/pages/*` | content and layout | a token value |

## Before you edit

- Change a value in `tokens.ts`, then `npm run generate`. A diff in a generated
  file means you edited the wrong place.
- Read the role token. No raw hex, no raw spacing length, no invented shadow.
- Compose `@merlin/ui`. `<Button asChild>` covers links; no page opens a second
  button, table, card, or badge recipe.
- Add a component to `catalog.ts` plus a showcase; indexes and counts follow.
- Never commit without an explicit request.

## Verify

`npm run build` (generate → prerender → typecheck → unit + render). Then
`npm run test:pages`. Visual work: `npm run preview` and `agent-browser`.
