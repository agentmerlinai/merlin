/* One lint context per process. The allowed set is the engine's compiled
   output, not a hand list: a token or role the engine does not emit cannot be
   read by a sheet. */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { computeTheme } from '../../packages/theme/tokens.ts';
import { LAYER_KEYS } from '../../packages/theme/layers.ts';
import { UI_ROLES } from '../../packages/theme/scale.ts';
import { TYPE_STYLES } from '../../packages/theme/typography.ts';
import { CONTROL_CONTRACT_ROLES, RETIRED_PAGE_SELECTORS } from '../../packages/ui/contract.ts';

const ROOT = new URL('../../', import.meta.url);
const MANIFEST = new URL('packages/ui/kit-manifest.json', ROOT);
const CONTRACT = new URL('packages/ui/src/components/', ROOT);
const KIT = /packages\/ui\/src\/components\/([^/]+)\/\1\.module\.css$/;
const LAYOUT = /packages\/ui\/src\/styles\/layouts\.css$/;
const PAGE = /apps\/web\/src\/.*\.css$/;
const CHROME = /apps\/web\/src\/styles\/(?:chrome|shell)\.css$/;

let cache;

function authoredTokens() {
  /* The authored sheets are one contract: a page may read a composition token
     another authored sheet publishes. Generated sheets are excluded; their
     names already come from the engine. */
  const names = new Set();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(?:css|m?[jt]sx?)$/.test(entry.name)) {
        const source = readFileSync(path, 'utf8');
        /* A CSS declaration, or the two ways an island publishes a property:
           a quoted inline-style key and a `setProperty` name. */
        for (const [, name] of source.matchAll(/(--[a-z0-9_-]+)\s*:/g)) names.add(name);
        for (const [, name] of source.matchAll(/['"](--[a-z0-9_-]+)['"]/g)) names.add(name);
      }
    }
  };
  walk(new URL('apps/web/src', ROOT).pathname);
  walk(new URL('packages/ui/src', ROOT).pathname);
  return names;
}

function tokenSet() {
  const theme = computeTheme();
  return new Set([
    ...Object.keys(theme.primitives),
    ...Object.keys(theme.semanticLight),
    ...Object.keys(theme.semanticDark),
    ...Object.keys(theme.spacingSemantic),
    ...Object.keys(theme.componentSemantic),
    ...Object.keys(theme.layoutSemantic),
    ...Object.keys(theme.measureSemantic),
    ...LAYER_KEYS.map((role) => `--layer-${role}`),
  ]);
}

export function lintContext() {
  cache ??= {
    tokens: tokenSet(),
    authored: authoredTokens(),
    uiRoles: new Set(UI_ROLES),
    styles: TYPE_STYLES,
    controlRoles: new Set(CONTROL_CONTRACT_ROLES),
    retired: new Set(RETIRED_PAGE_SELECTORS),
    manifest: JSON.parse(readFileSync(MANIFEST, 'utf8')),
    contracts: new Map(),
  };
  return cache;
}

const normalize = (file) => file?.replaceAll('\\', '/') ?? '';

export const isKitSheet = (file) => KIT.test(normalize(file));
/* The L2 composition sheet is authored geometry, not a component module or a
   page sheet. Without its own predicate every rule would skip it. */
export const isLayoutSheet = (file) => LAYOUT.test(normalize(file));
/* The shell's chrome contract is neither a page nor a kit sheet: it owns the
   running head and reads the chrome geometry it publishes itself. */
export const isChromeSheet = (file) => CHROME.test(normalize(file));
export const isPageSheet = (file) => PAGE.test(normalize(file)) && !isChromeSheet(file);

/* The authored contract is read next to the sheet, so a stale generated
   manifest cannot hide a size→role change. The manifest still supplies the
   variant names the sheet must answer to. */
export function componentOf(file, context) {
  const name = normalize(file).match(KIT)?.[1];
  if (!name) return null;
  if (!context.contracts.has(name)) {
    const contract = JSON.parse(readFileSync(new URL(`${name}/contract.json`, CONTRACT), 'utf8'));
    const component = context.manifest.components.find((entry) => entry.name === name);
    context.contracts.set(name, { name, contract, variants: component?.variants ?? {} });
  }
  return context.contracts.get(name);
}
