# Merlin Design System

Merlin is a software factory. Its presentation subsystem is one token engine
(`packages/theme`), one React kit (`packages/ui`), and one prerendered site
(`apps/web`). Values are computed once, in the engine, and
emitted as generated CSS. No prose in this file restates a value: read
`apps/web/public/design-system.json` for exact numbers and prop contracts.

## Pipeline and artifacts

An edit lands in a source module, then `npm run generate` rewrites every derived
artifact. The writers are:

- `packages/theme/tokens.ts` — `computeTheme` resolves the axes into token maps;
  `generateCSS` emits the layers.
- `packages/theme/axis-spec.ts` — one spec per axis (name, default, path,
  validator, doc, example). The schema, the generated contract, the reference
  page, and this doc all read it.
- `packages/theme/{axes,sizing,layout,measure,scale,elevation,states,fonts,kits}.ts` —
  owned value registries.
- `packages/theme/defaults.ts` — the computed floor; `merge.ts` applies the
  fixed layer order.
- `packages/theme/artifacts.ts` — the CSS sheets and `schema.json`, as pure bytes.
- `packages/provider-ts/` — the TypeScript provider: the kit manifest and the
  claim index for symbols, commands, and tokens.
- `packages/provider-merlin/` — the Merlin design-system provider and emitters:
  design-system facts, the agent contract, and the reference model bundle.
- `packages/engine/` — the provider-neutral engine: bundle validation, model
  merge, claim checks, and artifact comparison.
- `packages/contracts/` — the provider protocol schema, capability vocabulary,
  and language matrix.
- `packages/site/` — the reference React and Vite renderer adapter: routes,
  prerender, and the artifact plan.

Read `/engine/` for the docs engine contracts, provider boundary, and renderer
law.

Generated artifacts, never hand-edited:

| Artifact | Holds |
|---|---|
| `packages/theme/properties.css` | the primitives layer |
| `packages/theme/semantic.css` | the semantic layer: light, dark, spacing, components, layout, motion |
| `packages/theme/layout.css` | `.wrap`, `.grid`, `.grid-span-<n>`, the responsive rungs, the collapse rung |
| `packages/theme/measure.css` | `[data-measure="reading"]` shared reading-cap utility |
| `packages/theme/schema.json` | the JSON schema for theme input: reader overrides |
| `packages/ui/kit-manifest.json` | per-component contracts: props, defaults, required, parts, seams |
| `packages/provider-merlin/model.json` | the namespaced fact model every documentation page renders |
| `packages/theme/design-system.json` | axes, attributes, density, tokens, palettes, grid, components |
| `packages/theme/design-system/tokens.json` | resolved tokens by group (light, dark, spacing, components, layout, motion) |
| `packages/theme/design-system/components.json` | the component contracts, one entry per component |
| `packages/theme/design-system/dtcg.json` | the light tokens in DTCG 2025.10 format |
| `packages/theme/design-system/dtcg.dark.json` | the dark tokens in DTCG 2025.10 format |
| `apps/web/public/design-system.json` + `apps/web/public/design-system/` | the public copies of the contract |
| `apps/web/public/llms.txt` | the agent index: axes, commands, constraints, recipes, file map |

The project skill is `.agents/skills/merlin-design-system/SKILL.md`. Its read
order is `llms.txt` → `design-system.json` → this file.

## The eighteen axes

A brand and a reader address an axis by its key (the first column). The Validator column names the one validator per axis; that validator rejects invalid input at build time. The order
is the order `axis-spec.ts` lists them in.

