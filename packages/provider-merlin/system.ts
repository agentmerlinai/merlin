/* Authored system facts: the parts of the design system's mechanics that are
   judgment, not computation. Each entry is a single source for one page claim.
   The model carries this object verbatim; the coverage gate checks that every
   named path, export, and command still exists. */

import { AXIS_KEYS } from '@merlin/theme/axis-spec';

export const SYSTEM = {
  /* The merge order decides the value; the CSS layer order decides which
     authored rule wins. The story shows the first five rungs. */
  precedence: [
    {
      level: 'Computed floor',
      setBy: 'computeTheme()',
      example: '--color-primary-600',
      why: 'The zero-config default. It always exists.',
    },
    {
      level: 'Pack',
      setBy: 'defineThemePack() config',
      example: 'hue 210, Plex',
      why: 'A named climate. Every axis validates when the pack is defined.',
    },
    {
      level: 'User',
      setBy: 'stored brand, lab controls',
      example: 'reader hue, kit, corner',
      why: 'The reader choice. It sanitizes per block and persists.',
    },
    {
      level: 'Component token',
      setBy: 'the component CSS scope',
      example: '--card-pad',
      why: 'One region. The value is applied at runtime.',
    },
    {
      level: 'Instance',
      setBy: 'style / className',
      example: '--card-pad on one card',
      why: 'One element. It beats the sheet.',
    },
    {
      level: 'Raw',
      setBy: 'unlayered CSS, !important',
      example: 'last resort',
      why: 'No validation. Use it only when no seam fits.',
    },
  ],

  /* Every row names the need, the call, where it lives, and the guard that
     makes it safe. A `token` row retunes one declared custom property. */
  seams: [
    {
      need: 'New brand climate',
      seam: 'defineThemePack({ id, label, config })',
      where: 'packages/theme/packs/<id>.ts + registry row',
      guard: 'Every axis delegates to its resolver; the pack is frozen.',
    },
    {
      need: 'Tune a pack',
      seam: `Config axes: ${AXIS_KEYS.join(', ')}`,
      where: 'The same pack file',
      guard: 'Unknown axis throws. null resets to the computed floor.',
    },
    {
      need: 'Reader choice',
      seam: 'BrandState + store selectors',
      where: 'brand.ts, theme-lab/store.ts',
      guard: 'Stored values sanitize per block; one writer applies them.',
    },
    {
      need: 'One token, whole region',
      seam: "applyOverrides(root, { '--card-pad': '…' })",
      where: '@merlin/theme/pack',
      guard: 'Property and value are checked; unsafe declarations drop.',
      scope: 'token',
    },
    {
      need: 'One token, one element',
      seam: 'style / className',
      where: 'The call site',
      guard: 'Instance beats the sheet; raw CSS is the last resort.',
      scope: 'token',
    },
    {
      need: 'New icon set',
      seam: 'registerIconKit({ key, label, sprite }) + sprite',
      where: 'kits.ts, the sprite build',
      guard: 'Key and sprite prefix must be unique.',
    },
    {
      need: 'New typeface',
      seam: 'Preset + family entry',
      where: 'fonts.ts, the font files',
      guard: 'Family regex, https or same-origin, load() fallback, licence.',
    },
    {
      need: 'New scale, layout, or measure',
      seam: 'sizing / layout / measure block',
      where: 'Pack config or brand',
      guard: 'Steps must grow; layout and measure lengths reject unsafe values.',
    },
    {
      need: 'Port tokens',
      seam: 'toDtcg / fromDtcg',
      where: '@merlin/theme/dtcg',
      guard: 'Aliases resolve; a cycle or missing target throws.',
    },
    {
      need: 'New component',
      seam: 'Component dir + contract.json + showcase',
      where: 'packages/ui/src/components + the site showcase directory',
      guard: 'Discovery is a directory glob; the catalog joins it to the model.',
    },
  ],

  runtime: [
    {
      title: 'Before paint',
      body: 'The inline boot script, generated from theme-boot.ts, restores the theme preference and the allowlisted font and corner declarations. It sets the pack and kit attributes. The first frame already has the reader’s shape.',
    },
    {
      title: 'On hydration',
      body: 'ThemeToggle calls hydrateStore() once. The store clears the inline copy, validates and migrates the stored brand, then calls applyTheme() to regenerate the sheet.',
    },
    {
      title: 'On change',
      body: 'Every control writes through the store: setHues, selectPreset, selectIconKit, selectRadius, selectPack, resetTheme. One writer sets the attributes, applies the sheet, persists the brand, and emits merlin:theme-change when the faces change.',
    },
  ],

  rails: [
    ['Definition time', 'defineThemePack runs every axis through its owner validator. An unknown axis throws.'],
    ['Stored input', 'readBrand sanitizes per block. A broken block drops whole; the page keeps the default.'],
    ['Generated files', 'Sync tests compare semantic.css, layout.css, measure.css, icon-kits.css, and schema.json to the registries.'],
    ['Style output', 'Contract tests forbid raw colour or px in the UI library, and !important in system CSS.'],
    ['Explicit values', 'applyOverrides drops unknown properties and values that could escape a declaration. Contrast overrides are reported, never rejected.'],
    ['Portability', 'fromDtcg throws on a missing alias or a cycle.'],
  ],

  limits: [
    {
      lead: 'No per-token editor.',
      body: 'Semantic and component overrides have no picker. The lab reads and writes them as brand JSON; applyOverrides() is the seam behind it.',
    },
    {
      lead: 'No pack authoring in the lab.',
      body: 'The lab picks a pack and moves its axes. A new pack is a file plus one registry row.',
    },
    {
      lead: 'Breakpoints are build-time.',
      body: 'A media query cannot read a custom property. The lab moves the breakpoint values and the responsive rungs, but the grid collapse and every rung follow them after npm run generate.',
    },
  ],

  flow: [
    {
      title: 'Registries',
      body: 'Fonts, icon kits, scales, corners, and packs. Two hues are the only required brand decision.',
    },
    {
      title: 'Engine',
      body: 'The engine resolves the registries into primitives, semantic pairs, and component tokens.',
    },
    {
      title: 'Generated sheet',
      body: 'One generated stylesheet holds every value. Sync tests fail on a hand edit.',
    },
    {
      title: 'Consumers',
      body: 'The UI library reads the sheet. A page composes components and holds no colour. The same run writes the contract, the route manifest, and the docs, so a sync test fails on a hand edit.',
    },
  ],

  writers: [
    {
      route: 'Lab control',
      writes: 'store.setAxis / selectPack',
      scope: 'Hues, chroma, families, scale, weights, icon kit, corners, pack, density, layout, measure, elevation, states.',
    },
    {
      route: 'Brand JSON',
      writes: 'importBrand / exportBrand',
      scope: 'Every axis, including semantic and component tokens.',
    },
    {
      route: 'Pack file',
      writes: 'defineThemePack({ id, label, config })',
      scope: 'Every axis at build time; a reader override still wins.',
    },
  ],

  guarantees: [
    {
      title: 'Focus is a token.',
      body: 'Every control reads --focus-ring. A page cannot forget it.',
    },
    {
      title: 'Contrast is solved.',
      body: 'CTA text is solved against its fill. Role collisions are reported, never hidden.',
    },
    {
      title: 'Motion is optional.',
      body: 'The hand curve runs only when the reader allows motion.',
    },
  ],

  readOrder: [],

  /* The hard constraints and the commands are agent-facing facts. The model
     stores them once; the published index and the reference page read the
     same list, so a rule cannot say one thing in one place and another in the
     other. */
  constraints: [
    'Change a token in its owning registry (`tokens.ts`, `sizing.ts`, `layout.ts`, `measure.ts`, `scale.ts`, `elevation.ts`, `states.ts`, `fonts.ts`, `kits.ts`), then run `npm run generate`. The CSS and manifests are generated.',
    'Never write a raw hex colour, a raw spacing length, or a component-specific shadow. Read the role token.',
    'A surface is a role: `.surface-panel`, `.surface-well`, `.surface-plate` (`packages/theme/surfaces.css`). Tint it by overriding `--panel-fill` / `--panel-border`; never fork the recipe. A surface owns its perimeter; a child that shares the edge paints no second one; depth is elevation. A contour that cannot wear a box-shadow reads `--elevation-<n>-cast`, the derived `drop-shadow` form of the same rung.',
    'Compose `@merlin/ui`, never re-implement it. `<Button asChild>` covers links. No page opens a second table, card, badge, or button recipe.',
    'Tokens over literals in `packages/`; a page sheet owns layout only. Type is a composite: a box reads one style and nothing else: `font: var(--text-<style>); letter-spacing: var(--text-<style>-tracking)`. Never name a font, size, weight, or leading.',
    'Every foreground mark uses an ink token: text, icons, SVG fill/stroke, borders, and swatches use `--text-*`, `--on-*` on its paired fill or container, `--color-<role>-fg`, or illustration tokens (`--brand-*`, `--art-*`). Fill tokens (`--color-<role>`) only fill fields behind `--on-<role>` and are never marks: they keep their light value in dark mode. A local --art-ink alias resolves to an ink or illustration token, never a fill.',
    '`!important` is reserved for stopping motion and pinning a measured pose.',
    'One owner per selector. A page may not add to `--chrome-h` / `--nav-h`.',
    'Icons are canonical names (`chat-circle`); markup never names a kit.',
    'Add a contract and a showcase; `npm run generate` adds the page, count, and index.',
  ],

  commands: [
    { command: 'npm run generate', what: 'rewrite every artifact.' },
    { command: 'npm run dev', what: 'the site at :5173.' },
    { command: 'npm run build', what: 'generate, prerender, typecheck, unit tests, render tests.' },
    { command: 'npm run test:pages', what: 'the runtime law: every route, six viewports.' },
    { command: 'npm run test:overlap', what: 'the painted overlap law alone.' },
    { command: 'npm run test:all', what: 'every gate: unit, render, dev, pages, hero, Safari motion, and deck.' },
    { command: 'npm run preview', what: 'serve the built site for a visual check with agent-browser.' },
    { command: 'npm run docs:affected', what: 'list changed facts and the doctrine topics that need review.' },
    { command: 'npm run docs:gate', what: 'fail when an affected doctrine topic did not change.' },
    { command: 'npm run docs:verify', what: 'validate doctrine topics and their bindings against the model.' },
  ],

  stance: [
    {
      lead: 'Overrides report; the floor is gated.',
      body: '`contrastReport` names a risky pair and never rejects an explicit override, even below AA. The computed floor and every pack are gated at WCAG AA (4.5:1 text, 3:1 marks and lines), and the ink rule is enforced.',
    },
    {
      lead: 'No MCP server, no write CLI.',
      body: 'An agent edits the source and reloads. The only diagnostics are npm run report:tokens and this reference.',
    },
  ],

  /* Curated samples. The reference queries the full set; these lists only
     choose what the story and the foundations highlights show. A missing id
     fails the model build. */
  samples: {
    tokens: [
      '--surface-1', '--surface-2', '--surface-3', '--surface-4', '--surface-5',
      '--bg-inverse', '--surface-tint', '--scrim',
      '--text-primary', '--text-secondary', '--text-muted', '--text-inverse',
      '--color-primary', '--on-primary', '--color-primary-container', '--on-primary-container',
      '--color-accent', '--on-accent', '--color-accent-container', '--on-accent-container',
      '--color-tertiary', '--on-tertiary', '--color-tertiary-container', '--on-tertiary-container',
      '--color-error', '--on-error', '--color-error-container', '--on-error-container',
      '--color-warning', '--on-warning', '--color-warning-container', '--on-warning-container',
      '--color-success', '--on-success', '--color-success-container', '--on-success-container',
      '--border-default', '--border-muted', '--border-strong', '--focus-ring',
    ],
    roles: ['--color-primary', '--color-tertiary', '--surface-2', '--text-primary'],
    typeRoles: ['display', 'title', 'heading', 'body'],
  },
};
