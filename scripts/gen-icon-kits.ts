/* Regenerates the vendored kits from pinned upstream releases. Phosphor art is
   not refetched: its registry is hand-maintained and unchanged.
   Run: node --import tsx scripts/gen-icon-kits.ts */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { ICON_MAP } from './icon-kits/manifest.ts';
import type { IconRef } from './icon-kits/manifest.ts';

type Upstream = {
  package: string;
  version: string;
  license: string;
  licenseFile: string;
  viewBox: string;
  url: (name: string) => string;
};

type KitSource = Upstream & { key: keyof IconRef };
type KitData = { icons: Record<string, string>; hashes: Record<string, string> };

const LUCIDE: Upstream = {
  package: 'lucide-static',
  version: '1.66.0',
  license: 'ISC',
  licenseFile: 'licenses/lucide-ISC.txt',
  viewBox: '0 0 24 24',
  url: (name) => `https://unpkg.com/lucide-static@1.66.0/icons/${name}.svg`,
};

/* Pixelart art is path-only and already inherits `currentColor`, so it needs
   no wrapper; the root SVG carries the fill. */
const PIXEL: Upstream = {
  package: 'pixelarticons',
  version: '2.4.2',
  license: 'MIT',
  licenseFile: 'licenses/pixelarticons-MIT.txt',
  viewBox: '0 0 24 24',
  url: (name) => `https://unpkg.com/pixelarticons@2.4.2/svg/${name}.svg`,
};

/* Material Symbols draws on a 960 grid anchored at y=-960, and its paths carry
   no fill, so the solo wrapper is enough: the symbol inherits `currentColor`
   from the .icon svg. Outlined weight 400 is Material's own default. */
const MATERIAL: Upstream = {
  package: '@material-symbols/svg-400',
  version: '0.49.0',
  license: 'Apache-2.0',
  licenseFile: 'licenses/material-symbols-Apache-2.0.txt',
  viewBox: '0 -960 960 960',
  url: (name) => `https://unpkg.com/@material-symbols/svg-400@0.49.0/outlined/${name}.svg`,
};

/* Upstream SVGs open with a license comment. Strip comments, then keep only
   the symbol's children; a nested <svg> inside a <symbol> would not paint. */
function inner(text: string, label: string): string {
  const cleaned = text.replace(/<!--[\s\S]*?-->/g, '').trim();
  const match = cleaned.match(/<svg\b[^>]*>([\s\S]*)<\/svg>\s*$/);
  if (!match || !match[1].trim()) throw new Error(`${label}: no inner SVG markup`);
  return match[1].trim();
}

async function fetchSvg(url: string, label: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${label}: ${response.status} ${url}`);
  return response.text();
}

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

async function buildKit(source: KitSource, wrap?: (body: string) => string): Promise<KitData> {
  const icons: Record<string, string> = {};
  const hashes: Record<string, string> = {};
  for (const [name, upstream] of Object.entries(ICON_MAP)) {
    const raw = await fetchSvg(source.url(upstream[source.key]), `${source.package}:${name}`);
    const body = inner(raw, `${source.package}:${name}`);
    icons[name] = wrap ? wrap(body) : body;
    hashes[name] = sha256(raw);
  }
  return { icons, hashes };
}

const lucide = await buildKit({ ...LUCIDE, key: 'lucide' }, (body) =>
  `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</g>`
);
const pixel = await buildKit({ ...PIXEL, key: 'pixel' });
const material = await buildKit({ ...MATERIAL, key: 'material-symbols' });

const KITS: Array<[string, Upstream, KitData]> = [
  ['lucide', LUCIDE, lucide],
  ['pixel', PIXEL, pixel],
  ['material-symbols', MATERIAL, material],
];

for (const [kit, , data] of KITS) {
  for (const content of Object.values(data.icons)) {
    if (/<svg\b/.test(content)) throw new Error(`${kit}: nested <svg> leaked into a symbol`);
  }
}

const header = (source: Upstream): string =>
  `// Vendored from ${source.package}@${source.version} (${source.license}).\n` +
  '// Regenerate with scripts/gen-icon-kits.ts; do not edit paths by hand.';

function moduleSource(source: Upstream, data: KitData): string {
  return [
    header(source),
    `export const viewBox = '${source.viewBox}';`,
    `export const icons = ${JSON.stringify(data.icons, null, 2)};`,
    '',
  ].join('\n');
}

for (const [kit, source, data] of KITS) {
  writeFileSync(`scripts/icon-kits/${kit}.ts`, moduleSource(source, data));
}

writeFileSync(
  'scripts/icon-kits/sources.json',
  JSON.stringify(
    Object.fromEntries(
      KITS.map(([kit, source, data]) => [
        kit,
        { ...source, url: undefined, urlTemplate: source.url('<name>'), hashes: data.hashes },
      ])
    ),
    null,
    2
  ) + '\n'
);
console.log(
  `wrote ${KITS.map(([kit, , data]) => `${Object.keys(data.icons).length} ${kit}`).join(' + ')} icons`
);