| Axis | What moves | Accepted values | Default | Validator | Example |
|---|---|---|---|---|---|
| `primaryHue` | Builds the primary ramp and re-solves its CTA fill and text. | 0–360, an OKLCH hue angle | 280 | `axisChoice` | `{ "primaryHue": 210 }` |
| `accentHue` | Builds the accent ramp; the climate also shifts the semantic hues. | 0–360, an OKLCH hue angle | 90 | `axisChoice` | `{ "accentHue": 25 }` |
| `roleHues` | Pins one role hue; the rest keep the solved climate. | neutral, tertiary, error, warning, success; each 0–360 | {} | `readRoleHues` | `{ "roleHues": { "tertiary": 340 } }` |
| `chroma` | Sets ramp saturation per role. Zero is an achromatic brand, not 66 hex overrides. | primary, accent, tertiary, neutral, error, warning, success; each 0–1 | the solved peak per role | `resolveChroma` | `{ "chroma": { "neutral": 0, "primary": 0 } }` |
| `palette` | Replaces single ramp steps. Contrast is reported, never used to reject. | primary, accent, tertiary, error, warning, success, neutral; steps 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950, cta, cta-light, cta-dark | {} | `readPalette` | `{ "palette": { "primary": { "500": "…" } } }` |
| `action` | Picks the role that supplies the fill a reader clicks. Accent carries the brand hue; primary carries an ink action. | accent, primary | accent | `axisChoice` | `{ "action": "primary" }` |
| `families` | Selects a preset, then optionally one family per role. A preset declares a posture; the voice projection is fixed in `typography.ts`. | presets source; per-role families 3 bundled | the source preset | `resolveFonts / resolveCode` | `{ "families": { "preset": "source" } }` |
| `weights` | Names the four weights components read, so no sheet hardcodes a number. | regular, medium, semibold, bold; each 100–900 | regular 400, medium 500, semibold 600, bold 700 | `resolveWeights` | `{ "weights": { "semibold": 650 } }` |
| `scale` | The whole type scale. A fluid role interpolates between two endpoints across the viewport range with a rem term; extras are free. | roles: required display, title, heading, body, label, control, meta; each { size, leading, tracking?, weight?, fluid? }; range?: [min, max] | the default scale roles | `resolveScale` | `{ "scale": { "roles": { "display": { "size": "4rem", "leading": "1", "fluid": ["2.5rem", "4.5rem"] } } } }` |
| `radius` | Chooses a corner preset or replaces individual radius steps. A control and a field each pick their own rung. | soft, sharp, round, or a scale object (none, sm, md, lg, xl, full + dot + control/field rungs) | soft | `radiusVars` | `{ "radius": { "control": "full" } }` |
| `sizing` | Moves the space base, the step list, and both density multipliers. | base, steps, density, typeDensity | the default space scale | `resolveSizing` | `{ "sizing": { "base": 4.5, "density": 0.9 } }` |
| `layout` | Owns the container, the gutters, the column count, the grid rungs, and the per-breakpoint ladder. It owns placement, not text width. | maxWidth, gutter, gutterCompact, columns, breakpoints, stackBelow, gridGap, responsive | the default layout | `resolveLayout` | `{ "layout": { "columns": 4, "responsive": { "lg": { "columns": 8 } } } }` |
| `measure` | Sets the opt-in reading cap for leads, prose, and lists in `ch`, `em`, or `rem`. Page content, headings, and band objects fill their slot by default. | reading; none or a positive ch, em, or rem length | engine floor `none`; default theme `reading: 60ch` | `resolveMeasure` | `{ "measure": { "reading": "62ch" } }` |
| `elevation` | The depth ladder. A level may also lift its container to a named surface, which is tonal elevation. A stated shadow and its dark pair are one declaration, so a brand cannot inherit the engine cast by accident. A shadow with an outer layer also emits `--elevation-<n>-cast`, the derived SVG filter form of the same rung. | levels 1–9; required 1, 2; each { shadow, shadowDark, surface?, surfaceDark? }; a stated shadow needs its dark pair | the default ladder | `resolveElevation` | `{ "elevation": { "levels": { "4": { "shadow": "…", "shadowDark": "…", "surface": "var(--surface-3)" } } } }` |
| `states` | Interaction opacities. Components composite these over their own container with color-mix. | hover, focus, pressed, selected, disabled, dim; each 0–1 | the default six multipliers | `resolveStates` | `{ "states": { "hover": 0.12 } }` |
| `semantic` | Replaces a light or dark role value: surfaces, inks, elevations, brand inks. | light and dark maps over 110 declared tokens | {} | `resolveSemanticOverrides` | `{ "semantic": { "dark": { "--surface-1": "…" } } }` |
| `components` | Retunes one shared control metric for every component that reads it. | 186 declared component tokens | {} | `resolveComponentOverrides` | `{ "components": { "--control-pad-md": "…" } }` |
| `motion` | Sets the duration and curve scales; components read `--motion-*` / `--ease-*`. | durations instant, fast, base, slow, drift, orbit; easing standard, entrance, exit, float | the default motion | `resolveMotion` | `{ "motion": { "durations": { "fast": "120ms" } } }` |

