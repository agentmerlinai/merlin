# Harness marks — provenance

Official geometry only, existing marks fetched 2026-12-25, added marks fetched
2026-12-26. Processing for every mark: brand paint stripped (fills, gradients,
baked backgrounds, effects), ink measured by raster bounds and normalised to one
64-unit canvas (the kit-icon method in scripts/icon-metrics.ts), paint =
currentColor so the tile ink token governs. Geometry lives once in
harnesses.tsx. Use is nominative: the marks identify harnesses Merlin runs; no
endorsement is implied (see the compatibility caption).

The hero orbit uses the first seven marks (Hero: Claude Code, Codex, OpenCode,
Cline, Pi, Grok Build, FreeHand). The compatibility wall shows the full
December 2026 leading set below plus Docker.

| Chip | Official source | Processing |
|---|---|---|
| Claude Code | https://claude.ai/favicon.svg (1 path, #D97757) | fill to currentColor |
| Cline | https://raw.githubusercontent.com/cline/cline/main/assets/branding/logos/cline-icon-dark.svg (path + 2 eye rects) | fill to currentColor (one asset) |
| Pi | https://pi.dev/favicon.svg (official mono variant, 3 paths) | fill to currentColor; 3-colour logo-auto.svg not used (raw hex) |
| Grok Build | https://grok.com/images/favicon.svg (8 paths, Figma export) | kept the 3 unique #FCFCFC glyph paths; tile, stroke, mask, blur dropped |
| OpenCode | https://raw.githubusercontent.com/anomalyco/opencode/dev/packages/identity/mark.svg (bg rect + inner block + evenodd frame) | bg dropped; frame to currentColor; inner block at 45% ink (orbit__agent-cut) |
| FreeHand | https://raw.githubusercontent.com/microsoft/FreeHand/main/src/freehand/web/favicon.svg (1 glyph path, 9 radial gradients over tile rects) | gradients and tile rects dropped; glyph to currentColor |
| Codex | none — OpenAI ships no Codex symbol SVG (symbol exists only rasterised in the codex og-image) | wordmark tile; the generic OpenAI knot is not used (it would logo OpenAI, not Codex) |
| Antigravity CLI | https://antigravity.google/favicon.svg (single A path inside the gradient-masked group) | circle bg, CSS, mask, blur filters and colour ellipses dropped; A path to currentColor; 64-canvas normalize |
| Copilot CLI | https://raw.githubusercontent.com/primer/octicons/main/icons/copilot-24.svg (GitHub's official Primer Octicon, 2 paths, 24 canvas) | fills to currentColor; 64-canvas normalize. GitHub's 2025 guidance pairs Copilot with a GitHub lockup; the tile carries the Copilot name, and Primer keeps this spark as the official icon |
| DeepSeek Harness | https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/apps/web/public/favicon.svg (1 whale path, 50 canvas) | fill to currentColor; 64-canvas normalize |
| Hermes Agent | https://github.com/NousResearch/hermes-agent — the official mark is a raster-traced portrait (`assets/nous-girl-*.svg`, ~118 KB) | no practical vector symbol at 64 canvas; wordmark tile by design (like Codex) |
| Qwen Code | https://raw.githubusercontent.com/QwenLM/qwen-code/main/packages/desktop/bootstrap/qwen-code-logo.svg (3 paths) | #082DFF to currentColor; 64-canvas normalize |
| OpenHands | https://raw.githubusercontent.com/OpenHands/OpenHands/main/src/assets/branding/openhands-logo.svg (5 filled paths; 2 invisible guide paths dropped) | white fills to currentColor; 64-canvas normalize |
| Goose | https://raw.githubusercontent.com/block/goose/main/documentation/static/img/goose.svg (1 path, 45 canvas) | #101010 to currentColor; 64-canvas normalize |
| Docker | https://cdn.simpleicons.org/docker (November 2026 Moby mark, CC0) | fill to currentColor; native 24 viewBox |

Licences: code licences (Apache-2.0/MIT) grant no trademark rights; Anthropic,
GitHub, Google, Qwen, OpenHands, Block, Nous Research and DeepSeek marks follow
their owners' trademark guidelines. All uses here are nominative identification
only.
