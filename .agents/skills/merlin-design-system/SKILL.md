---
name: merlin-design-system
description: Change Merlin's visual language through the token engine. Use when adding a component, changing a token, restyling a page, or auditing colour, grid, motion, and contrast.
---

# Merlin design system

Merlin is one token engine (`packages/theme`), one React kit (`packages/ui`), and
one prerendered site (`apps/web`). A change lands once, in the engine, and every
surface follows.

## Read in this order

1. `apps/web/public/llms.txt` — commands, constraints, where facts live.
2. `apps/web/public/design-system.json` — exact token values, axes, prop contracts.
3. `DESIGN_SYSTEM.md` — the prose contract: precedence, grid, seams, stance.

Do not transcribe values from these files into code or prose. Read the token name
and let the engine resolve it.

## The axes

The axes, in the order `packages/theme/axis-spec.js` lists them:

```
primaryHue accentHue roleHues chroma palette action
families weights scale iconKit radius
sizing layout elevation states
semantic components motion
```

`families` picks the typefaces, `scale` the type roles, `weights` the named
weights. `elevation` is the depth ladder, `states` the interaction opacities.
`layout` owns the container, the column count, and the per-breakpoint ladder.

## The token families

- Surfaces: `--surface-1` … `--surface-5`, ordered from page to subtle.
  `--bg-inverse`, `--scrim`, `--surface-tint`. There is no `--bg-*` fill name.
- Inks: `--text-*`; `--color-<role>`, `--on-<role>`, `--color-<role>-fg`,
  `--color-<role>-subtle`, `--color-<role>-container`, `--on-<role>-container`.
  The colour roles live in `COLOR_ROLES`; read the generated contract for the
  current list. `--color-action` and its family copy the role the `action` axis
  names, so a page reads one action name and a pack chooses the source role.
- Type: one role per size — `--font-size-<role>`, `--font-leading-<role>`,
  `--font-tracking-<role>`, `--font-weight-<role>` — plus `--weight-regular`,
  `--weight-medium`, `--weight-semibold`, `--weight-bold`. The required roles are
  display, title, heading, body, label, control, meta.
- Depth: `--elevation-<n>`, and `--elevation-<n>-surface` when the level is
  tonal. No component shadow.
- States: `--state-hover`, `--state-focus`, `--state-pressed`, `--state-disabled`
  are multipliers; a component composites them with `color-mix`.
- Space and layout: `--space-*`, `--layout-*`, `--grid-columns`, `--grid-gap`,
  `--breakpoint-*`. Motion: `--motion-*`, `--ease-*`.

## Before you write

- Decide which axis moves. A value changes in its axis or registry, never in a
  generated file. The generated sheets and manifests in `packages/theme/` and
  `apps/web/public/` are output.
- Change the value in `packages/theme/tokens.js`, the axis registry, then run
  `npm run generate`. A diff in a generated file means you edited the wrong place.
- Compose `@merlin/ui`; never open a second button, card, table, or badge recipe.
- Use the role token: surfaces, inks, spacing, motion. A raw hex, a raw length, or
  an invented shadow is a second value.
- Contrast is advisory. The engine reports a risky pair and never blocks it.

## Then verify

```sh
npm run generate
npm run lint
npm run build
npm run test:pages
```

Lint is the fast gate: it reads the compiled token set and the component
contracts. `tests/unit/lint.test.mjs` proves each rule still fires.

`npm run test:all` adds the dev server, hero, Safari motion, and deck gates. Visual
work: `npm run preview`, then `agent-browser`.

## References

- `references/workflow.md` — where each edit belongs and what regenerates.
- `references/recipes.md` — one recipe per axis, with its config path.
- `references/guards.md` — hard constraints, guards, and known gaps.
