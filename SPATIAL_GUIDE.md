# Spatial Design System Generation Guide for AI Agents

**Token names in this guide are illustrative.** Merlin's shipped vocabulary and exact values live in `DESIGN_SYSTEM.md` and `/design-system/reference/`.

Token-engine contract for the Merlin presentation subsystem (website + UI of the software factory): spacing scale, border radii, line weights, surface hierarchy, proportion ratios, and target sizes from Gestalt grouping thresholds, Fitts' law, and modular scales. Designed as an agent-executable specification — every formula is code-ready. Inputs are theme/token inputs (`layout`, `density`, radius preset, type `scale` in `packages/theme`); no brand geometry strategy — a theme preset supplies the values, this guide computes the tokens.

This guide is the spatial counterpart to `COLOR_GUIDE.md`. It takes theme/token inputs — a validated color palette, a typography stack, base unit, density, radius preset, and type scale — and produces a complete, validated spatial token system.

One phase: **Spatial Engineering** (Phase 1, agent-executable math producing token values from theme inputs).

**Prerequisite:** Complete `COLOR_GUIDE.md` Phases 1–2 first (palette and text application). This guide references the three-tier token architecture defined there.

**IMPORTANT: The agent MUST write code to run the math then execute it, NEVER attempt to compute values directly. Strict mathematical adherence!**

---

## Merlin engine contract

### Layout axis

`layout` owns the container and the grid: `maxWidth`, `gutter`,
`gutterCompact`, `columns`, `breakpoints`, `stackBelow`, `gridGap`, and
`responsive`. It emits `--layout-max`, `--layout-gutter`,
`--layout-gutter-compact`, `--grid-columns`, `--grid-gap`, and the
`--breakpoint-*` values.

`measure` owns one opt-in reading cap role, `reading`. The engine floor is
`none`, so text fills its available slot; the default theme sets `reading` to
`60ch`, calibrated against counted CPL. A surface opts a lead, prose block, or
list into the cap with `measure: "reading"`. A brand or reader may set it in `ch`, `em`, or `rem`; the generated
`measure.css` utility then caps the text part, never a grid span. Page content,
headings, and band objects fill their slot by default.

### Generated grid

`layoutCss` writes `packages/theme/layout.css` inside `@layer tokens.components`:
`.wrap` (container), `.grid` (CSS grid), semantic role spans
(`--layout-span-*` + `[data-layout-span="<role>"]`), explicit `.grid-span-<n>`
for specimens, and a collapse at `stackBelow` where every child spans the row.
`stackBelow` is a breakpoint key, never a length, so the query reads the same
table the page names. A nested `document-main` container mirrors that rung
when the slot, not the window, is narrow. Headings, band objects, and page content fill the
slot; opted-in reading blocks share the `reading` cap that resolves in `ch`
after the role font.

### Responsive ladder

A rung is `{ columns?, gutter? }` under a breakpoint key:
`layout.responsive = { md: { columns: 8 }, lg: { gutter: … } }`. Each rung is one
media query that redefines `--grid-columns`, `--layout-gutter`, and the
semantic `--layout-span-*` values from that breakpoint up, so one theme can step
4 → 8 → 12 columns without a second grid utility. Column counts must not
decrease across ascending rungs.

### Surface ladder

Fills are one ordered ladder: `--surface-1` (the page) through `--surface-5`
(the most subtle step), plus `--bg-inverse`, `--scrim`, and `--surface-tint`.
Three recipes consume it — `panel`, `well`, `plate` — and a page tints one by
overriding its fill variable, never by forking the recipe.

### Elevation

`elevation.levels` is a dictionary of numeric levels; each is `{ shadow,
shadowDark?, surface?, surfaceDark? }`. Levels `1` and `2` are required because
components read them. A level that names a surface emits
`--elevation-<n>-surface`, which is tonal elevation: depth expressed as a
background step instead of, or beside, a shadow. A level whose shadow paints an
outer layer also emits `--elevation-<n>-cast`, the same rung as an SVG `filter`:
the cast is derived from the shadow, so a page or a theme cannot state a second
depth. A spread has no `drop-shadow` form and is dropped; a rung with no visible
outer layer emits no cast. Both themes come from the one
ladder, so a level cannot exist in light and be missing in dark.

### Page unit

`--page-u` is the art unit: a quarter of `--space-1`, so it is one pixel at the
default density and scales with `--density`. Artwork geometry reads it; there
is no second dimension system.

### Diagram readings

A diagram is one art unit. `DIAGRAM.unit` keeps one drawing unit on the body
type scale; no rule magnifies the drawing. ELK compiles the authored orientation,
its perpendicular candidates, and folded readings into distinct fit classes.
An ungrouped flow wraps at target aspect ratios; a linear grouped band chain
folds into rows (or columns, when the flow runs down) with each band transposed
narrow inside its cell. A folded band wraps with labels stripped at the root and
places each label in its nearest clear box after routing. The narrow candidate
stays the portrait floor. The compiler keeps distinct width thresholds and drops
exact duplicates; the narrowest reading must fit the smallest supported slot
(`630u`), no reading may exceed the widest reachable slot (`1317u`), and a
foldable chain without a reachable folded reading fails the build.

The renderer paints the narrowest reading in portrait and the widest reading
that fits the drawing slot in landscape; each threshold is that geometry's own
measure in body em. The footer band follows the painted landscape reading's
measure. The inspector pair keeps the drawing primary: the drawing column caps
at the widest compiled measure, while the supporting rail bounds between the
`30ch` floor (`--layout-rail-min`, `15.5em` in body em), a preferred third of
the pair (`2fr : 1fr`), and `max = min(--measure-reading, drawing measure)`.
The pair caps to drawing plus rail and centres; its container threshold is the
rail reading's geometry plus the rail token. A slot selects a compiled reading
or stacks the rail; it never magnifies geometry, and a supported slot never
scrolls.

