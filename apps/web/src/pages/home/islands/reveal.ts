import { useEffect, useRef, useState } from 'react';

/* One in-view reveal rule for home figures: the final pose is the SSR, no-JS,
   and reduced-motion state; the figure arms off-screen and shows once. */
export type RevealPhase = 'final' | 'armed' | 'shown';

export function useReveal<T extends HTMLElement>(threshold = 0.35) {
  const ref = useRef<T>(null);
  const [phase, setPhase] = useState<RevealPhase>('final');
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const node = ref.current;
    if (node === null || typeof IntersectionObserver === 'undefined') return;
    setPhase('armed');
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
  }, [threshold]);
  return { ref, phase } as const;
}
