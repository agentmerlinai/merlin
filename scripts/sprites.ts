import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ICON_KITS, MARKS } from '../packages/theme/kits.ts';
import { brandCssVar, brandInnerArt, tintBrandArt } from './brand-ink.ts';
import { icons } from './icons.ts';

/* Sources resolve from the repo root, never from the process cwd: the dev
   server starts inside apps/web, the build scripts start at the root. */
const ROOT = join(import.meta.dirname, '..');

/* Sprite inlay is one block shared by the build (postbuild) and the dev server,
   so the DOM a reader sees in dev equals the DOM CI ships. */
const BRAND_LABEL = 'packages/theme/assets/mark.svg';
const BRAND_FILE = join(ROOT, BRAND_LABEL);

/* The sprite is the whole registry, never a page's rendered subset: a switch
   inside a client island (the theme toggle) references an id that no server
   render ever wrote. A page-derived sprite silently drops it. */
export function renderSprite(): string {
  return [
    '<!-- Generated from scripts/icons.ts by scripts/postbuild.ts. Do not edit. -->',
    '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">',
    ...Object.entries(icons).map(
      ([id, icon]) => `  <symbol id="${id}" viewBox="${icon.viewBox}">${icon.content}</symbol>`
    ),
    '</svg>',
  ].join('\n');
}

const PART_MARK = /<!--\s*part:([a-z0-9-]+)\s*-->([\s\S]*?)<!--\s*\/part:\1\s*-->/g;
const DEFS = /<defs>([\s\S]*?)<\/defs>/;

/* The mark source marks its addressable parts with `part:name` comments. One
   file feeds the whole symbol (static brand placements) and one symbol per part
   (the animated hero mark), so geometry never forks. */
function brandSymbols(svg: string): { defs: string; full: string; parts: Array<[string, string]> } {
  const art = brandInnerArt(svg);
  const parts: Array<[string, string]> = [];
  const full = art.replace(PART_MARK, (_match, name: string, body: string) => {
    parts.push([name, body.trim()]);
    return body;
  });
  const match = full.match(DEFS);
  const defs = match?.[1] ?? '';
  return { defs, full: full.replace(DEFS, '').trim(), parts };
}

export function renderBrand(): string {
  const { defs, full, parts } = brandSymbols(readFileSync(BRAND_FILE, 'utf8'));
  const tint = (art: string) => tintBrandArt(art, brandCssVar, BRAND_LABEL);
  return [
    '<!-- Generated from packages/theme/assets/mark.svg by scripts/postbuild.ts. Do not edit. -->',
    '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">',
    `  <defs>${defs}</defs>`,
    `  <symbol id="merlin-mark" viewBox="0 0 64 64">${tint(full)}</symbol>`,
    ...parts.map(([name, body]) => `  <symbol id="merlin-mark-${name}" viewBox="0 0 64 64">${tint(body)}</symbol>`),
    '</svg>',
  ].join('\n');
}

/* Documents reference a kit-prefixed sprite symbol. Derive the prefixes from
   the registry, so a fourth kit joins the guard with no second list. */
const SPRITE_PREFIXES = Object.values(ICON_KITS).map((kit) => kit.sprite);
const MARK_SYMBOLS = Object.values(MARKS).map((mark) => mark.symbol).join('|');
export const ICON_REF = new RegExp(`#((?:${SPRITE_PREFIXES.join('|')})-[a-z0-9-]+|${MARK_SYMBOLS})`, 'g');

/* Inlay the whole sprite and the brand art. `label` names the document in
   errors (a built file path, or a route's out path in dev). The document's ids
   are still checked: a reference with no registry symbol must fail loudly, not
   paint an empty box. */
export function inlineSprites(html: string, label: string): string {
  const ids = new Set([...html.matchAll(ICON_REF)].map(([, id]) => id));
  const missing = [...ids].filter((id) => !(id in icons));
  if (missing.length > 0) {
    throw new Error(`${label}: missing sprite symbols: ${missing.join(', ')}`);
  }
  let next = html.replace('<div data-build="icon-sprite"></div>', renderSprite());
  if (next.includes('href="#merlin-mark')) {
    next = next.replace('<div data-build="brand-sprite"></div>', renderBrand());
  }
  return next;
}
