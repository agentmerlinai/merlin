/* DTCG 2025.10 bridge. The JS engine stays the source for computed axes: this
   module exports the computed tokens in the Design Tokens Community Group
   shape and reads a document back. A semantic token that equals a primitive is
   written as an alias, so a consumer keeps the ramp relationship instead of a
   frozen value.

   Light and dark are separate documents. A single document cannot express a
   mode without the Resolver module, and exporting dark values as the base
   silently loses light. Each document is self-contained: primitives plus the
   semantic set for that mode.

   `$extensions['dev.merlin']` carries the exact CSS variable and, where a typed
   value loses CSS syntax, the original CSS value. That keeps the round trip
   exact without weakening the typed value a consuming tool reads. */

import { oklchToHex } from './oklch.ts';
import type { Theme } from './tokens.ts';

export type DtcgType = 'color' | 'dimension' | 'number' | 'fontFamily' | 'string' | 'duration';

export type DtcgExtension = { cssVar: string; cssValue?: string };

export type DtcgToken = {
  $type: DtcgType;
  $value: unknown;
  $extensions?: { 'dev.merlin': DtcgExtension };
};

export type DtcgDocument = Record<string, DtcgToken | Record<string, DtcgToken>>;

type Token = DtcgToken;
type ColorValue = {
  colorSpace: string;
  components: number[];
  hex?: string;
  alpha?: number;
};

const VARIABLE = /^--([a-z][a-z0-9-]*)$/;
const ALIAS = /^\{(.+)\}$/;
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const DURATION = /^(\d+(?:\.\d+)?)(ms|s)$/;
const DIMENSION = /^(-?\d+(?:\.\d+)?)(px|rem)$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
/* A family stack starts with a family name or a quoted family and has a
   comma before the next name. This must not match `calc()`/`var()` commas. */
