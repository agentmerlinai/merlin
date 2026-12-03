/* One lint context per process. The allowed set is the engine's compiled
   output, not a hand list: a token or role the engine does not emit cannot be
   read by a sheet. */

import { readFileSync } from 'node:fs';
import { computeTheme } from '../../packages/theme/tokens.js';
import { UI_ROLES } from '../../packages/theme/scale.js';
import { CONTROL_CONTRACT_ROLES, RETIRED_PAGE_SELECTORS } from '../../packages/ui/contract.mjs';

const ROOT = new URL('../../', import.meta.url);
const MANIFEST = new URL('packages/ui/kit-manifest.json', ROOT);
const CONTRACT = new URL('packages/ui/src/components/', ROOT);
const KIT = /packages\/ui\/src\/components\/([^/]+)\/\1\.module\.css$/;
const PAGE = /apps\/web\/src\/.*\.css$/;

let cache;

function tokenSet() {
  const theme = computeTheme();
  return new Set([
    ...Object.keys(theme.primitives),
    ...Object.keys(theme.semanticLight),
    ...Object.keys(theme.semanticDark),
    ...Object.keys(theme.spacingSemantic),
    ...Object.keys(theme.componentSemantic),
    ...Object.keys(theme.layoutSemantic),
  ]);
}

export function lintContext() {
  cache ??= {
    tokens: tokenSet(),
    uiRoles: new Set(UI_ROLES),
    controlRoles: new Set(CONTROL_CONTRACT_ROLES),
    retired: new Set(RETIRED_PAGE_SELECTORS),
    manifest: JSON.parse(readFileSync(MANIFEST, 'utf8')),
    contracts: new Map(),
  };
  return cache;
}

const normalize = (file) => file?.replaceAll('\\', '/') ?? '';

export const isKitSheet = (file) => KIT.test(normalize(file));
export const isPageSheet = (file) => PAGE.test(normalize(file));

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
