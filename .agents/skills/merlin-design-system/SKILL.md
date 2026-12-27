---
name: merlin-design-system
description: Change Merlin's visual language through the token engine. Use when adding a component, changing a token, restyling a page, or auditing colour, grid, motion, and contrast.
---

# Merlin design system

Merlin is a software factory. Its presentation subsystem is one token engine
(`packages/theme`), one React kit (`packages/ui`), and one prerendered site
(`apps/web`). A change lands once, in the engine, and every surface follows.

## Read in this order

1. `apps/web/public/llms.txt` — commands, constraints, where facts live.
2. `apps/web/public/design-system.json` — exact token values, axes, prop contracts.
3. `DESIGN_SYSTEM.md` — the prose contract: precedence, grid, seams, stance.
4. `packages/theme/rules.ts` — the statements and bounds: `state.surface`,
   `interaction.reachable`.

Do not transcribe values from these files into code or prose. Read the token name
and let the engine resolve it.

## The axes

The axes, in the order `packages/theme/axis-spec.ts` lists them:

```
primaryHue accentHue roleHues chroma palette action
families weights scale radius
sizing layout measure elevation states
semantic components motion
```

`families` picks the typefaces and their posture, `scale` the type rungs,
`weights` the named weights. A component never joins them by hand: it reads one
`--text-<style>` composite. The style table and its guidance live in
`design-system.json` → `typography` and `design-system/components.json` →
`typeParts`. `elevation` is the depth ladder, `states` the interaction
opacities. `layout` owns the container, the column count, and the per-breakpoint
ladder. `measure` owns one opt-in `reading` cap in `ch`; the default theme sets
`60ch` and the engine floor is `none`. Page content fills its slot; a landing
surface opts its leads into the cap.

## The three layers

L1 atoms: `packages/theme`. L2 components and layouts: `packages/ui/src`.
L3 one composed screen: `apps/web`.

## The token families

- Surfaces: `--surface-1` … `--surface-5`, ordered from page to subtle.
  `--bg-inverse`, `--scrim`, `--surface-tint`. There is no `--bg-*` fill name.
- Inks: `--text-*`, `--text-deck`, `--code-*`, `--on-<role>` (only on its
  paired fill or container), `--color-<role>-fg` (theme-adaptive ink on a page
  surface), and illustration marks (`--brand-outline`, `--brand-body`,
  `--brand-shadow`, `--brand-emboss`, `--brand-accent`, `--art-*`). The colour
  roles live in `COLOR_ROLES`; read the generated contract for the current list.
  `--color-action` and its family copy the role the `action` axis names, so a
  page reads one action name and the brand chooses the source role.
- Fills and surfaces: `--color-<role>` is a fill/field behind `--on-<role>`. It
  keeps its light value in dark mode and is never text, icon, SVG fill/stroke,
  border, or standalone swatch; use `--color-<role>-fg` or an illustration token
  instead. `--color-<role>-subtle`, `--color-<role>-container`,
  `--color-<role>-quiet`, `--surface-*`, `--bg-inverse`, `--scrim`, and
  `--surface-tint` are backdrops. A local `--art-ink` alias resolves to an ink
  or illustration token, never a fill.
- Type: one composite per style — `--text-<style>` and
  `--text-<style>-tracking`. A style is one scale rung plus one voice (`text`,
  `prose`, `display`, `code`); the pairing cannot be written apart. Components
  read a style, never `--font-size-*`, `--font-*`, or `--font-metrics-*`. The
  style's `when`, `avoid`, and `instead` are generated beside each component part
  in `design-system/components.json`. Named weights: `--weight-regular`,
  `--weight-medium`, `--weight-semibold`, `--weight-bold`.
- Depth: `--elevation-<n>`, and `--elevation-<n>-surface` when the level is
  tonal. No component shadow.
- States: `--state-hover`, `--state-focus`, `--state-pressed`, `--state-selected`,
  `--state-disabled` are multipliers; a component composites them with `color-mix`.
- Space and layout: `--space-*`, `--layout-*`, `--measure-*`, `--grid-columns`, `--grid-gap`,
  `--breakpoint-*`. Motion: `--motion-*`, `--ease-*`.

## Before you write

- Decide which axis moves. A value changes in its axis or registry, never in a
  generated file. The generated sheets and manifests in `packages/theme/` and
  `apps/web/public/` are output.
