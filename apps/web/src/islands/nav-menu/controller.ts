/* The mobile header menu reuses the docs popover contract. Opening Search
   closes the panel first; focus returns to the menu trigger when the search
   dialog closes without moving focus to a same-page anchor. */

import { initPopoverDisclosure } from '../popover-disclosure';

const DESKTOP_QUERY = '(min-width: 721px)';

function restoreAfterSearch(trigger: HTMLButtonElement): void {
  requestAnimationFrame(() => {
    const active = document.activeElement;
    /* A same-page result moves focus to its anchor; every other close leaves
       focus on the page body or a node inside the closing dialog. */
    if (!active || active === document.body || active.closest('.docs-search-dialog')) {
      trigger.focus({ preventScroll: true });
    }
  });
}

export function initNavMenu(root: HTMLElement): void {
  const trigger = root.querySelector<HTMLButtonElement>('.nav-menu-toggle');
  const panel = root.querySelector<HTMLElement>('.nav-primary');
  if (!trigger || !panel) return;

  const firstLink = panel.querySelector<HTMLElement>('.nav-links a');
  let searchLeaving = false;

  initPopoverDisclosure({
    trigger,
    panel,
    shouldRestoreFocus: () => !searchLeaving,
    onStateChange: (open) => {
      trigger.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
    },
    onOpen: () => {
      searchLeaving = false;
      (firstLink ?? trigger).focus({ preventScroll: true });
    },
    onPanelClick: (event) => {
      if (!(event.target as Element | null)?.closest('.nav-search')) return;
      searchLeaving = true;
      panel.hidePopover();
      document.querySelector<HTMLDialogElement>('.docs-search-dialog')
        ?.addEventListener('close', () => {
          searchLeaving = false;
          restoreAfterSearch(trigger);
        }, { once: true });
    },
  });

  const desktop = window.matchMedia(DESKTOP_QUERY);
  desktop.addEventListener('change', (event) => {
    if (event.matches && panel.matches(':popover-open')) panel.hidePopover();
  });
}
