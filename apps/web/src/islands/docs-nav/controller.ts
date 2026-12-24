/* The docs tree is a native popover: the platform owns the top layer, light
   dismiss, and Escape, and the markup keeps one tree for both the desktop rail
   and the mobile sheet. This island supplies the reader-facing contract the
   platform cannot infer: expanded state, focus entry and return, a bounded Tab
   loop, and keeping the current leaf in view when the sheet opens. */

import { initDocsSections } from './sections';

type ToggleEvent = Event & { newState?: string };

const FOCUSABLE = 'a[href], button:not([disabled])';

function currentIntoView(panel: HTMLElement, current: HTMLElement | null): void {
  if (!current || panel.scrollHeight <= panel.clientHeight) return;
  const head = panel.querySelector('.docs-panel-head')?.getBoundingClientRect().height ?? 0;
  const panelBox = panel.getBoundingClientRect();
  const row = current.getBoundingClientRect();
  const top = panelBox.top + head + 16;
  const bottom = panelBox.bottom - 16;
  if (row.top >= top && row.bottom <= bottom) return;
  panel.scrollTop += row.top - (panelBox.top + panelBox.height / 2 - row.height / 2);
}

function samePageAnchor(link: HTMLAnchorElement): URL | null {
  const url = new URL(link.href, window.location.href);
  if (url.pathname !== window.location.pathname || !url.hash) return null;
  return url;
}

export function initDocsNav(root: HTMLElement): void {
  const trigger = root.querySelector<HTMLButtonElement>('.docs-menu-toggle');
  const panel = root.querySelector<HTMLElement>('.docs-panel');
  if (!trigger || !panel) return;

  const current = panel.querySelector<HTMLElement>('.docs-tree a[aria-current="page"]');
  const close = panel.querySelector<HTMLButtonElement>('.docs-panel-close');
  let restoreFocus = false;
  let linkLeaving = false;

  const setOpen = (open: boolean): void => {
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
    }
  };

  panel.addEventListener('beforetoggle', (event) => {
    if ((event as ToggleEvent).newState === 'open') restoreFocus = true;
  });

  panel.addEventListener('toggle', (event) => {
    const open = (event as ToggleEvent).newState === 'open';
    setOpen(open);
    if (open) {
      currentIntoView(panel, current);
      close?.focus({ preventScroll: true });
      return;
    }
    if (restoreFocus && !linkLeaving) trigger.focus({ preventScroll: true });
    restoreFocus = false;
    linkLeaving = false;
  });

  panel.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
    if (!link) return;
    linkLeaving = true;
    panel.hidePopover();
    const anchor = samePageAnchor(link);
    if (!anchor) return;
    event.preventDefault();
    const target = document.getElementById(anchor.hash.slice(1));
    if (target) {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
    window.location.hash = anchor.hash;
  });

  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || !panel.matches(':popover-open')) return;
    const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)]
      .filter((el) => el.getClientRects().length > 0);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !panel.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  });

  setOpen(panel.matches(':popover-open'));
  initDocsSections(root);
}
