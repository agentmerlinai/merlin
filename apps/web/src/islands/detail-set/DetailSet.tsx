import { useEffect } from 'react';

/* The tile is the index; the panel is the page. The server renders every panel,
   so a reader without script keeps the whole document. This enhancer closes the
   panels that are not chosen, marks the active tile, and on a narrow diagram
   block opens the panel as a dismissible bottom sheet. */

const PANEL = '[data-detail-panel]';
const SET = '[data-detail-set]';

const targetOf = (link: HTMLAnchorElement): string => {
  const href = link.getAttribute('href') ?? '';
  return href.startsWith('#') ? href.slice(1) : '';
};

const addClose = (panel: HTMLElement): void => {
  const header = panel.querySelector('header') ?? panel;
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.detailClose = '';
  button.textContent = 'Close';
  header.append(button);
};

const setMarked = (links: HTMLAnchorElement[], id: string): void => {
  for (const link of links) {
    if (id !== '' && targetOf(link) === id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
};

/* A fixed sheet paints above the page; the layer table allows that only for a
   transient box, which must be dismissible. The rail stays in flow. */
const revealSheet = (set: HTMLElement, link: HTMLAnchorElement | undefined): void => {
  set.dataset.open = '';
  const fixed = getComputedStyle(set).position === 'fixed';
  if (!fixed) {
    delete set.dataset.open;
    set.removeAttribute('data-role');
    return;
  }
  set.setAttribute('data-role', 'transient');
  if (!link) return;
  const sheet = set.getBoundingClientRect();
  const tile = link.getBoundingClientRect();
  const delta = tile.bottom - (sheet.top - 8);
  if (delta > 0) window.scrollBy({ top: delta, behavior: 'auto' });
  const heading = set.querySelector<HTMLElement>('[data-detail-panel]:not([hidden]) h3');
  heading?.focus({ preventScroll: true });
};

const hideSheet = (set: HTMLElement): void => {
  delete set.dataset.open;
  set.removeAttribute('data-role');
};

function wire(scope: HTMLElement, set: HTMLElement): { cleanup: () => void; start: () => void } {
  const panels = [...set.querySelectorAll<HTMLElement>(PANEL)];
  if (panels.length === 0) return { cleanup: () => {}, start: () => {} };
  const known = new Set(panels.map((panel) => panel.id));
  const links = [...scope.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
    .filter((link) => known.has(targetOf(link)));
  const visibleLink = (id: string): HTMLAnchorElement | undefined =>
    links.find((link) => targetOf(link) === id && link.getClientRects().length > 0)
    ?? links.find((link) => targetOf(link) === id);
  const headings = panels.map((panel) => {
    addClose(panel);
    const heading = panel.querySelector<HTMLElement>('h3');
    if (heading) heading.tabIndex = -1;
    return heading;
  });
  let activeLink: HTMLAnchorElement | undefined;

  const select = (id: string, focus: boolean, write: boolean, open: boolean): void => {
    panels.forEach((panel) => {
      const active = panel.id === id;
      panel.hidden = !active;
      if (active) panel.dataset['current'] = '';
      else delete panel.dataset['current'];
    });
    delete set.dataset['empty'];
    setMarked(links, id);
    activeLink = visibleLink(id);
    if (open) revealSheet(set, activeLink);
    if (focus) {
      const index = panels.findIndex((panel) => panel.id === id);
      headings[index]?.focus({ preventScroll: true });
    }
    if (write) history.replaceState(null, '', `#${id}`);
  };

  const clear = (): void => {
    panels.forEach((panel) => {
      panel.hidden = true;
      delete panel.dataset['current'];
    });
    setMarked(links, '');
    activeLink = undefined;
    set.dataset['empty'] = '';
    hideSheet(set);
  };

  const close = (restoreFocus: boolean): void => {
    hideSheet(set);
    if (restoreFocus) activeLink?.focus({ preventScroll: true });
  };

  const onClick = (event: Event): void => {
    const link = event.currentTarget as HTMLAnchorElement;
    if (event instanceof MouseEvent
      && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
    event.preventDefault();
    select(targetOf(link), true, true, true);
  };
  const onSetClick = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-detail-close]')) {
      close(true);
      return;
    }
    /* A same-page link to content outside the set leaves the fixed sheet in
       place, where it covers the target. Close it and let the anchor scroll. */
    const anchor = target?.closest('a[href^="#"]');
    if (anchor && !known.has((anchor.getAttribute('href') ?? '').slice(1))) close(false);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || set.dataset.open === undefined) return;
    close(true);
  };
  const onResize = (): void => {
    if (set.dataset.open !== undefined && getComputedStyle(set).position !== 'fixed') hideSheet(set);
  };
  const onHash = (): void => {
    const id = location.hash.slice(1);
    if (known.has(id)) select(id, true, false, true);
  };

  links.forEach((link) => { link.addEventListener('click', onClick); });
  set.addEventListener('click', onSetClick);
  window.addEventListener('hashchange', onHash);
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  return {
    start: () => {
      const initial = location.hash.slice(1);
      if (known.has(initial)) select(initial, false, false, true);
      else clear();
    },
    cleanup: () => {
      links.forEach((link) => { link.removeEventListener('click', onClick); });
      set.removeEventListener('click', onSetClick);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      delete set.dataset['empty'];
    },
  };
}

/* The island is mounted inside its own diagram figure. One enhancer instance
   owns one figure, so two drawings on the same page never share selection,
   link matching, or sheet state. */
function scopeOf(root: HTMLElement | undefined): HTMLElement[] {
  if (root === undefined) {
    return [...document.querySelectorAll<HTMLElement>('[data-detail-set]')]
      .map((set) => set.closest<HTMLElement>('[data-diagram-figure]'))
      .filter((scope): scope is HTMLElement => scope !== null);
  }
  const scope = root.closest<HTMLElement>('[data-diagram-figure]');
  return scope === null ? [] : [scope];
}

export function DetailSet({ root }: { root?: HTMLElement }): null {
  useEffect(() => {
    const wired = scopeOf(root).flatMap((scope) => {
      const set = scope.querySelector<HTMLElement>(SET);
      if (set === null) return [];
      scope.dataset['detail'] = 'ready';
      return [{ scope, ...wire(scope, set) }];
    });
    wired.forEach(({ start }) => { start(); });
    return () => {
      wired.forEach(({ cleanup, scope }) => {
        cleanup();
        delete scope.dataset['detail'];
      });
    };
  }, [root]);
  return null;
}