### Line widths and screen-reader size

`--border-width` and `--border-width-strong` are the two stroke widths; they
cover every hairline and border in the kit and the artwork. `--sr-size` is the
size for visually hidden, screen-reader-only elements.

### Density

`--density` scales space steps and component controls; `--type-density`
multiplies every type role size. Type sizes are declared per role in `scale`, so
there is no base-and-ratio pair in `sizing`; a modular ratio is an authoring
shortcut you may use to choose the role values, not a shipped axis. Both density
multipliers live in the range listed under `density` in `design-system.json`.

### Seam

A page stacks bands. A band paints one line on its leading edge; the air either
side of that line is the seam. The frame's row gap is the air above the line and
the following band's leading inset is the air below it. Both read the same
`--space-seam-*` step, so the line sits centred without a second rule. A band
carries no trailing air: the next seam supplies it. `composition.seam` states
the bound, and the page gates probe it on a page frame and on a document frame.

---

## Phase 1: Spatial Engineering (Agent Math)

The agent generates the spatial token system autonomously; the human provides perceptual feedback during validation.

**IMPORTANT: The agent MUST write code to run the math then execute it, NEVER attempt to compute values directly. Strict mathematical adherence!**

## Input: Theme Spatial Table

Theme/token inputs only. Everything downstream is computable math: the theme preset (`layout`, `density`, radius, `scale`) supplies these values.

| Parameter | Value | Rationale |
|---|---|---|
| Curvature preset | Low / Medium / High | Theme radius preset (`radius.*`); sets the default curvature (see Border Radius System) |
| Density preset | Generous / Default / Compact | Theme `density` (`--density`); sets spacing-step usage (see Spacing Density by Theme Density) |
| Contrast preset | Subtle / Default / Strong | Theme surface/border contrast (`--border-*`, surface ladder); sets tier stepping and border weight |
| Base spacing unit | 4px or 8px | Theme decision; industry converges on 4 or 8; Merlin ships 4px |
| Type scale ratio | 1.125–1.618 | See Proportion System section |
| Base font size | 14–18px | From theme type `scale` |
| Primary surface strategy | Flat / Flat 2.0 / Elevated | From theme surface/elevation tokens (`--surface-*`, `elevation.levels`) |

## Spacing Scale Generation

### Base Unit Selection

The base unit is a theme decision. The industry converges on 4 or 8px (Google Material, Apple HIG, IBM Carbon, Shopify Polaris). Merlin ships a 4px grid: steps 2/4/6/8/12/16/20/24/32/40/48/64/80/96. An 8px unit works because:

1. **Divisibility:** 8 divides cleanly into common viewport widths (320, 360, 375, 390, 414, 768, 1024, 1440)
2. **Sub-pixel avoidance:** Halving yields 4px → 2px → 1px — all integers on 1×, 2×, and 3× displays
3. **Perceptual stepping:** 8px increments produce visible but not jarring differences at UI scale

Use 4px base for dense UIs (data tables, dashboards, IDE-like interfaces) where finer control is needed. The 4px unit is a half-step within the 8px grid, not a separate system.

### Scale Formula

A modified geometric progression — not pure arithmetic (too uniform at large values) or pure geometric (non-integer values, gaps too large at small end):

```
spacing(step) = base × multiplier[step]

Step:        0    1    2    3    4    5     6     7     8     9     10
Multiplier:  0    1    2    3    4    6     8     10    12    16    20
Value (8px): 0    8    16   24   32   48    64    80    96    128   160
Value (4px): 0    4    8    12   16   24    32    40    48    64    80
```

The multiplier progression: ×1, ×2, ×1.5, ×1.33, ×1.5, ×1.33, ×1.25, ×1.2, ×1.33, ×1.25. This compresses at small values (where absolute pixel differences are perceptible) and expands at large values (where proportional differences matter more).

**Why not pure geometric (e.g., ×1.5 throughout)?** A strict 1.5× scale from 8px yields: 8, 12, 18, 27, 40.5... — non-integer values that cause sub-pixel rendering artifacts. The hybrid approach preserves integer multiples of the base unit while maintaining roughly proportional steps.

### Spacing Density by Theme Density

The spacing scale is the same for all themes. What changes is which steps are used for which purposes:

| Theme density | Component padding | Section gap | Page margin | Emotional Effect |
|---|---|---|---|---|
| Generous (calm) | step 3–4 (24–32px) | step 6–7 (64–80px) | step 8–9 (96–128px) | Generous space → low arousal, high pleasure |
| Default (balanced) | step 2–3 (16–24px) | step 5–6 (48–64px) | step 7–8 (80–96px) | Moderate density → neutral arousal |
| Compact (energetic) | step 1–2 (8–16px) | step 4–5 (32–48px) | step 5–6 (48–64px) | Tight density → high arousal, high dominance |

**Quantitative basis:** Generous whitespace around paragraphs increases reading comprehension by up to 20% (cognitive load research synthesized by Mapletree Studio 2024). Grid-based alignment improves usability ratings (Parallel HQ 2026). Tight spacing increases cognitive load but also increases perceived information density and system capability — valued in data-heavy professional contexts (NNG; MASTERCAWEB UX density research).

### Gestalt Proximity Threshold

