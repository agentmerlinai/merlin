/* The page outline tracks the reader's scroll position. The route leaf keeps
   `aria-current="page"`; the heading at the reading line takes
   `aria-current="location"`. Scroll updates never write history. */

const SECTION_LINK = '.docs-tree-sections a[href^="#"]';
const LOCATION = 'location';
const BOTTOM_EPSILON = 2;
/* The reader looks ahead of the top edge: a heading becomes current when it
   reaches the upper quarter of the content viewport. */
const READING_LINE = 0.25;

type SectionTarget = { id: string; link: HTMLAnchorElement; element: HTMLElement };

function linkId(link: HTMLAnchorElement): string {
  const raw = link.getAttribute('href')?.slice(1) ?? '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function resolveTargets(root: HTMLElement): SectionTarget[] {
  const seen = new Set<string>();
  const targets: SectionTarget[] = [];
  for (const link of root.querySelectorAll<HTMLAnchorElement>(SECTION_LINK)) {
    const id = linkId(link);
    const element = id ? document.getElementById(id) : null;
    if (!element || seen.has(id)) continue;
    seen.add(id);
    targets.push({ id, link, element });
  }
  return targets;
}

function readingLine(): number {
  const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  return (Number.isFinite(padding) ? padding : 0) + window.innerHeight * READING_LINE;
}

function atBottom(): boolean {
  const root = document.documentElement;
  return window.innerHeight + window.scrollY >= root.scrollHeight - BOTTOM_EPSILON;
}

function activeId(targets: SectionTarget[]): string | null {
  if (atBottom()) return targets[targets.length - 1]?.id ?? null;
  const line = readingLine();
  let id: string | null = null;
  for (const target of targets) {
    if (target.element.getBoundingClientRect().top <= line) id = target.id;
  }
  return id;
}

function markRoot(root: HTMLElement, id: string | null): void {
  for (const link of root.querySelectorAll<HTMLAnchorElement>(SECTION_LINK)) {
    const own = id !== null && linkId(link) === id;
    if (own) link.setAttribute('aria-current', LOCATION);
    else if (link.getAttribute('aria-current') === LOCATION) link.removeAttribute('aria-current');
  }
}

export function initDocsSections(root: HTMLElement): void {
  const targets = resolveTargets(root);
  if (targets.length < 2) return;
  const linkIdFromHash = (): string | null => {
    const raw = location.hash.slice(1);
    if (!raw) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  };

  let frame = 0;
  const sync = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      markRoot(root, activeId(targets));
    });
  };
  const followHash = (): void => {
    const id = linkIdFromHash();
    if (id && targets.some((target) => target.id === id)) markRoot(root, id);
  };

  followHash();
  if (!linkIdFromHash()) markRoot(root, activeId(targets));

  window.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync);
  window.addEventListener('hashchange', followHash);
  root.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(SECTION_LINK);
    if (link) markRoot(root, linkId(link));
  });
}
