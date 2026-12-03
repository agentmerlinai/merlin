# Merlin Design System

Merlin is one token engine (`packages/theme`), one React kit (`packages/ui`), and
one prerendered site (`apps/web`). Values are computed once, in the engine, and
emitted as generated CSS. No prose in this file restates a value: read
`apps/web/public/design-system.json` for exact numbers and prop contracts.

## Pipeline and artifacts

An edit lands in a source module, then `npm run generate` rewrites every derived
artifact. The writers are:

- `packages/theme/tokens.js` — `computeTheme` resolves the axes into token maps;
  `generateCSS` emits the layers.
- `packages/theme/axis-spec.js` — one spec per axis (name, default, path,
  validator, doc, example). The schema, the generated contract, the reference
  page, and this doc all read it.
- `packages/theme/{axes,sizing,layout,scale,elevation,states,fonts,kits}.js` —
  owned value registries.
- `packages/theme/pack.js` — named, validated packs; `merge.js` applies the
  fixed layer order.
- `packages/theme/artifacts.js` — the CSS sheets and `schema.json`, as pure bytes.
- `packages/ui/artifacts.mjs` — `packages/ui/kit-manifest.json` from the TS source.
- `packages/docs-model/` — the pipeline: extract, model, emit, write. It owns
  every generated path, the agent contract JSON, and `model.json`.

Generated artifacts, never hand-edited:

| Artifact | Holds |
|---|---|
| `packages/theme/properties.css` | the primitives layer |
| `packages/theme/semantic.css` | the semantic layer: light, dark, spacing, components, layout, motion |
| `packages/theme/layout.css` | `.wrap`, `.grid`, `.grid-span-<n>`, the responsive rungs, the collapse rung |
| `packages/theme/icon-kits.css` | the sprite gates |
| `packages/theme/schema.json` | the JSON schema for theme input: packs and reader overrides |
| `packages/ui/kit-manifest.json` | per-component contracts: props, defaults, required, parts, seams |
| `packages/docs-model/model.json` | the typed fact model every documentation page renders |
| `packages/theme/design-system.json` | axes, attributes, density, tokens, palettes, packs, grid, components |
| `packages/theme/design-system/tokens.json` | resolved tokens by group (light, dark, spacing, components, layout, motion) |
| `packages/theme/design-system/components.json` | the component contracts, one entry per component |
| `packages/theme/design-system/dtcg.json` | the light tokens in DTCG 2025.10 format |
| `packages/theme/design-system/dtcg.dark.json` | the dark tokens in DTCG 2025.10 format |
| `apps/web/public/design-system.json` + `apps/web/public/design-system/` | the public copies of the contract |
| `apps/web/public/llms.txt` | the agent index: axes, commands, constraints, recipes, file map |

The project skill is `.agents/skills/merlin-design-system/SKILL.md`. Its read
order is `llms.txt` → `design-system.json` → this file.

## The eighteen axes

A pack and a reader address an axis by its key (the first column). Each axis has
one validator, named below, that rejects invalid input at build time. The order
is the order `axis-spec.js` lists them in.

