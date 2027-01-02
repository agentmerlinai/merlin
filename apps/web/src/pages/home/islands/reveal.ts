import { useEffect, useRef, useState } from 'react';

/* One in-view reveal rule for home figures: the final pose is the SSR, no-JS,
   and reduced-motion state; the figure arms off-screen and shows once.
   `settle` defers the show until scrolling stops while in view, so a figure
   scrolled past mid-gesture is not spent unseen: leaving the band cancels
   the wait and re-arms for the next entry. */
export type RevealPhase = 'final' | 'armed' | 'shown';

export type RevealOptions = { settle?: boolean };

/* The settle wait is the slow motion token, read from its single source in
   the generated sheet rather than restated as a second ms value. */
function motionSlowMs(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--motion-slow').trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value) || !(raw.endsWith('ms') || raw.endsWith('s'))) {
    throw new Error(`--motion-slow must be a time token, got "${raw}"`);
  }
  return raw.endsWith('ms') ? value : value * 1000;
}

/* Shows once the node is in view and scrolling has been still for the wait.
   Scrolling resets the wait; leaving the band cancels it. */
function observeWhenSettled(node: HTMLElement, threshold: number, waitMs: number, show: () => void): () => void {
  let timer: number | undefined;
  let intersecting = false;
  const cancelTimer = (): void => {
    window.clearTimeout(timer);
    timer = undefined;
  };
  const stop = (): void => {
    cancelTimer();
    observer.disconnect();
    window.removeEventListener('scroll', restartTimer);
  };
  const restartTimer = (): void => {
    cancelTimer();
    timer = window.setTimeout(() => {
      timer = undefined;
      if (intersecting) {
        stop();
        show();
      }
    }, waitMs);
  };
  /* Observer callbacks fire async, so the const below is assigned before
     stop/restartTimer (which close over it) can ever run. */
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        /* Ratio, not isIntersecting: the latter stays true below the
           threshold while exiting, which must cancel the wait. */
        intersecting = entry.intersectionRatio >= threshold;
        if (intersecting) restartTimer();
        else cancelTimer();
      }
    },
    { threshold },
  );
  observer.observe(node);
  /* Restart only matters while in view; the timer firing re-checks that. */
  window.addEventListener('scroll', restartTimer, { passive: true });
  return stop;
}

export function useReveal<T extends HTMLElement>(threshold = 0.35, { settle = false }: RevealOptions = {}) {
  const ref = useRef<T>(null);
  const [phase, setPhase] = useState<RevealPhase>('final');
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const node = ref.current;
    if (node === null || typeof IntersectionObserver === 'undefined') return;
    setPhase('armed');
    if (settle) return observeWhenSettled(node, threshold, motionSlowMs(), () => { setPhase('shown'); });
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPhase('shown');
          observer.disconnect();
        }
      },
      { threshold },
    );
    observer.observe(node);
    return () => { observer.disconnect(); };
  }, [threshold, settle]);
  return { ref, phase } as const;
}