The `values` column is the axis spec's own field; the reference page prints it
from the same registry, so the table and the page cannot disagree.

## Type roles

One scale for the whole product. A component asks for a role name, never a rung
index or a control-specific size tier: a second tier is how a brand ends up half
restyled.

The scale ships these roles: `display`, `title`, `heading`, `subhead`, `lede`, `body`,
`prose`, `code-block`, `control`, `field`, `label`, `caption`, `meta`, and `time`. Seven are required — `display`, `title`,
`heading`, `body`, `label`, `control`, `meta` — because a component that reads an
absent size paints at the browser default and nothing else notices. A brand may
add roles; extras cost nothing and no component depends on them.

A control reads a UI role: `control`, `field`, `label`, `caption`, or `meta`. A prose
role (`body`, `lede`, the display ladder) never sizes a control: its paragraph
leading would decide the control's box. `UI_ROLES` in `packages/theme/scale.ts`
is the one list; the lint gate reads it. A component declares
`contract.typography.parts`; each part names one style, and the lint gate proves
the sheet paints it.

A role is `{ size, leading, tracking?, weight?, fluid? }`. A `fluid` role
carries `[min, max]` endpoints interpolated across the scale `range` with a
rem term, so zoom still works. Each role emits five tokens: `--font-size-<role>`, `--font-leading-<role>`,
`--font-tracking-<role>`, `--font-weight-<role>`, and
`--font-metrics-<role>`, which is `size/leading` as one value. A component does
not read those five directly. It reads one composite style:
`font: var(--text-<style>); letter-spacing: var(--text-<style>-tracking);`
A style is one scale role plus one voice (`packages/theme/typography.ts`). The
voice picks the face; the scale picks size, leading, weight, and tracking. The
pairing cannot be written apart, so a prose size cannot meet a code face.
Posture (`plain`, `editorial`, `technical`, `expressive`) declares which voices a
preset may use, and `typeLaw` proves the preset holds it. Every voice and style
carries `when`, `avoid`, and `instead`; the generator writes that guidance beside
the part in `design-system/components.json`, so an agent reads the rule where it
chooses. Sizes are in `rem`; every size multiplies `--type-density`.

The four named weights are separate: `--weight-regular`, `--weight-medium`,
`--weight-semibold`, `--weight-bold`. Components read the name, so a brand may set
`medium` to 450 and every component follows.

## Surfaces, elevation, and states

One surface ladder, ordered: `--surface-1` is the page, `--surface-5` the most
subtle step. A component never invents a fill; it names a step. `--bg-inverse`
is the inverted fill, `--scrim` the modal wash, and `--surface-tint` the brand
tint.

Depth is the elevation ladder: `--elevation-1` upward, generated from the
`elevation` axis. A level may also name a surface, which emits
`--elevation-<n>-surface` — tonal elevation. A level whose shadow paints an
outer layer also emits `--elevation-<n>-cast`: the same rung as an SVG `filter`,
for a contour that cannot wear a box-shadow. The cast is derived from the
shadow, so it cannot drift; a spread has no `drop-shadow` form and is dropped,
and a rung with no visible outer layer emits no cast. Components read a level,
never a shadow; there is no name for a single shadow.

Interaction is five unitless multipliers: `--state-hover`, `--state-focus`,
`--state-pressed`, `--state-selected`, `--state-disabled`. A component composites
the multiplier over its own fill with `color-mix`, so one value works on every
surface and every hue. There is no per-role hover colour to keep in sync.

## Interaction

Two rules bound every control, in every sheet: `state.surface` and
`interaction.reachable`. The statements, bounds, and runtime gates live in
`packages/theme/rules.ts` and `tests/e2e/pages-*.test.ts`. Both read the rendered
box, never the selector list.

