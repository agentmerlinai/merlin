/* One source for the pre-paint theme decision. The inline boot script is
   generated from these function bodies, so the server page and the island
   cannot drift. */

/* eslint-disable no-var -- The boot functions serialize through
   Function.prototype.toString(); ES5 `var` keeps the generated script legacy-safe. */

export type ThemePref = 'auto' | 'light' | 'dark';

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

const MODE_LABELS: Record<ThemePref, string> = {
  auto: 'System',
  light: 'Light',
  dark: 'Dark',
};

/* One ordered vocabulary feeds the segmented panel and the desktop cycle's
   action labels, so option order, names, and icons cannot drift apart. */
export const THEME_MODES = (['auto', 'light', 'dark'] as const).map((pref) => ({
  pref,
  label: MODE_LABELS[pref],
  icon: THEME_ICONS[pref],
}));

export const THEME_LABELS: Record<ThemePref, string> = {
  auto: `Switch to ${MODE_LABELS[THEME_NEXT.auto].toLowerCase()} theme`,
  light: `Switch to ${MODE_LABELS[THEME_NEXT.light].toLowerCase()} theme`,
  dark: `Switch to ${MODE_LABELS[THEME_NEXT.dark].toLowerCase()} theme`,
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

/* Both functions are serialized into the shell. resolveTheme is defined first,
   then bootTheme calls it; the island imports the same resolveTheme. */
export const BOOT_SCRIPT = `(function(){${resolveTheme.toString()}${bootTheme.toString()}bootTheme();})();`;