| Axis | What moves | Accepted values | Default | Validator | Example |
|---|---|---|---|---|---|
| `primaryHue` | Builds the primary ramp and re-solves its CTA fill and text. | 0–360, an OKLCH hue angle | 280 | `assertHue` | `{ "primaryHue": 210 }` |
| `accentHue` | Builds the accent ramp; the climate also shifts the semantic hues. | 0–360, an OKLCH hue angle | 90 | `assertHue` | `{ "accentHue": 25 }` |
| `roleHues` | Pins one role hue; the rest keep the solved climate. | neutral, tertiary, error, warning, success; each 0–360 | {} | `assertRoleHues` | `{ "roleHues": { "tertiary": 340 } }` |
| `chroma` | Sets ramp saturation per role. Zero is an achromatic brand, not 66 hex overrides. | primary, accent, tertiary, neutral, error, warning, success; each 0–1 | the solved peak per role | `resolveChroma` | `{ "chroma": { "neutral": 0, "primary": 0 } }` |
| `palette` | Replaces single ramp steps. Contrast is reported, never used to reject. | primary, accent, tertiary, error, warning, success, neutral; steps 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950, cta, cta-light, cta-dark | {} | `assertPalette` | `{ "palette": { "primary": { "500": "…" } } }` |
| `action` | Picks the role that supplies the fill a reader clicks. Accent carries the brand hue; primary carries an ink action. | accent, primary | accent | `assertActionDeclaration` | `{ "action": "primary" }` |
| `families` | Selects a preset, then optionally one family per role. A pack may register its own faces. | presets monaspace, geist, plex, source, hyperlegible, roboto; per-role families 18 bundled, or any face a pack registers | the monaspace preset | `resolveFonts / resolveCode` | `{ "families": { "preset": "plex" } }` |
| `weights` | Names the four weights components read, so no sheet hardcodes a number. | regular, medium, semibold, bold; each 100–900 | regular 400, medium 500, semibold 600, bold 700 | `resolveWeights` | `{ "weights": { "semibold": 650 } }` |
| `scale` | The whole type scale. A role carries its own size, leading, tracking, and weight; extras are free. | roles: required display, title, heading, body, label, control, meta; each { size, leading, tracking?, weight?, fluid? } | the default ten roles | `resolveScale` | `{ "scale": { "roles": { "display": { "size": "4rem", "leading": "1", "fluid": ["2.5rem", "4.5rem"] } } } }` |
| `iconKit` | Reveals one sprite per kit; markup names a registry id, never a kit. | phosphor, lucide, pixel, material-symbols | phosphor | `isIconKit` | `{ "iconKit": "lucide" }` |
| `radius` | Chooses a corner preset or replaces individual radius steps. A control and a field each pick their own rung. | soft, sharp, round, or a scale object (none, sm, md, lg, xl, full + dot + control/field rungs) | soft | `radiusVars` | `{ "radius": { "control": "full" } }` |
| `sizing` | Moves the space base, the step list, and both density multipliers. | base, steps, density, typeDensity | the default space scale | `resolveSizing` | `{ "sizing": { "base": 4.5, "density": 0.9 } }` |
| `layout` | Owns the container, the gutters, the column count, the grid rungs, and the per-breakpoint ladder. | maxWidth, gutter, gutterCompact, columns, breakpoints, stackBelow, gridGap, responsive | the default layout | `resolveLayout` | `{ "layout": { "responsive": { "lg": { "columns": 8 } } } }` |
| `elevation` | The depth ladder. A level may also lift its container to a named surface, which is tonal elevation. | levels 1–9; required 1, 2; each { shadow, shadowDark?, surface?, surfaceDark? } | the default ladder | `resolveElevation` | `{ "elevation": { "levels": { "4": { "shadow": "…", "surface": "var(--surface-3)" } } } }` |
| `states` | Interaction opacities. Components composite these over their own container with color-mix. | hover, focus, pressed, disabled; each 0–1 | the default four multipliers | `resolveStates` | `{ "states": { "hover": 0.12 } }` |
| `semantic` | Replaces a light or dark role value: surfaces, inks, elevations, brand inks. | light and dark maps over 69 declared tokens | {} | `resolveSemanticOverrides` | `{ "semantic": { "dark": { "--surface-1": "…" } } }` |
| `components` | Retunes one shared control metric for every component that reads it. | 84 declared component tokens | {} | `resolveComponentOverrides` | `{ "components": { "--control-pad-md": "…" } }` |
| `motion` | Sets four durations and three curves; components read `--motion-*` / `--ease-*`. | durations instant, fast, base, slow; easing standard, entrance, exit | the default motion | `resolveMotion` | `{ "motion": { "durations": { "fast": "120ms" } } }` |

The `values` column is the axis spec's own field; the reference page prints it
from the same registry, so the table and the page cannot disagree.

## Type roles

One scale for the whole product. A component asks for a role name, never a rung
index or a control-specific size tier: a second tier is how a brand ends up half
restyled.

Ten roles ship: `display`, `title`, `heading`, `subhead`, `lede`, `body`,
`control`, `label`, `caption`, and `meta`. Seven are required — `display`, `title`,
`heading`, `body`, `label`, `control`, `meta` — because a component that reads an
absent size paints at the browser default and nothing else notices. A pack may
add roles; extras cost nothing and no component depends on them.