**Source:** Kubovy, M., & van den Berg, M. (2008). "The whole is equal to the sum of its parts: A probabilistic model of grouping by proximity and similarity in regular patterns." *Psychological Review*. Springer (2017) — Tilt Aftereffect measurement of grouping strength: proximity produces larger perceptual grouping effects than color similarity.

The visual system groups elements by proximity. The critical threshold is a **ratio**, not an absolute value:

```
within_group_spacing < between_group_spacing × 0.5
```

If spacing within a group is less than half the spacing between groups, the visual system reliably perceives grouping. When the ratio approaches 1.0, grouping dissolves; elements are perceived as equidistant and ungrouped.

**Token mapping for proximity-based grouping:**

| Relationship | Spacing Step | Ratio to Within-Group | Example |
|---|---|---|---|
| Tightly related (within component) | step 1 (8px) | 1.0× (baseline) | Label-to-input, icon-to-text |
| Related (within group) | step 2 (16px) | 2.0× | Items in a list, form fields |
| Loosely related (between groups) | step 4–5 (32–48px) | 4–6× | Section to section, card groups |
| Unrelated (between sections) | step 6–8 (64–96px) | 8–12× | Page sections, major content areas |

The ratio between adjacent tiers should be ≥ 2× for the grouping boundary to be perceptible. Ratios below 1.5× create ambiguous grouping.

### Vertical Rhythm

**Source:** Robert Bringhurst, *The Elements of Typographic Style* (2004); Gamma UX (2023), "Types of grids: The evolution toward the 4-point grid system."

All vertical spacing should snap to multiples of the base unit to create a consistent vertical cadence. This is the typographic equivalent of regular beats in music — predictable patterns reduce cognitive effort.

```
line_height = ceil(font_size × line_height_ratio / base_unit) × base_unit

Example: font_size = 16px, line_height_ratio = 1.5, base_unit = 8px
  raw_value = 16 × 1.5 = 24px
  snapped = ceil(24 / 8) × 8 = 24px ✓

Example: font_size = 14px, line_height_ratio = 1.5, base_unit = 8px
  raw_value = 14 × 1.5 = 21px
  snapped = ceil(21 / 8) × 8 = 24px (rounds up to grid)
```

Snapping ensures that every text block, every component, and every section boundary aligns to the grid. When elements sit on the grid, vertical scanning is effortless. When they drift off-grid, the eye perceives "something is wrong" even without conscious awareness.

**Line-height ratios by context** (these feed into the snapping formula):

| Context | Ratio | Rationale | Source |
|---|---|---|---|
| Body text (Latin) | 1.4–1.6× | Saccade return accuracy | Bringhurst 2004 |
| Body text (CJK, Thai, Devanagari) | 1.6–1.8× | Stroke density + diacritical clearance | COLOR_GUIDE.md Phase 2 |
| Headings (display) | 1.1–1.2× | Tight for visual cohesion at large sizes | Convention |
| Code blocks | 1.3–1.5× | Monospace alignment | Convention |
| Captions, metadata | 1.3–1.4× | Compact but readable | Convention |

## Border Radius System

### Curvature as Computed Emotional Lever

Border radius modulates the curved–angular continuum from the theme curvature preset. The agent computes radius values from the theme curvature preset, the element's semantic role, and the element's size.

**Normalized curvature metric:**

```
curvature_ratio(r, width, height) = r / (min(width, height) / 2)

  0.0 = sharp rectangle (maximum angularity)
  0.0–0.15 = subtle rounding
  0.15–0.35 = moderate rounding
  0.35–0.50 = strong rounding
  0.50 = pill/stadium shape (maximum curvature for non-square rectangle)
  1.0 = circle (square element with r = 50%)
```

### Curvature by Theme Curvature Preset

| Theme curvature | Default curvature_ratio | Pixel Range (for 40px-tall element) | Emotional Signal |
|---|---|---|---|
| Low (austere) | 0.0–0.05 | 0–1px | Sharp, institutional, authoritative |
| Default (balanced) | 0.10–0.20 | 2–4px | Professional, approachable, structured |
| High (warm) | 0.25–0.40 | 5–8px | Friendly, inviting, consumer-facing |
| Maximum (playful) | 0.50 | pill | Casual, youthful, high warmth |

### Curvature by Semantic Role

Semantic role overrides the theme default when congruence demands it. Error states should be sharper (threat congruence); success states can be rounder (positive valence congruence).

**Source for congruence penalty:** Fox, D., Shaikh, A. D., & Chaparro, B. S. (2007). "Effect of typeface appropriateness on the perception of documents." Measured 22% credibility loss for incongruent typography. The same principle applies to shape-emotion congruence.

| Element Role | Curvature Adjustment | Rationale |
|---|---|---|
| Error/danger states | −50% from default (sharper) | Angular = threat congruent (Bar & Neta 2007) |
| Warning states | −25% from default | Mild threat signal |
| Success/positive states | +25% from default (rounder) | Curved = positive valence congruent (Leder et al. 2011) |
| Neutral/informational | Theme default | No semantic override needed |
| Avatars, user photos | 50% (circle) | Maximum warmth for human representation |
| Input fields | −25% from default | Structure signals "fill this in" |

**Formula:**

```
element_radius(element_role, theme_curvature_ratio, element_height) =
  let adjustment = semantic_adjustment[element_role]  // -0.5, -0.25, 0, +0.25
  let adjusted_ratio = clamp(theme_curvature_ratio × (1 + adjustment), 0, 0.5)
  return round(adjusted_ratio × (element_height / 2))
```

### Radius Scale (Token Output)

Rather than computing per-element, generate a radius token scale and assign tokens semantically:

