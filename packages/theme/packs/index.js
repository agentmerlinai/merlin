/* The pack registry. `merlin` is the zero-config pack: it declares no axis and
   therefore inherits the computed default. A new pack is one file plus a row
   here; the boot script, the store, and the token report read this list. */

import { defineThemePack } from '../pack.js';
import blueprint from './blueprint.js';
import material3 from './material-3.js';
import claude from './claude.js';
import chatgpt from './chatgpt.js';
import paper from './paper.js';
import madder from './madder.js';
import field from './field.js';

export const DEFAULT_PACK = 'merlin';

const merlin = defineThemePack({ id: DEFAULT_PACK, label: 'Merlin', config: {} });

export const THEME_PACKS = Object.freeze({
  [merlin.id]: merlin,
  [blueprint.id]: blueprint,
  [material3.id]: material3,
  [claude.id]: claude,
  [chatgpt.id]: chatgpt,
  [paper.id]: paper,
  [madder.id]: madder,
  [field.id]: field,
});

export const PACK_KEYS = Object.keys(THEME_PACKS);

export function getThemePack(id) {
  return THEME_PACKS[id] ?? THEME_PACKS[DEFAULT_PACK];
}

export function isThemePack(id) {
  return typeof id === 'string' && Object.hasOwn(THEME_PACKS, id);
}

/* The strict read. A pack id that comes from a flag or a hand-written config is
   a typo when it misses; resolving it to the default would hide the mistake.
   Storage stays on `getThemePack`, where an unknown id must not break boot. */
export function requireThemePack(id) {
  if (!isThemePack(id)) throw new Error(`theme pack: unknown "${id}"`);
  return THEME_PACKS[id];
}
