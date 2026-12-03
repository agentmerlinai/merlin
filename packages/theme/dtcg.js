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

import { oklchToHex } from './oklch.js';

const VARIABLE = /^--([a-z][a-z0-9-]*)$/;
const ALIAS = /^\{(.+)\}$/;
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const DURATION = /^(\d+(?:\.\d+)?)(ms|s)$/;
const DIMENSION = /^(-?\d+(?:\.\d+)?)(px|rem)$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
/* A family stack starts with a family name or a quoted family and has a
   comma before the next name. This must not match `calc()`/`var()` commas. */
const FONT_STACK = /^['"][^'"]+['"]|^[A-Za-z][\w -]*,\s*(?:['"]|[A-Za-z])/;

/* Two segments keep the original variable name recoverable: `--color-primary-600`
   becomes `color.primary-600`, so no token name can collide with a group. */
function tokenPath(variable) {
  const name = variable.slice(2);
  const cut = name.indexOf('-');
  return cut === -1 ? [name] : [name.slice(0, cut), name.slice(cut + 1)];
}

export function inferType(value) {
  if (typeof value !== 'string') return 'string';
  if (HEX.test(value) || /^(rgb|hsl|hwb|lab|lch|oklch|oklab)a?\(|^color\(/i.test(value)) return 'color';
  if (DURATION.test(value)) return 'duration';
  if (DIMENSION.test(value)) return 'dimension';
  if (NUMBER.test(value)) return 'number';
  if (FONT_STACK.test(value)) return 'fontFamily';
  return 'string';
}

function round(value) {
  return Math.round(value * 10000) / 10000;
}

function hexColor(hex) {
  let body = hex.slice(1);
  if (body.length === 3) body = body.split('').map((ch) => ch + ch).join('');
  const channel = (index) => round(parseInt(body.slice(index, index + 2), 16) / 255);
  const value = {
    colorSpace: 'srgb',
    components: [channel(0), channel(2), channel(4)],
    hex: `#${body.slice(0, 6)}`,
  };
  if (body.length === 8) value.alpha = round(parseInt(body.slice(6, 8), 16) / 255);
  return value;
}

function colorValue(value) {
  if (HEX.test(value)) return hexColor(value);
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/i.exec(value);
  if (!match) return null;
  const color = hexColor(oklchToHex(Number(match[1]), Number(match[2]), Number(match[3])));
  if (match[4] !== undefined) color.alpha = Number(match[4]);
  return color;
}

function typedValue(value) {
  const type = inferType(value);
  if (type === 'color') {
    const color = colorValue(value);
    if (color) return { $type: type, $value: color };
    return { $type: 'string', $value: value };
  }
  if (type === 'duration') {
    const match = DURATION.exec(value);
    return { $type: type, $value: { value: Number(match[1]), unit: match[2] } };
  }
  if (type === 'dimension') {
    const match = DIMENSION.exec(value);
    return { $type: type, $value: { value: Number(match[1]), unit: match[2] } };
  }
  if (type === 'number') return { $type: type, $value: Number(value) };
  if (type === 'fontFamily') {
    return { $type: type, $value: value.split(',').map((part) => part.trim().replace(/^['"]|['"]$/g, '')) };
  }
  return { $type: 'string', $value: value };
}

function writeToken(document, variable, token) {
  const path = tokenPath(variable);
  if (path.length === 1) {
    document[path[0]] = token;
    return;
  }
  const [group, name] = path;
  document[group] ??= {};
  document[group][name] = token;
}

/* A value can be shared by a ramp step and a CTA entry. Prefer the numbered
   step, then the light CTA, so a semantic alias names the intuitive ramp
   source instead of a near-duplicate. */
function sourceRank(variable) {
  if (/-\d+$/.test(variable)) return 0;
  if (/-cta-light$/.test(variable)) return 1;
  return 2;
}

function primitiveIndex(primitives) {
  const index = new Map();
  const keys = Object.keys(primitives).sort((a, b) => sourceRank(a) - sourceRank(b) || a.localeCompare(b));
  for (const variable of keys) {
    if (!VARIABLE.test(variable)) continue;
    const value = primitives[variable];
    if (!index.has(value)) index.set(value, variable);
  }
  return index;
}

function tokenFor(variable, value) {
  const token = typedValue(value);
  token.$extensions = { 'dev.merlin': { cssVar: variable, cssValue: value } };
  return token;
}

function build(theme, { semantic, mode, overrides = {} }) {
  const primitives = theme?.primitives ?? {};
  const index = primitiveIndex(primitives);
  const document = {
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
      delete token.$extensions['dev.merlin'].cssValue;
    }
    writeToken(document, variable, token);
  }
  return document;
}

export function toDtcg(theme, overrides = {}) {
  return build(theme, { semantic: theme?.semanticLight ?? {}, mode: 'light', overrides });
}

export function toDtcgDark(theme, overrides = {}) {
  return build(theme, { semantic: theme?.semanticDark ?? {}, mode: 'dark', overrides });
}

function walk(node, segments, visit) {
  if (!node || typeof node !== 'object') return;
  if (Object.hasOwn(node, '$value')) {
    visit(segments, node);
    return;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    walk(child, [...segments, key], visit);
  }
}

function readToken(document, path) {
  let node = document;
  for (const key of path.split('.')) {
    node = node?.[key];
    if (node == null) return undefined;
  }
  return Object.hasOwn(node, '$value') ? node : undefined;
}

function colorHex(value) {
  if (value.hex) return value.hex;
  if (value.colorSpace === 'srgb') {
    const channel = (part) => Math.round(Math.max(0, Math.min(1, part)) * 255)
      .toString(16).padStart(2, '0');
    return `#${value.components.map(channel).join('')}`;
  }
  if (value.colorSpace === 'oklch') {
    const [L, C, H] = value.components;
    return oklchToHex(L, C, H);
  }
  throw new Error(`dtcg: unsupported color space "${value.colorSpace}"`);
}

function colorCss(value) {
  const hex = colorHex(value);
  if (value.alpha === undefined || value.alpha === 1) return hex;
  if (typeof value.alpha !== 'number' || !Number.isFinite(value.alpha) || value.alpha < 0 || value.alpha > 1) {
    throw new Error('dtcg: invalid color alpha');
  }
  return `rgb(from ${hex} r g b / ${value.alpha})`;
}

function objectCss(value) {
  if (Array.isArray(value)) return value.join(', ');
  if (value && typeof value === 'object') {
    if (value.colorSpace) return colorCss(value);
    if (typeof value.value === 'number' && typeof value.unit === 'string') return `${value.value}${value.unit}`;
  }
  throw new Error('dtcg: unsupported object value');
}

function resolveToken(token, document, stack, path) {
  const extension = token.$extensions?.['dev.merlin'];
  if (typeof extension?.cssValue === 'string') return extension.cssValue;
  const value = token.$value;
  if (typeof value === 'string') {
    const match = ALIAS.exec(value);
    if (!match) return value;
    const target = match[1];
    if (stack.includes(target)) throw new Error(`dtcg: alias cycle at {${target}}`);
    const found = readToken(document, target);
    if (!found) throw new Error(`dtcg: alias target {${target}} not found`);
    return resolveToken(found, document, [...stack, path], target);
  }
  if (typeof value === 'number') return String(value);
  return objectCss(value);
}

export function fromDtcg(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new Error('dtcg: a document object is required');
  }
  const tokens = {};
  walk(document, [], (segments, token) => {
    const path = segments.join('.');
    const extension = token.$extensions?.['dev.merlin'];
    const name = extension?.cssVar ?? `--${segments.join('-')}`;
    if (!VARIABLE.test(name)) throw new Error(`dtcg: {${path}} has no CSS variable name`);
    tokens[name] = resolveToken(token, document, [], path);
  });
  return tokens;
}