```
radius_scale(theme_curvature, base_unit) =
  let base_r = base_unit × curvature_multiplier[theme_curvature]
  return [0, base_r × 0.5, base_r, base_r × 1.5, base_r × 2, base_r × 3, 9999]

curvature_multiplier:
  low    = 0.5   → base_r = 4px  (with 8px base unit)
  medium = 1.0   → base_r = 8px
  high   = 1.5   → base_r = 12px
```

The shipped corner tokens are `--radius-none … --radius-full … --radius-dot`; exact values live in `DESIGN_SYSTEM.md` and `/design-system/reference/`.

### Shipped presets

The runtime ships three coherent styles (Soft, Sharp, Round) rather than a
free multiplier. A control and a field then pick their own rung by name —
`radius.control` and `radius.field` — so a theme can square its panels while it
pills its buttons. The values, and the rule that `--radius-full` follows the
style, live in the `radius` axis row of DESIGN_SYSTEM.md and
`packages/theme/kits.ts`, the single source. This guide owns the derivation, not
the shipped numbers.

## Line Weight System

### Border Weight as Dominance Lever

Line weight operates on the **Dominance** axis — analogous to font weight. Thicker borders command attention and assert structural authority. Thinner borders recede and defer.

**Source:** WordPress 5.3 accessibility audit (make.wordpress.org, 2019). Documented measurable improvements in element discoverability when borders shifted from `1px solid #ddd` (low contrast, thin) to `1px solid #7e8993` (adequate contrast). The variable is contrast × thickness jointly — a high-contrast 1px border can outweigh a low-contrast 2px border.

| Border Weight | Dominance Level | Perceptual Role | Use |
|---|---|---|---|
| 0px | Lowest | Invisible boundary — relies entirely on spacing/color | Open cards, flush layouts, borderless surfaces |
| 1px | Low | Structural definition without commanding | Default borders, input fields, separators, table rules |
| 2px | Medium | Emphasis — draws attention to boundary | Active/selected states, section breaks, focused inputs |
| 3px | Medium-High | Accent — semantic signal carrier | Callout left-borders, active tab indicators, progress bars |
| 4px+ | High | Maximum structural dominance | Section dividers, hero element boundaries, decorative rules |

### Border Weight × Font Weight Congruence

Line weight and font weight should be congruent on the Dominance axis. Mismatched weight levels create the same perceptual confusion documented for font-color incongruence (Fox et al. 2007, ~22% credibility loss):

| Target Dominance | Font Weight | Border Weight | Curvature | Combined Signal |
|---|---|---|---|---|
| Low (elegant, delicate) | 300–400 | 0–1px | High radius | Approachable, refined, airy |
| Medium (professional) | 400–500 | 1–2px | Medium radius | Balanced, structured, readable |
| High (authoritative) | 600–700 | 2–3px | Low radius | Commanding, institutional, assertive |
| Maximum (impact) | 800–900 | 3–4px | Minimal radius | Bold, urgent, declarative |

### Border Density Budget

**Observation from user research:** Excessive borders ("lines lines lines everywhere") increase cognitive load and decrease pleasure. This parallels the chroma budget concept in COLOR_GUIDE.md Phase 2 (body text C < 0.04) and the cognitive load limits (max 2–3 emphasis colors, max 6–8 categorical colors).

```
borders_per_viewport_section ≤ 4 visible structural lines
```

Beyond approximately 4 visible borders in a single viewport section, perceived density spikes and pleasure drops. Mitigation strategies:
- Use **spacing** (Gestalt proximity) instead of borders when possible
- Use **surface tone changes** (luminance stepping) instead of borders for container definition
- Reserve borders for elements that need explicit boundary definition (inputs, tables, separators)

### Border Contrast Rule

A border's visual weight is contrast × thickness. A 1px border at high contrast (neutral-200 on white = ΔL ~0.04) is less prominent than a 1px border at maximum contrast (neutral-900 on white = ΔL ~0.72) but both are "1px."

```
perceived_border_weight = thickness_px × |L_border − L_background|
```

The agent should compute perceived weight, not just pixel thickness. Merlin ships three border tokens: `--border-muted`, `--border-default`, `--border-strong`. Exact values live in `DESIGN_SYSTEM.md` and `/design-system/reference/`. Border weight stays a dominance lever: thicker borders assert authority, thinner borders defer.

## Surface Hierarchy

### Luminance-Stepped Elevation (Flat Systems)

Without shadows, perceived depth is created exclusively by luminance differences between surface tiers. The agent computes surface luminance values that exceed the perceptual discrimination threshold.

**Perceptual threshold:** The Weber fraction for luminance discrimination is approximately 1–3% for the adapted observer at typical screen luminance (100–300 cd/m²). Surface steps must exceed this threshold to be perceivable.

```
ΔL_minimum = 0.03 (3% Weber fraction — just noticeable)
ΔL_comfortable = 0.04–0.06 (clearly distinct without being jarring)
```

### Surface Tier Formula

Three tiers minimum (page, raised, muted). Each tier's lightness is offset from the page background:

```
Light mode (page L = 1.0):
  surface_raised = L_page − ΔL_step_1        // e.g., 1.0 − 0.04 = 0.96
  surface_muted  = L_page − ΔL_step_1 − ΔL_step_2  // e.g., 0.96 − 0.05 = 0.91

Dark mode (page L = 0.11):
  surface_raised = L_page + ΔL_step_1        // e.g., 0.11 + 0.02 = 0.13
  surface_muted  = L_page + ΔL_step_1 + ΔL_step_2  // e.g., 0.13 + 0.11 = 0.24
```