- Change the value in `packages/theme/tokens.ts`, the axis registry, then run
  `npm run generate`. A diff in a generated file means you edited the wrong place.
- Compose `@merlin/ui`; never open a second button, card, table, or badge recipe.
- Diagrams: assign a semantic role from `packages/ui/diagram-contract.ts` (`neutral`,
  `control`, `human`, `agent`, `product`, or `classifier`). Never set a tone, channel,
  weight, or legend; the compiler derives the key and the text equivalent.
- Diagram inspectors compose `Inspector`. A panel takes node identity from the
  compiled node (title, meta, icon, role, channel); the page authors only the
  explanation. Inspector body copy uses the `note` voice. Never fork the panel
  header or duplicate node copy on the page.
- Choose a structure by the relation between its rows. Read `when`, `instead`, and
  `relation` in `design-system/components.json`; a connector or an ordinal
  asserts a relation the content must have.
- Compose `Surface` for a surface role. A shared edge declares
  `surface="none"`: the parent paints the perimeter. Read
  `composition.boundary` in `packages/theme/rules.ts` for the law.
- Use the role token: surfaces, inks, spacing, motion. A raw hex, a raw length, or
  an invented shadow is a second value.
- Illustration links choose a tone by meaning: `action` carries CTA emphasis and
  resolves to the bright action core plus a contrast casing; `accent` carries
  the brand-hue relation as safe ink. Never use a fill as a mark or infer
  brightness from a tone name. Add an engine paint pair when an intent lacks one.
- Icons: the sprite is normalized to `ICON_CANVAS` by measured painted ink, and
  a heading icon is sized from cap height (`--header-icon-size`), never from the
  sprite's viewBox padding. Change vendored art, then run `npm run icons:metrics`.
- Every foreground paint uses an ink token: text, icons, SVG fill/stroke,
  borders, and swatches use `--text-*`, `--on-*` on its pair,
  `--color-<role>-fg`, or an illustration token (`--brand-*`, `--art-*`). Never
  paint a mark with `--color-<role>`: a fill keeps its light value in dark mode
  and fails contrast as ink. Visible art marks hold 3:1 against their backdrop.
- `contrastReport` never blocks an explicit override, but the computed floor is
  gated at WCAG AA (4.5:1 ink text, 3:1 marks and lines), rendered pages are
  gated at the same floors, and the ink rule is enforced.

## Authored interaction

Read the rule id, not a hand list: `state.surface` and `interaction.reachable` in
`packages/theme/rules.ts`.

- Every state attribute the markup exposes must change the painted surface. A
  state with no distinct visual is a silent state.
- When the painted box is a descendant of the control, mark that box with
  `data-surface`. The runtime gate measures the control's own box by default.
- Drive a pointer contract with real pointer input. `element.click()` and a
  synthetic event pass a dead control; the gate asks the browser's hit test.
- The gate reads rest and hover, with and without the state. A hover rule copied
  onto a state attribute fails.

## Then verify

```sh
npm run check           # fast changed-only: lint, mapped units, targeted geometry
npm run check:ui -- --component Header   # one component/route geometry probe
npm run generate
npm run lint
npm run build
npm run test:pages      # runtime law: every route at three viewports
npm run test:edge       # the boundary law: composition.boundary
npm run test:e2e        # non-page end-to-end contracts
npm run verify          # full pre-handoff gate, including the visual set
```

Lint is the fast gate: it reads the compiled token set and the component
contracts. `tests/unit/lint.test.ts` proves each rule still fires. Visual
baselines are review artifacts, not verification output: inspect the diff and
name the intended visual change before accepting an update.

`npm run test:pages` runs the runtime law read from `apps/web/routes.ts`: every
route at the three `tests/support/viewports.ts` sizes must read one type tuple,
fit its panels, and stay inside the page width. The same
suite carries `state.surface` and `interaction.reachable`: every exposed state
paints a distinct surface at rest and under hover, and every control answers the
hit test at its centre, with popovers open, at 390 and 1440. Both use real pointer
input from `tests/support/interaction.ts`. The law suite ships canaries for
boundary, overlap, reachability, and diagram fit. `tests/unit/coverage.test.ts` proves the sweep reads the manifest
and the visual set stays hero-only.

## References

- `references/workflow.md` — where each edit belongs and what regenerates.
- `references/recipes.md` — one recipe per axis, with its config path.
- `references/guards.md` — hard constraints, guards, and known gaps.