**Every exposed state paints a distinct surface.** A state the DOM exposes must
change what the reader sees. The vocabulary is `aria-expanded`, `aria-pressed`,
`aria-selected`, `aria-current`, `aria-disabled`, `[open]`, `:checked`,
`:disabled`, and `[aria-invalid]`. A silent attribute is a defect, not a quiet detail. The gate
compares the surface with the state and without it, at rest and under hover: a
hover rule copied onto `[aria-expanded="true"]` fails, because the two poses are
identical once the pointer is gone. A delta in an icon alone does not count.

**Every control is reachable by a real pointer.** `pointer-events` inherits, and
a top-layer popover keeps its DOM ancestors: a strip can paint a menu above the
page while every row passes the click through. The gate asks the browser's hit
test at the phone and desktop ends of the viewport ladder, in every state. The
centre is the hit-test action point; a miss at an edge is coverage evidence, not
a failure. A click-through layer opts in each interactive region it owns.

**Mark the painted box.** The gate reads the control's own box by default. When
the painted box is a descendant — a chip inside a trigger, a label inside a dense
row — mark that descendant with `data-surface`. The gate then measures the
element that paints, so the state comparison stays true to what the reader sees.

## Colour roles

Six colour roles: primary, accent, tertiary, error, warning, success. Each emits
`--color-<role>`, `--on-<role>`, `--color-<role>-fg` (text ink on a page
surface), `--color-<role>-subtle` (the lightest fill), `--color-<role>-container`
(a tinted container), and `--on-<role>-container` (ink that is legible on it).
Primary and accent also emit `--color-<role>-quiet`: the quiet fill, which is
the container when the two role tones separate in that mode and the subtle
otherwise. Either base is separated from the band and from the other role's
container by a lightness step, so a quiet tile never repeats the surface it
sits on. The composition pairs live in `SEPARATION_PAIRS`.

Every foreground mark uses an ink role: text, icons, SVG fill/stroke, borders,
and swatches resolve to `--text-*`, `--on-*` on its paired fill or container,
`--color-<role>-fg`, or an illustration token (`--brand-*`, `--art-*`).
`--color-<role>` is a fill, not an ink: it sits behind `--on-<role>`, keeps its
light value in dark mode, and is never text, icon, SVG fill/stroke, border, or
standalone swatch. Use `--color-<role>-fg` for theme-adaptive ink on a page
surface, or `--brand-*` / `--art-*` for illustration marks. A local --art-ink
alias resolves to an ink or illustration token, never a fill. Visible art marks
hold a 3:1 non-text floor against their painted backdrop.

The weight axis is a composition: every node is a raised panel and wears the
same panel elevation; a strong node paints the role container with a role edge,
a quiet node paints the quiet fill with a decorative edge. A notation shape is
a panel too: its contour carries the notation role, while its fill, edge, ink,
and cast come from the same role recipe a card reads. A band is a
container, so it paints the neutral page step and the neutral outline, never a
role tint. A node boundary needs one perceivable carrier: the fill step against
the band, a 3:1 edge, or the panel cast. The rendered contract is the
weight gate in `tests/unit/separation.test.ts`.

Diagram readings are compiled fit classes, not scaled copies. The compiler lays out the authored orientation, perpendicular candidates, wrapped ungrouped flows, and folded linear grouped band chains — bands fold into rows or columns with each band transposed narrow inside its cell. The narrowest reading fits the smallest supported slot; readings wider than the widest reachable slot are dropped. The renderer paints the narrowest reading in portrait and the widest reading that fits the slot in landscape. An inspector pairs the drawing primary column (capped at its compiled measure) with a bounded rail: the rail keeps the `30ch` floor (`--layout-rail-min`), prefers a third of the pair (`2fr : 1fr`), and caps at `min(--measure-reading, drawing measure)`. The pair caps to drawing plus rail and centres; the threshold sums the rail reading geometry and the rail token. The generated switch sheet owns these rules, so a page never scales geometry or draws its own diagram grid.