Dark mode uses smaller initial steps because the Weber fraction increases at low luminance (the visual system is less sensitive to absolute differences in dark ranges). Subsequent steps can be larger.

### Surface Tiers by Theme Contrast Preset

Higher-contrast themes use **more contrast between tiers** (bolder surface differentiation). Lower-contrast themes use **subtler stepping** (less visual assertiveness):

| Theme contrast | ΔL between tiers (light) | ΔL between tiers (dark) | Emotional Effect |
|---|---|---|---|
| Low | 0.02–0.03 | 0.01–0.02 | Subtle, minimal, premium |
| Medium | 0.04–0.05 | 0.02–0.04 | Clear but not commanding |
| High | 0.06–0.08 | 0.04–0.06 | Bold surface distinction |

### The 60-30-10 Surface Distribution

**Source:** Johannes Itten, *The Art of Color* (1961); applied to UI by Material Design.

The proportion of each surface tier controls visual cadence and accent impact:

| Proportion | Surface Role | Emotional Effect |
|---|---|---|
| 60% | Page background (dominant surface) | Sets base arousal — low chroma, extreme L = calm |
| 30% | Raised/muted surfaces (secondary) | Creates structure, cadence, moderate contrast |
| 10% | Accent (semantic color, borders, interactive) | Draws attention — high arousal and dominance |

For content-heavy pages (documentation, articles), use 95/5 — nearly all page background with minimal accent. For diagram-heavy or interactive pages, use 60-30-10. The agent should compute based on content type.

## Proportion System

### Modular Type Scale

**Sources:** Robert Bringhurst, *The Elements of Typographic Style* (2004); Spencer Mortensen's modular scale theory.

A modular scale generates harmonious font sizes from a base size and a ratio. The ratio determines hierarchical contrast — how dramatically headings differ from body text.

```
font_size(step) = base_size × ratio^step
```

**Ratios and their emotional profiles:**

| Ratio | Musical Name | Hierarchy Contrast | Emotional Profile | Best For |
|---|---|---|---|---|
| 1.067 | Minor Second | Minimal | Subtle, dense, bureaucratic | Dense data UIs |
| 1.125 | Major Second | Low | Reserved, professional, understated | Text-heavy apps, documentation |
| 1.200 | Minor Third | Moderate | Balanced, readable, workmanlike | Technical content, body-heavy sites |
| 1.250 | Major Third | Moderate+ | Confident, clear, structured | Docs + marketing hybrid |
| 1.333 | Perfect Fourth | Strong | Authoritative, editorial, dramatic | Magazine layouts, editorial sites |
| 1.414 | Augmented Fourth | Strong+ | Assertive, dynamic, high-contrast | Presentation slides, hero sections |
| 1.500 | Perfect Fifth | High | Bold, declarative, commanding | Marketing landing pages |
| 1.618 | Golden Ratio | Maximum | Monumental, dramatic, display | Display-only typography |

### Scale Ratio × Theme Congruence

The type scale ratio should align with the theme type scale:

| Target Profile | Congruent Scale | Rationale |
|---|---|---|
| Calm, trust (low A, low D) | 1.125–1.200 | Minimal contrast = low arousal, low dominance |
| Balanced, professional (mid all) | 1.200–1.250 | Moderate contrast = balanced PAD |
| Bold, authoritative (high D) | 1.333–1.500 | Strong contrast = high dominance |
| Playful, energetic (high A, high P) | 1.250–1.333 | Moderate-strong contrast with curvature |

### Font Size Output

Given base_size and ratio, generate the scale:

```
for step in [-2, -1, 0, 1, 2, 3, 4, 5]:
  raw = base_size × ratio^step
  snapped = round(raw)  // integer pixels for sub-pixel avoidance
  line_height = ceil(snapped × lh_ratio / base_unit) × base_unit  // grid snap
```

**Token naming convention:**

| Step | Token | Role |
|---|---|---|
| -2 | `--text-xs` | Fine print, legal, captions |
| -1 | `--text-sm` | Secondary text, metadata |
| 0 | `--text-base` | Body text (base_size) |
| 1 | `--text-lg` | Lead paragraphs, emphasized body |
| 2 | `--text-xl` | h4, subheadings |
| 3 | `--text-2xl` | h3, section headings |
| 4 | `--text-3xl` | h2, major headings |
| 5 | `--text-4xl` | h1, page titles |

### Layout Proportions

**Source:** Interaction Design Foundation, Golden Ratio in design; Kurosu & Kashimura (1995), "Apparent usability vs. inherent usability." *CHI '95*.

The golden ratio (φ = 1.618) and related proportions guide layout division:

```
content_width / sidebar_width ≈ φ  (1.618:1 or ~62%:38%)
```

**The aesthetic-usability effect:** Tractinsky, Katz, & Ikar (2000) replicated Kurosu & Kashimura's finding across cultures — proportionally harmonious layouts are rated as more usable even when functionality is identical. Φ-proportioned layouts benefit from this effect.

**Layout proportion tokens:**

| Ratio | Division | Use |
|---|---|---|
| 1:1 | 50%:50% | Equal-weight comparison layouts |
| φ:1 (1.618:1) | ~62%:38% | Content + sidebar (golden section) |
| 2:1 | ~67%:33% | Content + narrow sidebar |
| 3:1 | 75%:25% | Content-dominant with metadata column |

### Symmetry Strategy

**Source:** Frontiers in Psychology (2016). Comparative eye-tracking study on symmetric pattern perception. Symmetric designs increase fixation duration (longer engagement) and score higher on pleasantness. Asymmetric layouts increase arousal (dynamic tension).

