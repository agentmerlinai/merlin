# Guards and stance

## Hard constraints

1. One computed value per token: `packages/theme/tokens.js`.
2. No raw hex, raw spacing length, or component-specific shadow in a sheet.
3. A surface is a role: `packages/theme/surfaces.css`. A fill is `--surface-<n>`
   from the ordered ladder; depth is `--elevation-<n>`; state is `--state-*`.
4. One component recipe: `@merlin/ui`. Page code composes, never forks.
5. Tokens over literals; a page sheet owns layout, its art geometry reads `--page-u`.
6. Text ink uses `--text-*` or `--color-<role>-fg`, never a fill token.
7. `!important` only stops motion or pins a measured pose.
8. One owner per selector.
9. Icons are registry ids; markup never names a kit.
10. New component: catalog row plus showcase, then the counts follow.

## Stance

- Contrast is advisory. `contrastReport` names the pair and the shortfall; it never
  throws and never rejects an explicit override.
- No MCP server and no write CLI. An agent edits source and reloads. The thin
  diagnostics are `npm run report:tokens` and the reference page.
- Values are generated. The skill routes; the JSON holds the numbers.
- Precedence is fixed: computed floor, pack, reader, instance. CSS layers repeat
  the order so specificity cannot reorder it.

## Guards that fail a build

- `npm run lint` — the manifest-driven CSS gate: unknown tokens, a prose role
  in a control, a size that disagrees with `contract.typography.sizes`, page
  scope, type/leading pairs, and raw space rungs. Canaries:
  `tests/unit/lint.test.mjs`.
- `tests/unit/contract.test.mjs` — generated files match their writers.
- `tests/unit/pack.test.mjs` — packs validate every axis; a null resets to the floor.
- `tests/unit/css.test.mjs` — page sheets use tokens; no raw hex.
- `tests/unit/components.test.mjs` — every public seam is declared by the theme.
- `tests/unit/docs.test.mjs` — every token and axis named in prose exists.
- `tests/unit/skill.test.mjs` — every path and command this skill names exists.