Diagram presentation is a rendering layer, not a layout rung. `presentation="abstract"` scales the compiled drawing uniformly by `--diagram-abstract-scale`, hides all drawing text and the derived key, paints cards as flat role chips with no cast, and paints the motif unframed and start-aligned so the page layout owns its placement. Geometry, readings, roles, channels, shapes, groups, routes, alt text, and the structure list stay unchanged. Abstract presentation is for decorative motifs; it rejects `nodeContent` and `inspector`.

Hovering or focusing one diagram relation dims the rest of the stage to `--state-dim` while the relation and its group context stay lit, so a complex drawing reads one route at a time without losing orientation. Routes carry an invisible wide hit duplicate (`--graphics-stroke-hit`); the visible hairline never widens. The dim is transient, lands at once under reduced motion, and never applies to abstract presentation.

Diagram nodes use one closed semantic role registry in `packages/ui/diagram-contract.ts`:
`neutral`, `control`, `human`, `agent`, `product`, and `classifier`. Each role
owns its label, colour family, channel, and weight. `control` is deterministic
control-plane work on the plain panel; `classifier` shares the `accent` family
with `agent` and keeps a dotted channel. The compiler derives the visible key
and the text equivalent from the roles, shapes, and dashed bands the drawing
uses. A spec never names a tone, a channel, a weight, or a legend entry.

Charts read one closed series registry in `packages/ui/src/graphics/chart-series.ts` and one graphics geometry source in `packages/theme/graphics.ts`. `--chart-series-1` through `--chart-series-8` are one dedicated categorical palette solved in `packages/theme/chart-palette.ts`: seven chromatic inks anchored to the primary hue and clear of the resolved status hue windows, plus one neutral ink. The series never alias UI role or text inks; each is solved against the mode's chart surface for 3:1, and every pair clears the chart separation floor (`0.04` OKLab ΔE). Each series also carries a pattern, marker, and line channel, so meaning survives hue collapse, greyscale print, and color-vision deficiency. `--chart-separator` cuts adjacent marks with the chart surface, `--chart-grid` and `--chart-axis` carry structure, `--chart-connector` joins marks at 3:1, and `--chart-ink` / `--chart-muted` carry labels. Signed columns anchor every column on the zero axis: positive values grow up, negative values grow down below the zero axis, and a zero delta paints a flat axis tick. Role charts read the leading slots (total 1, favorable delta 2, adverse delta 3, zero neutral 8); meaning is chart-local, carried by in-situ labels and axis position; paint is redundant, so a fully labelled signed column chart omits the legend and names each role and value in its accessible name. The `Chart` component builds its legend from real text and uses the shared `ArtFrame` shell, so figures, diagrams, and charts share one caption, key, and reading column. Diagram, chart, and illustration geometry read `--graphics-unit`, `--graphics-stroke-*`, `--graphics-dash-*`, and `--graphics-gap`; `Shape` and `Connector` paint those same tokens. ELK remains the diagram topology layout engine; charts use SVG/DOM geometry and never import ELK. The `chart.marks`, `chart.encoding`, and `chart.geometry` rules bind the family.

The action family is a copy of one role's family: `--color-action`, `--on-action`,
and the four tint steps. The `action` axis names the source role — `accent`
(default) for a hued action, `primary` for an ink action. Pages read the action
name, so the brand chooses once and every page follows.

## Precedence

Values resolve through fixed layers, least to most specific:

1. **Computed floor** — the engine's solved defaults.
2. **Config override** — explicit axis and token overrides passed to `computeTheme`.
3. **Component token** — a custom property set by a component or region scope.
4. **Instance** — inline overrides applied to a live element.

`mergeLayers` merges the floor and config; the component and instance layers are
written as CSS. A `null` in any layer resets that leaf to the computed floor, so
an override never silently keeps a value it meant to clear. Config values are
merged in JavaScript before the sheet is written, so they own no CSS layer. The
three authored layers are `tokens.primitives`, `tokens.semantic`, and
`tokens.components`; no specificity accident can reorder them. An unlayered page
rule wins over all layers.

## The grid

`layout.ts` owns the container, the grid, and the semantic layout roles.
`layoutCss` emits into `packages/theme/layout.css` inside
`@layer tokens.components`:

- `.wrap` — the page container: `--layout-max` width, centered, with
  `--layout-gutter` breathing room.