| Target Arousal | Layout Strategy | Effect |
|---|---|---|
| Low (calm, orderly) | Symmetric (centered, equal columns) | High pleasure, low arousal |
| Default (balanced) | Mostly symmetric with focal asymmetry | Moderate arousal, focused attention |
| High (dynamic, energetic) | Intentional asymmetry (off-center, unequal columns) | High arousal, tension |

**Default:** Symmetric grid. Use asymmetry only for intentional emphasis — e.g., off-center hero text, asymmetric content:sidebar ratios, staggered card layouts.

## Target Size & Interactive Geometry

### Fitts' Law

**Source:** Fitts, P. M. (1954). "The information capacity of the human motor system in controlling the amplitude of movement." *Journal of Experimental Psychology*, 47(6), 381–391.

```
MT = a + b × log₂(2D/W + 1)

MT = movement time (ms)
D  = distance from current pointer position to target center
W  = target width along movement axis
a  = intercept constant (device-dependent, ~50ms for mouse)
b  = slope constant (device-dependent, ~150ms for mouse)
```

The logarithmic relationship means: doubling target size yields diminishing returns. The largest gains come from making small targets bigger. Once targets exceed ~48px, further size increases provide minimal speed improvement.

### Minimum Target Sizes (Converged Standards)

| Standard | Minimum Size | Physical Size | Context |
|---|---|---|---|
| WCAG 2.2 SC 2.5.8 (AA) | 24 × 24 CSS px | ~6.4mm | Absolute minimum for compliance |
| WCAG 2.1 SC 2.5.5 (AAA) | 44 × 44 CSS px | ~11.7mm | Recommended for accessible interfaces |
| Apple iOS HIG | 44 × 44 pt (~59px) | ~11.7mm | Apple ecosystem |
| Android Material | 48 × 48 dp | ~9mm (finger pad) | Android ecosystem |
| NNG recommendation | — | 10 × 10mm | Universal physical size |
| Apple Vision Pro | 60 × 60 pt (~80px) | — | Spatial computing (eye-tracking) |

**Minimum spacing between adjacent targets:** 8px (Android guideline). This prevents adjacent-tap errors and provides visual separation per Gestalt proximity.

### Size Hierarchy Rule

Interactive elements should have a size hierarchy that matches their importance:

```
primary_action_height ≥ secondary_action_height × 1.25
secondary_action_height ≥ tertiary_action_height × 1.15
```

This creates a natural visual weight hierarchy driven by Fitts' law (larger = faster to acquire = more important) without relying on color differentiation.

### Content Width & Line Length

**Source:** Bringhurst (2004); WCAG SC 1.4.8. See also COLOR_GUIDE.md Phase 2 § Typography Layout and Color Fatigue.

```
Optimal line length: 45–75 characters (66 ideal for Latin script)
Implementation: measure.reading = "60ch" (the default theme)
CJK: about 40 characters (WCAG SC 1.4.8)
```

`ch` is relative to the width of the "0" glyph in the current font, not an
average character width. Calibrate the cap from the "0" glyph and count real
characters on a rendered line in the actual face. If the counted CPL falls
outside 45–75, tune `measure.reading`. The cap is one value shared by every opted-in
block; page content fills its slot unless the surface opts in, and the cap never
becomes a grid span.

**Color fatigue interaction (from COLOR_GUIDE.md):** High contrast + long lines (>75ch) increases saccade fatigue. If line length exceeds 75ch and cannot be reduced, reduce contrast target from |Lc| 90 to |Lc| 80 for body text.

## Congruence Validation

### Three-Axis Alignment Check

Every design decision should be congruent across all three perceptual axes: color, typography, and spatial geometry. The agent should validate alignment after generating all tokens:

```
For each UI component:
  color_PAD   = PAD vector from color properties (hue, chroma, lightness)
  type_PAD    = PAD vector from typography properties (weight, classification, size)
  spatial_PAD = PAD vector from spatial properties (radius, spacing, border weight, size)

  congruence_check:
    |color_PAD.pleasure − spatial_PAD.pleasure| ≤ 1 tier  // e.g., both "medium" or adjacent
    |type_PAD.dominance − spatial_PAD.dominance| ≤ 1 tier
    |color_PAD.arousal − spatial_PAD.arousal| ≤ 1 tier
```

### Congruence Examples

| Target Emotion | Color | Typography | Spatial | Congruent? |
|---|---|---|---|---|
| Calm Trust | Low chroma, cool hue | 400 weight, humanist sans | 8–12px radius, generous spacing, 1px borders | Yes — all low A, low D, high P |
| Calm Trust | Low chroma, cool hue | 400 weight, humanist sans | 0px radius, tight spacing, 3px borders | **No** — spatial signals high D, high A |
| Urgent Authority | High chroma, warm hue | 700 weight, geometric sans | 0–4px radius, tight spacing, 2–3px borders | Yes — all high A, high D |
| Urgent Authority | High chroma, warm hue | 700 weight, geometric sans | 16px radius, generous spacing, 0px borders | **No** — spatial signals high P, low D |
| Friendly Innovation | Med chroma, cyan/green | 400–500, humanist sans | 12–16px radius, moderate spacing, 1px | Yes — balanced A, high P |
| Technical Precision | Low chroma, neutral | 400, monospace + geometric | 4–6px radius, grid-even spacing, 1px | Yes — low A, med D, med P |
| Premium Elegance | Low chroma, deep hue | 300 weight, didone serif | 0–2px radius, very generous spacing, 0–1px | Yes — low A, low D, high P |

### Incongruence Red Flags

Flag and report these mismatches to the human operator:

