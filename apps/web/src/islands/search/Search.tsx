import { useEffect, useMemo, useRef, useState } from 'react';
import index from '@merlin/docs-model/docs-index.json';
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

/* A result that lands on the page the reader is already on (a section anchor)
   must close the modal first, or the anchor scroll hides behind the dialog. */
function isSamePage(href: string): boolean {
  return isSamePath(new URL(window.location.href).pathname, href, import.meta.env.BASE_URL);
}

const normalise = (value: string) => value.toLowerCase();

function rank(entry: Entry, query: string): number {
  const title = normalise(entry.title);
  const section = normalise(entry.section ?? '');
  const body = normalise(entry.description);
  if (title.startsWith(query)) return 0;
  if (section.startsWith(query)) return 1;
  if (title.includes(query)) return 2;
  if (section.includes(query)) return 3;
  if (body.includes(query)) return 4;
  return -1;
}

function resultsFor(query: string): Entry[] {
  const clean = normalise(query.trim());
  if (clean.length < 2) return [];
  return ENTRIES.map((entry) => ({ entry, score: rank(entry, clean) }))
    .filter(({ score }) => score >= 0)
    .sort((a, b) => Number(Boolean(a.entry.section)) - Number(Boolean(b.entry.section))
      || a.score - b.score || a.entry.title.localeCompare(b.entry.title))
    .slice(0, 12)
    .map(({ entry }) => entry);
}

export function Search() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((was) => !was);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  return (
    <>
      <button
        ref={trigger}
        className="docs-search"
        type="button"
        onClick={() => setOpen(true)}
      >
        <span>Search</span>
        <kbd aria-hidden="true">⌘K</kbd>
      </button>

      <dialog
        className="docs-search-dialog"
        aria-label="Search documentation"
        ref={dialog}
        onClose={(event) => {
          /* A queued close event can arrive after the dialog reopens. */
          if (!event.currentTarget.open) setOpen(false);
        }}
        onClick={(event) => {
          /* A click on the backdrop closes; a click inside the panel does not. */
          if (event.target === dialog.current) setOpen(false);
        }}
      >
        <div className="docs-search-panel">
          <div className="docs-search-row">
            <input
              ref={input}
              className="docs-search-input"
              type="search"
              placeholder="Search pages and sections"
              aria-label="Search documentation"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button type="button" className="docs-search-close" onClick={close}>
              Close
            </button>
          </div>
          {query.trim().length >= 2 && results.length === 0 ? (
            <p className="docs-search-empty">No page matches “{query.trim()}”.</p>
          ) : null}
          <ul className="docs-search-results">
            {results.map((entry) => (
              <li key={entry.href}>
                <a
                  href={siteHref(entry.href)}
                  onClick={(event) => {
                    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
                      || event.shiftKey || event.altKey || !isSamePage(entry.href)) return;
                    event.preventDefault();
                    const hash = new URL(entry.href, window.location.href).hash;
                    /* Focus leaves the dialog for the anchor target, so the
                       close effect must not pull it back to the trigger. */
                    skipReturn.current = true;
                    pendingAnchor.current = hash;
                    close();
                    window.location.hash = hash;
                  }}
                >
                  <span>{entry.title}</span>
                  {entry.section ? <small>{entry.section}</small> : null}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}
