/* One source for the pre-paint theme decision. The inline boot script is
   generated from these function bodies, so the server page and the island
   cannot drift. */

/* eslint-disable no-var -- The boot functions serialize through
   Function.prototype.toString(); ES5 `var` keeps the generated script legacy-safe. */
import { BRAND_VAR_KEYS, BRAND_VERSION } from '@merlin/theme/brand';
import { ICON_KIT_KEYS, RADIUS_STYLES } from '@merlin/theme/kits';
import { DEFAULT_PACK, PACK_KEYS, THEME_PACKS } from '@merlin/theme/packs';
import { DEFAULT_ICON_KIT } from '@merlin/theme/kits';

export type ThemePref = 'auto' | 'light' | 'dark';

/* The stored brand record. Every field is untrusted: localStorage is not
   validated input, so the boot functions narrow each one before use. */
type StoredBrand = {
  v?: number;
  css?: string;
  vars?: Record<string, unknown>;
  pack?: string;
  iconKit?: string;
  radius?: string;
};

/* These names are injected as `var` declarations inside the serialized boot
   IIFE. The functions below only run there, so the module declares them for
   type checking and emits nothing. */
declare const BRAND_KEYS: string[];
declare const PACK_ICONS: Record<string, string>;
declare const ICON_KITS: string[];
declare const RADIUS_DOTS: Record<string, string>;

/* New stores carry the dot in `vars`; this map covers a store written before
   the token existed, so the first load never flashes the default shape. */
const RADIUS_DOT_VALUES: Record<string, string> = Object.fromEntries(
  Object.entries(RADIUS_STYLES).map(([key, style]): [string, string] => [key, style.dot])
);

export const THEME_LABELS: Record<ThemePref, string> = {
  auto: 'Switch to light theme',
  light: 'Switch to dark theme',
  dark: 'Switch to auto theme',
};

export const THEME_ICONS: Record<ThemePref, string> = {
  auto: 'monitor',
  light: 'sun',
  dark: 'moon',
};

export const THEME_NEXT: Record<ThemePref, ThemePref> = {
  auto: 'light',
  light: 'dark',
  dark: 'auto',
};

export function resolveTheme(pref: ThemePref, systemDark: boolean | undefined): 'light' | 'dark' {
  return pref === 'auto' ? (systemDark ? 'dark' : 'light') : pref;
}

export function readThemePref(): ThemePref {
  const pref = document.documentElement.dataset.themePref;
  return pref === 'light' || pref === 'dark' ? pref : 'auto';
}

export function writeThemePref(pref: ThemePref): void {
  const root = document.documentElement;
  const media = (window as { matchMedia?: (query: string) => MediaQueryList }).matchMedia?.('(prefers-color-scheme: dark)');
  const systemDark = media?.matches ?? true;
  root.dataset.themePref = pref;
  root.dataset.theme = resolveTheme(pref, systemDark);
  try {
    localStorage.setItem('merlin-theme', pref);
  } catch {
    /* Private mode: the theme still applies for this page. */
  }
}

function bootTheme() {
  var root = document.documentElement;
  var pref = 'auto';
  try { pref = localStorage.getItem('merlin-theme') || 'auto'; } catch { /* private mode keeps auto */ }
  var windowLike: { matchMedia?: (query: string) => MediaQueryList } = window;
  var dark = windowLike.matchMedia?.('(prefers-color-scheme: dark)').matches;
  root.setAttribute('data-theme', resolveTheme(pref as ThemePref, dark));
  root.setAttribute('data-theme-pref', pref);
}

/* The brand layer is restored before first paint from the stored copy of the
   generated sheet. The copy is derived state: the store rewrites it on
   hydration when the registry has moved. A current-version record carries the
   whole sheet, so a non-default pack paints its real palette and scale on the
   first frame. Any other version is ignored: the storage schema has no
   compatibility layer, and a record the engine cannot read must not paint.
   localStorage is not trusted input, so the sheet is checked before it reaches
   a <style> node. */
function readStoredBrand() {
  var raw: string | null = null;
  try { raw = localStorage.getItem('merlin-brand'); } catch { return null; }
  if (!raw || raw.charAt(0) !== '{') return null;
  var data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== 'object') return null;
  var record = data as StoredBrand;
  if (record.v !== BRAND_VERSION) return null;
  var hasCss = typeof record.css === 'string';
  if (!hasCss && (!record.vars || typeof record.vars !== 'object')) return null;
  return record;
}

/* A stored sheet must be the engine's output and must not close the style node
   or reach the network. Anything else is ignored: a lost brand is better than
   a page that executes stored text. */
function storedCssOk(css: string) {
  if (css.length > 65536 || css.indexOf('@layer tokens.primitives') !== 0) return false;
  var banned = ['</style', '@import', 'url(', 'javascript:', 'expression('];
  for (var i = 0; i < banned.length; i++) {
    if (css.toLowerCase().indexOf(banned[i]) !== -1) return false;
  }
  return true;
}

function bootBrand() {
  var data = readStoredBrand();
  if (!data) return;
  var valueOk = /^[A-Za-z0-9 ,'"\-_.%]+$/;
  var root = document.documentElement;
  var paintedSheet = typeof data.css === 'string' && storedCssOk(data.css);
  if (paintedSheet) {
    var style = document.createElement('style');
    style.id = 'merlin-brand-boot';
    style.textContent = data.css as string;
    var head = (document.head as Element | null) ?? root;
    head.appendChild(style);
    root.setAttribute('data-merlin-layout', '');
  } else if (data.vars && typeof data.vars === 'object') {
    for (var i = 0; i < BRAND_KEYS.length; i++) {
      var key = BRAND_KEYS[i];
      if (!Object.prototype.hasOwnProperty.call(data.vars, key)) continue;
      var value = data.vars[key];
      if (typeof value !== 'string' || !valueOk.test(value)) continue;
      root.style.setProperty(key, value);
    }
  }
  var pack = PACK_KEYS.indexOf(data.pack as string) !== -1 ? data.pack : DEFAULT_PACK;
  var iconKit = data.iconKit === undefined ? PACK_ICONS[pack as string] : data.iconKit;
  if (ICON_KITS.indexOf(iconKit) !== -1) root.setAttribute('data-icon-kit', iconKit);
  root.setAttribute('data-brand', pack as string);
  if (!paintedSheet && RADIUS_DOTS[data.radius as string]) root.style.setProperty('--radius-dot', RADIUS_DOTS[data.radius as string]);
}

/* Both functions are serialized into the shell. resolveTheme is defined first,
   then the boot functions call it; the island imports the same resolveTheme. */
export const BOOT_SCRIPT = `(function(){var BRAND_VERSION=${JSON.stringify(BRAND_VERSION)};var BRAND_KEYS=${JSON.stringify(BRAND_VAR_KEYS)};var ICON_KITS=${JSON.stringify(ICON_KIT_KEYS)};var PACK_KEYS=${JSON.stringify(PACK_KEYS)};var PACK_ICONS=${JSON.stringify(Object.fromEntries(PACK_KEYS.map((id) => [id, THEME_PACKS[id].config.iconKit ?? DEFAULT_ICON_KIT])))};var DEFAULT_PACK=${JSON.stringify(DEFAULT_PACK)};var RADIUS_DOTS=${JSON.stringify(RADIUS_DOT_VALUES)};${resolveTheme.toString()}${bootTheme.toString()}${readStoredBrand.toString()}${storedCssOk.toString()}${bootBrand.toString()}bootTheme();bootBrand();})();`;
