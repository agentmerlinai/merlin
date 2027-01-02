# Guards and stance

## Hard constraints

1. One computed value per token: `packages/theme/tokens.ts`.
2. No raw hex, raw spacing length, or component-specific shadow in a sheet.
3. A surface is a role: `packages/theme/surfaces.css`. A fill is `--surface-<n>`
   from the ordered ladder; depth is `--elevation-<n>` (a contour that cannot take
   a box-shadow reads the derived `--elevation-<n>-cast`); state is `--state-*`.
4. One component recipe: `@merlin/ui`. Page code composes, never forks.
5. Tokens over literals; a page sheet owns layout, its art geometry reads `--page-u`.
   A widget may pose itself with `@container` on its own measure; a window rung
   comes from the generated layout utility, never a page sheet.
6. Every mark uses an ink or illustration token: text, icons, SVG fill/stroke,
   borders, and swatches use `--text-*`, `--on-*` on its pair,
   `--color-<role>-fg`, or `--brand-*` / `--art-*`. `--color-<role>` is a fill
   behind `--on-<role>`, never a mark; a local `--art-ink` resolves to ink or
   illustration, never a fill.
7. `!important` only stops motion or pins a measured pose.
8. One owner per selector.
9. Icons are canonical names (`chat-circle`); markup never names a sprite id.
10. New component: catalog row plus showcase, then the counts follow.

## Stance

- `contrastReport` is advisory for explicit overrides: it names the pair and the
  shortfall, never throws, and never rejects an override. The computed floor is
  gated at WCAG AA, rendered pages are gated at the same floors, and the ink
  rule is enforced.
- No MCP server and no write CLI. An agent edits source and reloads. The thin
  diagnostic is the reference page.
- Values are generated. The skill routes; the JSON holds the numbers.
- Precedence is fixed: computed floor, reader, component token, instance. CSS
  layers repeat the order so specificity cannot reorder it.

## Guards that fail a build

### Rule index

The statement and the bound stay in `packages/theme/rules.ts`. Every row runs
in `tests/e2e/pages-*.test.ts`:

| Rule id | Canary |
|---|---|
| `composition.frame` | — |
| `composition.figure-copy` | `law canary: the figure copy gate catches a drifted note` |
| `composition.spacing-model` | — |
| `composition.clearance` | — |
| `composition.inset` | — |
| `composition.boundary` | `law canary: the boundary gate catches a doubled edge` |
| `overlap.role` | `law canary: the overlap gate catches every declared role rule` |
| `layout.containment` | — |
| `layout.reading-measure` | — |
| `chrome.focus` | — |
| `floating.inset` | — |
| `shape.surface` | — |
| `shape.chip` | — |
| `heading.prefix` | — |
| `state.surface` | — |
| `diagram.text-fits` | `law canary: the diagram gate catches text past its node` |
| `interaction.reachable` | `law canary: the reachability gate catches a click-through layer` |

An id not in this table is static (below) or `review`; read `gate` in
`packages/theme/rules.ts`.

### Gates

- `npm run lint` — the manifest-driven CSS gate: unknown tokens, a kit sheet
  that reads anything but `--text-<style>`, a size that disagrees with
  `contract.typography.sizes`, an undeclared or unknown part style, page scope,
  raw lengths, the art unit outside `[data-art]`, and `merlin/perimeter` (a
  layout paints no perimeter; a single-side divider stays legal).
  Canaries: `tests/unit/lint.test.ts`.
- `tests/e2e/pages-*.test.ts` — the runtime law: every route in
  `apps/web/routes.ts` at the three `tests/support/viewports.ts` sizes. Each box
  direct-text box reads one declared style tuple, weight and family included;
  a component part must match a style its contract declares. Weight exemptions
  are named and narrow: the element itself carries `data-active`, or a
  `strong`/`em` descendant of a declared part takes the semibold token. Math
  internals and the `.brand` lockup are out of scope by recorded boundary.
  Every panel fits and keeps its content inside;
  the page never overflows horizontally. Every
  diagram node holds its own text: art escapes the overlap law, so the probe
  reads the painted label against the node box. A diagram paints its wide
  reading whenever the slot can hold it: the slot at the drawing's measure
  paints wide, one pixel below it paints the perpendicular frame, and a painted
  wide frame never scrolls. A diagram inspector keeps the note voice, at least
  a 30ch reading measure, content inset by the inspector pad, and no hidden
  scroll when docked.
- `tests/unit/coverage.test.ts` — the law reads the manifest, the visual set is
  hero shots plus named below-fold witnesses, and the ordered e2e suite names
  every browser file.
- `tests/visual/site.spec.ts` — hero baselines for `/` and `/runtime/` at
  desktop and phone, plus element witnesses for page-local deterministic
  sections the runtime law cannot judge (`#security`, `#pr-review-trace`).
  Baseline changes are reviewed diffs, never routine verification.
- `npm run check` / `scripts/check-ui.ts` — the fast inner loop. It maps changed
  files to components and routes, runs mapped unit tests and the heading-prefix
  geometry probe against the dev server, and escalates shared tokens, layouts,
  or the catalog to `npm run verify`.
- `tests/unit/contract.test.ts` — generated files match their writers.
- `tests/unit/contrast.test.ts` — the default theme holds the contrast floors.
- `tests/unit/separation.test.ts` — the default theme keeps its role pairs apart.
- `tests/unit/css.test.ts` — page sheets use tokens; no raw hex.
- `tests/unit/components.test.ts` — every public seam is declared by the theme.
- `tests/unit/docs.test.ts` — every token and axis named in prose exists.
- `tests/unit/skill.test.ts` — every path and command this skill names exists.