const FONT_STACK = /^['"][^'"]+['"]|^[A-Za-z][\w -]*,\s*(?:['"]|[A-Za-z])/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/* Two segments keep the original variable name recoverable: `--color-primary-600`
   becomes `color.primary-600`, so no token name can collide with a group. */
function tokenPath(variable: string): string[] {
  const name = variable.slice(2);
  const cut = name.indexOf('-');
  return cut === -1 ? [name] : [name.slice(0, cut), name.slice(cut + 1)];
}

export function inferType(value: unknown): DtcgType {
  if (typeof value !== 'string') return 'string';
  if (HEX.test(value) || /^(rgb|hsl|hwb|lab|lch|oklch|oklab)a?\(|^color\(/i.test(value)) return 'color';
  if (DURATION.test(value)) return 'duration';
  if (DIMENSION.test(value)) return 'dimension';
  if (NUMBER.test(value)) return 'number';
  if (FONT_STACK.test(value)) return 'fontFamily';
  return 'string';
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function hexColor(hex: string): ColorValue {
  let body = hex.slice(1);
  if (body.length === 3) body = body.split('').map((ch) => ch + ch).join('');
  const channel = (index: number) => round(parseInt(body.slice(index, index + 2), 16) / 255);
  const value: ColorValue = {
    colorSpace: 'srgb',
    components: [channel(0), channel(2), channel(4)],
    hex: `#${body.slice(0, 6)}`,
  };
  if (body.length === 8) value.alpha = round(parseInt(body.slice(6, 8), 16) / 255);
  return value;
}

function colorValue(value: string): ColorValue | null {
  if (HEX.test(value)) return hexColor(value);
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/i.exec(value);
  if (!match) return null;
  const color = hexColor(oklchToHex(Number(match[1]), Number(match[2]), Number(match[3])));
  if (match[4] !== undefined) color.alpha = Number(match[4]);
  return color;
}

function typedValue(value: string): Token {
  const type = inferType(value);
  if (type === 'color') {
    const color = colorValue(value);
    if (color) return { $type: type, $value: color };
    return { $type: 'string', $value: value };
  }
  if (type === 'duration') {
    const match = DURATION.exec(value);
    return { $type: type, $value: { value: Number(match?.[1] ?? 0), unit: match?.[2] ?? 'ms' } };
  }
  if (type === 'dimension') {
    const match = DIMENSION.exec(value);
    return { $type: type, $value: { value: Number(match?.[1] ?? 0), unit: match?.[2] ?? 'px' } };
  }
  if (type === 'number') return { $type: type, $value: Number(value) };
  if (type === 'fontFamily') {
    return { $type: type, $value: value.split(',').map((part) => part.trim().replace(/^['"]|['"]$/g, '')) };
  }
  return { $type: 'string', $value: value };
}

function writeToken(document: Record<string, unknown>, variable: string, token: Token): void {
  const path = tokenPath(variable);
  const first = path[0];
  if (first === undefined) return;
  if (path.length === 1) {
    document[first] = token;
    return;
  }
  const name = path[1];
  if (name === undefined) return;
  const group = isRecord(document[first]) ? document[first] : {};
  document[first] = group;
  group[name] = token;
}

/* A value can be shared by a ramp step and a CTA entry. Prefer the numbered
   step, then the light CTA, so a semantic alias names the intuitive ramp
   source instead of a near-duplicate. */
function sourceRank(variable: string): number {
  if (/-\d+$/.test(variable)) return 0;
  if (/-cta-light$/.test(variable)) return 1;
  return 2;
}

function primitiveIndex(primitives: Record<string, string>): Map<string, string> {
  const index = new Map<string, string>();
  const keys = Object.keys(primitives).sort((a, b) => sourceRank(a) - sourceRank(b) || a.localeCompare(b));
  for (const variable of keys) {
    if (!VARIABLE.test(variable)) continue;
    const value = primitives[variable];
    if (value === undefined) continue;
    if (!index.has(value)) index.set(value, variable);
  }
  return index;
}

function tokenFor(variable: string, value: string): Token {
  const token = typedValue(value);
  token.$extensions = { 'dev.merlin': { cssVar: variable, cssValue: value } };
  return token;
}

function build(
  theme: Pick<Theme, 'primitives' | 'semanticLight' | 'semanticDark'>,
  { semantic, mode, overrides = {} }: {
    semantic: Record<string, string>;
    mode: string;
    overrides?: Record<string, string>;
  },
): Record<string, unknown> {
  const primitives = theme.primitives;
  const index = primitiveIndex(primitives);
  const document: Record<string, unknown> = {
    $schema: 'https://www.designtokens.org/schemas/2025.10/format.json',
    $description: `Merlin design tokens (${mode} theme)`,
  };
  for (const [variable, value] of Object.entries({ ...primitives, ...overrides })) {
    if (!VARIABLE.test(variable)) continue;
    writeToken(document, variable, tokenFor(variable, value));
  }
  for (const [variable, value] of Object.entries(semantic)) {
    if (!VARIABLE.test(variable) || overrides[variable] !== undefined) continue;
    const target = index.get(value);
    const token = tokenFor(variable, value);
    if (target && target !== variable) {
      token.$value = `{${tokenPath(target).join('.')}}`;
      token.$type = inferType(primitives[target]);
      if (token.$extensions) delete token.$extensions['dev.merlin'].cssValue;
    }
    writeToken(document, variable, token);
  }
  return document;
}

export function toDtcg(
  theme: Pick<Theme, 'primitives' | 'semanticLight'>,
  overrides: Record<string, string> = {},
): DtcgDocument {
  return build(
    { primitives: theme.primitives, semanticLight: theme.semanticLight, semanticDark: {} },
    { semantic: theme.semanticLight, mode: 'light', overrides },
  ) as DtcgDocument;
}

export function toDtcgDark(
  theme: Pick<Theme, 'primitives' | 'semanticDark'>,
  overrides: Record<string, string> = {},
): DtcgDocument {
  return build(
    { primitives: theme.primitives, semanticLight: {}, semanticDark: theme.semanticDark },
    { semantic: theme.semanticDark, mode: 'dark', overrides },
  ) as DtcgDocument;
}

function walk(node: unknown, segments: string[], visit: (segments: string[], token: Token) => void): void {
  if (!isRecord(node)) return;
  if (Object.hasOwn(node, '$value')) {
    visit(segments, node as Token);
    return;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    walk(child, [...segments, key], visit);
  }
}

function readToken(document: Record<string, unknown>, path: string): Token | undefined {
  let node: unknown = document;
  for (const key of path.split('.')) {
    if (!isRecord(node)) return undefined;
    node = node[key];
    if (node === null || node === undefined) return undefined;
  }
  return isRecord(node) && Object.hasOwn(node, '$value') ? node as Token : undefined;
}

function colorHex(value: ColorValue): string {
  if (value.hex) return value.hex;
  if (value.colorSpace === 'srgb') {
    const channel = (part: number) => Math.round(Math.max(0, Math.min(1, part)) * 255)
      .toString(16).padStart(2, '0');
    return `#${value.components.map(channel).join('')}`;
  }
  if (value.colorSpace === 'oklch') {
    const [L, C, H] = value.components;
    return oklchToHex(L ?? 0, C ?? 0, H ?? 0);
  }
  throw new Error(`dtcg: unsupported color space "${value.colorSpace}"`);
}

function colorCss(value: ColorValue): string {
  const hex = colorHex(value);
  if (value.alpha === undefined || value.alpha === 1) return hex;
  if (typeof value.alpha !== 'number' || !Number.isFinite(value.alpha) || value.alpha < 0 || value.alpha > 1) {
    throw new Error('dtcg: invalid color alpha');
  }
  return `rgb(from ${hex} r g b / ${value.alpha})`;
}

function objectCss(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (isRecord(value)) {
    if (typeof value['colorSpace'] === 'string') return colorCss(value as ColorValue);
    if (typeof value['value'] === 'number' && typeof value['unit'] === 'string') return `${value['value']}${value['unit']}`;
  }
  throw new Error('dtcg: unsupported object value');
}

function resolveToken(token: Token, document: Record<string, unknown>, stack: string[], path: string): string {
  const extension = token.$extensions?.['dev.merlin'];
  if (typeof extension?.cssValue === 'string') return extension.cssValue;
  const value = token.$value;
  if (typeof value === 'string') {
    const match = ALIAS.exec(value);
    if (!match) return value;
    const target = match[1];
    if (target === undefined) throw new Error('dtcg: empty alias');
    if (stack.includes(target)) throw new Error(`dtcg: alias cycle at {${target}}`);
    const found = readToken(document, target);
    if (!found) throw new Error(`dtcg: alias target {${target}} not found`);
    return resolveToken(found, document, [...stack, path], target);
  }
  if (typeof value === 'number') return String(value);
  return objectCss(value);
}

export function fromDtcg(document: unknown): Record<string, string> {
  if (!isRecord(document)) {
    throw new Error('dtcg: a document object is required');
  }
  const tokens: Record<string, string> = {};
  walk(document, [], (segments, token) => {
    const path = segments.join('.');
    const extension = token.$extensions?.['dev.merlin'];
    const name = extension?.cssVar ?? `--${segments.join('-')}`;
    if (!VARIABLE.test(name)) throw new Error(`dtcg: {${path}} has no CSS variable name`);
    tokens[name] = resolveToken(token, document, [], path);
  });
  return tokens;
}
