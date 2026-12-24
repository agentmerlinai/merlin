/* The pack registry. `merlin` is the zero-config pack: it declares no axis and
   therefore inherits the computed default. A new pack is one file plus a row
   here; the boot script, the store, and the token report read this list. */

import { defineThemePack } from '../pack.ts';
import type { ThemePack } from '../pack.ts';
import blueprint from './blueprint.ts';
import material3 from './material-3.ts';
import claude from './claude.ts';
import chatgpt from './chatgpt.ts';
import paper from './paper.ts';
import madder from './madder.ts';
import field from './field.ts';

export const DEFAULT_PACK = 'merlin';

const merlin = defineThemePack({ id: DEFAULT_PACK, label: 'Merlin', config: {} });

export const THEME_PACKS: Readonly<Record<string, ThemePack>> = Object.freeze({
  [merlin.id]: merlin,
  [blueprint.id]: blueprint,
  [material3.id]: material3,
  [claude.id]: claude,
  [chatgpt.id]: chatgpt,
  [paper.id]: paper,
  [madder.id]: madder,
  [field.id]: field,
});

export const PACK_KEYS: string[] = Object.keys(THEME_PACKS);

export function getThemePack(id?: string): ThemePack {
  const found = id === undefined ? undefined : THEME_PACKS[id];
  return found ?? merlin;
}

export function isThemePack(id: unknown): id is string {
  return typeof id === 'string' && Object.hasOwn(THEME_PACKS, id);
}

/* The strict read. A pack id that comes from a flag or a hand-written config is
   a typo when it misses; resolving it to the default would hide the mistake.
   Storage stays on `getThemePack`, where an unknown id must not break boot. */
export function requireThemePack(id: string): ThemePack {
  if (!Object.hasOwn(THEME_PACKS, id)) throw new Error(`theme pack: unknown "${id}"`);
  const pack = THEME_PACKS[id];
  if (!pack) throw new Error(`theme pack: unknown "${id}"`);
  return pack;
}