- High curvature (pill buttons) + heavy font weight (800+) → spatial says "warm," type says "commanding"
- Generous whitespace + high chroma accent overuse → spatial says "calm," color says "urgent"
- Angular geometry (0px radius) + light font weight (300) → spatial says "institutional," type says "delicate"
- Tight spacing + low information density → arousal signal without content to justify it (wasted tension)
- Multiple surface tiers + minimal content per tier → dominance signal without hierarchy to communicate

## Validation Checklist

For every generated spatial system, verify:

**Spacing:**
- [ ] Spacing scale generated with all steps as integer multiples of base unit
- [ ] All spacing values are whole pixels (no sub-pixel rendering)
- [ ] Within-group spacing < between-group spacing × 0.5 (Gestalt proximity threshold)
- [ ] Component padding and section gaps assigned from appropriate scale steps
- [ ] Vertical cadence: all line-heights snap to base unit multiples

**Border radius:**
- [ ] Radius scale generated from theme curvature preset
- [ ] Semantic role adjustments applied (error sharper, success rounder)
- [ ] No radius exceeds min(width, height) / 2 for any element
- [ ] Radius tokens named and mapped to component roles

**Line weight:**
- [ ] Border weight range matches theme contrast preset
- [ ] Border weight congruent with font weight selection (±1 dominance tier)
- [ ] Border density ≤ 4 structural lines per viewport section
- [ ] All borders have sufficient contrast: perceived_weight > 0.03
- [ ] Border color tokens paired with thickness tokens

