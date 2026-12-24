import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Input, SearchTrigger } from '@merlin/ui';
import index from '@merlin/site/docs-index.json';
import { isSamePath, siteHref } from '../../data/site';

/* Search is an enhancement: the tree and the pager remain the no-JS path, so
   the trigger stays hidden until the island is live. The index is generated
   with the route manifest, so it cannot omit a page or invent an anchor. */

type Entry = { title: string; href: string; description: string; section?: string };

type IndexedRoute = {
  id: string;
  path: string;
  title: string;
  description: string;
  sections: { id: string; label: string }[];
};

const routes = (index as { routes: IndexedRoute[] }).routes;

const ENTRIES: Entry[] = routes.flatMap((route) => [
  { title: route.title, href: route.path, description: route.description },
  ...route.sections.map((section) => ({
    title: route.title,
    href: `${route.path}#${section.id}`,
    description: route.description,
    section: section.label,
  })),
]);

const RECENT_KEY = 'merlin-docs-recent';
const RECENT_MAX = 5;
const SUGGESTION_MAX = 12;
const MIN_QUERY = 1;
const PAGES: Entry[] = routes.map((route) => ({
  title: route.title,
  href: route.path,
  description: route.description,
}));

/* A result that lands on the page the reader is already on (a section anchor)
   must close the modal first, or the anchor scroll hides behind the dialog. */
function isSamePage(href: string): boolean {
  return isSamePath(new URL(window.location.href).pathname, href, import.meta.env.BASE_URL);
}

const normalise = (value: string) => value.toLowerCase();

/* A ordered subsequence fallback below substring matches. Title and section
   only: body fuzzy matches read as noise, and bounded gaps keep ranking one
   sentence long. */
function subsequenceScore(text: string, query: string): number | null {
  let cursor = 0;
  let first = -1;
  let gaps = 0;
  for (const char of query) {
    const at = text.indexOf(char, cursor);
    if (at < 0) return null;
    if (first < 0) first = at;
    gaps += at - cursor;
    cursor = at + 1;
  }
  return first + gaps / 1000;
}

function rank(entry: Entry, query: string): number {
  const title = normalise(entry.title);
  const section = normalise(entry.section ?? '');
  const body = normalise(entry.description);
  if (title.startsWith(query)) return 0;
  if (section.startsWith(query)) return 1;
  const titleAt = title.indexOf(query);
  if (titleAt >= 0) return 2 + titleAt / 1000;
  const sectionAt = section.indexOf(query);
  if (sectionAt >= 0) return 3 + sectionAt / 1000;
  const bodyAt = body.indexOf(query);
  if (bodyAt >= 0) return 4 + bodyAt / 1000;
  const fuzzyTitle = subsequenceScore(title, query);
  if (fuzzyTitle !== null) return 5 + fuzzyTitle;
  const fuzzySection = section ? subsequenceScore(section, query) : null;
  if (fuzzySection !== null) return 6 + fuzzySection;
  return -1;
}

function resultsFor(query: string): Entry[] {
  const clean = normalise(query.trim());
  if (clean.length < MIN_QUERY) return [];
  return ENTRIES.map((entry) => ({ entry, score: rank(entry, clean) }))
    .filter(({ score }) => score >= 0)
    .sort((a, b) => Number(Boolean(a.entry.section)) - Number(Boolean(b.entry.section))
      || a.score - b.score || a.entry.title.localeCompare(b.entry.title))
    .slice(0, SUGGESTION_MAX)
    .map(({ entry }) => entry);
}

function isEntry(value: unknown): value is Entry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Partial<Entry>;
  return typeof entry.title === 'string' && typeof entry.href === 'string'
    && typeof entry.description === 'string'
    && (entry.section === undefined || typeof entry.section === 'string');
}

function readRecents(): Entry[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function writeRecents(entries: Entry[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(entries));
  } catch {
    /* Private mode keeps recents in memory only. */
  }
}

/* MDN: navigator.platform is deprecated; prefer userAgentData.platform (untyped in
   TS's DOM lib), falling back to the user agent when it is not exposed. */
function platformShortcut(): string {
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  const platform = uaData?.platform ?? navigator.userAgent;
  return /Mac|iPhone|iPad|iPod/i.test(platform) ? '⌘K' : 'Ctrl K';
}

function subsequencePositions(lower: string, query: string): number[] | null {
  const positions: number[] = [];
  let cursor = 0;
  for (const char of query) {
    const at = lower.indexOf(char, cursor);
    if (at < 0) return null;
    positions.push(at);
    cursor = at + 1;
  }
  return positions;
}