- `.grid` — a CSS grid with `--grid-columns` columns and `--grid-gap` gutter.
- `[data-layout-span="<role>"]` — a semantic placement role
  (`document-main`, `bento-half`, …) resolved to an integer span for the active
  brand and rung from `LAYOUT_ROLES`; no frame or page writes a numeral.
- `.grid-span-<n>` — explicit specimen/utility spans, generated from the widest
  column count the config names. Children default to spanning one column.
- `stackBelow` — a breakpoint key, never a length. Below that rung every child
  spans the full row. The media query reads the same breakpoint table the page
  names, so the rung cannot drift from the value.
- `measure` — the opt-in reading cap. Emits `--measure-reading` (the engine
  floor is `none`; the default theme sets `60ch`, calibrated to 45–75 counted CPL) and a generated
  `packages/theme/measure.css` utility. A surface opts a `Header` lead, `Prose`,
  or `NumberedList` into the cap with `measure="reading"`; the utility then applies
  `max-inline-size: min(100%, var(--measure-reading))`. Page content fills its
  slot by default; headings and band objects fill their slot, and no span carries
  a text width.
- `responsive` — `{ [breakpoint]: { columns?, gutter? } }`. Each rung is a media
  query that redefines `--grid-columns` or `--layout-gutter`, which is the only
  way to express a window-size ladder (4 → 8 → 12 columns) inside one grid
  utility. The default floor ships a 4 → 8 → 12 ladder.

`--grid-columns`, `--grid-gap`, and the `--breakpoint-*` values live in the
semantic layer; the reference page prints the resolved grid.

### Composition

`packages/ui/src/layouts` is the L2 composition layer. A page composes a frame;
it does not open a second grid.

- `PageFrame` — one `.wrap` and one `.grid` for a standalone page.
- `DocumentFrame` — aside and main on page spans; it stacks at `xxl`. Its main
  slot is a subgrid that inherits the page tracks, so a span inside it lands on
  a page line.
- `Section` and `PageHeader` — a band that fills the page grid. The section
  header, page header, and body all fill the band; headings, band objects, and
  page content keep the full slot. A landing surface may opt its leads into the
  reading cap on the measure axis. A text-bearing band group, such as paired
  field ledgers, subdivides the band into measured columns; one record does not
  stretch across the band.
- `Wide`, `Stack`, `Grid`, and `Split` — slot-local composition. `Stack` is the
  block-flow primitive; the others are gap layouts. A boxed tile group fills
  the band; paired field ledgers sit in measured columns.

Every archetype declares one spacing model. `composition.spacing-model` states
the gap and collapse contracts and their seam; `composition.clearance` and
`composition.boundary` state the frame clearance and the one-line boundary;
`composition.seam` states the air around that line. A gap frame owns the space
around a collapse child; the collapse child owns its interior. A band paints
its line on the leading edge and reads `--space-seam-*` for the air below it;
the frame's row gap reads the same step for the air above it, and the band adds
no trailing air. A page sheet defines no `grid-template-columns`, no `.wrap`,
no `.grid`, and no character measure. A component fills its slot. The frame owns
the page edge. `design-system.json` → `composition` publishes the archetypes,
their spans, and their spacing model.

Three layers, one owner per layer: L1 atoms (`packages/theme`), L2 components
and layouts (`packages/ui/src`), L3 one composed screen (`apps/web`).

The composition law ids and their bounds live in `packages/theme/rules.ts`. The
surface primitive is `Surface` (`packages/ui/src/components/Surface/`). An edge
that is shared is declared with `surface="none"`: the parent paints the
perimeter, the child paints nothing.

## Motion

Motion is data, not hardcoded transitions. `motion` emits four durations —
`--motion-instant`, `--motion-fast`, `--motion-base`, `--motion-slow` — plus
`--motion-drift`, `--motion-orbit` for ambient loops, and four curves —
`--ease-standard`, `--ease-entrance`, `--ease-exit`, `--ease-float`. Components
read these names; a reader may slow every transition without touching a
component sheet.