**Surfaces:**
- [ ] Luminance step between adjacent tiers ≥ Weber fraction minimum (ΔL ≥ 0.03 light, ≥ 0.01 dark)
- [ ] Surface distribution follows 60-30-10 (or 95-5 for content pages)
- [ ] Dark mode surface values computed (not copied from light mode)
- [ ] No pure black (#000000) backgrounds; no pure white (#ffffff) body text on dark

**Proportions:**
- [ ] Type scale ratio selected and congruent with theme type scale
- [ ] Font sizes generated, rounded to integers, with grid-snapped line-heights
- [ ] Layout proportions defined (content:sidebar ratios)
- [ ] Reading cap calibrated to 45–75 counted CPL (default 60ch; CJK about 40 characters)

**Target sizes:**
- [ ] All interactive elements ≥ 24×24 CSS px (WCAG 2.2 AA minimum)
- [ ] Primary actions ≥ 44×44 CSS px (WCAG AAA target)
- [ ] Adjacent interactive elements have ≥ 8px gap
- [ ] Size hierarchy: primary > secondary × 1.25

**Congruence:**
- [ ] Spatial PAD vector within ±1 tier of color PAD vector on all dimensions
- [ ] Spatial PAD vector within ±1 tier of typography PAD vector on all dimensions
- [ ] No red flags from incongruence check
- [ ] Semantic role overrides documented and justified

---

## References

### Shape & Curvature Perception
- **Bar, M., & Neta, M.** — "Humans prefer curved visual objects" (*Psychological Science*, 2006, 17(8), 645–648). Curved stimuli preferred even at 84ms subliminal exposure.
- **Bar, M., & Neta, M.** — "Visual elements of subjective preference modulate amygdala activation" (*Neuropsychologia*, 2007, 45(10), 2191–2200). fMRI: sharp contours activate amygdala bilaterally; curved do not.
- **Gómez-Puerto, G., Munar, E., & Nadal, M.** — "Preference for curvature: A historical and conceptual framework" (*Frontiers in Human Neuroscience*, 2015, 9:712). Comprehensive review of curvature preference across ages, cultures, species.
- **Leder, H., Tinio, P. P., & Bar, M.** — "Emotional valence modulates the preference for curved objects" (*Perception*, 2011, 40(6), 649–655). Curvature preference only significant for positive/neutral valence objects.
- **Silvia, P. J., & Barona, C. M.** — "Do people prefer curved objects? Angularity, expertise, and aesthetic preference" (*Empirical Studies of the Arts*, 2009, 27(1), 25–42). Expertise moderates curvature preference.
- **Bertamini, M., Palumbo, L., Gheorghes, T. N., & Galatsidas, M.** — "Do observers like curvature or do they dislike angularity?" (*British Journal of Psychology*, 2015). Approach/avoidance behavioral measurement of curvature preference.
- **Fantz, R. L., & Miranda, S. B.** — "Newborn infant attention to form of contour" (*Child Development*, 1975). Neonates fixate longer on curved contours.
- **Lundholm, H.** — "The affective tone of lines" (*Psychological Review*, 1921). Curved = gentle/quiet; angular = agitating/hard/furious.
- **Aronoff, J., Barclay, A. M., & Stevenson, L. A.** — "The recognition of threatening facial stimuli" (*Journal of Personality and Social Psychology*, 1992). V-shapes → anger association.
- **Larson, C. L., Aronoff, J., & Stearns, J. J.** — "The shape of threat: Simple geometric forms evoke rapid and sustained capture of attention" (*Emotion*, 2007). Angular → anger; rounded → happiness.
- **Uher, J.** — (1991). On zigzag lines: antagonistic adjectives. On wavy lines: affiliative adjectives.
- **UXPA Journal** — "Rounded aesthetic beauty and warmth" (2024). N=187, between-subjects. Rounded corners → higher aesthetics, warmth, ease of use, satisfaction.
- **Ohio State University** — "Curves or angles: Shapes in businesses affect customer response" (news.osu.edu). Context-dependent shape preference: angular = competence in crowded settings; curved = warmth in uncrowded settings.
- **Frontiers in Psychology** — "The matching effect of consumer power state and shape preference" (2021). High-power consumers prefer angular; low-power prefer rounded.

### Spacing, Grid & Proximity
- **Kubovy, M., & van den Berg, M.** — "The whole is equal to the sum of its parts: A probabilistic model of grouping by proximity and similarity in regular patterns" (*Psychological Review*, 2008). Mathematical model of proximity-based grouping.
- **Springer** — "Objective measurement of Gestalts using Tilt Aftereffect" (*Behavior Research Methods*, 2017). Proximity produces larger TAE (stronger grouping) than color similarity.
- **Wagemans, J., et al.** — "A century of Gestalt psychology in visual perception" (*Psychological Bulletin*, 2012, 138(6), 1172–1217). Comprehensive review of Gestalt principles.
- **Bringhurst, R.** — *The Elements of Typographic Style* (Hartley & Marks, 2004). Modular scales, vertical cadence, line length (45–75 characters).
- **Gamma UX** — "Types of grids: The evolution toward the 4-point grid system" (2023). 4pt and 8pt grid systems, baseline alignment.
- **Mapletree Studio** — "The Psychology Behind Clean Website Design" (2024). Whitespace increases comprehension up to 20%.
- **Parallel HQ** — "Improving Visual Hierarchy" (2026). Grid-based alignment improves usability ratings.
- **MASTERCAWEB** — "Minimalism versus density in UI and UX" (Université de Strasbourg). Cultural factors: density signals capability in East Asian markets; minimalism signals premium in Western markets.
- **Nielsen Norman Group** — "4 Principles to Reduce Cognitive Load" (2024). Single-column layouts outperform multi-column for form completion.

### Proportion & Visual Balance
- **Kurosu, M., & Kashimura, K.** — "Apparent usability vs. inherent usability" (*CHI '95 Conference Companion*, 1995). Aesthetically proportioned interfaces rated more usable.
- **Tractinsky, N., Katz, A. S., & Ikar, D.** — "What is beautiful is usable" (*Interacting with Computers*, 2000, 13(2), 127–145). Cross-cultural replication of aesthetic-usability effect.
- **Itten, J.** — *The Art of Color* (Reinhold Publishing, 1961). 60-30-10 proportion rule.
- **Frontiers in Psychology** — "Visual perception of symmetric patterns in humans and orangutans" (2016). Eye-tracking: symmetric patterns increase fixation duration.
- **Frontiers in Human Neuroscience** — "Visual saliency and pictorial balance in photographic cropping" (2015). Saliency center-of-mass closer to geometrical center in preferred compositions.

### Target Size & Motor Performance
- **Fitts, P. M.** — "The information capacity of the human motor system in controlling the amplitude of movement" (*Journal of Experimental Psychology*, 1954, 47(6), 381–391). Foundational motor performance model.
- **ISO 9241-411** — Ergonomics of human-system interaction: Evaluation methods for the design of physical input devices.
- **WCAG 2.2 SC 2.5.8** — Target Size (Minimum): 24 × 24 CSS pixels (AA level).
- **WCAG 2.1 SC 2.5.5** — Target Size: 44 × 44 CSS pixels (AAA level).
- **Apple Human Interface Guidelines** — 44 × 44 pt minimum for iOS; 60 × 60 pt for visionOS.
- **Android Material Design** — 48 × 48 dp minimum touch target; 8dp spacing between targets.
- **Nielsen Norman Group** — "Touch targets on touchscreens" (2019). 10 × 10mm recommended physical size.
- **Lindgaard, G., Fernandes, G., Dudek, C., & Brown, J.** — "Attention web designers: You have 50 milliseconds to make a good first impression!" (*Behaviour & Information Technology*, 2006, 25(2), 115–126). First impressions formed in ~50ms, dominated by visual design.
- **Fogg, B. J., et al.** — Stanford Web Credibility Research (2003). N=2,684: design rated more important than any other feature for credibility.

### Visual Weight & Hierarchy
- **Fox, D., Shaikh, A. D., & Chaparro, B. S.** — "Effect of typeface appropriateness on the perception of documents" (2007). 22% credibility loss for incongruent typography. Applicable to shape-emotion congruence.
- **WordPress Core** — "Noteworthy admin CSS changes in WordPress 5.3" (make.wordpress.org, 2019). Border contrast improvements for accessibility.
- **Smashing Magazine** — "Using shadows and blur effects in UI design" (2017). Elevation via shadows for interactive hierarchy.
- **Interaction Design Foundation** — Material Design documentation. Elevation, z-axis, and shadow computation.
- **Kota.co.uk** — "The texture of trust: How visual tactility sells online" (2024). Flat vs. elevated design trust perception.

### Color Emotion (Cross-Referenced from COLOR_GUIDE.md)
- **Wilms, L., & Oberfeld, D.** — "Color and emotion" (*Psychological Research*, 2018). Saturation: dominant arousal lever (η² = .693).
- **Elliot, A. J., & Maier, M. A.** — "Color-in-context theory" (*Advances in Experimental Social Psychology*, 2012). Context modulates color emotion.
- **Valdez, P., & Mehrabian, A.** — "Effects of color on emotions" (*J. Experimental Psychology: General*, 1994). Brightness → pleasure; saturation → arousal.

### Cognitive Load & Information Processing
- **SHIFT eLearning** — Color schemes amplify learning by 55–78%; cognitive overload from too many bright colors degrades comprehension.
- **Nature Scientific Reports** — "Optimizing waiting experience" (2025). Quantitative study: interface element density × animated indicators affect emotional experience and time perception.