/* Contiguous hits mark every occurrence; fuzzy hits mark the matched glyphs. */
function markedRanges(text: string, positions: number[]): ReactNode {
  const parts: ReactNode[] = [];
  let start = 0;
  let index = 0;
  while (index < positions.length) {
    const from = positions[index] ?? 0;
    let to = from + 1;
    while ((positions[index + 1] ?? -1) === to) {
      index += 1;
      to += 1;
    }
    if (from > start) parts.push(text.slice(start, from));
    parts.push(<mark key={from} className="docs-search-mark">{text.slice(from, to)}</mark>);
    start = to;
    index += 1;
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

function markMatch(text: string, query: string): ReactNode {
  const clean = normalise(query.trim());
  if (clean.length < MIN_QUERY) return text;
  const lower = normalise(text);
  if (lower.includes(clean)) {
    const positions: number[] = [];
    let at = lower.indexOf(clean);
    while (at >= 0) {
      for (let offset = 0; offset < clean.length; offset += 1) positions.push(at + offset);
      at = lower.indexOf(clean, at + clean.length);
    }
    return markedRanges(text, positions);
  }
  const fuzzy = subsequencePositions(lower, clean);
  return fuzzy ? markedRanges(text, fuzzy) : text;
}

export function Search() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [recents, setRecents] = useState<Entry[]>([]);
  const [active, setActive] = useState(0);
  const [shortcut, setShortcut] = useState('⌘K');
  const [mounted, setMounted] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  /* A same-page result moves focus to the anchor target, so focus must not
     snap back to the trigger when the dialog closes for that reason. */
  const skipReturn = useRef(false);
  const wasOpen = useRef(false);
  /* A same-page anchor applied while the dialog still closes. The close
     effect consumes it after the handle shuts, so native focus restore
     cannot steal the target back. */
  const pendingAnchor = useRef<string | null>(null);
  const results = useMemo(() => resultsFor(query), [query]);
  const showingRecents = query.trim().length < MIN_QUERY;
  const groups = useMemo(() => {
    let raw: { id: string; label: string; entries: Entry[] }[];
    if (showingRecents) {
      const suggestions = recents.length ? recents : PAGES.slice(0, SUGGESTION_MAX);
      raw = suggestions.length
        ? [{ id: recents.length ? 'recent' : 'suggested', label: recents.length ? 'Recent pages' : 'Pages', entries: suggestions }]
        : [];
    } else {
      const pages = results.filter((entry) => !entry.section);
      const sections = results.filter((entry) => entry.section);
      raw = [
        ...(pages.length ? [{ id: 'pages', label: 'Pages', entries: pages }] : []),
        ...(sections.length ? [{ id: 'sections', label: 'Sections', entries: sections }] : []),
      ];
    }
    let index = 0;
    return raw.map((group) => ({
      ...group,
      options: group.entries.map((entry) => ({ entry, index: index++ })),
    }));
  }, [recents, results, showingRecents]);
  const flat = useMemo(() => groups.flatMap((group) => group.options.map(({ entry }) => entry)), [groups]);
  const activeIndex = flat.length === 0 ? -1 : Math.min(active, flat.length - 1);

  useEffect(() => {
    /* The dialog portals after hydration, so server and first client render
       agree on the trigger alone. */
    setMounted(true);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((was) => !was);
      }
    };
    window.addEventListener('keydown', onKey);
    setShortcut(platformShortcut());
    return () => { window.removeEventListener('keydown', onKey); };
  }, []);

  useEffect(() => {
    if (open) {
      setRecents(readRecents());
      return;
    }
    /* A fresh open starts from suggestions, never the last reader's query. */
    setQuery('');
    setActive(0);
  }, [open]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      input.current?.focus();
    }
    if (!open && element.open) {
      element.close();
      /* Runs after the handle shuts: the native restore fires during
         close, so the target takes focus last and keeps it. */
      const anchor = pendingAnchor.current;
      pendingAnchor.current = null;
      const target = anchor && document.getElementById(anchor.slice(1));
      if (target) {
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
    }
  }, [open]);

  /* The dialog is closed through state, never through the DOM handle: closing
     the handle and assigning location.hash in the same task drops the close
     event in some engines, which leaves state open and the trigger dead. The
     effect closes the handle on a later task, after the hash has landed. */
  function close() {
    setOpen(false);
  }

  function remember(entry: Entry) {
    const next = [entry, ...readRecents().filter((item) => item.href !== entry.href)].slice(0, RECENT_MAX);
    writeRecents(next);
    setRecents(next);
  }

  function followSamePage(entry: Entry) {
    const hash = new URL(entry.href, window.location.href).hash;
    /* Focus leaves the dialog for the anchor target, so the close effect
       must not pull it back to the trigger. */
    skipReturn.current = true;
    pendingAnchor.current = hash;
    close();
    window.location.hash = hash;
  }

  function activateEntry(entry: Entry) {
    remember(entry);
    if (isSamePage(entry.href)) followSamePage(entry);
    else window.location.assign(siteHref(entry.href));
  }

  function onOptionClick(entry: Entry, event: ReactMouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey) return;
    remember(entry);
    if (!isSamePage(entry.href)) return;
    event.preventDefault();
    followSamePage(entry);
  }

  function onInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && flat.length > 0) {
      event.preventDefault();
      setActive((current) => (current + 1) % flat.length);
      return;
    }
    if (event.key === 'ArrowUp' && flat.length > 0) {
      event.preventDefault();
      setActive((current) => (current - 1 + flat.length) % flat.length);
      return;
    }
    if (event.key === 'Enter' && activeIndex >= 0) {
      const entry = flat[activeIndex];
      event.preventDefault();
      activateEntry(entry);
    }
  }

  function onDialogKeyDown(event: ReactKeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const root = dialog.current;
    if (!root) return;
    const focusable = [...root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])')]
      .filter((node) => node.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* Return focus to the trigger on close, without scrolling the page away
     from a same-page anchor. The mount run is a no-op: the dialog never
     opened, so there is no invoker to return to. */
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    if (skipReturn.current) {
      skipReturn.current = false;
      return;
    }
    trigger.current?.focus({ preventScroll: true });
  }, [open]);

  const dialogNode = (
    <dialog
        className="docs-search-dialog"
        aria-labelledby="docs-search-title"
        ref={dialog}
        onKeyDown={onDialogKeyDown}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={(event) => {
          /* A queued close event can arrive after the dialog reopens. */
          if (!event.currentTarget.open) setOpen(false);
        }}
        onClick={(event) => {
          /* A click on the backdrop closes; a click inside the panel does not. */
          if (event.target === dialog.current) close();
        }}
      >
        <div className="docs-search-panel">
          <div className="docs-search-head">
            <h2 className="docs-search-title" id="docs-search-title">Search documentation</h2>
            <button type="button" className="dialog-close docs-search-close" onClick={close}>
              Close
            </button>
          </div>
          <div className="docs-search-row">
            <Input
              ref={input}
              id="docs-search-input"
              className="docs-search-input"
              type="search"
              placeholder="Search pages and sections"
              aria-label="Search documentation"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={flat.length > 0}
              aria-controls="docs-search-results"
              aria-activedescendant={activeIndex >= 0 ? `docs-search-option-${activeIndex}` : undefined}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onInputKeyDown}
            />
          </div>
          <span className="sr-only" role="status" aria-live="polite">
            {query.trim().length >= MIN_QUERY ? `${String(flat.length)} ${flat.length === 1 ? 'result' : 'results'}` : ''}
          </span>
          {query.trim().length >= MIN_QUERY && flat.length === 0 ? (
            <div className="docs-search-empty-state">
              <p className="docs-search-empty">No page matches “{query.trim()}”.</p>
              <div className="docs-search-actions">
                <Button size="sm" variant="outline" type="button" onClick={() => { setQuery(''); setActive(0); input.current?.focus(); }}>
                  Clear search
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <a href={siteHref('/docs/')} onClick={close}>Browse docs</a>
                </Button>
              </div>
            </div>
          ) : null}
          {groups.length > 0 ? (
            <div className="docs-search-results" id="docs-search-results" role="listbox" aria-label="Search results">
              {groups.map((group) => (
                <div
                  className="docs-search-group"
                  key={group.id}
                  role="group"
                  aria-labelledby={`docs-search-group-${group.id}`}
                >
                  <div className="docs-search-group-label" id={`docs-search-group-${group.id}`}>{group.label}</div>
                  {group.options.map(({ entry, index }) => (
                    <a
                      key={entry.href}
                      id={`docs-search-option-${index}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={index === activeIndex}
                      href={siteHref(entry.href)}
                      onMouseEnter={() => { setActive(index); }}
                      onClick={(event) => { onOptionClick(entry, event); }}
                    >
                      <span>{markMatch(entry.title, query)}</span>
                      {entry.section ? <small>{markMatch(entry.section, query)}</small> : null}
                    </a>
                  ))}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </dialog>
  );

  return (
    <>
      <SearchTrigger
        ref={trigger}
        className="docs-search"
        label="Search"
        aria-label={`Search ${shortcut}`}
        shortcut={shortcut}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        onClick={() => { setOpen(true); }}
      />
      {mounted ? createPortal(dialogNode, document.body) : null}
    </>
  );
}