A shared element keeps one of four fates: `land` (same paint, a layout move),
`morph` (same content, a new box, geometry only), `dissolve` (a representation
change; it holds its peak slot and fades while the atom appears), or `fall`.
No fate scales text. A morph ends on the measured home box, so the settle hands
over one picture. Text lands or crosses; it never morphs.

## Component seams

A component's stylesheet exposes a **seam**: the custom properties the theme
declares and the component reads. `kit-manifest.json` lists them per component
under `seams`. Names that start `--_` are private to the component sheet; they
are not theme contract and no page should set them. The component test enforces
that every public seam is declared by the theme, so a seam can never resolve to
nothing.

A decorative icon is a prefix, not a kicker: it sits on the title's line, inside
the title's part, and reads that row's gap. An icon on its own line above a
heading reads as a separate element; the page test rejects it.

Icons share one optical canvas: `ICON_CANVAS` in `packages/theme/kits.ts`.
`scripts/icon-metrics.ts` measures painted ink for every glyph (stroke included)
and the sprite rescales the art keyline into that canvas, so viewBox padding
never shifts apparent size. Size a heading icon from the title's cap height
through `--header-icon-size`, never from the sprite's internal padding. Change
vendored art, then run `npm run icons:metrics` before `npm run generate`; the
unit guard rejects stale metrics.

## Structure selection

A structure's glyph is a claim about the relation between its rows, and the
component contract names that relation: `chain` (each row consumes the row
above), `order` (one reading order, no dependency), `parallel` (equal claims),
`neutral` (no claim). `Rail` is `chain`, `NumberedList` is `order`,
`FeatureGroup` is `parallel`, `DefinitionList` is `neutral`.

Choose the structure from the content, then read the contract's `when` and
`instead`. Never let the chosen glyph write the copy: a connector or an ordinal
must not be added to make an independent set read as a process. The surface
prompt carries the same rule, so the composing agent meets it at the point of
choice.

## Contrast stance

Contrast has two regimes. `contrastReport` is advisory for explicit overrides:
it names the pair and the shortfall and never throws or rejects a reader's
deliberate choice. The **computed floor** is gated at WCAG AA
(4.5:1 ink text, 3:1 marks and lines), the rendered pages are gated at the same
floors, and the ink rule is enforced. A visible art mark holds its 3:1 floor
against its painted backdrop.

## What is deliberately not an axis

- Resolved faces (`fonts`, `code`) are engine inputs, not axes: a brand may not
  pin a resolved face. Use `families` instead.
- `name` identifies a config; it addresses no token.
- The theme attribute (`data-theme`) selects which sheet wins; it is not an axis.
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
| change a computed value | `packages/theme/tokens.ts` | a generated CSS file |
| change an axis default | its registry (`scale.ts`, `elevation.ts`, `states.ts`, …) plus `axis-spec.ts` | the schema |
| add an axis | `packages/theme/axis-spec.ts`, then the owning resolver | only the schema |
| change a component | `packages/ui/src/components/<Name>/` | a page sheet |
| change a page | `apps/web/src/pages/<route>/` | a token value |
| change the container or grid | `packages/theme/layout.ts` | `.wrap` in a page sheet |
| change the composition | `packages/ui/src/layouts/` | a page `grid-template-columns` |

Change the source, then run `npm run generate`. A diff in a generated file means
you edited the wrong place. Read the role token: no raw hex, no raw spacing
length, no invented shadow.

`npm run test:pages` is the runtime law. It reads every route in
`apps/web/routes.ts` and the three sizes in `tests/support/viewports.ts`: each
route must read one type tuple, fit its panels, and stay inside the page width.
A breakpoint that changes a size restates the whole
tuple; size, leading, weight, and tracking never come from different roles. Compose `@merlin/ui`; never open a second button,
table, card, or badge recipe.

## Verify commands

```sh
npm run generate        # artifacts and registries agree
npm run lint            # the stylesheet law: roles, tokens, page scope
npm run build           # prerender, typecheck, unit + render tests
npm run test:pages      # runtime law: every route at three viewports
npm run test:e2e        # non-page end-to-end contracts
npm run test:visual     # hero-only baselines for / and /batch/
npm run preview          # then agent-browser for a manual pass
```
