import { useEffect, useState } from 'react';
import { Icon } from '@merlin/ui';
import {
  THEME_ICONS,
  THEME_LABELS,
  THEME_MODES,
  THEME_NEXT,
  readThemePref,
  resolveTheme,
  writeThemePref,
  type ThemePref,
} from '../../theme-boot.ts';

/* The boot script owns the first paint. This island owns later changes.
   Its initial state is always 'auto', which is also the server markup, so
   hydration cannot disagree with a stored preference. */
export function ThemeToggle() {
  const [pref, setPref] = useState<ThemePref>('auto');

  useEffect(() => {
    setPref(readThemePref());
    const media = (window as { matchMedia?: (query: string) => MediaQueryList }).matchMedia?.('(prefers-color-scheme: dark)');
    if (!media?.addEventListener) return;
    const sync = () => {
      if (readThemePref() !== 'auto') return;
      document.documentElement.dataset.theme = resolveTheme('auto', media.matches);
    };
    media.addEventListener('change', sync);
    return () => { media.removeEventListener('change', sync); };
  }, []);

  const next = () => {
    const value = THEME_NEXT[pref];
    writeThemePref(value);
    setPref(value);
  };

  const select = (value: ThemePref) => {
    if (value === pref) return;
    writeThemePref(value);
    setPref(value);
  };

  return (
    <>
      <button
        className="icon-btn"
        id="themeToggle"
        aria-label={THEME_LABELS[pref]}
        type="button"
        onClick={next}
      >
        <Icon name={THEME_ICONS[pref]} />
      </button>

      {/* The mobile panel is the explicit preference surface: it names all
          three modes instead of hiding them behind a cycle. The desktop
          header keeps the compact cycle above; CSS shows one form per width. */}
      <div className="theme-choice" role="group" aria-labelledby="nav-theme-label">
        {THEME_MODES.map((mode) => (
          <button
            key={mode.pref}
            className="theme-choice__option"
            type="button"
            data-theme-option={mode.pref}
            aria-pressed={pref === mode.pref}
            onClick={() => { select(mode.pref); }}
          >
            <Icon name={mode.icon} />
            <span>{mode.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