A control reads a UI role: `control`, `label`, `caption`, or `meta`. A prose
role (`body`, `lede`, the display ladder) never sizes a control: its paragraph
leading would decide the control's box. `UI_ROLES` in `packages/theme/scale.js`
is the one list; the lint gate reads it. A component that exposes sizes also
names the role each size paints in `contract.typography.sizes`, and the lint
gate proves the sheet reads that role.

A role is `{ size, leading, tracking?, weight?, fluid? }`. Each role emits five
tokens: `--font-size-<role>`, `--font-leading-<role>`,
`--font-tracking-<role>`, `--font-weight-<role>`, and
`--font-metrics-<role>`, which is `size/leading` as one value. Components read
the metrics pair inside the `font` shorthand:
`font: var(--weight-semibold) var(--font-metrics-control) var(--font-body)`.
Size and leading are one decision, so a component that paints text cannot keep a
size and inherit a leading from an ancestor. Omitted tracking derives
from the heading family's category, so a serif and a grotesque each get the
optics they need without a pack author writing four values per preset. Sizes are
in `rem`, so the reader's browser font size still wins, and every size multiplies
`--type-density`.

The four named weights are separate: `--weight-regular`, `--weight-medium`,
`--weight-semibold`, `--weight-bold`. Components read the name, so a pack may set
`medium` to 450 and every component follows.

## Surfaces, elevation, and states

One surface ladder, ordered: `--surface-1` is the page, `--surface-5` the most
subtle step. A component never invents a fill; it names a step. `--bg-inverse`
is the inverted fill, `--scrim` the modal wash, and `--surface-tint` the brand
tint.

Depth is the elevation ladder: `--elevation-1` upward, generated from the
`elevation` axis. A level may also name a surface, which emits
`--elevation-<n>-surface` — tonal elevation. Components read a level, never a
shadow; there is no name for a single shadow.

Interaction is four unitless multipliers: `--state-hover`, `--state-focus`,
`--state-pressed`, `--state-disabled`. A component composites the multiplier over
its own fill with `color-mix`, so one value works on every surface and every hue.
There is no per-role hover colour to keep in sync.

## Colour roles

Six colour roles: primary, accent, tertiary, error, warning, success. Each emits
`--color-<role>`, `--on-<role>`, `--color-<role>-fg` (text ink on a page
surface), `--color-<role>-subtle` (a quiet fill), `--color-<role>-container` (a
tinted container), and `--on-<role>-container` (ink that is legible on it).

The action family is a copy of one role's family: `--color-action`, `--on-action`,
and the four tint steps. The `action` axis names the source role — `accent`
(default) for a hued action, `primary` for an ink action. Pages read the action
name, so a pack chooses once and every page follows.

## Precedence

Values resolve through four fixed layers, least to most specific:

1. **Computed floor** — the engine's solved defaults.
2. **Pack** — `packs/*.js`, selected by id.
3. **Reader** — explicit per-token overrides a user stores.
4. **Instance** — inline overrides applied to a live element.

`mergeLayers` merges the first three; `applyOverrides` writes the fourth. A
`null` in any layer resets that leaf to the computed floor, so an override never
silently keeps a pack value it meant to clear. Pack and reader values are merged
in JavaScript before the sheet is written, so they own no CSS layer. The three
authored layers are `tokens.primitives`, `tokens.semantic`, and
`tokens.components`; no specificity accident can reorder them. An unlayered page
rule wins over all layers.

## The grid

`layout.js` owns the container and the grid. `layoutCss` emits into
`packages/theme/layout.css` inside `@layer tokens.components`:

- `.wrap` — the page container: `--layout-max` width, centered, with
  `--layout-gutter` breathing room.
- `.grid` — a CSS grid with `--grid-columns` columns and `--grid-gap` gutter.
- `.grid-span-<n>` — one class per column count, generated from the widest
  column count the config names. Children default to spanning one column.
- `stackBelow` — a breakpoint key, never a length. Below that rung every child
  spans the full row. The media query reads the same breakpoint table the page
  names, so the rung cannot drift from the value.
- `responsive` — `{ [breakpoint]: { columns?, gutter? } }`. Each rung is a media
  query that redefines `--grid-columns` or `--layout-gutter`, which is the only
  way to express a window-size ladder (4 → 8 → 12 columns) inside one grid
  utility.

