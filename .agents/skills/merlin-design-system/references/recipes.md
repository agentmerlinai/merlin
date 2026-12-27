# Recipes

Each row names the axis, the config path, and the observable result. The token
values themselves live in `apps/web/public/design-system.json`.

## Re-hue the brand

```js
{ primaryHue: 210, accentHue: 25 }
```

Every ramp, CTA fill, and semantic hue re-solves. Check the CTA text stays AA.

## Retune one ramp step

```js
config: { palette: { primary: { 500: '#2f5d8a' } } }
```

One step moves; the rest of the ramp keeps its computed value. Contrast may drop;
the report names it and nothing blocks it.

## Change a face

```js
config: { families: { preset: 'source', overrides: { heading: 'Source Serif 4' } } }
```

The preset fills every role; an override replaces one. Code sub-roles collapse to
the code face unless the preset mixes faces.

## Square the corners

```js
config: { radius: 'sharp' }
config: { radius: { scale: { md: '2px' }, dot: '0', control: 'full', field: 'sm' } }
```

A preset replaces the whole scale; an object replaces individual steps. A
control and a field each name a rung, so a brand can square its panels and pill
its buttons without spending a raw length.

## Point the action at the ink

```js
config: {
  action: 'primary',
  palette: { primary: { 'cta-light': '#141413', 'cta-dark': '#faf9f5' } },
}
```

`action` defaults to `accent`: the brand hue is the button. `action: 'primary'`
routes the click through the primary pair, so an ink-first brand keeps its hue
for decoration. A zero-chroma role cannot supply an action: declare one of these
two shapes, or the brand fails validation.

## Respace the page

```js
config: { sizing: { base: 4.5, density: 0.9 }, layout: { gutter: '40px' } }
```

Space steps recompute; `--density` scales controls and page art, and
`--type-density` multiplies every type role size.

## Rebuild the grid

```js
config: { layout: { columns: 8, gridGap: 'var(--space-gap-lg)', stackBelow: 'lg' } }
config: { layout: { columns: 4, responsive: { lg: { columns: 8 }, md: { gutter: '24px' } } } }
```

`layout.js` emits `.grid`, `.grid-span-<n>`, and the collapse rung from the same
values the page reads. `responsive` redefines `--grid-columns` or
`--layout-gutter` from a named breakpoint up. Placement spans never carry text
width.

## Tune the reading cap

```js
config: { measure: { reading: '60ch' } }
```

The default theme sets `reading` to `60ch`; the engine floor is `none`, so
text fills its slot. Page content never opts in. A landing surface opts a lead,
prose block, or list into the cap with `measure: "reading"`; a concrete value
emits `--measure-reading` in `ch` and `measure.css` applies it on that element
through `data-measure`. Tune it when a brand face changes the character count,
never with a grid span.

## Move one role or one metric

```js
config: { semantic: { dark: { '--surface-1': '#101014' } } }
config: { components: { '--control-pad-md': '0.5rem 0.875rem' } }
```

A semantic override applies after the computed floor; a component override moves
one shared metric for every component that reads it.

## Type roles, weights, and motion

```js
config: { scale: { roles: { body: { size: '1rem', leading: '1.6' } } }, weights: { semibold: 650 } }
config: { motion: { durations: { fast: '120ms' } } }
```

A scale role carries its own size, leading, tracking, and weight; a missing
required role throws. The scale emits `--font-size-<role>`, `--font-leading-<role>`,
`--font-tracking-<role>`, and `--font-weight-<role>`; weights emit
`--weight-<name>`; motion emits `--motion-*` and `--ease-*`.

## Depth and interaction

```js
config: { elevation: { levels: { 2: { shadow: '…', surface: 'var(--surface-3)' } } } }
config: { states: { hover: 0.12 } }
```

Elevation emits `--elevation-<n>`, plus `--elevation-<n>-surface` when the level
names a surface. States emit `--state-*`: unitless multipliers a component
composites with `color-mix`, so one value works on every surface.
