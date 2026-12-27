/* Shared contract for shell popovers: the platform owns the top layer, light
   dismiss, and Escape. Callers add focus entry and the panel-specific close
   behavior. State lives in the native popover, never a second JS flag. */

type ToggleEvent = Event & { newState?: string };

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled])';

function focusableIn(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)]
    .filter((el) => el.getClientRects().length > 0);
}

function trapTab(panel: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== 'Tab' || !panel.matches(':popover-open')) return;
  const items = focusableIn(panel);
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
}

type DisclosureOptions = {
  trigger: HTMLButtonElement;
  panel: HTMLElement;
  onOpen?: () => void;
  onLink?: (link: HTMLAnchorElement, event: MouseEvent) => void;
  onPanelClick?: (event: MouseEvent) => void;
  shouldRestoreFocus?: () => boolean;
  onStateChange?: (open: boolean) => void;
};

export function initPopoverDisclosure({
  trigger,
  panel,
  onOpen,
  onLink,
  onPanelClick,
  shouldRestoreFocus,
  onStateChange,
}: DisclosureOptions): void {
  let restoreFocus = false;
  let linkLeaving = false;

  const setState = (open: boolean): void => {
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
    }
    onStateChange?.(open);
  };

  panel.addEventListener('beforetoggle', (event) => {
    if ((event as ToggleEvent).newState === 'open') restoreFocus = true;
  });

  panel.addEventListener('toggle', (event) => {
    const open = (event as ToggleEvent).newState === 'open';
    setState(open);
    if (open) {
      onOpen?.();
      return;
    }
    const restore = restoreFocus && !linkLeaving && (shouldRestoreFocus?.() ?? true);
    restoreFocus = false;
    linkLeaving = false;
    if (restore) trigger.focus({ preventScroll: true });
  });

  panel.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
    if (!link) {
      onPanelClick?.(event);
      return;
    }
    linkLeaving = true;
    panel.hidePopover();
    onLink?.(link, event);
  });

  panel.addEventListener('keydown', (event) => { trapTab(panel, event); });
  setState(panel.matches(':popover-open'));
}