`--grid-columns`, `--grid-gap`, and the `--breakpoint-*` values live in the
semantic layer; the reference page prints the resolved grid.

## Motion

Motion is data, not hardcoded transitions. `motion` emits four durations —
`--motion-instant`, `--motion-fast`, `--motion-base`, `--motion-slow` — and
three curves — `--ease-standard`, `--ease-entrance`, `--ease-exit`. Components
read these names; a reader may slow every transition without touching a
component sheet.

## Component seams

A component's stylesheet exposes a **seam**: the custom properties the theme
declares and the component reads. `kit-manifest.json` lists them per component
under `seams`. Names that start `--_` are private to the component sheet; they
are not theme contract and no page should set them. The component test enforces
that every public seam is declared by the theme, so a seam can never resolve to
nothing.

## Contrast stance

Contrast is advisory, never a gate. The **computed floor** is AA-tested: the
default theme's light and dark pairs are checked against WCAG AA in
`tokens.test.js`. An explicit override may land below AA — `contrastReport`
names the pair and the shortfall, and nothing throws and nothing blocks it. A
reader may choose a low-contrast pair deliberately.

## What is deliberately not an axis

- Resolved faces (`fonts`, `code`) are engine inputs, not pack axes: a pack may
  not pin a resolved face. Use `families` instead.
- `name` and `pack` identify a config; they address no token.
- The theme, brand, and icon-kit attributes (`data-theme`, `data-brand`,
  `data-icon-kit`) select which sheet wins; they are not axes.
- Generated output — CSS sheets, schema, manifests, contract JSON — is never an
  axis. Change the source, then regenerate.

## Recipes

The full recipes live in `apps/web/public/llms.txt` and the skill's
`references/recipes.md`. The common moves:

- Re-hue the brand — `primaryHue` + `accentHue`.
- Lower or lift saturation — `chroma.<role>`.
- Retune one ramp step — `palette.<role>.<step>`.
- Change a face — `families.preset` or `families.overrides.heading`.
- Change the type scale — `scale.roles.<role>`; rename a weight — `weights`.
- Square the corners — `radius: "sharp"` or a scale object.
- Point the action at ink — `action: "primary"` with the primary CTA pinned to
  the page ink (`palette.primary.cta-light` / `cta-dark`).
- Shape a control — `radius.control` and `radius.field`, each a rung name.
- Respace the page — `sizing.base`, `sizing.density`, `sizing.typeDensity`.
- Rebuild the grid — `layout.columns`, `layout.gridGap`, `layout.stackBelow`,
  `layout.responsive`.
- Set depth — `elevation.levels.<n>`; soften interaction — `states.hover`.
- Move one role or one metric — `semantic.light` / `semantic.dark`;
  `components`.
- Set motion — `motion`.

## Agent workflow

| You want to | Edit | Never |
|---|---|---|
| change a computed value | `packages/theme/tokens.js` | a generated CSS file |
| change an axis default | its registry (`scale.js`, `elevation.js`, `states.js`, …) plus `axis-spec.js` | the schema |
| move a whole climate | `packages/theme/packs/<id>.js` | a component sheet |
| add an axis | `packages/theme/axis-spec.js`, then the owning resolver | only the schema |
| change a component | `packages/ui/src/components/<Name>/` | a page sheet |
| change a page | `apps/web/src/pages/<route>/` | a token value |
| change the container or grid | `packages/theme/layout.js` | `.wrap` in a page sheet |

Change the source, then run `npm run generate`. A diff in a generated file means
you edited the wrong place. Read the role token: no raw hex, no raw spacing
length, no invented shadow. Compose `@merlin/ui`; never open a second button,
table, card, or badge recipe.

## Verify commands

```sh
npm run generate        # artifacts and registries agree
npm run build           # prerender, typecheck, unit + render tests
npm run test:pages      # the built client's computed styles
npm run test:pages:dev  # the same contract against the dev server
npm run test:all        # full gate: dev SSR, hero, Safari motion, deck
npm run report:tokens -- --diff   # token paths a pack moves
npm run preview          # then agent-browser for the visual diff
```
